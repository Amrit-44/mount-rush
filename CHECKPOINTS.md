# Checkpoints — Mount Rush AAA overhaul (local only, zero approvals, no downloads/push)

## Stage 1 baseline — 2026-12-12
- Copied ~/workspace/mount-rush-characters/merged -> ~/workspace/mount-rush-aaa (src identical, diff verified). Original untouched.
- typecheck PASS (exit 0). build PASS: dist/index.html 1,008.31 kB, gzip 276.76 kB.
- simtest PASS, output md5 018860825230a48d3c9b45574fd2c71d.
- Screenshots: screenshots/baseline-{menu,quickmenu,race-start,race-6s,race-12s}.png
  via existing Playwright Chromium + SwiftShader (no downloads). Console errors:
  1 tunnel failure + 2x404 (external/font resources, non-fatal).
- FINDING: snow surface visible in race + menu — invisible-ground bug already
  fixed by PR #2 in this tree. Remaining defect is quality: flat pale-blue,
  corduroy/groove vertex bands alias away (NIN=13 columns across ~19 m piste),
  Lambert flat lighting, weak contact shadow, uniform cone pines.
- Headless race stays at countdown in screenshots: SwiftShader fps low + dt
  clamp => game time << real time. Use smaller viewport/longer waits for action shots.
- Skills used: spec_driven_game_dev (this spec), godogen threejs.md (capture
  guidance), gamedev threejs-materials-lighting (diagnosis), karpathy (root cause first).

## Stage 2/3 snow+environment+lighting — in progress
- Root cause (current tree): invisible ground already fixed by PR #2; defect was
  flat vertex-colour snow (corduroy aliased at NIN=13), Lambert lighting, uniform pines.
- world.ts: procedural snow canvas texture (corduroy+grain+sparkle, bump), UVs on
  terrain, NIN 13->25, blue piste edge line, darker off-piste, raised snowbanks,
  3 pine variants (5 jittered tiers + snow shelves), Standard materials.
- race.ts: PCFSoft shadows, exposure 1.07, shadow bias/normalBias/radius tuned;
  WindStreaks pooled lines driven by speed/boost (scenery.ts).
- scenery.ts: multi-puff clouds, faceted mountain shading.
- Specialist (HUD/audio): speedo/boost/position/toast/countdown polish in
  RaceView+index.css; layered wind/land/crash/hit/boost/beep SFX in audio.ts. Unverified yet.
- Stage3 build PASS 1,025.60 kB; screenshots/stage3-*.png (trees/snow shelves visible,
  snow texture too subtle -> contrast strengthened after screenshot).
- Amrit addendum: proper visuals not emoji (specialist replacing UI emoji with SVG),
  proper SFX (layered synthesized set audited), playable build copy required at end.

## Stage 4 character/VFX/UI/audio + emoji removal
- skierModel.ts (specialist): Standard materials, boot/ski alignment fix
  (±0.15 stance, bindings, toe/heel), collar/shoulder/elbow/knee detail,
  wraparound goggles, helmet vents/straps, asymmetric pose damping,
  landing squash, air scissor, head counter-roll. API unchanged.
- RaceView/index.css/audio.ts (specialist): speedo/boost/position/toast/
  countdown polish; layered synthesized SFX (wind speed/boost/airborne,
  land/hardland crunch, crash debris, hit volume fix, boost whoosh, beep harmonic).
- Emoji removal (specialist): 27 drawn SVG icons + ArtTile in common.tsx;
  Menus/Garage/RaceView all emoji replaced with SVG artwork/mini-illustrations
  in real item colours; scan clean (only kbd arrow glyphs remain).
- race.ts: contact blob shadows under racers (grounding at any quality).

## Stage 5 QA + ROOT CAUSE (corrected)
- Snow was NOT fixed: uniform blue in screenshots was sky/fog background.
  Root cause: terrain triangle winding faced DOWN (cross-product y<0) with
  FrontSide material => backface-culled invisible snow. Same bug in gridGeo
  (ramps/ice/deep/boost zones) and snowbanks. Fixed winding in all three;
  screenshot fixed-race-start.png proves continuous groomed snow, then
  corduroy contrast dialled to subtle (after-race-start.png).
- typecheck PASS, build PASS dist/index.html 1,058.29 kB gzip 289.64 kB,
  simtest BYTE-IDENTICAL to baseline (md5 018860825230a48d3c9b45574fd2c71d).
- sim.ts/track.ts/data.ts/save.ts untouched (diff vs merged tree: only
  audio, preview, race, scenery, skierModel, world, index.css, ui/* differ).
- Playable copy: playable/index.html (md5 matches dist).
- Headless limit: SwiftShader fps + dt clamp keeps race at countdown in
  screenshots; menu/garage/race-start verified visually, gameplay logic via
  simtest. Console: only external-resource tunnel/404 (fonts), no page errors.

## Phase 2 reference-driven push (Amrit refs 1+2 + achievable target)
- Atmosphere: golden-hour low sun (y=0.30), vibrant blue sky shader + warm
  horizon band + sun glow, 4 layered faceted mountain rings with warm sun
  facets + blue haze, valley cloud sea, ACES 1.05, warm key + cool rim.
  Skills: gamedev threejs-materials-lighting (key 2-3, Standard, ACES),
  shader-programming (sky GLSL), godogen threejs.md (capture).
- Track dressing: Sculta checkpoint/start/finish arches, sponsor banners
  (red/blue canvas), wooden fences, denser darker pines, trackside rocks,
  village chalets with lit windows, Sculta ski-lift towers + gondolas + rocks.
- Sculta (sculta-3d@0.4.6, external tool, GPL output only): sculta/*.pipe ->
  arch.glb 29K, chalet.glb 9.9K, lift.glb 19K, gondola.glb 12K, rock.glb 6K;
  embedded base64 in src/game/scultaModels.ts, GLTFLoader, procedural fallback
  until loaded. Skill: gamedev threejs-gltf-loading + create-game-assets.
- Spray: pool 900->2200, rate/size up, soft pow falloff, expanding plume.
  Skill: game-feel (event bundles, never changes sim).
- HUD/menu (UI specialist): arc speedo, circular minimap, POS/COURSE, TIME,
  segmented boost, toast chips, lodge artwork menu, glass buttons, stats,
  outfit tiles. Skill: game-ui-ux.
- Skier (specialist): fresnel warm rim, fabric weave, backpack detail,
  clearcoat helmet/goggles, bulkier silhouette. API preserved.
- Screenshot-only ?shot autopilot (auto-start + centre steering + boost,
  larger dt cap) — normal play/save unaffected.
- Perf: instanced pines/rocks, pooled particles, no post chain (ACES only),
  dynamic resolution retained. Skill: performance-optimization.
- Karpathy: root-cause/surgical; spec workflow: staged checkpoints.

## Phase 2 completion + Jolt + Sculta extensive
- Jolt: jolt-physics@1.1.2 installed per-project; src/game/joltFx.ts rigid-body
  snow chunks (140 pool, LinearCast CCD, fixed 1/90 steps, friction/restitution)
  colliding with ground body + kinematic racer capsules; spawned on carve/
  land/hardland/crash. Fallback if WASM fails. Core sim unchanged by design
  (AI/modes/save/simtest preserved); Jolt is dynamic physical layer, NOT the
  skier controller — reported honestly. Single-file build 4.88 MB (gzip 1.30 MB)
  due to wasm-compat inlining.
- No LAP anywhere: HUD POS + COURSE % + TIME + speed + boost + minimap.
- Verify: typecheck PASS, build PASS, simtest md5 018860825230a48d3c9b45574fd2c71d
  BYTE-IDENTICAL, screenshots phase2-{menu,race-start,midrace,midrace2}.png,
  pageerrors [].
- Remaining vs achievable target: mountains still pale faceted cones, forest
  denser than target, spray plume modest in stills, menu artwork flat vs lodge
  render. Next effort if time: mountain shading, menu preview visibility.

## Phase 3 polish (Amrit away; spend spare time on visuals/UI/bugs, no churn)
- Mountains: per-face blue-grey rock facets, snow caps top ~30%, warm sun
  facets, ring haze; sky softened. Snow: whiter piste, corduroy amplitude
  0.10->0.035, blue mainly in shadows, warm sun/hemi, fog softened.
- Forest thinned near piste (extra 46->18/chunk, set back, smaller), pines
  lighter/snowier; chalets closer/bigger/more frequent (145m, 3-4, scale to 2.05).
- Camera closer/lower (back 3.4, height 1.95, FOV 58+), spray pool 3400,
  bigger/softer plume. Control feel/sim untouched.
- Menu: SETTINGS/STATS clipping fixed at 720p + mobile; vista rebuilt
  (faceted peaks, chalets lit windows, village, piste, sun glow); mobile HUD
  overlaps fixed portrait+landscape.
- Bug hunt: career/endless/2P/garage/settings/stats smoke, resize sweep,
  pageerrors [], only known font tunnel/404 console noise. Save key unchanged.
- Verify: typecheck PASS, build PASS 4,895.73 kB gzip 1,305.76 kB, simtest
  md5 018860825230a48d3c9b45574fd2c71d BYTE-IDENTICAL. Playable updated.
- Screenshots: phase3-{midrace,menu,hud-mobile}.png (+phase3a/3b sets).
- Remaining vs target: mountain silhouettes still cones not ridgelines, forest
  denser than target village, spray soft glow in stills, menu flat-shaded SVG.
  Improvements plateauing without new asset pipeline — stopping, no churn.
