import * as THREE from 'three'

/** Food bowl, water bowl and yarn ball. They attach to the rig's Bowl and Toy nodes so they line up with the animation. */
export function createProps() {
  const owned: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(item: T) => { owned.push(item); return item }

  // A ceramic bowl turned on a lathe: rounded rim, sloped wall, foot ring.
  const profile = [
    [0, .004], [.034, .004], [.040, .002], [.044, 0], [.050, .002], [.055, .016], [.057, .025],
    [.054, .027], [.050, .022], [.044, .010], [.034, .007], [0, .007],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const bowlShape = keep(new THREE.LatheGeometry(profile, 40))

  function bowl(color: number) {
    const group = new THREE.Group()
    const shell = new THREE.Mesh(bowlShape, keep(new THREE.MeshStandardMaterial({ color, roughness: .35, metalness: .05 })))
    shell.castShadow = true
    group.add(shell)
    return group
  }

  // Food: a heap of kibble that disappears as the cat eats.
  const food = bowl(0xd9654a)
  const kibbleShape = keep(new THREE.DodecahedronGeometry(.0058, 0))
  const kibbleMaterial = keep(new THREE.MeshStandardMaterial({ color: 0x9a5a2c, roughness: .85 }))
  const kibble: THREE.Mesh[] = []
  const random = mulberry(7)
  for (let i = 0; i < 34; i++) {
    const piece = new THREE.Mesh(kibbleShape, kibbleMaterial)
    const radius = .040 * Math.sqrt(random())
    const angle = random() * Math.PI * 2
    const heap = 1 - radius / .042
    piece.position.set(Math.cos(angle) * radius, .010 + heap * .011 + random() * .004, Math.sin(angle) * radius)
    piece.rotation.set(random() * 3, random() * 3, random() * 3)
    piece.scale.setScalar(.8 + random() * .5)
    kibble.push(piece)
    food.add(piece)
  }
  // Eat the pieces nearest the front (+x, where the mouth is) first.
  kibble.sort((a, b) => b.position.x - a.position.x)

  // Water: a translucent surface whose level drops and ripples while lapping.
  const water = bowl(0x3f7fb3)
  const surface = new THREE.Mesh(keep(new THREE.CircleGeometry(.047, 40)), keep(new THREE.MeshStandardMaterial({
    color: 0x9fd3f0, roughness: .08, metalness: .1, transparent: true, opacity: .78,
  })))
  surface.rotation.x = -Math.PI / 2
  surface.position.y = .021
  const ripple = new THREE.Mesh(keep(new THREE.RingGeometry(.010, .013, 32)), keep(new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
  })))
  ripple.rotation.x = -Math.PI / 2
  ripple.position.y = .0215
  water.add(surface, ripple)

  // Yarn ball: a core plus wraps of thread at varied angles, with a loose tail.
  const toy = new THREE.Group()
  const yarn = keep(new THREE.MeshStandardMaterial({ color: 0xd94f6a, roughness: .9 }))
  const core = new THREE.Mesh(keep(new THREE.SphereGeometry(.022, 20, 14)), yarn)
  core.castShadow = true
  toy.add(core)
  const wrap = keep(new THREE.TorusGeometry(.0225, .0018, 6, 40))
  const threadMaterial = keep(new THREE.MeshStandardMaterial({ color: 0xf07c92, roughness: .9 }))
  for (let i = 0; i < 9; i++) {
    const ring = new THREE.Mesh(wrap, threadMaterial)
    ring.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI)
    toy.add(ring)
  }
  const strand = new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -.006, -.021), new THREE.Vector3(-.018, -.020, -.030),
    new THREE.Vector3(-.040, -.022, -.018), new THREE.Vector3(-.062, -.022, -.026),
  ]), 20, .0016, 5)), threadMaterial)
  toy.add(strand)

  for (const prop of [food, water, toy]) prop.visible = false

  let rolled = 0
  let lastToy = new THREE.Vector3()
  return {
    attach(model: THREE.Object3D) {
      const bowlNode = model.getObjectByName('Bowl')
      const toyNode = model.getObjectByName('Toy')
      if (!bowlNode || !toyNode) throw new Error('The packaged tabby is missing its Bowl and Toy nodes')
      bowlNode.add(food, water)
      toyNode.add(toy)
    },
    /** progress: 0..1 through the current clip. */
    update(pose: string, progress: number, time: number) {
      food.visible = pose === 'Eat'
      water.visible = pose === 'Drink'
      toy.visible = pose === 'Play'
      if (food.visible) {
        // Eating runs from ~15% to ~85% of the clip; leave a few pieces behind.
        const eaten = Math.floor(THREE.MathUtils.clamp((progress - .15) / .7, 0, 1) * (kibble.length - 6))
        kibble.forEach((piece, i) => { piece.visible = i >= eaten })
      } else kibble.forEach(piece => { piece.visible = true })
      if (water.visible) {
        const lapping = progress > .16 && progress < .82
        surface.position.y = .021 - .004 * THREE.MathUtils.clamp((progress - .16) / .66, 0, 1)
        ripple.position.y = surface.position.y + .0005
        const wave = (time * 4) % 1
        ripple.scale.setScalar(lapping ? 1 + wave * 2.6 : 1)
        ;(ripple.material as THREE.MeshBasicMaterial).opacity = lapping ? .5 * (1 - wave) : 0
      }
      if (toy.visible) {
        // Roll the ball by the distance it travelled since the last frame.
        toy.getWorldPosition(scratch)
        const moved = scratch.distanceTo(lastToy)
        if (moved < .2) rolled += moved / .022
        lastToy.copy(scratch)
        toy.rotation.z = -rolled
      }
    },
    dispose() { for (const item of owned) item.dispose() },
  }
}
const scratch = new THREE.Vector3()

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}
