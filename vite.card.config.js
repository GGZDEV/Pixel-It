import { defineConfig } from 'vite';

// Home Assistant Lovelace card: one self-contained ES module (three.js included).
export default defineConfig({
  build: {
    outDir: 'dist-card',
    emptyOutDir: true,
    lib: { entry: 'src/card.js', formats: ['es'], fileName: () => 'pixel-plan-card.js' },
    rollupOptions: { output: { codeSplitting: false } },
    chunkSizeWarningLimit: 2000,
  },
});
