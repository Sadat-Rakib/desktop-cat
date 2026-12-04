// Minimal Electron host for scripts/review/pose-sheet.mjs: opens the landing page in ?debug mode.
const { app, BrowserWindow, session } = require('electron')
app.whenReady().then(async () => {
  await session.defaultSession.clearCache()   // always load the freshly exported cat.glb
  const win = new BrowserWindow({ width: 1400, height: 1000, show: false, webPreferences: { backgroundThrottling: false } })
  win.loadURL(process.env.SHEET_URL || 'http://localhost:4611/?debug')
})
