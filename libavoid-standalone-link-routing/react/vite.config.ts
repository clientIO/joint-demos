import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
    // Relative base so the built demo works from any sub-path on the demos site.
    base: './',
    plugins: [react()],
    resolve: {
        alias: [
            { find: /^@\//, replacement: `${fileURLToPath(new URL('./src', import.meta.url))}/` },
        ],
        // `@joint/react` arrives transitively through `@joint/react-plus`; two
        // copies would mean two React contexts and no graph in the Paper.
        // `@joint/core` arrives through `@joint/router-avoid` as well as
        // through `@joint/plus`; two copies would break every `instanceof`
        // check between the router service and the app's cells.
        dedupe: ['react', 'react-dom', '@joint/react', '@joint/core'],
    },
    optimizeDeps: {
        include: ['@joint/core', '@joint/plus', '@joint/react'],
        // The package spawns its worker with `new Worker(new URL(...))`
        // relative to its own module; prebundling would flatten that module
        // away, so in dev it has to be served from source.
        exclude: ['@joint/router-avoid'],
    },
    worker: {
        // The package's router worker imports `@joint/core` and `libavoid-js`
        // as ES modules; the default `iife` worker format cannot carry those.
        format: 'es',
    },
    build: {
        sourcemap: false,
        // `@joint/plus` alone is past the default 500 kB warning; there is no
        // split to make here that would change what the page has to download.
        chunkSizeWarningLimit: 1500,
    },
});
