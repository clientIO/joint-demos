import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { visualizer } from 'rollup-plugin-visualizer';

/**
 * WORKAROUND: remove this plugin (and its two uses below) once
 * https://github.com/clientIO/joint/pull/3644 (options for
 * https://github.com/clientIO/joint/issues/3595) is released, and pass the
 * options to `initAvoidRouter` in `src/canvas/use-avoid-routing.ts` instead.
 * Until then the plugin warns at build time if the package source changes
 * and the switch no longer applies.
 *
 * The router always turns on `nudgeOrthogonalSegmentsConnectedToShapes`,
 * with no option to turn it off: it nudges the end segments of wires that
 * share a pin apart, so they attach beside the pin, not on it. In the Worker
 * it runs inside the package's own module, so it is switched off in the
 * package source at build time (both providers).
 *
 * `nudgeSharedPathsWithCommonEndPoint` stays on, although wires leaving one
 * pin then run as parallel lines instead of one trunk that branches: with it
 * off, libavoid crashes in `processTransaction()` ("memory access out of
 * bounds") after a part is moved, and no wire is routed again.
 */
const ROUTER_OPTIONS_OFF = ['nudgeOrthogonalSegmentsConnectedToShapes'];

function keepRouteEndsOnPorts(): Plugin {
    return {
        name: 'workaround-router-avoid-keep-route-ends-on-ports',
        transform(code, id) {
            if (!id.includes('@joint/router-avoid') || !/(Worker|MainThreadProvider)\.mjs$/.test(id.split('?')[0] ?? '')) return null;
            let patched = code;
            for (const option of ROUTER_OPTIONS_OFF) {
                const on = `setRoutingOption(RoutingOption.${option}, true)`;
                if (!patched.includes(on)) {
                    // The package changed: check whether the option is exposed now.
                    this.warn(`router-avoid workaround for ${option} did not apply to ${id}`);
                    continue;
                }
                patched = patched.replace(on, `setRoutingOption(RoutingOption.${option}, false)`);
            }
            return { code: patched, map: null };
        },
    };
}

// https://vite.dev/config/
export default defineConfig({
    // Relative asset URLs so the build runs from any sub-path without a hardcoded base.
    base: './',
    build: { sourcemap: false },
    plugins: [
        keepRouteEndsOnPorts(),
        react(),
        // React Compiler runs as a Babel pass — auto-memoizes components.
        babel({ presets: [reactCompilerPreset()] }),
        // Tailwind CSS v4 — config lives in src/index.css (@theme).
        tailwindcss(),
        // `npm run build:analyze` — treemap of the production bundle to dist/stats.html.
        process.env.ANALYZE === '1' &&
      visualizer({ filename: 'dist/stats.html', gzipSize: true }),
    ],
    resolve: {
    // `@/` → `src/`.
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
        // `@joint/react` declares its own React; without deduping Vite loads a second
        // copy and every hook throws "Invalid hook call". Force one copy.
        dedupe: ['react', 'react-dom', '@joint/react'],
    },
    // The router's Worker is bundled on its own: it needs the workaround too.
    worker: { format: 'es', plugins: () => [keepRouteEndsOnPorts()] },
    optimizeDeps: {
        include: [
            '@joint/plus',
            '@joint/core',
            '@joint/react',
            '@joint/react/internal',
        ],
        // The avoid router spawns its Worker, and libavoid-js loads its wasm,
        // via `new URL(..., import.meta.url)`; pre-bundling moves the modules
        // and breaks those paths.
        exclude: ['@joint/router-avoid', 'libavoid-js'],
    },
});
