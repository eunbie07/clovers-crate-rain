import { defineConfig } from 'vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [
    devvit({
      client: {
        build: {
          chunkSizeWarningLimit: 2000,
          // public/ only holds unused template art (assets/bg.png, logo.png, snoo.png): keep it out of dist.
          copyPublicDir: false,
        },
      },
    }),
  ],
});
