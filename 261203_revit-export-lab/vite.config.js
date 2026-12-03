import { defineConfig } from 'vite';
export default defineConfig({base:'./', build:{target:'esnext',outDir:'build'}, optimizeDeps:{exclude:['rhino3dm']}});
