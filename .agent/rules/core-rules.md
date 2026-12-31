---
trigger: always_on
---

# Erg-Leviathan Core Rules

- Always follow `docs/RULES.md` (strict module isolation and `EventBus` contracts).
- Consult and apply the relevant skill files inside `/skills` when working on characters, creatures, procedural architecture, VFX, camera, terrain, or lighting.
- **Hard Tech Constraint:** Pure Three.js `WebGLRenderer` (WebGL2) ONLY. NEVER use WebGPU, TSL, React/R3F, or external `.glb`/`.gltf`/audio files.
- **Performance:** Keep a locked 60 FPS (zero-GC allocations inside `update(dt)` / animation loops, use `InstancedMesh` for repeated geometry and particles).
