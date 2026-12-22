import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createProps } from '../src/renderer/props'
import { shadeMouth } from '../src/renderer/mouth'

const host = document.getElementById('cat')!
const loading = document.getElementById('loading')!
const progressLabel = document.getElementById('progress')!
declare const __APP_VERSION__: string
for (const el of document.querySelectorAll('[data-version]')) el.textContent = __APP_VERSION__
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-act]')]

const loops = new Set(['Idle', 'Walk', 'Sit', 'Sleep'])
const holds: Record<string, number> = { Sit: 6, Sleep: 7, Walk: 3.2 }
const after: Record<string, string> = { SitDown: 'Sit', Sit: 'Stand', Lie: 'Sleep', Sleep: 'Wake', Jump: 'Land', PetSit: 'Sit', PetLie: 'Sleep' }
const seated = new Set(['SitDown', 'Sit', 'PetSit']), asleep = new Set(['Lie', 'Sleep', 'PetLie'])
const whims = ['Tail', 'Tilt', 'SitDown', 'Groom', 'Yawn', 'Stretch', 'Walk', 'Happy', 'Walk']
// The view follows the walking cat, so it only drifts slowly across the stage while it strides.
const WALK_SPEED = .1

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.1
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
host.prepend(renderer.domElement)

const scene = new THREE.Scene()
const camera = new THREE.OrthographicCamera(-.48, .48, .36, -.36, .05, 8)
camera.position.set(.18, .55, 1.8)
camera.lookAt(0, .2, 0)
scene.add(new THREE.HemisphereLight(0xfff6ea, 0xb8a58c, 1.35))
const sun = new THREE.DirectionalLight(0xfff0dc, 2.1)
sun.position.set(.4, 1.3, .7)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
Object.assign(sun.shadow.camera, { left: -.7, right: .7, top: .7, bottom: -.7, near: .1, far: 4 })
sun.shadow.bias = -.0008
sun.shadow.radius = 4
const fill = new THREE.DirectionalLight(0xe6edff, .7)
fill.position.set(-.6, .4, -.5)
scene.add(sun, fill)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShadowMaterial({ opacity: .16 }))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
scene.add(floor)

const pivot = new THREE.Group()
scene.add(pivot)
const props = createProps()
let mixer: THREE.AnimationMixer | undefined
let mouth: ReturnType<typeof shadeMouth> | undefined
let active: THREE.AnimationAction | undefined
let pose = 'Idle'
let poseTime = 0
let queued: string | undefined
let idleFor = 0
let facing = 1
const clips = new Map<string, THREE.AnimationClip>()
const hitMeshes: THREE.Object3D[] = []

function size() {
  const { clientWidth: w, clientHeight: h } = host
  renderer.setSize(w, h, false)
  const aspect = w / h
  // Always wide enough for the whole cat, tail included, wherever it stands on its little stage.
  const half = Math.max(.36, .60 / aspect)
  camera.left = -half * aspect; camera.right = half * aspect
  camera.bottom = -.24 - .22 * half; camera.top = camera.bottom + 2 * half
  camera.updateProjectionMatrix()
}
new ResizeObserver(size).observe(host)
size()

function play(name: string) {
  const clip = clips.get(name)
  if (!mixer || !clip) return
  const action = mixer.clipAction(clip)
  action.reset()
  action.setLoop(loops.has(name) ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
  action.clampWhenFinished = true
  action.fadeIn(.25).play()
  if (active && active !== action) active.fadeOut(.25)
  active = action
  pose = name
  poseTime = 0
  idleFor = 0
  for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.act === name || (b.dataset.act === 'SitDown' && name === 'Sit') || (b.dataset.act === 'Pet' && name.startsWith('Pet')) || (b.dataset.act === 'Lie' && name === 'Sleep')))
}

/** Ask for an action, getting up first if the cat is sitting or asleep. */
function request(name: string) {
  if (name === pose) return
  if (name === 'Pet' && seated.has(pose)) { play('PetSit'); return }   // stroked where it sits or sleeps
  if (name === 'Pet' && asleep.has(pose)) { play('PetLie'); return }
  if (seated.has(pose) && !seated.has(name)) { queued = name; play('Stand'); return }
  if (asleep.has(pose) && !asleep.has(name)) { queued = name; play('Wake'); return }
  if (name === 'Walk') {
    const x = pivot.position.x
    if ((facing > 0 && x > .08) || (facing < 0 && x < -.08)) { facing = -facing; queued = 'Walk'; play('Turn'); return }
  }
  play(name)
}

function advance(dt: number) {
  if (!active) return
  poseTime += dt
  const length = active.getClip().duration
  const done = loops.has(pose) ? poseTime >= (holds[pose] ?? Infinity) : poseTime >= length
  if (pose === 'Walk') {
    pivot.position.x = THREE.MathUtils.clamp(pivot.position.x + facing * WALK_SPEED * dt, -.16, .16)
    if (Math.abs(pivot.position.x) >= .16) { play('Idle'); return }
  }
  if (done) {
    const next = queued ?? after[pose] ?? 'Idle'
    queued = undefined
    play(next)
  }
  if (pose === 'Idle') {
    idleFor += dt
    if (idleFor > 8) request(whims[Math.floor(Math.random() * whims.length)])
  }
}

const clock = new THREE.Clock()
function frame() {
  requestAnimationFrame(frame)
  const dt = Math.min(clock.getDelta(), .1)
  if ((window as unknown as { catFreeze?: boolean }).catFreeze) return
  const target = facing > 0 ? -.12 : Math.PI + .12
  pivot.rotation.y += Math.atan2(Math.sin(target - pivot.rotation.y), Math.cos(target - pivot.rotation.y)) * Math.min(1, dt * 5)
  advance(dt)
  mixer?.update(dt)
  mouth?.update()
  if (active) props.update(pose, active.time / active.getClip().duration, performance.now() / 1000)
  renderer.render(scene, camera)
}

const ray = new THREE.Raycaster()
renderer.domElement.addEventListener('click', event => {
  const rect = renderer.domElement.getBoundingClientRect()
  ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), camera)
  if (ray.intersectObjects(hitMeshes, false).length) request('Pet')
})
for (const button of buttons) button.addEventListener('click', () => request(button.dataset.act!))
buttons.forEach(b => (b.disabled = true))

new GLTFLoader().load('./cat.glb', gltf => {
  const model = gltf.scene
  model.traverse(part => {
    if (part instanceof THREE.Mesh) {
      const cornea = !Array.isArray(part.material) && part.material.name === 'Cornea1'
      part.castShadow = !cornea
      if (!cornea) hitMeshes.push(part)
      part.frustumCulled = false
    }
  })
  model.position.x = .08
  pivot.add(model)
  props.attach(model)
  mouth = shadeMouth(model)
  mixer = new THREE.AnimationMixer(model)
  for (const clip of gltf.animations) clips.set(clip.name, clip)
  loading.remove()
  buttons.forEach(b => (b.disabled = false))
  play('Idle')
}, event => {
  if (event.total) progressLabel.textContent = `Waking the cat… ${Math.round(event.loaded / event.total * 100)}%`
}, error => {
  progressLabel.textContent = 'The cat could not be loaded. Try refreshing.'
  console.error(error)
})
frame()

// ---- Inspection mode (?debug): pose any clip at any time from any angle, for reviewing animation.
if (new URLSearchParams(location.search).has('debug')) {
  document.body.classList.add('debug')
  const w = window as unknown as Record<string, unknown>
  let freeze = false
  w.cat = {
    ready: () => clips.size > 0,
    clips: () => [...clips.keys()],
    /** Show clip `name` frozen at `t` seconds. */
    pose(name: string, t: number) {
      if (!mixer) return
      freeze = true
      mixer.stopAllAction()
      const action = mixer.clipAction(clips.get(name)!)
      action.reset().play()
      action.setEffectiveWeight(1)
      action.time = t
      active = action
      pose = name
      mixer.update(0)
      mouth?.update()
      props.update(name, t / action.getClip().duration, t)
      renderer.render(scene, camera)
      return 'ok'
    },
    /** Orbit the camera: azimuth 0 = the app's side view, degrees. */
    view(azimuth = 0, elevation = 15, zoom = 1, y = .2, x = 0, z = 0) {
      const r = 1.8, a = THREE.MathUtils.degToRad(azimuth), e = THREE.MathUtils.degToRad(elevation)
      camera.position.set(x + r * Math.sin(a) * Math.cos(e), y + r * Math.sin(e), z + r * Math.cos(a) * Math.cos(e))
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      camera.lookAt(x, y, z)
      pivot.rotation.y = 0
      facing = 1
      renderer.render(scene, camera)
    },
    frozen: () => freeze,
    /** What lies under normalised device coordinates (x, y): part, face corners in bind space, and lip tags. */
    pick(x: number, y: number) {
      ray.setFromCamera(new THREE.Vector2(x, y), camera)
      return ray.intersectObjects(pivot.children, true).slice(0, 4).map(hit => {
        const geometry = (hit.object as THREE.Mesh).geometry
        const position = geometry.getAttribute('position'), line = geometry.getAttribute('lipLine'), inner = geometry.getAttribute('innerMouth')
        const corners = hit.face ? [hit.face.a, hit.face.b, hit.face.c] : []
        return {
          part: hit.object.name, distance: +hit.distance.toFixed(4), front: hit.face ? hit.face.normal.z : null,
          corners: corners.map(i => [i, +position.getX(i).toFixed(4), +position.getY(i).toFixed(4), +position.getZ(i).toFixed(4), line ? +line.getX(i).toFixed(2) : null, inner ? inner.getX(i) : null]),
        }
      })
    },
    /** Hide (or show again) every object whose name starts with one of `prefixes`, to find which part is which. */
    hide(prefixes: string[], hidden = true) {
      pivot.traverse(o => { if (prefixes.some(p => o.name.startsWith(p))) o.visible = !hidden })
      return prefixes
    },
    /** Paint every material one flat colour (back faces white-ish blue) to find which part a blemish belongs to. */
    flat(mode: 'colour' | 'map' | 'off') {
      const legend: Record<string, string> = {}
      const colours = [0x303030, 0xffff00, 0x00ff00, 0xff8000, 0xff0000, 0xff00ff, 0x00ffff, 0x8000ff, 0x0000ff, 0x808000]
      pivot.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return
        const kept = (o.userData.kept ??= o.material) as THREE.MeshStandardMaterial
        if (mode === 'off') { o.material = kept; return }
        const i = Object.keys(legend).indexOf(kept.name), at = i < 0 ? Object.keys(legend).length : i
        legend[kept.name] = '#' + colours[at % 10].toString(16).padStart(6, '0')
        o.material = new THREE.MeshBasicMaterial(mode === 'map' ? { map: kept.map, side: kept.side } : { color: colours[at % 10], side: kept.side })
      })
      return legend
    },
    names: () => { const n: string[] = []; pivot.traverse(o => { if (o instanceof THREE.Mesh) n.push(`${o.name}|${o.parent?.name}`) }); return n },
    /** Render a labelled grid: specs are [clip, t, azimuth, elevation, zoom, x, y, z]. */
    sheet(specs: [string, number, number?, number?, number?, number?, number?, number?, string?][], cols = 4, cw = 300, ch = 230) {
      const rows = Math.ceil(specs.length / cols)
      const canvas = document.createElement('canvas')
      canvas.width = cols * cw; canvas.height = rows * ch
      const g = canvas.getContext('2d')!
      g.fillStyle = '#efe6d6'; g.fillRect(0, 0, canvas.width, canvas.height)
      const keep = { w: host.clientWidth, h: host.clientHeight }
      renderer.setPixelRatio(1)
      renderer.setSize(cw, ch, false)
      const aspect = cw / ch
      specs.forEach(([clip, t, az = 0, el = 12, zoom = 1, x = 0, y = .2, z = 0, focus], i) => {
        camera.left = -.36 * aspect; camera.right = .36 * aspect; camera.top = .36; camera.bottom = -.36
        ;(w.cat as { pose(n: string, t: number): void; view(...a: number[]): void }).pose(clip, t)
        if (focus) {
          // x, y, z are then offsets from that bone's posed position (e.g. 'Tongue' keeps the mouth centred).
          const bone = pivot.getObjectByName(focus)
          if (bone) {
            pivot.updateMatrixWorld(true)
            const at = bone.getWorldPosition(new THREE.Vector3())
            x += at.x; y += at.y; z += at.z
          }
        }
        ;(w.cat as { view(...a: number[]): void }).view(az, el, zoom, y, x, z)
        renderer.render(scene, camera)
        g.drawImage(renderer.domElement, (i % cols) * cw, Math.floor(i / cols) * ch)
        g.fillStyle = '#222'; g.font = '13px sans-serif'
        g.fillText(`${clip} ${t.toFixed(2)}s az${az}`, (i % cols) * cw + 6, Math.floor(i / cols) * ch + 16)
      })
      renderer.setSize(keep.w, keep.h, false)
      let img = document.getElementById('sheet') as HTMLImageElement | null
      if (!img) {
        img = document.createElement('img'); img.id = 'sheet'
        img.style.cssText = 'position:fixed;inset:0;z-index:50;width:100vw;height:100vh;object-fit:contain;background:#efe6d6'
        document.body.append(img)
      }
      img.src = canvas.toDataURL('image/png')
      return `${cols}x${rows}`
    },
  }
  Object.defineProperty(w, 'catFreeze', { get: () => freeze })
}
