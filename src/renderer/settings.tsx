import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { enums, ranges, type Dashboard, type Settings } from '../shared/model'
import brand from '../../build/tray.png'

const sections = ['General', 'Appearance', 'Behavior', 'Assistant', 'Performance', 'About'] as const
type Section = typeof sections[number]
const clocks = [
  ['Breakfast', 'breakfast', 'breakfastAt'], ['Lunch', 'lunch', 'lunchAt'],
  ['Dinner', 'dinner', 'dinnerAt'], ['Bedtime', 'bedtime', 'bedtimeAt'],
] as const
const intervals = [
  ['Hydration', 'water', 'waterMinutes'], ['Work breaks', 'break', 'breakInterval'],
  ['Eye care', 'eyes', 'eyesMinutes'], ['Stretching', 'stretch', 'stretchMinutes'],
] as const
const capitalize = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s
const formatTime = (time: number) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(time)

function Row({ label, detail, children }: { label: string; detail?: string; children: ReactNode }) {
  return <label className="setting-row"><span><span className="setting-label">{label}</span>{detail && <small>{detail}</small>}</span><span className="control">{children}</span></label>
}
function Group({ children, title }: { children: ReactNode; title: string }) {
  return <section className="settings-group"><h2>{title}</h2>{children}</section>
}
function Meter({ label, value }: { label: string; value: number }) {
  return <div className="meter"><div>{label}<span>{Math.round(value)}%</span></div><progress max={100} value={value} aria-label={label} /></div>
}

export function SettingsScreen() {
  const [data, setData] = useState<Dashboard>()
  const [section, setSection] = useState<Section>('General')
  const [failure, setFailure] = useState('')
  const [taskText, setTaskText] = useState('')
  const [taskTime, setTaskTime] = useState('')
  const [now, setNow] = useState(Date.now())
  const [resetting, setResetting] = useState(false)
  const api = window.desktop
  useEffect(() => {
    const stop = api.onDashboard(setData)
    void api.dashboard().then(setData).catch(caught => setFailure(String(caught)))
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => { stop(); clearInterval(timer) }
  }, [api])
  if (!data) return <main className="loading">{failure || 'Loading Desktop Cat…'}</main>
  const s = data.settings
  const save = (key: keyof Settings, value: string | number | boolean) => {
    setData(state => state && ({ ...state, settings: { ...state.settings, [key]: value } }))
    void api.setting(key, value).catch(caught => setFailure(String(caught)))
  }
  const toggle = (key: keyof Settings, label: string, detail?: string) => <Row key={key} label={label} detail={detail}><input className="switch" type="checkbox" role="switch" checked={Boolean(s[key])} onChange={e => save(key, e.target.checked)} /></Row>
  const select = (key: keyof Settings, label: string, detail?: string) => <Row key={key} label={label} detail={detail}><select value={String(s[key])} onChange={e => save(key, e.target.value)}>{enums[key]?.map(value => <option key={value}>{value}</option>)}</select></Row>
  const slider = (key: keyof Settings, label: string, unit = '', step = 1) => {
    const [min, max] = ranges[key]!
    return <Row key={key} label={label}><input type="range" min={min} max={max} step={step} value={Number(s[key])} onChange={e => save(key, e.target.valueAsNumber)} /><output>{Number(s[key]).toLocaleString()}{unit}</output></Row>
  }
  const number = (key: keyof Settings, label: string) => {
    const [min, max] = ranges[key]!
    return <Row key={key} label={label}><input type="number" min={min} max={max} key={String(s[key])} defaultValue={Number(s[key])} onBlur={e => { if (e.target.validity.valid && Number.isFinite(e.target.valueAsNumber)) save(key, e.target.valueAsNumber); else e.target.value = String(s[key]) }} /><span className="unit">min</span></Row>
  }
  const time = (key: keyof Settings, label: string) => <Row key={key} label={label}><input type="time" value={String(s[key])} onChange={e => { if (e.target.value) save(key, e.target.value) }} /></Row>
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const millis = new Date(taskTime).getTime()
    if (millis <= now || !taskText.trim() || !Number.isFinite(millis)) {
      setFailure('Enter a reminder and a future date.')
      return
    }
    void api.task(taskText, millis).then(() => { setTaskText(''); setTaskTime(''); setFailure('') }).catch(caught => setFailure(String(caught)))
  }
  const countdown = data.session ? Math.max(0, Math.ceil((data.session.ends-now)/1000)) : 0
  const description: Record<Section, string> = {
    General: 'Make the desktop companion yours.',
    Appearance: 'Adjust how your cat looks and sounds on the desktop.',
    Behavior: 'Choose how often your cat explores or settles down.',
    Assistant: 'Build a rhythm for work, rest, and everyday care.',
    Performance: 'Choose a frame rate and rendering quality for this PC.',
    About: 'Version, asset credits, and data storage.',
  }
  return <div className="dashboard">
    <aside className="sidebar">
      <div className="brand"><img src={brand} width="34" height="34" alt="" /><span>Desktop Cat</span></div>
      <nav aria-label="Settings pages">{sections.map((item, index) => <button key={item} onClick={() => setSection(item)} aria-current={section === item ? 'page' : undefined}><span aria-hidden="true">{['⌂','◐','⌁','◷','≋','ⓘ'][index]}</span>{item}</button>)}</nav>
      <div className="sidebar-footer"><i /> {s.visible ? 'Visible on desktop' : 'Hidden from desktop'}</div>
    </aside>
    <main className="settings-main">
      <header className="page-head"><h1>{section}</h1><p>{description[section]}</p></header>
      {failure && <p role="alert" className="form-error">{failure}</p>}
      {section === 'General' && <>
        <Group title="Companion">
          <Row label="Cat name"><input type="text" maxLength={40} key={s.name} defaultValue={s.name} onBlur={e => { if (e.target.value.trim()) save('name', e.target.value.trim()); else e.target.value = s.name }} /></Row>
          {toggle('visible', 'Show cat')}{toggle('top', 'Always on top')}{toggle('startup', 'Launch at sign-in')}
          <Row label="Default monitor"><select value={s.monitor} onChange={e => save('monitor', e.target.value)}><option value="auto">Primary display</option>{data.displays.map(display => <option key={display.id} value={display.id}>{display.name}</option>)}</select></Row>
          <div className="setting-row"><span className="setting-label">Desktop position</span><button onClick={() => void api.reset('position')}>Reset position</button></div>
        </Group>
        <Group title={s.name + ' today'}>
          <div className="pet-head"><strong>{data.pet.mood}</strong><span>{data.stats.interactions} interactions · {data.stats.focus} focus sessions</span></div>
          <div className="meters">{(['happiness','energy','hunger','thirst','affection'] as const).map(key => <Meter key={key} label={capitalize(key)} value={data.pet[key]} />)}</div>
          <div className="actions"><button onClick={() => void api.action('pet')}>Pet</button><button onClick={() => void api.action('feed')}>Feed</button><button onClick={() => void api.action('water')}>Give water</button><button disabled={!s.toys} onClick={() => void api.action('play')}>Play</button><button onClick={() => void api.action('wave')}>Wave</button><button onClick={() => void api.action('sit')}>Sit</button><button onClick={() => void api.action('sleep')}>Sleep</button></div>
        </Group>
      </>}
      {section === 'Appearance' && <Group title="On-screen appearance">
        {slider('size', 'Character size', ' px')}{slider('lighting', 'Light intensity', '×', .05)}{toggle('shadows', 'Ground shadows')}
        {select('bubble', 'Speech bubble')}{toggle('sounds', 'Reaction sounds', 'Available after you click the cat.')}
      </Group>}
      {section === 'Behavior' && <>
        <Group title="Personality">
          {select('personality', 'Personality')}
          {toggle('autonomous', 'Autonomous activities')}{toggle('roaming', 'Roam on the desktop')}{toggle('pinned', 'Stay at the current location')}
          {slider('speed', 'Movement speed', '×', .05)}{slider('frequency', 'Activity frequency', '×', .05)}{select('rest', 'Preferred resting position')}
          {toggle('sleep', 'Sleep during inactivity')}{toggle('tracking', 'Look toward the cursor')}
          {toggle('mousePetting', 'Pet with mouse strokes')}
        </Group>
        <Group title="Activities and desktop">
          {toggle('cute', 'Occasional playful reactions')}{toggle('toys', 'Virtual play')}{toggle('celebrations', 'Focus celebrations')}
          {toggle('fullscreen', 'Hide during fullscreen applications', data.systemAwareness ? undefined : 'Windows fullscreen detection is unavailable.')}
          {toggle('activeWindow', 'Avoid the active window when space permits')}
        </Group>
      </>}
      {section === 'Assistant' && <>
        <Group title="Focus timer">
          <div className="timer"><div><strong>{data.session ? Math.floor(countdown/60) + ':' + String(countdown%60).padStart(2,'0') : 'Ready to focus'}</strong><small>{data.session ? capitalize(data.session.type) + ' session' : 'Start a focus session or a short break.'}</small></div>
          <div className="actions">{data.session ? <button onClick={() => void api.timer('stop')}>Stop timer</button> : <><button className="primary" onClick={() => void api.timer('focus')}>Start focus</button><button onClick={() => void api.timer('break')}>Start break</button></>}</div></div>
          {number('focusMinutes', 'Focus duration')}{number('breakMinutes', 'Break duration')}
        </Group>
        <Group title="Reminder preferences">
          {toggle('reminders', 'Enable reminders')}{toggle('focus', 'Focus mode')}{toggle('dnd', 'Do not disturb')}{toggle('greeting', 'Daily greeting')}
          {toggle('quiet', 'Quiet hours')}{s.quiet && <>{time('quietStart', 'Quiet hours start')}{time('quietEnd', 'Quiet hours end')}</>}{number('snooze', 'Snooze for')}
        </Group>
        <Group title="Wellness">
          {intervals.map(([label, key, frequency]) => <div key={key}>{toggle(key,label)}{s[key] && number(frequency, 'Repeat every')}</div>)}
          {clocks.map(([label, key, at]) => <div key={key}>{toggle(key,label)}{s[key] && time(at, label + ' time')}</div>)}
        </Group>
        <Group title="Personal reminders">
          <form className="task-form" onSubmit={submit}><input aria-label="Reminder message" placeholder="Reminder message" maxLength={160} required value={taskText} onChange={e => setTaskText(e.target.value)} />
            <input aria-label="Reminder date and time" type="datetime-local" required value={taskTime} onChange={e => setTaskTime(e.target.value)} /><button className="primary" type="submit">Add</button></form>
          {data.tasks.length ? data.tasks.map(task => <div className="setting-row" key={task.id}><span><strong>{task.text}</strong><small>{formatTime(task.due)}{data.delivered[task.id] ? ' · Delivered or expired' : ''}</small></span><button onClick={() => void api.removeTask(task.id)} aria-label={'Remove ' + task.text}>Remove</button></div>) : <p className="muted">No personal reminders.</p>}
        </Group>
      </>}
      {section === 'Performance' && <Group title="Rendering">
        {select('quality', 'Animation quality', 'Eco lowers the frame rate and disables shadows.')}
        {slider('fps', 'Frame rate limit', ' FPS')}{toggle('batterySaver', 'Use eco mode on battery')}{toggle('pauseHidden', 'Pause rendering when hidden')}
      </Group>}
      {section === 'About' && <>
        <Group title="Desktop Cat">
          <div className="setting-row"><span>Version</span><strong>{data.version}</strong></div>
          <p>The companion runs on your device. Preferences, tasks, and pet state are stored locally. Desktop awareness uses idle duration and foreground window bounds.</p>
        </Group>
        <Group title="Model and licensing">
          <p>Grey tabby supplied in 34-cat3d.rar. It uses its original mesh and texture atlas with a newly fitted quadruped rig.</p>
          <p>Author and redistribution permission are unverified. Keep bundled builds for local use pending license confirmation.</p>
        </Group>
        <Group title="Preferences">
          <div className="actions">{resetting ? <><button onClick={() => setResetting(false)}>Cancel</button><button className="danger" onClick={() => { void api.reset('settings'); setResetting(false) }}>Confirm reset</button></> : <button onClick={() => setResetting(true)}>Reset preferences</button>}</div>
        </Group>
      </>}
    </main>
  </div>
}
