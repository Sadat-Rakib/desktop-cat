import * as THREE from 'three'

// Mouth shading for the body mesh, which is a single shell:
// - Inside the mouth, back faces of the fur are shaded like the mouth lining.
// - Skin at the mouth corners that stretches when the jaw opens (tagged per vertex in Blender as
//   _LIPCORNER) turns a cat's near-black lip colour, but only as the jaw opens, so a closed mouth
//   shows plain fur with no specks.
// - The lip edges themselves (_LIPLINE) are always near black, as on a real cat.
// Positions are the mesh's bind pose in glTF space (Y up, Z = Blender -Y).
const MOUTH_MIN = 'vec3(0.155, 0.3005, 0.095)' // floor at the lower lip: chin folds below it are not mouth
const MOUTH_MAX = 'vec3(0.222, 0.338, 0.168)'

export function shadeMouth(root: THREE.Object3D) {
  const jawOpen = { value: 0 }
  let jaw: THREE.Bone | undefined
  root.traverse(part => { if (part instanceof THREE.Bone && part.name === 'Jaw') jaw = part })
  const jawRest = jaw?.quaternion.clone()
  const done = new Set<THREE.Material>()
  root.traverse(part => {
    if (!(part instanceof THREE.SkinnedMesh) || !(part.name.startsWith('G-chest001') || part.parent?.name === 'G-chest001')) return
    const count = part.geometry.getAttribute('position').count
    const tag = (from: string, to: string) =>
      part.geometry.setAttribute(to, part.geometry.getAttribute(from) ?? new THREE.Float32BufferAttribute(new Float32Array(count), 1))
    tag('_lipcorner', 'lipCorner')
    tag('_lipline', 'lipLine')
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      if (done.has(material) || !(material instanceof THREE.MeshStandardMaterial)) continue
      done.add(material)
      material.onBeforeCompile = shader => {
        shader.uniforms.jawOpen = jawOpen
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float lipCorner;\nattribute float lipLine;\nvarying float vLipCorner;\nvarying float vLipLine;\nvarying vec3 vBindPosition;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindPosition = position;\nvLipCorner = lipCorner;\nvLipLine = lipLine;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float jawOpen;\nvarying float vLipCorner;\nvarying float vLipLine;\nvarying vec3 vBindPosition;')
          .replace('#include <map_fragment>', `#include <map_fragment>
float mouthDark = clamp(max(vLipCorner * jawOpen, vLipLine), 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.03, 0.03), mouthDark);
if (!gl_FrontFacing && all(greaterThan(vBindPosition, ${MOUTH_MIN})) && all(lessThan(vBindPosition, ${MOUTH_MAX}))) {
  diffuseColor.rgb = mix(vec3(0.035, 0.025, 0.025), vec3(0.30, 0.075, 0.09), jawOpen);
  mouthDark = 1.0 - jawOpen;
}`)
          // Dark lip skin and the closed mouth's inside must not catch specular glints either: on a dark
          // surface those read as light specks in the lip gap.
          .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0 - 0.85 * mouthDark;\n#include <opaque_fragment>')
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
        .replace('#include <opaque_fragment>', 'outgoingLight *= mix(0.12, 1.0, jawOpen);\n#include <opaque_fragment>')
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
