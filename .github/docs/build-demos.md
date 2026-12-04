# build-demos.sh

Build script that compiles demos and assembles them into a `_site/` directory for deployment to GitHub Pages.

## Usage

```bash
# Build all demos (stops on first failure)
bash .github/scripts/build-demos.sh

# Build a single demo, together with its extra variants
bash .github/scripts/build-demos.sh data-pipeline

# Build only one extra variant, by its name
bash .github/scripts/build-demos.sh libavoid-standalone-link-routing-react

# Build all demos, continuing past failures
bash .github/scripts/build-demos.sh --force
```

## How it works

1. Iterates over top-level directories in the repository root
2. For each demo, resolves which variant (subdirectory) to build:
   - Checks `demos.config.json` for a `variant` override
   - Falls back to `ts/` then `js/`
3. Detects the build tool and sets appropriate flags:
   - Vite projects get `--base=./ --mode=production`
   - Other projects get `--mode=production`
   - `buildFlags` in `demos.config.json` overrides the defaults (e.g. `--configuration production` for Angular)
4. Runs `npm install`, removes `dist/`, and runs `npm run build` (or the configured `script`) in the variant directory
5. Copies `dist/` output into `_site/<demo-name>/`
6. Builds the demo's `extraVariants` the same way, each into `_site/<name>/`. The variants of a demo are built one after another, so variants sharing a directory never install or build in it at the same time, and `npm install` runs once for consecutive variants sharing a directory
7. Generates an `_site/index.html` with links to all built demos and variants
8. Prints a summary of built, failed, and skipped demos
9. Exits with code 1 if any demo failed. By default the script stops on the first failure; use `--force` to build all demos before exiting. Exits with code 2 before building anything when the variant names are invalid: two variants with the same name, a name that is not a single folder name, or a name taken by an existing top-level folder (e.g. another demo)

## Options

| Flag | Description |
|------|-------------|
| `--force` | Continue building remaining demos when a build fails. Without this flag the script exits on the first failure. |
| `--jobs N` | How many demos to build at once (default: the number of cores, at most 4). |

## Environment variables

| Variable | Description |
|----------|-------------|
| `JOINTJS_NPM_TOKEN` | Authentication token for the `@joint` private npm registry. Required for demos that use `@joint/plus`. |

## Related files

- [`demos.config.json`](../../demos.config.json) — per-demo configuration (skip, variant, script, buildFlags, extraVariants)
- [`.github/docs/demos-config.md`](./demos-config.md) — documentation for the config file
- [`.github/workflows/deploy.yml`](../workflows/deploy.yml) — GitHub Actions workflow that invokes this script
