import { createRoot } from 'react-dom/client'
import { Overlay } from './overlay'
import { SettingsScreen } from './settings'
import './style.css'

const overlay = new URLSearchParams(location.search).get('view') === 'overlay'
document.documentElement.dataset.view = overlay ? 'overlay' : 'settings'
createRoot(document.getElementById('root')!).render(overlay ? <Overlay /> : <SettingsScreen />)
