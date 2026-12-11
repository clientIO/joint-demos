# demos.config.json

Per-demo configuration for the build/deploy pipeline. Lives at the repository root.

## Schema

```json
{
  "demos": {
    "<demo-name>": {
      "skip": true,
      "variant": "vue-ts",
      "script": "build",
      "buildFlags": "--minify",
      "extraVariants": [
        { "variant": "react", "script": "build", "name": "<demo-name>-react", "buildFlags": "--minify" }
      ],
      "unlisted": true
    }
  }
}
```

Demos not listed in the config use default behavior. All fields are optional.

## Fields

| Field | Type | Used by | Description |
|-------|------|---------|-------------|
| `skip` | `boolean` | build script | Skip build and deploy entirely. The demo appears in the "Skipped" summary. |
| `variant` | `string` | build script | Subdirectory to build (e.g. `"vue-ts"`, `"react-ts"`). Overrides the default `ts` → `js` fallback. If the directory doesn't exist, falls back to default. |
| `buildFlags` | `string` | build script | Overrides the default flags passed to `npm run build` (or the configured `script`). When not set, defaults to `--base=./ --mode=production` for Vite projects or `--mode=production` for others. Use this for frameworks that need different flags (e.g. `"--configuration production"` for Angular). |
| `script` | `string` | build script | The npm script to run instead of `build`, e.g. for a variant directory with several versions of the demo. |
| `extraVariants` | `object[]` | build script | More versions of the demo to build and deploy, each into its own `_site/<name>/` folder next to the default one. Each entry takes `variant`, `script` and `buildFlags` as above (`variant` defaults to the demo's default variant, `buildFlags` to the defaults of its build tool, not the demo's `buildFlags`), and `name`, the folder (default `<demo-name>-<variant>`, or `<demo-name>-default` without a `variant`). A name is a single folder name (letters, digits, `.`, `_`, `-`), unique, and not another demo's. Unlike `variant`, a missing extra variant directory is skipped, not replaced by the default. Not used by the screenshot scripts. |
| `viewport` | `object` | screenshot script | Custom viewport size `{ "width": N, "height": N }` for screenshots. Defaults to 1024x768. |
| `unlisted` | `boolean` | CLI tooling | Hides the demo from `@joint/cli list`. Still builds and deploys normally. |
| `skipScreenshotComparison` | `boolean` | compare-screenshots script | Excludes the demo from screenshot regression comparison only. Unlike `skip`, it has no effect on build-demos.sh, test-demos.sh or screenshot-demos.mjs — the demo still builds, tests and deploys normally. |
| `screenshotThreshold` | `number` | compare-screenshots script | Per-demo max allowed % of differing pixels before the demo is flagged as mismatched. Overrides the script's `--threshold` value (default: 1). |

## Default behavior

When a demo has no entry in the config, the build script picks the first available subdirectory in this order:

1. `ts/`
2. `js/`
3. Skip (with a message suggesting to add a `variant` to the config)

## Examples

Skip a demo from build/deploy:

```json
{
  "demos": {
    "bpmn-camunda-integration": {
      "skip": true
    }
  }
}
```

Build a specific variant instead of the default:

```json
{
  "demos": {
    "chatbot": {
      "variant": "vue-ts"
    }
  }
}
```

Override build flags (e.g. for Angular projects that don't accept `--mode`):

```json
{
  "demos": {
    "data-pipeline": {
      "variant": "angular",
      "buildFlags": "--configuration production"
    }
  }
}
```

Build more versions of a demo: the Libavoid demo builds three JavaScript versions from its `js/` directory with different npm scripts, and its React version. This deploys `libavoid-standalone-link-routing/` (the default `build` script of `js/`), `libavoid-standalone-link-routing-web-worker/`, `libavoid-standalone-link-routing-web-worker-perf/` and `libavoid-standalone-link-routing-react/`:

```json
{
  "demos": {
    "libavoid-standalone-link-routing": {
      "extraVariants": [
        { "variant": "js", "script": "build-web-worker", "name": "libavoid-standalone-link-routing-web-worker" },
        { "variant": "js", "script": "build-web-worker-perf", "name": "libavoid-standalone-link-routing-web-worker-perf" },
        { "variant": "react" }
      ]
    }
  }
}
```

Exclude a demo from screenshot regression comparison, while still building/deploying it normally, and raise its diff threshold to tolerate a noisier render:

```json
{
  "demos": {
    "bpmn-editor": {
      "skipScreenshotComparison": true
    },
    "marey-chart": {
      "screenshotThreshold": 3
    }
  }
}
```

## Related files

- [`demos.config.json`](../../demos.config.json) — the config file
- [`.github/scripts/build-demos.sh`](../scripts/build-demos.sh) — the build script that reads it
- [`.github/docs/build-demos.md`](./build-demos.md) — documentation for the build script
- [`.github/scripts/test-demos.sh`](../scripts/test-demos.sh) — the test script, which reads the same `variant`, `skip` and `buildFlags` fields
- [`.github/docs/test-demos.md`](./test-demos.md) — documentation for the test script
