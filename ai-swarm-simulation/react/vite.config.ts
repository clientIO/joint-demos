import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
    // Relative asset URLs so the build serves from any sub-path (the demos gallery).
    base: './',
    server: { port: 5188, strictPort: true },
    plugins: [
        react(),
        // React Compiler as a Babel pass: components auto-memoize, so the source
        // carries no manual useMemo/useCallback except where identity is a contract.
        babel({ presets: [reactCompilerPreset()] }),
        // Tailwind v4: the whole theme lives in `src/index.css` (`@theme`).
        tailwindcss(),
    ],
    resolve: {
        alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
        // `@joint/react` declares its own React; a second copy makes every hook
        // throw "Invalid hook call". Force one.
        dedupe: ['react', 'react-dom', '@joint/react', '@joint/plus', '@joint/core'],
    },
    optimizeDeps: {
        include: ['@joint/plus', '@joint/core', '@joint/react', '@joint/react/internal'],
    },
});
