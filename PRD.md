# MASTER PRD — 3D Windows Desktop Cat Assistant

## 1. Product Objective

Build a fully functional, autonomous, interactive 3D desktop cat assistant for Windows 10/11 using the provided 3D cat asset.

The cat should behave like a living companion on the user's desktop, autonomously roaming, sleeping, playing, interacting with the user and delivering personalized wellness and productivity reminders.

The application must be lightweight, visually polished, locally operated, privacy-focused and installable through a standalone Windows executable.

**Do not build a browser-based simulation. Build an actual Windows desktop application.**

## 2. Existing Asset

Provided archive: `34-cat3d.rar`

Known contents:
- `33eqw.skp` — SketchUp 2019 model.
- Realistic grey tabby cat.
- Embedded textures and materials.
- No separately supplied skeleton or animation library.

Preserve the original cat's appearance, proportions, geometry and textures as closely as possible.

Do not replace it with another model, an emoji, a 2D sprite or an AI-generated character.

## 3. Technology Stack

- Desktop application: Electron
- Language: TypeScript
- Settings interface: React + Vite
- 3D rendering: Three.js
- Asset processing: Blender + Python
- Rigging: Blender Rigify or custom quadruped skeleton
- Model format: GLB/glTF
- Behavior engine: Finite state machine
- Desktop integration: Electron + Win32 APIs where necessary
- Local persistence: JSON or lightweight embedded storage
- Testing: Vitest, Playwright and native Windows integration tests
- Packaging: Electron Builder

Alternative libraries may be used if they materially improve performance, compatibility or animation quality. Document architectural changes and their justification.

No paid APIs, subscriptions, cloud infrastructure or mandatory internet connectivity.

## 4. Phase 1 — Asset Conversion, Rigging and Animation

### Asset inspection

Extract and inspect the entire supplied archive.

Identify:
- Mesh structure and topology.
- Polygon and vertex counts.
- Materials, textures and UV maps.
- Existing components and transformations.
- Existing skeletons or animation data, if any.
- Asset licensing and redistribution limitations.

### Asset conversion

Convert the SketchUp model into a Blender-compatible format using an appropriate compatible importer or conversion utility.

Do not rename file extensions as a substitute for actual conversion.

Preserve textures, geometry and materials. Remove unnecessary backgrounds, scenery and unrelated objects.

### Automated Blender pipeline

Locate or install Blender and use its Python API and headless CLI execution to automate asset processing.

A Blender MCP integration is optional. Prefer reproducible Python scripts.

Implement scripts for:
- Model importing.
- Mesh cleanup and optimization.
- Texture processing.
- Quadruped skeleton creation.
- Bone positioning.
- Automatic weight painting and corrections.
- Inverse kinematics.
- Animation generation.
- Rendering preview images and animation previews.
- GLB export and validation.

If automatic rigging produces unnatural deformation, iteratively correct the skeleton and skin weights.

Preserve the original asset and maintain separate processed versions.

### Animation library

Implement the following animations:

| Category | Animations |
|---|---|
| Movement | Walking, running, turning, jumping, landing |
| Resting | Idle, sitting, lying down, sleeping |
| Personality | Stretching, yawning, grooming, tail movement |
| Interaction | Waving, petting reaction, head tilt, happy reaction |
| Activities | Eating, drinking, playing |
| Transitions | Sit-to-stand, sleep-to-wake, stand-to-sit |

Implement natural quadruped locomotion, appropriate paw placement, believable body movement and smooth transitions.

Use animation blending and crossfading. Prevent foot sliding, severe mesh distortion, abrupt transitions and clipping.

Export the validated character as `cat.glb`, including textures, skeletal data and animation clips.

**Mandatory checkpoint:** Render and inspect the original character and generated animations before proceeding with final desktop integration. Do not claim successful asset preparation unless the model has actually been imported, rigged and tested.

## 5. Phase 2 — Windows Desktop Overlay

Implement a real-time 3D desktop overlay with:

- Transparent background.
- Frameless window.
- No standard title bar or window borders.
- Configurable always-on-top behavior.
- No unnecessary taskbar entry.
- No keyboard focus stealing.
- Correct mouse-event passthrough outside interactive areas.
- Real-time lighting and shadows.
- Configurable character size.
- Multi-monitor support.
- Windows display-scaling and DPI compatibility.

Use a compact transparent overlay surrounding the character rather than continuously rendering an unnecessarily large fullscreen canvas.

The cat must appear directly over the user's desktop and applications without preventing normal computer usage.

Handle monitor disconnection, resolution changes, sleep, wake and display scaling gracefully.

## 6. Phase 3 — Autonomous Behavior Engine

Implement an event-driven finite state machine.

Primary states:

- Idle
- Roaming
- Walking
- Running
- Sitting
- Sleeping
- Stretching
- Playing
- Eating
- Drinking
- Being petted
- Being dragged
- Delivering reminders

The cat should independently select behaviors based on:

- User activity and inactivity.
- Time of day.
- Current mood.
- Hunger and energy.
- Recent interactions.
- Reminder schedules.
- User preferences.
- Available screen space.

Introduce controlled randomness, action cooldowns and configurable movement frequency to avoid repetitive or irritating behavior.

### Desktop roaming

The cat must be capable of:
- Walking across the desktop.
- Exploring screen edges.
- Sitting near the taskbar.
- Moving between monitors.
- Occasionally jumping or stretching.
- Resting in randomly selected safe locations.
- Returning to a preferred location.

Support optional active-window boundary awareness using Windows APIs where technically feasible.

Avoid moving outside visible display boundaries.

## 7. Phase 4 — Interactive Virtual Pet

### User interactions

Implement:
- Left-click interaction.
- Mouse-based petting.
- Drag and drop.
- Pinning to a selected location.
- Unpinning and resuming roaming.
- Cursor tracking.
- Contextual right-click menu.
- Feeding and giving water.
- Playing with virtual toys.
- Waving and greeting.
- Positive visual and optional audio reactions.

Use accurate character hit-testing so transparent regions do not unnecessarily intercept desktop input.

### Virtual pet system

Maintain persistent attributes:
- Happiness.
- Energy.
- Hunger.
- Thirst.
- Affection.
- Mood.

Attributes should influence behavior without becoming intrusive or punitive.

The cat must never die, become permanently unavailable or punish users for inactivity.

### Interaction menu

Right-clicking the cat should provide quick access to:

- Pet
- Feed
- Give water
- Play
- Wave
- Sleep
- Stay here
- Resume roaming
- Focus mode
- Settings
- Hide cat
- Exit

## 8. Phase 5 — Personal Assistant Features

All assistant features must be individually configurable and operate locally.

| Feature | Functionality |
|---|---|
| Hydration | Configurable water reminders |
| Meals | Breakfast, lunch and dinner schedules |
| Breaks | Periodic work-break reminders |
| Eye care | Screen-rest reminders |
| Stretching | Movement and posture reminders |
| Sleep | Configurable bedtime reminders |
| Tasks | Create and manage personal reminders |
| Pomodoro | Configurable focus and break sessions |
| Daily greeting | Greeting when the application starts |

### Reminder experience

When a reminder becomes due:
1. The cat performs an appropriate attention-seeking animation.
2. A small speech bubble appears beside it.
3. The user can acknowledge, dismiss or snooze the reminder.
4. The cat resumes its previous behavior.

Example messages:

- "You've been working for a while. Water break?"
- "Time to grab something to eat."
- "Give your eyes a little rest!"
- "Focus session complete. You did it!"
- "You've done enough for today. Get some sleep."

Prevent notification spam, overlapping speech bubbles and duplicate reminders.

Handle Windows sleep and resume without triggering a backlog of missed notifications.

## 9. Phase 6 — Mini Features and Personality

Implement modular, independently configurable features.

### Personality modes

- Playful — frequent movement and interactions.
- Calm — occasional movement and reminders.
- Lazy — predominantly sleeps and rests.
- Focus companion — minimal interruptions.

### Additional mini features

- Daily greeting.
- Random cute reactions.
- Automatic sleeping during inactivity.
- Wake-up animation when the user returns.
- Cursor-following mode.
- Virtual toys.
- Custom cat name.
- Configurable sound effects.
- Daily interaction statistics.
- Focus session celebrations.
- Quiet hours.
- Do-not-disturb mode.
- Automatically hide during supported fullscreen applications, presentations or gaming sessions.

Each module must be independently enabled or disabled.

## 10. Phase 7 — Settings Dashboard

Create a modern, minimalist, polished settings interface.

Avoid generic template-based UI, excessive gradients, unnecessary cards and AI-generated-looking visual design.

### General
- Cat name.
- Launch on Windows startup.
- Show/hide cat.
- Always on top.
- Default monitor.
- Reset position.

### Appearance
- Character size.
- Lighting and shadow settings.
- Animation quality.
- Optional sound effects.
- Speech bubble appearance.

### Behavior
- Personality.
- Movement speed.
- Roaming frequency.
- Automatic sleeping.
- Cursor tracking.
- Autonomous interactions.
- Preferred resting position.

### Assistant
- Individual reminder toggles.
- Reminder intervals.
- Meal schedules.
- Custom reminders.
- Pomodoro duration.
- Quiet hours.
- Snooze duration.

### Performance
- Eco mode.
- Balanced mode.
- High-quality mode.
- Configurable frame rate.
- Pause animation when hidden.

### About
- Application version.
- Asset credits and licensing.
- Privacy information.
- Reset preferences.

All changes should apply immediately where possible and persist across application restarts.

## 11. System Tray Integration

Implement a Windows system tray icon with:

- Show/hide cat.
- Enable/disable roaming.
- Enable/disable reminders.
- Focus mode.
- Feed cat.
- Open settings.
- Restart companion.
- Exit application.

Closing the settings window must not terminate the desktop companion.

Ensure only one application instance runs at a time.

## 12. Architecture

Maintain a modular architecture with independently testable components.

Suggested repository structure:

```text
desktop-cat/
├── assets/
│   ├── original/
│   ├── processed/
│   ├── textures/
│   └── animations/
├── scripts/
│   └── blender/
├── src/
│   ├── main/
│   ├── preload/
│   ├── renderer/
│   ├── components/
│   ├── engine/
│   │   ├── animation/
│   │   ├── behavior/
│   │   ├── movement/
│   │   ├── interaction/
│   │   └── physics/
│   ├── assistant/
│   │   ├── reminders/
│   │   ├── scheduler/
│   │   └── productivity/
│   ├── pet/
│   ├── settings/
│   ├── desktop/
│   └── storage/
├── tests/
├── docs/
├── build/
└── package.json
```

Use typed IPC contracts between Electron processes. Enable context isolation and disable Node.js integration in renderer processes.

Avoid unnecessarily privileged APIs and background services.

## 13. Performance and Optimization

The application is intended to run continuously throughout the day.

Initial performance targets:

| Metric | Target |
|---|---|
| Idle CPU usage | Below 2% |
| Active CPU usage | Below 5% where feasible |
| RAM usage | Below 250 MB where feasible |
| Active frame rate | 30–60 FPS |
| Eco mode | 15–30 FPS |
| Hidden mode | Rendering suspended |
| Application startup | Under 5 seconds |
| Recurring infrastructure cost | $0 |

Implement:
- Adaptive frame rates.
- GPU-accelerated rendering.
- Optimized meshes and textures.
- Animation throttling during inactivity.
- Event-driven scheduling.
- Rendering suspension when hidden.
- Proper resource disposal.
- Memory leak prevention.
- Battery-aware performance options where supported.

Measure actual performance on Windows. Do not fabricate benchmark results.

## 14. Privacy and Security

- Fully local core functionality.
- No mandatory accounts or authentication.
- No telemetry by default.
- No screenshot collection.
- No keystroke recording.
- No unnecessary filesystem access.
- No unauthorized network requests.
- No administrator privileges unless explicitly justified.
- Local-only preference and pet-state storage.
- Safe handling of IPC messages.

User activity awareness should rely on minimal operating-system signals such as idle duration rather than monitoring personal content.

## 15. Testing and Validation

Conduct actual end-to-end testing, including:

### Asset testing
- Model imports successfully.
- Textures render correctly.
- All implemented animations play correctly.
- No unacceptable deformation or material loss.

### Desktop testing
- Overlay transparency.
- Mouse-event passthrough.
- Dragging and repositioning.
- Multi-monitor configurations.
- Different display resolutions and DPI settings.
- Fullscreen application behavior.
- Windows sleep and resume.
- Startup and shutdown.
- System tray functionality.

### Functional testing
- Feeding, petting and playing.
- Autonomous behavior transitions.
- Reminder scheduling and snoozing.
- Settings persistence.
- Focus and quiet modes.
- Application restart recovery.

### Stress testing
- Extended continuous operation.
- Repeated animation transitions.
- Repeated dragging and interaction.
- Simultaneous reminders.
- Frequent settings changes.
- CPU, GPU and memory profiling.
- Resource leak detection.

Fix discovered issues and rerun affected tests.

Clearly distinguish automated test results from manually verified behavior.

## 16. Packaging and Distribution

Produce:

- Windows x64 standalone executable.
- Windows installer.
- Portable build.
- Application icon.
- Clean uninstall functionality.
- Optional startup registration.
- Versioned release artifacts.

Bundle all required runtime assets. End users must not need Blender, Python, Node.js or developer tools installed.

Verify installation and execution on a clean Windows environment where available.

Document unsigned executable warnings and any licensing restrictions before public distribution.

## 17. Execution Milestones

| Milestone | Deliverable |
|---|---|
| M1 | Original asset extracted and inspected |
| M2 | Model converted, rigged and animated |
| M3 | Functional 3D Windows overlay |
| M4 | Autonomous movement and behavior engine |
| M5 | Interactive virtual pet system |
| M6 | Personal assistant and mini features |
| M7 | Settings and system tray integration |
| M8 | End-to-end testing and optimization |
| M9 | Production-ready Windows release artifacts |

## 18. Definition of Done

The product is complete when:

- The original supplied cat renders as a functioning 3D character.
- The cat autonomously walks around the desktop.
- The user can pet, feed, play with and reposition it.
- Animations are natural and visually validated.
- The overlay does not interfere with normal computer usage.
- Reminders and productivity features function correctly.
- All settings persist across restarts.
- The application operates offline.
- Performance has been measured and documented.
- A functional Windows installer and executable have been produced.

## 19. Autonomous Execution Instructions

Execute this PRD end-to-end.

1. Inspect the workspace, existing assets and installed development tools.
2. Create an implementation plan and track all milestones.
3. Resolve required dependencies and asset-conversion compatibility.
4. Implement the Blender automation pipeline.
5. Visually validate generated animations.
6. Build the complete desktop application.
7. Integrate all core and modular features.
8. Run automated and native Windows tests.
9. Fix failures and optimize performance.
10. Package the final application.

Do not stop after planning, scaffolding, generating UI mockups or creating placeholder functionality.

Do not substitute fake animations, hardcoded demonstrations or simulated test results.

If a dependency, proprietary format or asset issue prevents progress, investigate compatible alternatives. Continue independent implementation work where possible, while explicitly documenting unresolved blockers.

Use screenshots, rendered previews, actual application execution and measurable test evidence to validate the result.

## 20. Final Delivery Report

Provide a concise, structured report containing:

- Implemented features.
- Original and processed asset specifications.
- Animation inventory.
- Application screenshots and animation previews.
- CPU, GPU and memory benchmarks.
- Test results.
- Known limitations and unresolved issues.
- Build and installation instructions.
- Executable and installer locations.
- Third-party dependencies and licensing.

The final result must be a genuinely functional Windows desktop companion, not a proof of concept.
