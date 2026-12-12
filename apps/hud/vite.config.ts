import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const isCloud = mode === 'cloud';
  const base = process.env.VITE_BASE_PATH || (isCloud ? '/jarvis-2/' : './');

  return {
    base,
    plugins: [react(), tailwindcss()],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
      target: 'es2020',
      rollupOptions: {
        output: {
          manualChunks: {
            three: ['three'],
            markdown: ['react-markdown', 'remark-gfm', 'remark-math', 'rehype-katex', 'katex'],
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
  };
});
