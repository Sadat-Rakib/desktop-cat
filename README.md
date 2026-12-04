# Desktop Cat

A 3D tabby that lives on your Windows desktop. It strolls along your screen, sits, naps in a loaf, eats from its bowl, laps water and bats a ball of yarn — while clicks pass straight through to your work.

**[Website](https://sadat-rakib.github.io/desktop-cat/) · [Download for Windows](https://github.com/Sadat-Rakib/desktop-cat/releases/latest/download/DesktopCat-Setup.exe) · [Portable](https://github.com/Sadat-Rakib/desktop-cat/releases/latest/download/DesktopCat-Portable.exe)**

## Using it

- Run `DesktopCat-Setup.exe`. Windows may warn about an unknown publisher because the app is not code-signed: choose **More info → Run anyway**.
- **Right-click the cat** to feed it, give it water, play, pet it, send it to sleep, or keep it in one place.
- **Drag** the cat to move it. **Stroke** it with the mouse to pet it.
- **Double-click the tray icon** for settings: personality, size, roaming, optional water/break/eye-rest reminders, a focus timer and quiet hours.
- Uninstall from **Settings → Apps → Installed apps**.

Everything runs offline. No account, no telemetry.

## How it's made

| Part | Where |
|---|---|
| Electron main process: window, roaming, behaviour, reminders, tray | `src/main` |
| Three.js overlay renderer and the food bowl, water bowl and yarn ball | `src/renderer` |
| Settings UI (React) | `src/renderer/settings.tsx` |
| Shared state, behaviour rules, reminder schedule | `src/shared` |
| Original SketchUp model | `assets/original/33eqw.skp` |
| Rigged Blender scene and runtime model | `assets/processed/cat-rig.blend`, `assets/processed/cat.glb` |
| Blender scripts: import, rig, animation | `scripts/blender` |
| Landing page | `site` |

### Animation

All 23 clips are generated in Blender by [`scripts/blender/animate_cat.py`](scripts/blender/animate_cat.py) from named key poses (stand, sit, crouch, sphinx, sleep, stretch…) blended over time, with follow-through on the head and tail, a lateral-sequence walk, a rotary gallop, and paw-tip IK so planted paws stay put. The app moves the cat at each gait's stance speed so paws don't skate.

Rebuild the clips on the existing rig (about 12 s) and render a preview sheet:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b assets/processed/cat-rig.blend --python scripts/blender/reanimate.py -- $PWD
bash scripts/blender/iterate.sh walk --views app,side Walk@1+9+17+25
```

`scripts/blender/process.ps1` rebuilds everything from the SketchUp source (import, rig, skin, animate). See [docs/ASSET.md](docs/ASSET.md).

## Develop

Requires Node.js 22+ on Windows.

```powershell
npm ci
npm test
npm start -- --settings     # run the app from source (after npm run build)
npm run dev                 # hot-reload development
npm run pack                # build release/DesktopCat-Setup.exe and DesktopCat-Portable.exe
npm run site:dev            # landing page at http://localhost:5173
```

Native Windows checks live in `scripts/windows` (`smoke.mjs`, `native-smoke.mjs`, `performance.mjs`, `activity-shots.mjs`). See [EXECUTION.md](EXECUTION.md) for the original test log.

## Releasing

1. Bump `version` in `package.json`, then `npm run pack`.
2. `gh release create vX.Y.Z release/DesktopCat-Setup.exe release/DesktopCat-Portable.exe`
3. The download links always point at the latest release. The website redeploys automatically when `site/` or the cat model changes.

## License

Code is MIT licensed (see [LICENSE](LICENSE)). The tabby model is a free 3D asset supplied by the project owner.
