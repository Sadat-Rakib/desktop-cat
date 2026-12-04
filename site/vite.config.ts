import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8'))

// Landing page. `npm run site:build` outputs a static site to site-dist/ for GitHub Pages.
export default defineConfig({
  root: __dirname,
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  publicDir: resolve(__dirname, 'public'),
  build: { outDir: resolve(__dirname, '../site-dist'), emptyOutDir: true },
})
