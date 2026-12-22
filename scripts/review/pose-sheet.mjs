// Render pose contact sheets from the live three.js page to PNG files.
// usage: node scripts/review/pose-sheet.mjs specs.json   (needs `npm run site:dev -- --port 4611` running)
// specs.json: { "out": "work/x.png", "cols": 4, "w": 360, "h": 270, "cells": [[clip, t, az, el, zoom, x, y, z], ...] }
//          optional "hide": [name prefixes] to hide parts, "names": true to list meshes.
//          "flat": "colour" | "map" | "off" shows materials as flat colours or bare textures (stays on until "off").
//          or an array of such sheets.
import { _electron as electron } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const input = JSON.parse(await readFile(process.argv[2], 'utf8'))
const sheets = Array.isArray(input) ? input : [input]
const app = await electron.launch({ args: [resolve('scripts/review/sheet-main.cjs')] })
try {
  const page = await app.firstWindow()
  page.on('pageerror', e => console.error('pageerror', e))
  await page.waitForFunction(() => typeof window.cat?.ready === 'function' && window.cat.ready(), null, { timeout: 60000 })
  for (const sheet of sheets) {
    if (sheet.names) console.log(await page.evaluate(() => window.cat.names()))
    if (sheet.flat) console.log(await page.evaluate(m => window.cat.flat(m), sheet.flat))
    const data = await page.evaluate(({ cells, cols, w, h, hide }) => {
      window.cat.hide(hide, true)
      window.cat.sheet(cells, cols, w, h)
      window.cat.hide(hide, false)
      return document.getElementById('sheet').src
    }, { cells: sheet.cells, hide: sheet.hide ?? [], cols: sheet.cols ?? 4, w: sheet.w ?? 360, h: sheet.h ?? 270 })
    await writeFile(resolve(sheet.out), Buffer.from(data.split(',')[1], 'base64'))
    console.log('wrote', sheet.out)
  }
} finally {
  await app.close()
}
