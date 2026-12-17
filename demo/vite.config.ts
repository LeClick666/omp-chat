import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// A separate entry point: no local proxy, update service or desktop public directory.
export default defineConfig({
    base: './',
    publicDir: false,
    envDir: false,
    plugins: [preact()],
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    build: { license: { fileName: 'licenses.txt' } },
});
