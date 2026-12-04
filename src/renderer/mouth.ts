import * as THREE from 'three'

// The body mesh is a single shell: when the jaw opens, the inside of the cheeks shows at the mouth corners
// with fur on it. Shade those inner surfaces like the inside of a mouth, only around the mouth so the
// rest of the cat is untouched. Coordinates are the mesh's bind pose in glTF space (Y up, Z = Blender -Y).
const MOUTH_MIN = 'vec3(0.155, 0.283, 0.095)'
const MOUTH_MAX = 'vec3(0.222, 0.338, 0.168)'

export function shadeMouthInterior(root: THREE.Object3D) {
  const done = new Set<THREE.Material>()
  root.traverse(part => {
    if (!(part instanceof THREE.SkinnedMesh) || !(part.name.startsWith('G-chest001') || part.parent?.name === 'G-chest001')) return
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      if (done.has(material) || !(material instanceof THREE.MeshStandardMaterial)) continue
      done.add(material)
      material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vBindPosition;\nvarying vec3 vBindNormal;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindPosition = position;\nvBindNormal = normal;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vBindPosition;\nvarying vec3 vBindNormal;')
          .replace('#include <map_fragment>', `#include <map_fragment>
vec3 mouthNormal = normalize(vBindNormal);
float mouthSide = vBindPosition.x - 0.188;
// back faces, or cheek walls inside the lip line whose surface faces the mouth's midline
bool mouthInner = !gl_FrontFacing || (abs(mouthSide) > 0.004 && mouthNormal.x * mouthSide < 0.0 && abs(mouthNormal.x) > 0.45
  && vBindPosition.y > 0.300 && vBindPosition.y < 0.326);
if (mouthInner && all(greaterThan(vBindPosition, ${MOUTH_MIN})) && all(lessThan(vBindPosition, ${MOUTH_MAX}))) {
  diffuseColor.rgb = vec3(0.30, 0.075, 0.09);
}`)
      }
      material.customProgramCacheKey = () => 'cat-mouth-interior'
      material.needsUpdate = true
    }
  })
}
