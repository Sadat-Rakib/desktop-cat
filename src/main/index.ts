import { app, BrowserWindow, ipcMain, Menu, nativeImage, powerMonitor, screen, session, Tray, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { actions } from '../shared/behavior'
import { defaults, type Action, type Dashboard, type Settings } from '../shared/model'
import { Companion } from './companion'
import { Storage } from './storage'
import { WindowsAwareness } from './windows'

const testProfile = process.env.DESKTOP_CAT_TEST_PROFILE
if (testProfile) app.setPath('userData', testProfile)
const instance = app.requestSingleInstanceLock()
if (!instance) app.quit()
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')

let overlay: BrowserWindow
let settingsWindow: BrowserWindow | undefined
let tray: Tray
let companion: Companion
let storage: Storage
let awareness: WindowsAwareness
let quitting = false
const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const preload = join(__dirname, '../preload/index.cjs')
const assets = (name: string) => app.isPackaged ? join(process.resourcesPath, name) :
  name === 'cat.glb' ? join(app.getAppPath(), 'assets', 'processed', name) : join(app.getAppPath(), 'build', name)
const preferences = { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true }
const titles: [string, Action][] = [['Pet', 'pet'], ['Feed', 'feed'], ['Give water', 'water'], ['Play', 'play'], ['Wave', 'wave'], ['Sit', 'sit'], ['Sleep', 'sleep'], ['Stay here', 'pin'], ['Resume roaming', 'roam']]
const actionNames = new Set<string>([...Object.keys(actions), 'pin', 'roam'])

function dashboard(): Dashboard {
  return { ...storage.data, version: app.getVersion(), systemAwareness: awareness?.available ?? false,
    displays: screen.getAllDisplays().map(d => ({ id: String(d.id), name: d.label || ('Display ' + d.id) })) }
}
function publish() {
  if (settingsWindow && !settingsWindow.isDestroyed() && !settingsWindow.webContents.isLoadingMainFrame()) settingsWindow.webContents.send('dashboard', dashboard())
  refreshTray()
}
function settings(key: keyof Settings, value: boolean | number | string) {
  companion.setSetting(key, value)
  if (key === 'startup') syncStartup()
}
function syncStartup() {
  if (app.isPackaged) app.setLoginItemSettings({
    openAtLogin: storage.data.settings.startup,
    name: 'DesktopCatCompanion',
    path: process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath,
  })
}
function load(win: BrowserWindow, kind: string) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  if (devUrl) void win.loadURL(devUrl + '?view=' + kind)
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { query: { view: kind } })
}
function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore()
    settingsWindow.show()
    settingsWindow.focus()
    return
  }
  settingsWindow = new BrowserWindow({ width: 930, height: 720, minWidth: 620, minHeight: 460,
    title: 'Desktop Cat Settings', backgroundColor: '#f7f4ee', show: false, icon: assets('icon.ico'), webPreferences: preferences })
  settingsWindow.removeMenu()
  settingsWindow.once('ready-to-show', () => settingsWindow?.show())
  settingsWindow.once('closed', () => { settingsWindow = undefined })
  load(settingsWindow, 'settings')
}
function contextMenu() {
  const s = storage.data.settings
  Menu.buildFromTemplate([
    ...titles.map(([label, action]) => ({ label, enabled: (action !== 'play' || s.toys) && (action !== 'pin' || !s.pinned), click: () => companion.action(action) })),
    { type: 'separator' }, { label: 'Focus mode', type: 'checkbox', checked: s.focus, click: item => settings('focus', item.checked) },
    { label: 'Settings', click: openSettings }, { label: 'Hide cat', click: () => settings('visible', false) },
    { type: 'separator' }, { label: 'Exit', click: () => app.quit() },
  ]).popup({ window: overlay })
}
function refreshTray() {
  if (!tray || tray.isDestroyed() || !storage) return
  const s = storage.data.settings
  tray.setToolTip(s.name + ' · Desktop Cat')
  const entries: MenuItemConstructorOptions[] = [
    { label: s.visible ? 'Hide cat' : 'Show cat', click: () => settings('visible', !s.visible) },
    { label: 'Roaming', type: 'checkbox', checked: s.roaming, click: item => settings('roaming', item.checked) },
    { label: 'Reminders', type: 'checkbox', checked: s.reminders, click: item => settings('reminders', item.checked) },
    { label: 'Focus mode', type: 'checkbox', checked: s.focus, click: item => settings('focus', item.checked) },
    { type: 'separator' }, { label: 'Feed cat', click: () => companion.action('feed') },
    { label: 'Settings', click: openSettings },
    { label: 'Restart companion', click: () => createOverlay() },
    { type: 'separator' }, { label: 'Exit', click: () => app.quit() },
  ]
  tray.setContextMenu(Menu.buildFromTemplate(entries))
}
function isSender(event: IpcMainEvent | IpcMainInvokeEvent, role: 'settings' | 'overlay') {
  const expected = role === 'settings' ? settingsWindow : overlay
  return Boolean(expected && !expected.isDestroyed() && event.sender === expected.webContents && event.senderFrame === expected.webContents.mainFrame)
}

function registerIPC() {
  const on = (message: string, fn: (...args: unknown[]) => void) =>
    ipcMain.on(message, (event, ...args) => { if (isSender(event, 'overlay')) fn(...args) })
  const handle = (message: string, role: 'settings' | 'overlay', fn: (...args: unknown[]) => unknown) =>
    ipcMain.handle(message, (event, ...args) => {
      if (!isSender(event, role)) throw new Error('Unexpected local renderer')
      return fn(...args)
    })
  handle('dashboard', 'settings', dashboard)
  handle('cat-model', 'overlay', () => readFile(assets('cat.glb')))
  handle('setting', 'settings', (key, value) => {
    if (typeof key === 'string' && Object.hasOwn(defaults, key) && typeof value === typeof defaults[key as keyof Settings]) {
      settings(key as keyof Settings, value as boolean | number | string)
    }
  })
  handle('action', 'settings', value => {
    if (typeof value === 'string' && actionNames.has(value)) companion.action(value as Action)
  })
  handle('task', 'settings', (text, due) => {
    if (typeof text === 'string' && text.trim() && text.length <= 160 && typeof due === 'number' && Number.isFinite(due) && due >= Date.now() - 60_000 && due < Date.now() + 365 * 86400000 && storage.data.tasks.length < 100) companion.addTask(text.trim(), due)
  })
  handle('remove-task', 'settings', id => { if (typeof id === 'string') companion.removeTask(id) })
  handle('timer', 'settings', type => { if (type === 'focus' || type === 'break' || type === 'stop') companion.timerSession(type) })
  handle('reset', 'settings', type => {
    if (type === 'position') companion.resetPosition()
    if (type === 'settings') {
      companion.resetSettings()
      syncStartup()
    }
  })
  on('ready', () => companion.rendererReady())
  on('hit', yes => { if (typeof yes === 'boolean') companion.hit(yes) })
  on('menu', () => contextMenu())
  on('stroke', () => companion.action('pet'))
  on('drag', type => { if (type === 'start' || type === 'move' || type === 'end' || type === 'cancel') companion.drag(type) })
  on('respond', type => { if (type === 'ack' || type === 'dismiss' || type === 'snooze') companion.respond(type) })
}

function createOverlay() {
  if (companion) companion.destroy()
  if (overlay && !overlay.isDestroyed()) overlay.destroy()
  overlay = new BrowserWindow({
    width: 320, height: 284, frame: false, transparent: true, hasShadow: false, show: false,
    resizable: false, movable: true, focusable: false, skipTaskbar: true, fullscreenable: false,
    roundedCorners: false, alwaysOnTop: storage.data.settings.top,
    webPreferences: { ...preferences, backgroundThrottling: false },
  })
  overlay.setIgnoreMouseEvents(true, { forward: true })
  overlay.setAlwaysOnTop(storage.data.settings.top, 'floating')
  companion = new Companion(overlay, storage, publish)
  overlay.webContents.on('render-process-gone', (_event, details) => {
    if (quitting || details.reason === 'clean-exit') return
    console.error('Overlay renderer exited', details)
    setTimeout(() => { if (!quitting) createOverlay() }, 2000)
  })
  load(overlay, 'overlay')
}

if (instance) void app.whenReady().then(() => {
  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, callback) => {
    callback({ cancel: !devUrl || new URL(details.url).host !== new URL(devUrl).host })
  })
  storage = new Storage(join(app.getPath('userData'), 'preferences.json'))
  tray = new Tray(nativeImage.createFromPath(assets('tray.png')))
  tray.on('double-click', openSettings)
  registerIPC()
  createOverlay()
  awareness = new WindowsAwareness(assets('WindowProbe.exe'), (fullscreen, active) => companion.setSystemWindow(fullscreen, active), publish)
  refreshTray()
  powerMonitor.on('suspend', () => companion.suspend())
  powerMonitor.on('resume', () => companion.resume())
  powerMonitor.on('lock-screen', () => companion.suspend())
  powerMonitor.on('unlock-screen', () => companion.resume())
  const displayChanged = () => { companion.resetPosition(storage.data.position); publish() }
  screen.on('display-added', displayChanged)
  screen.on('display-removed', displayChanged)
  screen.on('display-metrics-changed', displayChanged)
  app.on('second-instance', openSettings)
  if (process.argv.includes('--settings')) openSettings()
})
app.on('window-all-closed', () => {})
app.on('before-quit', () => {
  quitting = true
  awareness?.destroy()
  companion?.destroy()
  storage?.flush()
})
