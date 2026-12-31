# PROJECT RULES & ARCHITECTURE CONTRACT (IMMUTABLE)

## 1. Tech Stack & Module Loading
- Pure HTML5, CSS3, ES6+ JavaScript Modules (NO npm, NO webpack/vite, NO build step).
- Three.js pinned version via `<script type="importmap">` in every HTML entry point:
  - `"three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js"`
  - `"three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"`
- Procedural geometry & procedural Canvas/Shader textures ONLY. Zero external `.glb`, `.obj`, `.png`, or `.mp3` dependencies.

## 2. World Units & Coordinate System
- 1 Three.js unit = 1 meter.
- Right-handed Y-up: `+Y` is UP, `-Z` is FORWARD, `+X` is RIGHT.
- Default player height: `1.8m`.
- Default Leviathan (sand creature) scale: Diameter `18m–20m`, Length `190m–210m`.

## 3. Performance & Rendering Budget
- Target: Locked 60 FPS in desktop fullscreen.
- Renderer: `ACESFilmicToneMapping`, `PCFSoftShadowMap`, `devicePixelRatio` capped at `Math.min(window.devicePixelRatio, 2)`.
- Physics/Animation loop: Always use `dt = Math.min(clock.getDelta(), 0.05)`. Never tie movement to frame rate.
- Zero per-frame heap allocations inside `update(dt)` (reuse `THREE.Vector3`, `THREE.Quaternion`, `THREE.Matrix4` scratch objects).

## 4. Modularity & Zero Coupling
- Modules inside `src/modules/` MUST NEVER import other sibling modules directly.
- Cross-module communication happens ONLY through `src/core/EventBus.js` and shared read-only references in `src/core/GameState.js`.
- Every module exports a single controller class with a standard lifecycle:
  - `init(scene, context)`
  - `update(dt)`
  - `dispose()`

## 5. Original Copyright-Free Terminology
Never use copyrighted names in code, comments, UI, or file names:
- Sand creature -> `Leviathan`
- Summoning device -> `PulseStake`
- Riding hooks -> `ScaleHooks`
- Desert world -> `The Erg`
- Sand rider / player -> `Nomad`
