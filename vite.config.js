import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins: [react()], base:'./', build: {outDir: 'docs', emptyOutDir:true, rolldownOptions: {input: {index:'index.html',archive:'archive.html'}}}});
