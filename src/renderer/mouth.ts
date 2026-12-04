import * as THREE from 'three'

// Mouth shading for the body mesh, which is a single shell:
// - Inside the mouth, back faces of the fur are shaded like the mouth lining.
// - Skin at the mouth corners that stretches when the jaw opens (tagged per vertex in Blender as
//   _LIPCORNER) turns a cat's near-black lip colour, but only as the jaw opens, so a closed mouth
//   shows plain fur with no specks.
// - The lips (_LIPLINE: the lip edge and a ring of skin around it) are always near black, as on a real cat,
//   which also frames an open mouth in dark lip like a real yawn.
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
    tag('_inner', 'innerMouth')
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      if (done.has(material) || !(material instanceof THREE.MeshStandardMaterial)) continue
      done.add(material)
      material.onBeforeCompile = shader => {
        shader.uniforms.jawOpen = jawOpen
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float lipCorner;\nattribute float lipLine;\nattribute float innerMouth;\nvarying float vLipCorner;\nvarying float vLipLine;\nvarying float vInner;\nvarying vec3 vBindPosition;\nvarying vec3 vBindNormal;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindPosition = position;\nvBindNormal = normal;\nvLipCorner = lipCorner;\nvLipLine = lipLine;\nvInner = innerMouth;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float jawOpen;\nvarying float vLipCorner;\nvarying float vLipLine;\nvarying float vInner;\nvarying vec3 vBindPosition;\nvarying vec3 vBindNormal;')
          .replace('#include <map_fragment>', `#include <map_fragment>
// The original model's inner mouth surfaces and the lips' inner walls (_INNER) belong to closed lips; open, the
// mouth lining replaces them.
if (vInner > 0.5 && jawOpen > 0.02) discard;
float mouthDark = clamp(max(max(vLipCorner * jawOpen, vLipLine), vInner), 0.0, 1.0);   // inner lip skin is dark too
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.03, 0.03), mouthDark);
if (!gl_FrontFacing && all(greaterThan(vBindPosition, ${MOUTH_MIN})) && all(lessThan(vBindPosition, ${MOUTH_MAX}))) {
  // The skin's inner side: dark in the hairline of closed lips; once open, the mouth lining shows instead.
  if (jawOpen > 0.02) discard;
  diffuseColor.rgb = vec3(0.035, 0.025, 0.025);
  mouthDark = 1.0;
}`)
          // Dark lip skin and the closed mouth's inside must not catch specular glints either: on a dark
          // surface those read as light specks in the lip gap.
          .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0 - 0.85 * mouthDark;\n#include <opaque_fragment>')
      }
      material.customProgramCacheKey = () => 'cat-mouth'
      material.needsUpdate = true
    }
  })
  // Inside of the mouth, a shell seen from within (tagged in Blender with _MDEPTH, 0 at the lips to 1 at
  // the throat, and _MROOF): pink gums at the lips, a paler palate with the cross ridges cats have, and a
  // throat that falls away into darkness. Closed, whatever shows through the lips reads as the dark lip line.
  root.traverse(part => {
    if (!(part instanceof THREE.Mesh) || part.name !== 'Mouth') return
    const count = part.geometry.getAttribute('position').count
    for (const [from, to] of [['_mdepth', 'mDepth'], ['_mroof', 'mRoof']])
      part.geometry.setAttribute(to, part.geometry.getAttribute(from) ?? new THREE.Float32BufferAttribute(new Float32Array(count), 1))
    const material = part.material as THREE.MeshStandardMaterial
    material.side = THREE.FrontSide
    material.onBeforeCompile = shader => {
      shader.uniforms.jawOpen = jawOpen
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float mDepth;\nattribute float mRoof;\nvarying float vMDepth;\nvarying float vMRoof;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMDepth = mDepth;\nvMRoof = mRoof;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float jawOpen;\nvarying float vMDepth;\nvarying float vMRoof;')
        .replace('#include <map_fragment>', `#include <map_fragment>
vec3 lining = mix(vec3(0.46, 0.14, 0.16), vec3(0.60, 0.27, 0.29), vMRoof);
lining *= mix(1.0, 0.86 + 0.14 * sin(vMDepth * 60.0), vMRoof * (1.0 - smoothstep(0.45, 0.7, vMDepth)));
lining = mix(lining, vec3(0.03, 0.006, 0.01), smoothstep(0.25, 0.85, vMDepth));
diffuseColor.rgb = lining * mix(0.1, 1.0, jawOpen);`)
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
