import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { defaults, type Pose, type View } from '../shared/model'
import { createProps } from './props'
import { shadeMouth } from './mouth'

const loops = new Set<Pose>(['Idle', 'Walk', 'Run', 'Sit', 'Sleep'])
const initial: View = { pose: 'Idle', facing: 1, cursor: { x: -1, y: -1 }, settings: defaults, visible: false, battery: false, reacting: false }

function chirp(context: AudioContext) {
  if (context.state !== 'running') return
  const tone = context.createOscillator()
  const level = context.createGain()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(620, context.currentTime)
  tone.frequency.exponentialRampToValueAtTime(430, context.currentTime + 0.17)
  level.gain.setValueAtTime(0.045, context.currentTime)
  level.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.19)
  tone.connect(level).connect(context.destination)
  tone.start()
  tone.stop(context.currentTime + 0.2)
}

export function Overlay() {
  const host = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const view = useRef(initial)
  const [content, setContent] = useState({ notice: initial.notice, reacts: false, palette: 'cream' })
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    const parent = host.current!
    const api = window.desktop
    const unsubscribe = api.onView(update => {
      const last = view.current
      view.current = update
      if (last.visible && !update.visible) showHit(false)
      if (update.notice !== last.notice && update.notice?.id !== last.notice?.id || update.reacting !== last.reacting || update.settings.bubble !== last.settings.bubble) {
        setContent({ notice: update.notice, reacts: update.reacting, palette: update.settings.bubble })
      }
    })
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
    } catch (caught) {
      setError('3D rendering is unavailable.')
      console.error(caught)
      api.ready()
      return unsubscribe
    }
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.13
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    parent.append(renderer.domElement)
    const scene = new THREE.Scene()
    const pivot = new THREE.Group()
    scene.add(pivot)
    const camera = new THREE.OrthographicCamera(-.5,.5,.36,-.36,.05,7)
    camera.position.set(.22,.51,1.72)
    camera.lookAt(0,.27,0)
    const ambient = new THREE.HemisphereLight(0xf3f6ff,0xab9a84,1.3)
    const sun = new THREE.DirectionalLight(0xfff2de,2.05)
    const fill = new THREE.DirectionalLight(0xe4ebff,0.8)
    sun.position.set(.32,1.2,.6)
    fill.position.set(-.5,.4,-.44)
    sun.castShadow = true
    sun.shadow.mapSize.set(512,512)
    Object.assign(sun.shadow.camera, { left:-.55, right:.55, top:.55, bottom:-.55, near:.1, far:3 })
    sun.shadow.bias = -.001
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1.04,.72), new THREE.ShadowMaterial({ opacity: .16, depthWrite: false }))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -.009
    ground.receiveShadow = true
    scene.add(ambient, sun, fill, ground)
    const softShadow = new THREE.Mesh(new THREE.PlaneGeometry(.68,.29), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { strength: { value: .24 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float strength; void main() { vec2 p = 2.0 * vUv - 1.0; float d = dot(p,p); gl_FragColor = vec4(.06,.05,.04,strength * (1.0 - smoothstep(0.04,1.0,d))); }',
    }))
    softShadow.rotation.x = -Math.PI / 2
    softShadow.position.set(-.012,-.011,0)
    pivot.add(softShadow)
    const props = createProps()
    let model: THREE.Group | undefined
    let mixer: THREE.AnimationMixer | undefined
    let mouth: ReturnType<typeof shadeMouth> | undefined
    let head: THREE.Object3D | undefined
    let nextFrame = 0
    let lastRender = 0
    let active: THREE.AnimationAction | undefined
    let currentPose: Pose | undefined
    let pixelRatio = 0
    let frameCount = 0
    let measureStart = performance.now()
    let lastShadow = -500
    let sound: AudioContext | undefined
    let wasReacting = false
    let hit = false
    let drag = false
    let touchId = -1
    let lastHitAt = 0
    let lastStrokeAt = 0
    let lastPetAt = 0
    let strokeDistance = 0
    let lastPointer = initial.cursor
    const ray = new THREE.Raycaster()
    const point = new THREE.Vector2()
    const hits: THREE.Intersection[] = []
    const hitMeshes: THREE.Mesh[] = []
    const clips = new Map<string, THREE.AnimationClip>()
    const disposables = new Set<THREE.Material | THREE.BufferGeometry | THREE.Texture>()
    const rigFacing = (direction: number) => direction === 1 ? -.11 : Math.PI + .08

    function size() {
      const { clientWidth: width, clientHeight: height } = parent
      if (!width || !height) return
      const aspect = width / height
      camera.left = -.345 * aspect
      camera.right = .345 * aspect
      camera.bottom = -.345
      camera.top = .345
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
    }
    const observer = new ResizeObserver(size)
    observer.observe(parent)
    function showHit(value: boolean) {
      if (hit === value) return
      hit = value
      renderer.domElement.dataset.hit = String(value)
      parent.style.cursor = hit ? 'grab' : 'default'
      api.hit(hit)
    }
    function intersects(event: { x: number; y: number }) {
      const rect = parent.getBoundingClientRect()
      if (!model || event.x < rect.left || event.y < rect.top || event.x >= rect.right || event.y >= rect.bottom) return false
      point.set((event.x-rect.left)/rect.width*2-1, -(event.y-rect.top)/rect.height*2+1)
      ray.setFromCamera(point, camera)
      hits.length = 0
      ray.intersectObjects(hitMeshes, false, hits)
      return hits.length > 0
    }
    function bubbleHit(event: { x: number; y: number }) {
      const rect = bubble.current?.getBoundingClientRect()
      return Boolean(rect && event.x >= rect.left && event.x <= rect.right && event.y >= rect.top && event.y <= rect.bottom)
    }
    function render(now: number) {
      nextFrame = requestAnimationFrame(render)
      const state = view.current
      if (!state.visible && state.settings.pauseHidden) { lastRender = 0; return }
      const eco = state.settings.quality === 'eco' || (state.settings.batterySaver && state.battery)
      const atRest = state.pose === 'Idle' || state.pose === 'Sit' || state.pose === 'Sleep'
      const fps = Math.min(state.settings.fps, atRest ? (eco ? 15 : 17) : eco ? 20 : state.settings.quality === 'high' ? 60 : 40)
      if (lastRender && now - lastRender < 1000/fps - 2) return
      const elapsed = lastRender ? Math.min(.15, (now-lastRender)/1000) : 0
      lastRender = now
      const ratio = Math.min(devicePixelRatio, eco ? 1 : state.settings.quality === 'high' ? 2 : 1.5)
      if (ratio !== pixelRatio) { renderer.setPixelRatio(ratio); pixelRatio = ratio; size() }
      sun.intensity = 2.05 * state.settings.lighting
      ground.visible = state.settings.shadows && !eco && state.settings.quality === 'high'
      softShadow.visible = state.settings.shadows && !eco && !ground.visible
      renderer.shadowMap.enabled = ground.visible
      sun.castShadow = ground.visible
      if (ground.visible && now - lastShadow >= (atRest ? 180 : 65)) {
        renderer.shadowMap.needsUpdate = true
        lastShadow = now
      }
      const target = rigFacing(state.facing)
      const delta = Math.atan2(Math.sin(target-pivot.rotation.y), Math.cos(target-pivot.rotation.y))
      pivot.rotation.y += delta * Math.min(1, elapsed*5.5)
      if (mixer && currentPose !== state.pose) {
        renderer.domElement.dataset.pose = state.pose
        const clip = clips.get(state.pose)
        if (clip) {
          const action = mixer.clipAction(clip)
          action.reset().setEffectiveWeight(1)
          action.setLoop(loops.has(state.pose) ? THREE.LoopRepeat : THREE.LoopOnce, loops.has(state.pose) ? Infinity : 1)
          action.clampWhenFinished = true
          action.fadeIn(.19).play()
          if (active && active !== action) active.fadeOut(.19)
          active = action
        }
        currentPose = state.pose
      }
      if (active && (state.pose === 'Walk' || state.pose === 'Run')) active.timeScale = state.settings.speed
      mixer?.update(elapsed)
      mouth?.update()
      softShadow.material.uniforms.strength.value = state.pose === 'Jump' ? .12 : .24
      props.update(state.pose, active ? active.time / active.getClip().duration : 0, now / 1000)
      if (head && state.settings.tracking && ['Idle','Sit'].includes(state.pose)) {
        const localX = (state.cursor.x / parent.clientWidth - .5) * .42
        const turn = Number.isFinite(localX) ? THREE.MathUtils.clamp(localX, -.24, .24) * state.facing : 0
        head.rotateOnWorldAxis(new THREE.Vector3(0,1,0), turn)
      }
      renderer.render(scene, camera)
      if (model && !renderer.domElement.dataset.ready) renderer.domElement.dataset.ready = 'true'
      frameCount++
      if (now - measureStart >= 1000) {
        renderer.domElement.dataset.fps = String(Math.round(frameCount * 1000 / (now - measureStart)))
        measureStart = now
        frameCount = 0
      }
      const cursorMoved = state.cursor.x !== lastPointer.x || state.cursor.y !== lastPointer.y
      if (!drag && now - lastHitAt >= (cursorMoved ? 45 : atRest ? 320 : 145)) {
        lastHitAt = now
        const onCat = state.visible && intersects(state.cursor)
        showHit(onCat || (state.visible && bubbleHit(state.cursor)))
        const motion = Math.hypot(state.cursor.x-lastPointer.x, state.cursor.y-lastPointer.y)
        if (!onCat || now - lastStrokeAt > 580) strokeDistance = 0
        if (onCat && motion >= 2 && motion <= 45 && state.settings.mousePetting && ['Idle','Sit'].includes(state.pose)) {
          lastStrokeAt = now
          strokeDistance += motion
          if (strokeDistance >= 115 && now - lastPetAt > 8000) {
            api.stroke()
            lastPetAt = now
            strokeDistance = 0
          }
        }
        lastPointer = state.cursor
      }
      if (state.reacting && !wasReacting && state.settings.sounds && sound) chirp(sound)
      wasReacting = state.reacting
    }
    void api.model().then(async bytes => {
      const data = new Uint8Array(bytes).buffer
      const loaded = await new GLTFLoader().parseAsync(data, '')
      let textured = false
      loaded.scene.traverse(part => {
        if (!(part instanceof THREE.Mesh)) return
        disposables.add(part.geometry)
        for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
          disposables.add(material)
          if (material instanceof THREE.MeshStandardMaterial && material.map) {
            disposables.add(material.map)
            if (material.name === 'Fur1') textured = true
          }
        }
        if (part instanceof THREE.SkinnedMesh) part.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,.2,0), .86)
        const cornea = !Array.isArray(part.material) && part.material.name === 'Cornea1'
        part.castShadow = !cornea
        if (!cornea) hitMeshes.push(part)
      })
      if (!live) { for (const item of disposables) item.dispose(); return }
      model = loaded.scene
      model.position.x = .08          // centres the widest poses (run, jump, play), tail included
      pivot.add(model)
      props.attach(model)
      mouth = shadeMouth(model)
      mixer = new THREE.AnimationMixer(model)
      head = model.getObjectByName('Head')
      for (const clip of loaded.animations) clips.set(clip.name, clip)
      if (!textured) throw new Error('The original fur texture did not load')
      if (!clips.has('Walk')) throw new Error('The packaged tabby has no Walk clip')
      api.ready()
    }).catch(caught => {
      if (!live) return
      setError('The cat model could not be loaded. Restart it from the tray.')
      console.error(caught)
      api.ready()
    })
    nextFrame = requestAnimationFrame(render)

    function openMenu(event: MouseEvent) {
      if (!intersects(eventPoint(event))) return
      event.preventDefault()
      api.menu()
    }
    const eventPoint = (event: MouseEvent) => ({ x: event.clientX, y: event.clientY })
    function down(event: PointerEvent) {
      if (event.button !== 0 || bubbleHit(eventPoint(event)) || !intersects(eventPoint(event))) return
      if (view.current.settings.sounds) {
        sound ??= new AudioContext()
        void sound.resume().catch(() => {})
      }
      drag = true
      touchId = event.pointerId
      parent.setPointerCapture(event.pointerId)
      parent.style.cursor = 'grabbing'
      api.drag('start', eventPoint(event))
      event.preventDefault()
    }
    function move(event: PointerEvent) { if (drag && event.pointerId === touchId) api.drag('move', eventPoint(event)) }
    function up(event: PointerEvent) {
      if (!drag || event.pointerId !== touchId) return
      drag = false
      api.drag(event.type === 'pointerup' ? 'end' : 'cancel', eventPoint(event))
      if (parent.hasPointerCapture(touchId)) parent.releasePointerCapture(touchId)
      parent.style.cursor = hit ? 'grab' : 'default'
    }
    window.addEventListener('contextmenu', openMenu)
    parent.addEventListener('pointerdown', down)
    parent.addEventListener('pointermove', move)
    parent.addEventListener('pointerup', up)
    parent.addEventListener('lostpointercapture', up)
    return () => {
      live = false
      unsubscribe()
      observer.disconnect()
      cancelAnimationFrame(nextFrame)
      window.removeEventListener('contextmenu', openMenu)
      parent.removeEventListener('pointerdown', down)
      parent.removeEventListener('pointermove', move)
      parent.removeEventListener('pointerup', up)
      parent.removeEventListener('lostpointercapture', up)
      mixer?.stopAllAction()
      if (model) mixer?.uncacheRoot(model)
      for (const item of disposables) item.dispose()
      ground.geometry.dispose()
      ground.material.dispose()
      softShadow.geometry.dispose()
      softShadow.material.dispose()
      props.dispose()
      sun.shadow.dispose()
      if (sound) void sound.close()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])
  return <div className="overlay">
    <div className="cat-stage" ref={host} aria-label="Three-dimensional tabby cat" />
    {content.reacts && <div className="reaction" aria-hidden="true">♥</div>}
    {content.notice && <div ref={bubble} className={'notice ' + content.palette}>
      <span>{content.notice.text}</span>
      <div><button onClick={() => window.desktop.respond('ack')}>Got it</button>
        <button onClick={() => window.desktop.respond('snooze')}>Snooze</button>
        <button aria-label="Dismiss" onClick={() => window.desktop.respond('dismiss')}>×</button></div>
    </div>}
    {error && <div role="alert" className="notice">{error}</div>}
  </div>
}
