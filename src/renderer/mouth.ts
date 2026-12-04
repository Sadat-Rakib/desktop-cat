import * as THREE from 'three'

// Mouth shading for the body mesh, which is a single shell:
// - Inside the mouth, back faces of the fur are shaded like the mouth lining.
// - Skin at the mouth corners that stretches when the jaw opens (tagged per vertex in Blender as
//   _LIPCORNER) turns a cat's near-black lip colour, but only as the jaw opens, so a closed mouth
//   shows plain fur with no specks.
// Positions are the mesh's bind pose in glTF space (Y up, Z = Blender -Y).
const MOUTH_MIN = 'vec3(0.155, 0.283, 0.095)'
const MOUTH_MAX = 'vec3(0.222, 0.338, 0.168)'

export function shadeMouth(root: THREE.Object3D) {
  const jawOpen = { value: 0 }
  let jaw: THREE.Bone | undefined
  root.traverse(part => { if (part instanceof THREE.Bone && part.name === 'Jaw') jaw = part })
  const jawRest = jaw?.quaternion.clone()
  const done = new Set<THREE.Material>()
  root.traverse(part => {
    if (!(part instanceof THREE.SkinnedMesh) || !(part.name.startsWith('G-chest001') || part.parent?.name === 'G-chest001')) return
    const tagged = part.geometry.getAttribute('_lipcorner')
    part.geometry.setAttribute('lipCorner', tagged ?? new THREE.Float32BufferAttribute(new Float32Array(part.geometry.getAttribute('position').count), 1))
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      if (done.has(material) || !(material instanceof THREE.MeshStandardMaterial)) continue
      done.add(material)
      material.onBeforeCompile = shader => {
        shader.uniforms.jawOpen = jawOpen
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float lipCorner;\nvarying float vLipCorner;\nvarying vec3 vBindPosition;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindPosition = position;\nvLipCorner = lipCorner;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float jawOpen;\nvarying float vLipCorner;\nvarying vec3 vBindPosition;')
          .replace('#include <map_fragment>', `#include <map_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.03, 0.03), clamp(vLipCorner * jawOpen, 0.0, 1.0));
if (!gl_FrontFacing && all(greaterThan(vBindPosition, ${MOUTH_MIN})) && all(lessThan(vBindPosition, ${MOUTH_MAX}))) {
  diffuseColor.rgb = mix(vec3(0.035, 0.025, 0.025), vec3(0.30, 0.075, 0.09), jawOpen);
}`)
      }
      material.customProgramCacheKey = () => 'cat-mouth'
      material.needsUpdate = true
    }
  })
  // The mouth interior seen through the hairline gap of closed lips should read as a dark lip line,
  // turning pink as the mouth opens.
  root.traverse(part => {
    if (!(part instanceof THREE.Mesh) || part.name !== 'Mouth') return
    const material = part.material as THREE.MeshStandardMaterial
    material.onBeforeCompile = shader => {
      shader.uniforms.jawOpen = jawOpen
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float jawOpen;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(0.1, 1.0, jawOpen);')
    }
    material.customProgramCacheKey = () => 'cat-mouth-cavity'
    material.needsUpdate = true
  })
  return {
    /** Call after the animation mixer updates, before rendering. */
    update() {
      if (!jaw || !jawRest) return
      const angle = 2 * Math.acos(Math.min(1, Math.abs(jaw.quaternion.dot(jawRest))))
      jawOpen.value = THREE.MathUtils.smoothstep(angle, 0.05, 0.30)
    },
  }
}
