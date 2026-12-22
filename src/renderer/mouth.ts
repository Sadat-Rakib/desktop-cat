import * as THREE from 'three'

// Mouth shading for the body mesh, which is a single shell:
// - Inside the mouth, back faces of the fur are shaded like the mouth lining.
// - Skin at the mouth corners that stretches when the jaw opens (tagged per vertex in Blender as
//   _LIPCORNER) turns a cat's near-black lip colour, but only as the jaw opens, so a closed mouth
//   shows plain fur with no specks.
// - The lips (_LIPLINE: the lip edge and a ring of skin around it) are always near black, as on a real cat,
//   which also frames an open mouth in dark lip like a real yawn.
// Positions are the mesh's bind pose in glTF space (Y up, Z = Blender -Y), raised by _SEAM so that the curved lip
// seam lies on one plane.
const MOUTH_MIN = 'vec3(0.155, 0.3005, 0.095)' // floor at the lower lip: chin folds below it are not mouth
const MOUTH_MAX = 'vec3(0.222, 0.338, 0.168)'

// The inside of an open mouth (lining, tongue, teeth) is drawn as if 3 mm nearer the camera: slid along the
// view ray, so it stays exactly where it is on screen but wins the depth test against the scraps of the
// original model's skin folded just behind the lips and at the mouth corners. Scaled by how open the jaw is,
// so a closed mouth never shows through its lips, and
// not at the mouth corners, where it would poke out through the cheek.
const PULL = `#include <project_vertex>
float pullScale = length(modelViewMatrix[0].xyz);
mvPosition.xyz *= 1.0 - min(0.5, 0.003 * jawOpen * (1.0 - smoothstep(0.012, 0.019, abs(position.x - 0.188))) * pullScale / max(length(mvPosition.xyz), 1e-4));
gl_Position = projectionMatrix * mvPosition;`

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
    tag('_seam', 'seamDrop')
    tag('_under', 'lipUnder')
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      if (done.has(material) || !(material instanceof THREE.MeshStandardMaterial)) continue
      done.add(material)
      material.onBeforeCompile = shader => {
        shader.uniforms.jawOpen = jawOpen
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float lipCorner;\nattribute float lipLine;\nattribute float innerMouth;\nattribute float seamDrop;\nattribute float lipUnder;\nvarying float vUnder;\nvarying float vLipCorner;\nvarying float vLipLine;\nvarying float vInner;\nvarying vec3 vBindPosition;\nvarying vec3 vBindNormal;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindPosition = position + vec3(0.0, seamDrop, 0.0);\nvBindNormal = normal;\nvLipCorner = lipCorner;\nvLipLine = lipLine;\nvInner = innerMouth;\nvUnder = lipUnder;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float jawOpen;\nvarying float vLipCorner;\nvarying float vLipLine;\nvarying float vInner;\nvarying float vUnder;\nvarying vec3 vBindPosition;\nvarying vec3 vBindNormal;')
          .replace('#include <map_fragment>', `#include <map_fragment>
// The original model's inner mouth surfaces and the lips' inner walls (_INNER) belong to closed lips; open, the
// mouth lining replaces them.
// Below the lip plane they stay, dark: hidden there they leave holes in the lower lip with chin fur behind.
// The lips' own walls go too where they run deep, back at the mouth corners (more than 1.3 cm behind the
// front of the lips): open, they would cut dark slashes across the lining.
float sideways = abs(vBindPosition.x - 0.188);   // the corners themselves are outer skin and stay whole
if (jawOpen > 0.02 && vInner > 0.8 && vBindPosition.y > 0.3085 && sideways < 0.0195) discard;
// So does the upper lip's underside, from 1.2 mm inside the lip's edge; not before the mouth is well open, or one
// could look in under the lip and out at the other side while the cat laps or chews.
if (jawOpen > 0.6 && vUnder > 0.0012 && sideways < 0.0195) discard;
// Inner lip skin is dark too. Open, the lower lip shows as one even dark rim from its edge down to the chin
// (a cat's lower lip is black skin), in place of the patchwork of the original model's tagged faces there.
float below = 1.0 - step(0.3100, vBindPosition.y);
vec3 q = vBindPosition;
// Ears. The texture leaves white stitch-like dashes along each ear's base seam and a pale rim on its edge, which
// made the ears look glued on, and paints the inside with a scaly pattern. Bright texels there are pulled down to
// the surrounding fur, and the inside of the ear becomes soft pinkish-grey skin with only a trace of the texture.
float earZone = smoothstep(0.366, 0.374, q.y) * smoothstep(0.022, 0.030, abs(q.x - 0.188)) * step(0.09, q.x) * step(q.x, 0.29);
if (earZone > 0.0) {
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb *= mix(1.0, min(1.0, 0.16 / max(lum, 1e-3)), earZone);
  float innerEar = earZone * smoothstep(0.380, 0.390, q.y) * smoothstep(0.15, 0.55, vBindNormal.z);
  vec3 skin = vec3(0.30, 0.215, 0.20) * (0.85 + 0.6 * lum);
  diffuseColor.rgb = mix(diffuseColor.rgb, skin, 0.8 * innerEar);
}
float lowerRim = jawOpen * step(q.y, 0.3124) * smoothstep(0.3070, 0.3092, q.y)
  * (1.0 - smoothstep(0.019, 0.024, abs(q.x - 0.188))) * step(0.118, q.z) * step(q.z, 0.162);
// The lips themselves: both lip edges lie on the lip plane in the bind pose, so a band measured from that plane
// traces them smoothly, whatever the triangles there are like. The upper lip shows as a fine dark line, the
// lower lip as a slightly wider one, fading out at the mouth corners and not reaching back along the cheeks.
float fromPlane = q.y - 0.3122;
float lipBand = fromPlane >= 0.0 ? 1.0 - smoothstep(0.0005, 0.0013, fromPlane) : 1.0 - smoothstep(0.0010, 0.0022, -fromPlane);
lipBand *= (1.0 - smoothstep(0.021, 0.026, abs(q.x - 0.188))) * smoothstep(0.120, 0.126, q.z) * step(q.z, 0.165);
// Tagged inner skin below the lips is not darkened: closed, the lips hide the real inside anyway, and the tags
// there also catch outer fur (the groove between lower lip and chin, the sides of the chin), which drew ragged
// black blots under a closed mouth.
float innerDark = vInner * 1.7 * (1.0 - below);
// The source texture paints the lower lip pink; a cat's lower lip is dark skin.
float pinkLip = below * smoothstep(0.04, 0.12, diffuseColor.r - diffuseColor.g) * (1.0 - smoothstep(0.019, 0.024, abs(q.x - 0.188)))
  * smoothstep(0.2990, 0.3020, q.y) * step(0.118, q.z) * step(q.z, 0.165);
// Open, the skin that stretches at the mouth corners is one even dark lip colour (a cat's gape is rimmed in
// dark skin right back to the corner), rather than stretched fur in a sawtooth of light and dark triangles.
float cornerSkin = 0.8 * jawOpen * smoothstep(0.010, 0.016, abs(q.x - 0.188)) * (1.0 - smoothstep(0.004, 0.007, abs(fromPlane)))
  * (1.0 - smoothstep(0.024, 0.029, abs(q.x - 0.188))) * step(0.116, q.z) * step(q.z, 0.150);
// Closed, a real cat's mouth barely shows: a short soft line under the nose that fades out beneath the whisker
// pads, not a slit across the muzzle (full width and black, it read as a puppet's grimace). So while the jaw is
// shut the lip line is narrower, finer and grey-brown; it widens to the full dark lip rim as the mouth opens.
float shut = 1.0 - smoothstep(0.10, 0.45, jawOpen);
float closedLine = (fromPlane >= 0.0 ? 1.0 - smoothstep(0.0002, 0.0007, fromPlane) : 1.0 - smoothstep(0.0003, 0.0010, -fromPlane))
  * (1.0 - smoothstep(0.017, 0.0225, abs(q.x - 0.188))) * smoothstep(0.120, 0.126, q.z) * step(q.z, 0.165);
lipBand = mix(lipBand, 0.7 * closedLine, shut);
innerDark *= 1.0 - 0.6 * shut;
pinkLip *= 1.0 - 0.55 * shut;
float mouthDark = clamp(max(max(max(vLipCorner * jawOpen, cornerSkin), lipBand), max(max(innerDark, lowerRim), pinkLip)), 0.0, 1.0);
// The underside of the upper lip lies in the shadow of the closed lips: one soft dark line that fades into the corners.
diffuseColor.rgb *= 1.0 - 0.72 * shut * smoothstep(0.0, 0.0008, vUnder) * (1.0 - smoothstep(0.015, 0.0205, abs(q.x - 0.188)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.03, 0.03), mouthDark);
if (!gl_FrontFacing && all(greaterThan(vBindPosition, ${MOUTH_MIN})) && all(lessThan(vBindPosition, ${MOUTH_MAX}))) {
  // The skin's inner side: dark in the hairline of closed lips; once open, the mouth lining shows instead.
  if (jawOpen > 0.6) discard;
  diffuseColor.rgb = vec3(0.035, 0.025, 0.025);
  mouthDark = 1.0;
}`)
          // Dark lip skin and the closed mouth's inside must not catch specular glints either: on a dark
          // surface those read as light specks in the lip gap.
          .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0 - 0.85 * mouthDark;\noutgoingLight = mix(outgoingLight, min(outgoingLight, diffuseColor.rgb * 1.4 + 0.015), earZone);\n#include <opaque_fragment>')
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
    material.side = THREE.DoubleSide   // for the divider; the lining's own outer side is discarded below
    material.onBeforeCompile = shader => {
      shader.uniforms.jawOpen = jawOpen
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float jawOpen;\nattribute float mDepth;\nattribute float mRoof;\nvarying float vMDepth;\nvarying float vMRoof;\nvarying float vMSide;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMDepth = mDepth;\nvMRoof = mRoof;\nvMSide = abs(position.x - 0.188);')
        .replace('#include <project_vertex>', PULL)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float jawOpen;\nvarying float vMDepth;\nvarying float vMRoof;\nvarying float vMSide;')
        .replace('#include <map_fragment>', `#include <map_fragment>
bool divider = vMDepth > 1.5;
if (divider ? jawOpen > 0.25 : !gl_FrontFacing) discard;
vec3 lining = mix(vec3(0.46, 0.14, 0.16), vec3(0.60, 0.27, 0.29), vMRoof);
lining *= mix(1.0, 0.86 + 0.14 * sin(vMDepth * 60.0), vMRoof * (1.0 - smoothstep(0.45, 0.7, vMDepth)));
lining = mix(lining, vec3(0.03, 0.006, 0.01), smoothstep(0.25, 0.85, vMDepth));
lining = mix(lining, vec3(0.045, 0.03, 0.03), smoothstep(0.012, 0.0185, vMSide));   // dark lip skin at the corners
diffuseColor.rgb = divider ? vec3(0.03, 0.012, 0.014) : lining * mix(0.1, 1.0, jawOpen);`)
        .replace('#include <opaque_fragment>', 'outgoingLight *= mix(0.12, 1.0, jawOpen);\n#include <opaque_fragment>')
    }
    material.customProgramCacheKey = () => 'cat-mouth-cavity'
    material.needsUpdate = true
  })
  // The tongue and teeth get the same pull, so they keep their place against the lining.
  root.traverse(part => {
    if (!(part instanceof THREE.Mesh) || !/^(Tongue|Teeth)/.test(part.name)) return
    for (const material of (Array.isArray(part.material) ? part.material : [part.material]) as THREE.Material[]) {
      if (done.has(material)) continue
      done.add(material)
      material.onBeforeCompile = shader => {
        shader.uniforms.jawOpen = jawOpen
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float jawOpen;')
          .replace('#include <project_vertex>', PULL)
      }
      material.customProgramCacheKey = () => 'cat-mouth-inside'
      material.needsUpdate = true
    }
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
