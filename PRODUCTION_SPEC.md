# MOUNT-RUSH Production Overhaul — Spec (2026-12-12 directive)

## Audit (real code)
- Stack: React 19 + Three.js 0.187 + Vite 7 single-file build; TS strict typecheck; simtest harness.
- Core: src/game/sim.ts SkierSim (track-coordinate physics, G=21, boosted jump +4.5) + AIDriver Personality{skill,aggr,caution,jump,boost}; track.ts course geometry; data.ts ENVS forest/peak/valley, COURSES, 13 CHARACTERS, 15-slot Look, career EVENTS/CHAPTERS; save.ts (key preserved); progression.ts; race.ts renderer/HUD glue/quality; world.ts terrain/snow/dressing; scenery.ts sky/mountains/clouds/wind; skierModel.ts procedural rig; preview.ts garage preview; audio.ts synthesized SFX; ui Menus/Garage/RaceView/common.
- Phase1-3 state: snow winding fixed, Sculta GLBs (arch/chalet/lift/gondola/rock), vibrant HUD/menu, mobile HUD fixed, simtest md5 018860825230a48d3c9b45574fd2c71d, build 4.90MB (Jolt WASM bloat).
- Toolkit: gamedev_threejs_aaa (75 refs), godogen_engine_guide, karpathy, spec workflow docs (CLI not installed), sculta CLI tested 0.4.6, jolt guide reference-only. Paperclip NOT installed (heavy server) — coordination via subagents, disjoint scopes.

## Non-negotiables
- PHYSICS LOCK: SkierSim movement/steer/accel/brake/jump/collision/boost unchanged; boosted jump only approved enhancement. REMOVE Jolt entirely, pooled particles instead.
- NO LAP counter (downhill point-to-point): POS/COURSE%/TIME/BEST/speed/boost/minimap.
- Preserve modes/career/garage/13 characters/15 slots/save key/economy/controls/progression.
- Bots: 4 tiers by decision quality, same movement constraints, no cheat multipliers as sole difficulty; simtest baseline changes documented with per-tier simulation evidence.
- No fake completion: screenshot gates capture→inspect→fix→recapture; honest limits.

## Visual bible
Premium stylized alpine: cool snow whites, blue/cyan shadows, deep greens, dark rock grey, warm wood, racing red/blue, controlled orange sun. Cohesive low-poly-realistic hybrid; no photoreal claims. Target image: media-generation-mount-rush-achievable-target-*.webp.

## Specs summary
- Character: human proportions, jacket panels/seams/zipper/collar, pants/knee, gloves, helmet vents/strap, reflective goggles, boot buckles/bindings, ski graphics/tips, pole baskets/straps; roughness-varied materials; anim idle/carve/deep/jump/air/land/boost/brake/crash/recover/victory/lobby, smooth blending.
- Environment: ridge mountains, tree families instanced, rock families, Sculta asset families (gates/signs/lamps/snow cannons/racks/benches/lift stations), snow material+grooves/trails pooled, spray by turn/speed, per-env lighting moods (forest morning/peak icy/valley golden), flags/snowfall/clouds/gondola motion.
- Bots: FSM/utility states; racing line from curvature/width/obstacles/racers; overtake/defend; mistakes+recovery; elite beatable.
- Lobby/garage: real animated Three.js resort scene, skier showcase idle+orbit, garage showroom rotate/inspect live outfit; render-on-demand/perf sane.
- UI: design system, menu/HUD/countdown/results/victory/defeat, responsive, SVG icons, no emoji.
- Audio: layered synth SFX + ambient, volume settings.
- Perf budgets: single-file target <2MB after Jolt removal; instancing/pooling; quality low/med/high wired (shadows/particles/density/resolution); measure draw calls/tris/fps headless (SwiftShader caveat).
- QA: typecheck/build/simtest, screenshots lobby/garage/themes/race/jump/boost/crash/finish/results/mobile, pageerrors none, save intact, physics regression.
