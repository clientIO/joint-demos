#!/usr/bin/env bash
set -euo pipefail

# Usage: build-demos.sh [--force] [--jobs N] [name]
# When name is a demo, that demo is built together with its extra variants.
# When name is the output name of an extra variant, only that variant is built.
# When omitted, all demos are built.
# --force:  keep building after a demo fails (default: stop starting new ones)
# --jobs N: how many demos to build at once (default: the machine's cores, max 4)
#
# Demos are independent — each installs and builds inside its own directory and
# copies its own output into _site — so they are built several at a time. The
# work is mostly npm waiting on the network, which is exactly what overlaps
# well; a run that took ~28 minutes in sequence is the reason this exists.
#
# Each demo's output is captured to its own log and printed when it finishes,
# so the logs stay readable instead of interleaving.
#
# Extra variants (`extraVariants` in demos.config.json) build more versions of
# a demo, each into its own _site folder next to the default one:
#
#   "my-demo": {
#     "extraVariants": [
#       { "variant": "react" },                          // _site/my-demo-react
#       { "variant": "js", "script": "build-worker",     // _site/my-demo-worker
#         "name": "my-demo-worker" }
#     ]
#   }
#
#   variant:    the sub-directory to build (default: the demo's default variant)
#   script:     the npm script to run (default: build)
#   name:       the _site folder, a single folder name (default: <demo>-<variant>,
#               or <demo>-default without a variant; required when two variants
#               would get the same name)
#   buildFlags: the flags for the script (default: those of the build tool, not
#               the demo's buildFlags)
#
# The variants of one demo are built one after another, so variants sharing a
# directory never install or build in it at the same time.

FORCE=false
FILTER=""
JOBS=""
while [[ $# -gt 0 ]]; do
    case "$1" in
        --force) FORCE=true; shift ;;
        --jobs)
            # Each branch shifts what it consumed, rather than shifting once at
            # the bottom for everyone: `--jobs` eats two arguments, and a shared
            # shift ran off the end of the list when it came last.
            if [[ $# -lt 2 ]]; then
                echo "build-demos.sh: --jobs needs a number" >&2
                exit 2
            fi
            JOBS="$2"; shift 2 ;;
        --jobs=*) JOBS="${1#--jobs=}"; shift ;;
        *) FILTER="$1"; shift ;;
    esac
done

if [[ -z "$JOBS" ]]; then
    cores="$( (nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 4) )"
    # Four is where the gain flattens out on a two-core runner: the builds are
    # waiting on the network more than on the CPU.
    JOBS=$(( cores > 4 ? 4 : cores ))
fi

# Checked as text before it is used as a number: `[[ x -ge 1 ]]` evaluates its
# operands arithmetically, so a value like `3x` is a bash error rather than a
# comparison, and `auto` quietly reads as zero.
if [[ ! "$JOBS" =~ ^[0-9]+$ ]] || (( JOBS < 1 )); then
    echo "build-demos.sh: --jobs must be a whole number of 1 or more, got '$JOBS'" >&2
    exit 2
fi

SITE_DIR="_site"
CONFIG_FILE="demos.config.json"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT
PLAN="$WORK_DIR/plan"
CONFIG_DUMP="$WORK_DIR/config"
EXTRAS_DUMP="$WORK_DIR/extras"
ABORT="$WORK_DIR/abort"
mkdir -p "$WORK_DIR/logs" "$WORK_DIR/status"
: > "$PLAN"

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

# Dumped once, as `demo<TAB>field<TAB>value` lines. It used to be a `node -e`
# per lookup — four per demo, several hundred interpreter starts per run, all
# to read one small file.
: > "$CONFIG_DUMP"
if [[ -f "$CONFIG_FILE" ]]; then
    node -e "
        const cfg = require('./$CONFIG_FILE');
        for (const [demo, fields] of Object.entries(cfg.demos ?? {})) {
            for (const [field, value] of Object.entries(fields ?? {})) {
                if (value === null || typeof value === 'object') continue;
                process.stdout.write(\`\${demo}\t\${field}\t\${value}\n\`);
            }
        }
    " > "$CONFIG_DUMP"
fi

demo_config() {
    awk -F'\t' -v demo="$1" -v field="$2" '$1 == demo && $2 == field { print $3; exit }' "$CONFIG_DUMP"
}

# The plan and the extras are separated by the unit separator, not a tab: tab
# is whitespace to `read`, so an empty field between two tabs would vanish and
# shift the fields after it.
SEP=$'\x1f'

# Extra variants, one `demo variant script name buildFlags` line each, in the
# order of the config. Empty fields fall back to the defaults when planned.
: > "$EXTRAS_DUMP"
if [[ -f "$CONFIG_FILE" ]]; then
    node -e "
        const cfg = require('./$CONFIG_FILE');
        for (const [demo, fields] of Object.entries(cfg.demos ?? {})) {
            for (const extra of fields?.extraVariants ?? []) {
                const { variant = '', script = '', name = '', buildFlags = '' } = extra;
                process.stdout.write([demo, variant, script, name, buildFlags].join('\x1f') + '\n');
            }
        }
    " > "$EXTRAS_DUMP"
fi

# The output names of a demo's extra variants, for the name filter.
extra_names() {
    while IFS="$SEP" read -r demo variant _ name _; do
        [[ "$demo" == "$1" ]] || continue
        variant="${variant%/}"
        echo "${name:-$demo-${variant:-default}}"
    done < "$EXTRAS_DUMP"
}

# Build flags for a directory: the configured ones, else by its build tool.
default_build_flags() {
    if grep -q 'vite build' "$1/package.json" 2>/dev/null; then
        echo "--base=./ --mode=production"
    else
        echo "--mode=production"
    fi
}

# ---------------------------------------------------------------------------
# Plan: resolve every demo's variant and flags before building anything
# ---------------------------------------------------------------------------

SKIPPED=()
# Every demo is a group: the default variant and its extra variants are built
# by the same shard, in this order.
group=0

for demo_dir in */; do
    demo_name="${demo_dir%/}"

    # Skip dotfiles, _site, and node_modules
    case "$demo_name" in
        .* | _site | node_modules) continue ;;
    esac

    # If a filter is provided, skip demos that match neither by their name nor
    # by the name of one of their extra variants
    if [[ -n "$FILTER" && "$demo_name" != "$FILTER" ]] && ! extra_names "$demo_name" | grep -xF -- "$FILTER" > /dev/null; then
        continue
    fi

    # Check demos.config.json for skip flag
    if [[ "$(demo_config "$demo_name" skip)" == "true" ]]; then
        echo ":: Skipping $demo_name (skip=true in demos.config.json)"
        SKIPPED+=("$demo_name")
        continue
    fi

    # Check demos.config.json for variant override, else use default fallback
    config_variant="$(demo_config "$demo_name" variant)"
    # Without a trailing slash, so that variants sharing a directory get the
    # same build_dir and it is installed once.
    config_variant="${config_variant%/}"
    if [[ -n "$config_variant" ]]; then
        if [[ -d "$demo_dir$config_variant" ]]; then
            build_dir="$demo_dir$config_variant"
        else
            echo ":: WARNING: $demo_name variant '$config_variant' not found, falling back to default"
            config_variant=""
        fi
    fi

    if [[ -z "$config_variant" ]]; then
        # Default fallback: ts/ → js/, else skip
        if [[ -d "${demo_dir}ts" ]]; then
            build_dir="${demo_dir}ts"
        elif [[ -d "${demo_dir}js" ]]; then
            build_dir="${demo_dir}js"
        else
            echo ":: Skipping $demo_name (no ts/ or js/ subdirectory — add a variant to demos.config.json)"
            SKIPPED+=("$demo_name")
            continue
        fi
    fi

    # Check for build flags override in config
    build_flags="$(demo_config "$demo_name" buildFlags)"
    [[ -n "$build_flags" ]] || build_flags="$(default_build_flags "$build_dir")"
    build_script="$(demo_config "$demo_name" script)"
    build_script="${build_script:-build}"

    # A filter naming an extra variant builds only that variant
    if [[ -z "$FILTER" || "$FILTER" == "$demo_name" ]]; then
        printf '%s\n' "$group$SEP$demo_name$SEP$build_dir$SEP$build_script$SEP$build_flags" >> "$PLAN"
    fi

    default_dir="$build_dir"
    while IFS="$SEP" read -r extra_demo variant script name flags; do
        [[ "$extra_demo" == "$demo_name" ]] || continue
        variant="${variant%/}"
        name="${name:-$demo_name-${variant:-default}}"
        [[ -z "$FILTER" || "$FILTER" == "$demo_name" || "$FILTER" == "$name" ]] || continue

        if [[ -n "$variant" ]]; then
            if [[ ! -d "$demo_dir$variant" ]]; then
                echo ":: Skipping $name (variant '$variant' of $demo_name not found)"
                SKIPPED+=("$name")
                continue
            fi
            extra_dir="$demo_dir$variant"
        else
            extra_dir="$default_dir"
        fi
        [[ -n "$flags" ]] || flags="$(default_build_flags "$extra_dir")"

        printf '%s\n' "$group$SEP$name$SEP$extra_dir$SEP${script:-build}$SEP$flags" >> "$PLAN"
    done < "$EXTRAS_DUMP"

    group=$(( group + 1 ))
done

# Output names must be unique, and an extra variant must not take the folder
# of another demo.
duplicates="$(cut -d "$SEP" -f 2 "$PLAN" | sort | uniq -d)"
if [[ -n "$duplicates" ]]; then
    echo "build-demos.sh: more than one variant builds into: $duplicates (set a different name in demos.config.json)" >&2
    exit 2
fi
while IFS="$SEP" read -r _ name build_dir _ _; do
    # A name is one folder in _site: a slash would also break its log path,
    # and the variant would be dropped without failing the run.
    if [[ ! "$name" =~ ^[A-Za-z0-9._-]+$ || "$name" == . || "$name" == .. || "$name" == index.html ]]; then
        echo "build-demos.sh: '$name' is not a valid variant name (use letters, digits, '.', '_' and '-')" >&2
        exit 2
    fi
    if [[ -d "$name" && "$build_dir" != "$name/"* ]]; then
        echo "build-demos.sh: the variant built from $build_dir would replace the demo $name (set a different name in demos.config.json)" >&2
        exit 2
    fi
done < "$PLAN"

PLANNED=$(wc -l < "$PLAN" | tr -d ' ')

rm -rf "$SITE_DIR"
mkdir -p "$SITE_DIR"

echo ":: Building $PLANNED demos and variants, $JOBS demos at a time"
echo ""

# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------

# One demo, start to finish. Never exits non-zero: the outcome is a file, so
# that a failure cannot take its shard down with it.
build_demo() {
    local demo_name="$1" build_dir="$2" build_script="$3" build_flags="$4" install="$5"
    local log="$WORK_DIR/logs/$demo_name" status="$WORK_DIR/status/$demo_name"

    {
        echo ":: Building $demo_name from $build_dir (npm run $build_script -- $build_flags)"
        if (
            # `set -e` does not apply in an `if` condition: without the exit,
            # a failed `cd` would run the commands below in the repository root.
            cd "$build_dir" || exit 1
            if [[ "$install" == true ]]; then
                npm install --ignore-scripts=false
            fi
            # Removed first: another variant may have built into it, and not
            # every bundler empties it.
            rm -rf dist
            npm run "$build_script" -- $build_flags
        ); then
            if [[ -d "$build_dir/dist" ]]; then
                # Created rather than left to `cp`: whether `cp -r src/. dest/`
                # makes a missing destination differs between implementations,
                # and it costs nothing to not depend on it.
                mkdir -p "$SITE_DIR/$demo_name"
                cp -r "$build_dir/dist/." "$SITE_DIR/$demo_name/"
                echo ":: Done $demo_name"
                echo built > "$status"
            else
                echo ":: FAILED: $demo_name built but no dist/ found"
                echo failed > "$status"
            fi
        else
            echo ":: FAILED: $demo_name build failed"
            echo failed > "$status"
        fi
    } > "$log" 2>&1

    # Without --force, a failure stops any demo that has not started yet. The
    # ones already running are left to finish — killing a half-done npm install
    # buys nothing and makes the logs harder to read.
    if [[ "$(cat "$status")" == failed && "$FORCE" != true ]]; then
        touch "$ABORT"
    fi
}

# Demos are dealt round-robin across the shards, and each shard works through
# its own list. Static sharding rather than a work queue because it needs
# nothing but `wait`: no `wait -n` (bash 4.3+), no GNU xargs. A demo's variants
# share its group, so they land in one shard, one after another, and a
# directory is installed once for the variants that build from it.
for (( shard = 0; shard < JOBS; shard++ )); do
    (
        installed=""
        while IFS="$SEP" read -r group demo_name build_dir build_script build_flags; do
            if (( group % JOBS != shard )); then continue; fi
            [[ -e "$ABORT" ]] && break
            install=true
            [[ "$build_dir" == "$installed" ]] && install=false
            build_demo "$demo_name" "$build_dir" "$build_script" "$build_flags" "$install"
            installed="$build_dir"
        done < "$PLAN"
    ) &
done
wait

# ---------------------------------------------------------------------------
# Collect
# ---------------------------------------------------------------------------

BUILT=()
FAILED=()
NOT_RUN=()

while IFS="$SEP" read -r _ demo_name _ _ _; do
    log="$WORK_DIR/logs/$demo_name"
    [[ -f "$log" ]] && cat "$log"
    case "$(cat "$WORK_DIR/status/$demo_name" 2>/dev/null || echo)" in
        built) BUILT+=("$demo_name") ;;
        failed) FAILED+=("$demo_name") ;;
        # Never started: a demo earlier in the run failed and --force was off.
        *) NOT_RUN+=("$demo_name") ;;
    esac
done < "$PLAN"

# Generate index.html
INDEX_FILE="$SITE_DIR/index.html"
cat > "$INDEX_FILE" <<'HEADER'
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>JointJS Demos</title>
</head>
<body>
    <h1>JointJS Demos</h1>
    <ul>
HEADER

for demo in ${BUILT[@]+"${BUILT[@]}"}; do
    echo "        <li><a href=\"./$demo/\">$demo</a></li>" >> "$INDEX_FILE"
done

cat >> "$INDEX_FILE" <<'FOOTER'
    </ul>
</body>
</html>
FOOTER

echo ""
echo "=== Build summary ==="
echo "Built: ${#BUILT[@]} demos"
if [[ ${#FAILED[@]} -gt 0 ]]; then
    echo "Failed: ${#FAILED[@]} demos: ${FAILED[*]}"
else
    echo "Failed: 0"
fi
if [[ ${#SKIPPED[@]} -gt 0 ]]; then
    echo "Skipped: ${#SKIPPED[@]} demos: ${SKIPPED[*]}"
else
    echo "Skipped: 0"
fi
if [[ ${#NOT_RUN[@]} -gt 0 ]]; then
    echo "Not started after a failure: ${#NOT_RUN[@]} demos (pass --force to build them anyway)"
fi

if [[ ${#FAILED[@]} -gt 0 ]]; then
    exit 1
fi
