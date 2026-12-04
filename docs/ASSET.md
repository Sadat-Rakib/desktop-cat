# Supplied SketchUp cat

- Archive `34-cat3d.rar` contains one SketchUp 2019.2.222 file, `33eqw.skp`, 34,733,413 bytes. The archive and extracted source were preserved.
- SketchUp SDK inspection detected five nested geometry groups, no component instances, no named scenes, and one root reference image. The Blender conversion contains two eye meshes, two whisker meshes and one body mesh, with 29,862 vertices and 59,919 triangles. The import report records source transforms, bounds, UV layers and material slots.
- All 12 source material images had identical hashes. They were deduplicated to one embedded 2048 × 2048 atlas, downsampled from 3000 × 3000. The original UVs and triangle connectivity were preserved. The cornea opacity and material roughness were adjusted so the iris and fur are visible in GLB.
- The processed model is in meters, with its feet grounded and facing +X. The custom rig has 29 deforming joints with regional skin weights smoothed across topology and separate eye-lid controls, plus two non-deforming nodes, `Toy` and `Bowl`, that the app attaches the yarn ball and bowls to. Clips are built by `scripts/blender/animate_cat.py` from named key poses (stand, sit, crouch, sphinx, sleep, stretch), a lateral-sequence walk and a rotary gallop, with paw-tip IK so planted feet stay put. Scene helpers and unused source objects are excluded from the runtime model. 
- `cat-rig.blend` is the editable Blender scene. `cat.glb` is the self-contained runtime export.

## Animation inventory

| Category | Clips |
|---|---|
| Movement | Walk, Run, Turn, Jump, Land |
| Rest | Idle, Sit, Lie, Sleep |
| Personality | Stretch, Yawn, Groom, Tail |
| Interaction | Wave, Pet, Tilt, Happy |
| Activities | Eat, Drink, Play |
| Transitions | Stand, Wake, SitDown |

The Blender contact frames in `docs/animation-frames` cover all 23 clips (`docs/motion-contact.png`, `docs/interaction-contact.png`). The runtime fades between animation actions and moves the window at each gait's stance speed (`assets/processed/clips.json`), so paws do not skate. The source head is turned toward the viewer: resting clips keep that look, while walking, eating, drinking, grooming and play turn the head forward. The bowl position is computed from the chin while eating.

To rebuild only the animation on the existing rig: `blender -b assets/processed/cat-rig.blend --python scripts/blender/reanimate.py -- <project>`. For fast visual checks: `bash scripts/blender/iterate.sh NAME --views app,side Clip@frame+frame ...` writes a contact sheet to `work/NAME.png`.

## Provenance

The archive has no license file or provenance manifest. Searches on the supplied filenames and texture-atlas name did not verify the creator, source listing or distribution permission. The original archive, textured animation and bundled builds are local project deliverables. Public redistribution requires verified permission for the supplied asset. The SketchUp file extension does not establish that the model came from SketchUp 3D Warehouse.

## Tools

The official Blender Foundation Windows build was installed with WinGet. Native SketchUp import used RedHaloStudio Sketchup Importer 0.27.0 and its supported SketchUp SDK binding. Blender and the importer are build-time tools. The runtime does not ship the importer, its SDK DLLs or the original SketchUp source.

- [Blender license](https://www.blender.org/about/license/)
- [RedHaloStudio SketchUp Importer 0.27.0](https://github.com/RedHaloStudio/Sketchup_Importer/releases/tag/0.27.0)
