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

## Production overhaul (2026-12-12 directive + target image)
- Spec: PRODUCTION_SPEC.md. Physics LOCK; Jolt REMOVED (grep zero refs src/package.json), pooled SnowChunks; build 4.90MB -> 1.845MB gzip 464kB.
- Character detail/materials/anim modes lobby/carve/deep/jump/land/boost/brake/recover/victory; camera closer.
- First-person C toggle (Slash P2), layer-2 head hiding, near 0.06, persisted, FP harness screenshot matrix clean; toggle spam/resize tested.
- Dynamic resolution blur fix: floors High .85/Med .75/Low .60, 0.05 steps, hysteresis/cooldown/warmup.
- Boosted jump tuning (Amrit): +4.5 -> +3.0 impulse (normal unchanged; heights ~1.60m normal, ~2.99m boosted vs 3.84 before).
- Bots 4 tiers FSM+utility decision quality, botsim table beginner 103.1/inter 95.3/adv 90.8/elite 88.6 solo avg, 100% completion.
- Environment: ridge mountains, 5 tree/3 rock families, 9 new Sculta families (14 GLBs), gondola line, per-env moods, dual grooves.
- Lobby/garage: animated 3D resort, showroom rotate/zoom, Sculta trophy/gearstand/podium, HUD target panels, ambience+SFX.
- Verify integration: typecheck PASS, build PASS 1,845.02kB gzip 464.18kB, simtest PASS new baseline md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (AI + boosted-jump tuning), NO_JOLT, NO_LAP. Playable updated md5 matches dist.
- Gaps: results screen not screenshot-verified headless; peak/valley moods code-only; forest denser than target; spray soft in stills; FP in-game screenshots harness-based; SFX/FP feel need Amrit check; package-lock still lists jolt until fresh install.

## FP camera fix (parent QA reject, 2026-12-12)
- Root cause: FP gaze stacked model lean quaternion (slope+torso pitch+carve
  roll) + 0.44rad look-down -> camera pitched into snow, no horizon/skis.
- Fix: FP orientation computed explicitly from heading + slope (gaze ~22-28deg
  down, partial slope follow, subtle steer roll, shortest-arc yaw smoothing),
  eye lowered/forward, near plane 0.06 in FP. Body culling in FP: head +
  torso/hips/thigh/shin meshes to layer 2; arms/gloves/poles/boots/skis stay
  visible (air tuck no longer fills frame). Physics untouched.
- In-game 1280x720 proof (scripts/shot-fp.mjs): prod-fp2-{start,carve,air,
  boost,arch,midrace}.png — horizon+course readable, ski tips bottom frame,
  chalets/arch visible, pageerrors []. Headless autopilot crashes sometimes;
  air/boost/arch captures use screenshot-only sim teleport for determinism.
- Forest thinned further near piste (decor 0.78->0.88, clusters set back);
  full-res prod-env-midrace-full.png (1280x720, arch+skier+mountains).
  Chalets visible in FP boost shot; gondolas not in these frames (honest).
- Verify: typecheck PASS, build PASS 1,843.75kB gzip 464.29kB, simtest PASS,
  playable/index.html == dist.

## Resume-check QA round (2026-12-12 23:25 +0545 cron)
- Found stalled 1.5h+ after FP fix (last write 16:03 UTC, no active agents),
  final report/PR update still pending Amrit approval — resumed quality gates
  instead of churning visuals. No GitHub push (approval tap required).
- FP framing gap in prod-fp2-*: ski tips hidden behind boost bar, poles/hands
  not readable. Camera-only fix in race.ts CamRig: gaze base pitch
  0.38->0.40 rad + slope*0.32 (clamp 0.62), eye moved back/up
  (forward +0.14/down 0.22 -> back 0.12/down 0.02). Physics/sim untouched.
- New proof screenshots/prod-fp3-{boost,carve,air}.png (1280x720, in-game,
  scripts/shot-resume-qa.mjs): red ski tips clear the boost bar, course/
  fences/flags/chalets/trees/mountains readable, AIR TIME toast in air shot.
  Honest gap: gloves/poles still only thin lines at frame edges, not clearly
  readable; FP feel still needs Amrit's real-GPU check.
- Results screen finally screenshot-verified: screenshots/prod-results2.png
  (VICTORY panel, standings, rewards, level-up, no overlaps, pageerrors []).
  Reached via screenshot-only teleport to finishS-60 then crossing for real
  (headless game time too slow for a full race); standings times/DNFs in that
  capture are teleport artefacts, UI proof only. Old prod-results.png was a
  mid-race frame, superseded.
- Jolt fully gone incl. lockfile: pruned stale jolt-physics entries from
  package-lock.json (offline npm prune failed ENOTCACHED, manual leaf-dep
  removal, JSON valid, diff = only those lines). Grep NO_JOLT src/package/lock.
- Verify: typecheck PASS, build PASS 1,843.75kB gzip 464.29kB,
  playable/index.html == dist md5 a4b48aeb0fdfab6d1c8c8b00313b0fd5,
  simtest PASS output md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (byte-identical
  to production baseline — physics lock held), NO_LAP UI, pageerrors [].
- Remaining: final report delivery + new branch/PR off main need Amrit
  approval tap (parent handles); SFX/FP feel/real-GPU check his; forest
  denser than target, spray soft in stills, peak/valley moods code-only.
  Schedule stays armed until report+playable delivered and PR updated.

## Resume-check QA round 2 (2026-12-13 01:25 +0545 cron)
- Stalled ~1.5h after round 1, no active agents, final report/PR still pending
  Amrit approval. Closed the last code-only gap: peak/valley env moods now
  screenshot-verified (scripts/shot-env-moods.mjs seeds career medals in a
  throwaway profile only; normal save untouched).
- Defect found in first peak capture: rocks/chalets floating on the steep
  peak side wall (wallK 1.3). Fix (world.ts, visual only): seatY() seats wide
  props at the lowest terrain under their footprint (decor/extra/Sculta rocks,
  chalets); chalets moved to the gentler bench beside the piste
  (hw+6.5..10, was hw+11..24). Recapture: chalets grounded beside piste,
  rocks buried into slope, no floating props in frame.
- screenshots/prod-env-peak.png (Icicle Pass, icy blue, steep walls, flags,
  fences, chalets) + prod-env-valley.png (Powder Basin, purple dusk, gondola
  country, checkpoint arch, air pose, coins) — moods distinct, pageerrors [].
- Verify: typecheck PASS, build PASS 1,843.96kB gzip 464.30kB,
  playable/index.html == dist md5 3e14286ed6dc00ae2fd06708cae42367,
  simtest PASS md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held),
  NO_JOLT, NO_LAP_UI. No GitHub push (approval tap required).
- Remaining: final report delivery + new branch/PR off main (Amrit approval,
  parent handles); SFX/FP feel/real-GPU check his; forest denser than target,
  spray soft in stills. Schedule stays armed until delivered + PR updated.

## Resume-check QA round 3 (2026-12-13 03:25 +0545 cron)
- Stalled ~1h50 after round 2, no active agents, final report/PR still pending
  Amrit approval. Inspected prod-env-peak.png vs production target: a pine
  floated mid-air on the steep peak side wall and dark rock shards protruded
  from the wall. Root causes: decor/extra-forest props placed beyond the
  terrain mesh edge (hw+42; extra forest reached hw+66) and on near-cliff
  slopes (peak wallK 1.3) at analytic centre height.
- Fix (world.ts, visual only; physics/sim/AI/save untouched): slopeAt()
  lateral-steepness gate (pines >1.25, bushes >1.6, decor rocks >1.85
  skipped), decor clamped to hw+40, extra forest to hw+38, pines/bushes
  footprint-seated via seatY, decor rocks sunk 0.35*sc. Obstacle props
  (gameplay collision visuals) untouched.
- Recapture screenshots/prod-env-{peak,valley}.png (1280x720, in-game,
  scripts/shot-env-moods.mjs): floating pine gone, most wall shards gone
  (one small rock outcrop remains mid-left, acceptable), valley trees
  grounded with gondola visible, pageerrors [].
- Verify: typecheck PASS, build PASS 1,844.23kB gzip 464.42kB,
  playable/index.html == dist md5 a386650774de3f9624ad4e9e4f87bdf1,
  simtest PASS md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held),
  NO_JOLT, NO_LAP_UI. No GitHub push (approval tap required).
- Remaining: final report delivery + new branch/PR off main (Amrit approval,
  parent handles); SFX/FP feel/real-GPU check his; forest denser than target,
  spray soft in stills. Schedule stays armed until delivered + PR updated.

## Resume-check QA round 4 (2026-12-13 05:25 +0545 cron)
- Stalled ~1h50 after round 3, no active agents, final report/PR still pending
  Amrit approval. Defect vs target in prod-env-valley.png: ramp face rendered
  as a solid orange slab covering half the piste — 1.3 m orange edge bands +
  full-width lip (u>0.9) interpolating across ~2 m vertex columns.
- Fix (world.ts, visual only; physics/sim/AI/save untouched): dedicated
  columns at stripe boundary, orange edge stripes narrowed to 0.35 m, lip
  line thinned to last 0.8 m, interior snow bands softened
  (0xeaf3ff/0xcfe2f8).
- Recapture screenshots/prod-env-{peak,valley}.png (1280x720, in-game,
  scripts/shot-env-moods.mjs): valley skier airborne over snow-white ramp
  with thin orange lip/edge, coins/chalets/arch readable; peak grounded
  chalets/rocks, pageerrors [].
- Verify: typecheck PASS, build PASS 1,844.23kB gzip 464.42kB,
  playable/index.html == dist md5 aec03d8913b7e5536b5511303f110bb7,
  simtest PASS md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held),
  NO_JOLT. No GitHub push (approval tap required).
- Remaining: final report delivery + new branch/PR off main (Amrit approval,
  parent handles); SFX/FP feel/real-GPU check his; forest denser than target,
  spray soft in stills. Schedule stays armed until delivered + PR updated.

## Resume-check QA round 5 (2026-12-13 07:25 +0545 cron)
- Stalled ~1h55 after round 4, no active agents, final report/PR still pending
  Amrit approval. Closed the last spec QA gap with no production proof: mobile.
  New scripts/shot-prod-mobile.mjs captures portrait 390x844 lobby/garage/
  course-select/race HUD (screenshots/prod-mobile-*.png), pageerrors [].
- Defects found: single-player touch pads totalled 414px on a 390px screen —
  BRAKE/BOOST overlapped steer-right; boost cells squished into ovals;
  garage name plate ran under the rotate buttons; header subtitle unreadable
  over bright snow and truncated beside the coin panel.
- Fix (UI/CSS only; physics/sim/AI/save untouched): touch pads scale .8 into
  the viewport on <=640px (single + versus), boost bar 10 cells + wider pill
  shifted clear of the speedo on touch, name plate constrained left of the
  rotate buttons, header subtitle semibold with dark halo, store sub shortened
  to "Drag to rotate". Recapture: pads separated, cells readable rectangles,
  name plate clear of buttons, subtitle readable.
- Verify: typecheck PASS, build PASS 1,844.78kB gzip 464.56kB,
  playable/index.html == dist md5 6f23d740bdc48f7311ed8010c4d2a7b7,
  simtest PASS md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held),
  NO_JOLT, NO_LAP_UI. No GitHub push (approval tap required).
- Remaining: final report delivery + new branch/PR off main (Amrit approval,
  parent handles); SFX/FP feel/real-GPU + real-device touch check his; forest
  denser than target, spray soft in stills, mobile lobby outfit row below
  the fold (scrolls). Schedule stays armed until delivered + PR updated.

## Resume-check QA round 6 (2026-12-13 09:25 +0545 cron)
- Stalled ~2h after round 5, no active agents, final report/PR still pending
  Amrit approval. Closed the last unmeasured spec gate: performance.
  New scripts/perf-prod.mjs measures draw calls/tris per quality tier
  mid-course (1280x720, headless SwiftShader; calls/tris GPU-independent,
  fps is a software-raster floor only, not a real-GPU claim).
- Before: low 387 calls/173k tris, medium 612/382k, high 685/512k.
  Breakdown: ~600 BoxGeometry meshes (6 detailed skiers), every tiny skier
  detail (grip ridges, grooves, straps, buckles, steel edges) cast into the
  shadow map, re-drawing ~half the racer meshes for shadows a 1024-2048px
  shadow map cannot resolve.
- Fix (skierModel.ts, visual only; physics/sim/AI/save untouched): shadow
  casting gated on geometry bounding-sphere radius >= 0.085 m — body, limbs,
  head, skis, poles still cast; sub-9cm detail does not.
- After: low 389/173k (shadows already off, unchanged), medium 518/378k
  (-15% calls), high 595/509k (-13% calls), pageerrors [] all tiers.
  screenshots/prod-perf-midrace.png confirms skier/tree shadows intact.
- Verify: typecheck PASS, build PASS 1,844.95kB gzip 464.65kB,
  playable/index.html == dist md5 82f18160cae5157fa8b91132eae27919,
  simtest PASS md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held),
  NO_JOLT, NO_LAP_UI. No GitHub push (approval tap required).
- Remaining: final report delivery + new branch/PR off main (Amrit approval,
  parent handles); SFX/FP feel/real-GPU + real-device touch check his; forest
  denser than target, spray soft in stills, mobile lobby outfit row below
  the fold (scrolls). Schedule stays armed until delivered + PR updated.

## Resume-check QA round 7 (2026-12-13 11:25 +0545 cron)
- Stalled ~2h after round 6, no active agents, final report/PR still pending
  Amrit approval. Target comparison: giant decor pine crowns intruded over
  the piste/frame edges and forest read as a wall hiding village/gondola.
- Fix (world.ts, visual only; obstacle pines/physics/sim/AI/save untouched):
  near-piste decor thinning 88%->93% within hw+20, decor pine scale
  0.88->0.72, extra-forest clusters: clearing band 30%->42%, min offset
  hw+16->hw+20, trees/cluster 3-7->3-6, scale 0.85-2.1->0.7-1.6.
- Proof screenshots/prod-forest-r7-a.png (1280x720, scripts/shot-forest-r7.mjs):
  open piste vista, chalets/gondola/flags readable, no crown intrusion,
  pageerrors []. (r7-b is a crash into an obstacle pine at the teleport
  spot, not decor.) Mid-race tris 290k at that spot.
- Verify: typecheck PASS, build PASS 1,844.95kB gzip 464.65kB,
  playable/index.html == dist md5 5a0baa25b3377c5ed5fcc511699855b1,
  simtest PASS md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held),
  NO_JOLT. No GitHub push (approval tap required).
- Remaining: final report delivery + new branch/PR off main (Amrit approval,
  parent handles); SFX/FP feel/real-GPU + real-device touch check his; spray
  soft in stills, mobile lobby outfit row below the fold (scrolls).
  Schedule stays armed until delivered + PR updated.

## Resume-check QA round 8 (2026-12-13 13:25 +0545 cron)
- Stalled ~1h55 after round 7, no active agents, final report/PR still pending
  Amrit approval. Closed the last mobile gap: SELECT OUTFIT panel cut off
  below the fold at 390x844 (prod-mobile-lobby.png).
- Fix (index.css only, portrait <=640px & height>=641px; physics/sim/AI/save
  untouched): compact logo/menu buttons/stats/outfit spacing. Measured:
  outfit panel bottom 800/844, menu scrollHeight == clientHeight (no scroll),
  all 7 menu buttons 50px touch height, pageerrors [].
- Proof screenshots/prod-mobile-lobby-r8.png (390x844 @2x,
  scripts/shot-mobile-lobby-r8.mjs): full lobby incl. Alpine Blue/Team Red/
  Store outfit tiles on one screen.
- Verify: typecheck PASS, build PASS 1,845.70kB gzip 464.79kB,
  playable/index.html == dist md5 b529f333309e9671b6960ca130d3630a,
  simtest PASS md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held),
  NO_JOLT, NO_LAP_UI. No GitHub push (approval tap required).
- Remaining: final report delivery + new branch/PR off main (Amrit approval,
  parent handles); SFX/FP feel/real-GPU + real-device touch check his; spray
  soft in stills. Schedule stays armed until delivered + PR updated.

## Resume-check QA round 9 (2026-12-13 15:25 +0545 cron)
- Stalled ~1h45 after round 8, no active agents, final report/PR still pending
  Amrit approval. Tackled last visual gap: spray soft/invisible in stills vs
  target's shaded crystalline carve spray.
- Root causes (visual only; physics/sim/AI/save untouched): (1) spray emitted
  near-stationary, so plume fell behind the ~3.4 m chase camera in ~0.14 s;
  (2) white mist sprites 1.4-3.4 m wide = soft aura, no contrast on white snow;
  (3) Sprays.update z-drag statement was swallowed by a trailing comment.
- Fix (race.ts/scenery.ts): particles carry 60-82% of skier forward speed,
  lower arc, mist sprites 0.36-0.86 m, ~55% dense blue-shadow grains
  (0.16-0.38 m, alpha 0.9, tight expansion), harder fragment core, emission
  rate up (v*3.4 + slide*8.5 + boost 170), z-drag restored. Chunk experiment
  (bigger/longer-lived/boost-roost) produced floating boulders in proof shots
  and was reverted to smaller/shorter/carve-only chunks.
- Proof screenshots/prod-spray-r9-{carve,boost}.png (1280x720, in-game,
  scripts/shot-spray-r9.mjs): blue grains read at ski level/sides, no boulders,
  no aura, pageerrors []. Honest: still modest in headless stills (dt clamp +
  24/frame emit cap understates 60 fps motion); real-GPU feel is Amrit's check.
- Verify: typecheck PASS, build PASS 1,845.87kB gzip 464.84kB,
  playable/index.html == dist md5 691b3eb1f5e3fd9779de64a570346d6a,
  simtest PASS md5 6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held),
  NO_JOLT, NO_LAP. No GitHub push (approval tap required).
- Remaining: final report delivery + new branch/PR off main (Amrit approval,
  parent handles); SFX/FP/spray feel + real-GPU/real-device check his.
  Schedule stays armed until delivered + PR updated.

## Performance round (2026-12-13, Amrit playtest: slow load/clicks, not smooth)
- Profiled first (scripts/perf-load.mjs, headless SwiftShader + CPU throttle):
  Play visible 5307ms (7394 @4x), long tasks to 4.6s; click handlers 0-2ms
  sync but 2-frame wait 5.5s (lobby frame cost); race 552 draw calls,
  1042 geometries, 75 programs.
- Load: async Google Fonts (was render-blocking), inline boot splash,
  lobby built after menu paint on idle + staged courtyard construction
  (7 idle stages, same rng/scene), compileAsync shader warm-up (lobby+race),
  GLB name/precision prune (-35KB src), staggered GLB parses (lobby 10,
  world 14, one per 40-50ms slot), race construction deferred 2 frames
  behind loading overlay. Play visible 440ms (1193 @4x), FCP ~340ms,
  heap 40->15MB at load. Bundle 1845.87->1815.03kB gzip 464.84->453.92kB.
- Clicks: skier setLook cache (skip rebuild when unchanged), garage/App
  rebuild deferred 1 frame with stale-cancel, backdrop-blur 14/12px->6px
  (panels ~80% opaque, look unchanged in screenshots), full-screen dim
  blur removed. Sync handler still 0-2ms; frame wait ~5.5s->~4.1s headless
  (SwiftShader floor; real GPU far lower).
- Frame: skier static meshes merged per rig group by material + material
  cache (boot excluded, animated) -> race draw calls 552->309-318 (-44%),
  geometries 1042->585-623; lobby 30fps menu pacing (garage drag 60),
  lobby shadow map every 3rd frame, race shadow every 2nd frame, lobby
  DPR cap medium 1.3->1.15, HUD Speedo/Boost/Pos memoized on rendered
  fields, minimap geometry memoized, per-frame Vector3 alloc removed.
  DPR dynamic scaler untouched (no blur regression).
- Verify: typecheck PASS, build PASS 1815.03kB gzip 453.92kB,
  playable==dist md5 32495816ffd01917bd4215255e740bd8, simtest PASS md5
  6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held), NO_JOLT, no laps,
  screenshots perf-{lobby,garage,race,mobile}.png visually checked
  (look unchanged), pageerrors []. No GitHub push (parent handles).
- Honest: headless SwiftShader frame ms (seconds) is a software-raster
  floor, not a real-GPU claim; remaining load long task ~3s headless is
  first-render shader compile in SwiftShader. Real-device smoothness is
  Amrit's check; if still slow, next lever is quality default auto-detect.

## Full mobile responsive round (2026-12-20, Amrit mobile playtest)
- Before audit (scripts/shot-responsive.mjs, measured bounds): phone landscape
  844x390 centre-50% HUD occupancy 26.7%, boost wrap 240x42 at y=166 dead
  centre, steer pads 92px, jump 104px. Portrait/tablet before shots saved.
- Fix: touch pads 68 steer / 76 jump / 60 boost / 56 brake (56/52 versus),
  semi-transparent corners w/ safe-area insets; boost slim bottom-centre bar
  (30-34vw landscape, 54vw portrait above pads, 10px cells); speedo 76-84px
  above steer; compact POS/TIME panels short screens; toasts clear; menus
  scroll/fit, buttons >=44px, lobby side panel hidden short-landscape.
- Fullscreen button in lobby top bar + pause menu (toggleFullscreen helper,
  landscape orientation lock attempt, graceful fail, hides if unsupported;
  settings toggle already existed).
- After audit: centre occupancy phone-land 1.4%, portrait 0%, tablet 1.7%;
  overlaps none (portrait/tablet), offscreen none. Screenshots
  after2-{phone-land,phone-land2,phone-port,tablet}-{lobby,race}.png visually
  checked: centre clear, skier/course visible, pads corners.
- Verify: typecheck PASS, build PASS 1819.60kB gzip 454.77kB, playable==dist
  md5 ffc87e18b7f575fdd06042cc53c76c99, simtest PASS md5
  6cd940f6d15b2bb7ecf2d4a57487dba0 (physics lock held). Desktop screenshot
  capture timed out headless (SwiftShader slowness); desktop CSS unchanged
  except min-height 44px buttons. No GitHub push (parent handles).
- Honest: real-device touch/fullscreen feel is Amrit's check; portrait pads
  now full size after removing old .8 scale (post-audit CSS, same layout).
