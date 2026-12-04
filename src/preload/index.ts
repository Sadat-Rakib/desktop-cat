import { contextBridge, ipcRenderer } from 'electron'
import type { Dashboard, DesktopAPI, View } from '../shared/model'

function subscribe<T>(topic: string, callback: (data: T) => void) {
  const handler = (_event: Electron.IpcRendererEvent, data: T) => callback(data)
  ipcRenderer.on(topic, handler)
  return () => { ipcRenderer.removeListener(topic, handler) }
}
const api: DesktopAPI = {
  dashboard: () => ipcRenderer.invoke('dashboard'),
  setting: (key, value) => ipcRenderer.invoke('setting', key, value),
  action: (action) => ipcRenderer.invoke('action', action),
  task: (text, due) => ipcRenderer.invoke('task', text, due),
  removeTask: (id) => ipcRenderer.invoke('remove-task', id),
  timer: (type) => ipcRenderer.invoke('timer', type),
  reset: (type) => ipcRenderer.invoke('reset', type),
  onDashboard: callback => subscribe<Dashboard>('dashboard', callback),
  onView: callback => subscribe<View>('view', callback),
  model: () => ipcRenderer.invoke('cat-model'),
  hit: yes => ipcRenderer.send('hit', yes),
  stroke: () => ipcRenderer.send('stroke'),
  drag: (type, point) => ipcRenderer.send('drag', type, point),
  menu: () => ipcRenderer.send('menu'),
  respond: type => ipcRenderer.send('respond', type),
  ready: () => ipcRenderer.send('ready'),
}
contextBridge.exposeInMainWorld('desktop', api)
