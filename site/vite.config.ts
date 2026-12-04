import { defineConfig } from 'vite'
import { resolve } from 'node:path'

// Landing page. `npm run site:build` outputs a static site to site-dist/ for GitHub Pages.
export default defineConfig({
  root: __dirname,
  base: './',
  publicDir: resolve(__dirname, 'public'),
  build: { outDir: resolve(__dirname, '../site-dist'), emptyOutDir: true },
})
