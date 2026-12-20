# Wild Nightfall • desktop handoff

Resume development of **zubersss/biomesss-wild** on branch **codex/wild-living-valleys**. The game code at the pause is commit `dc0041cd79df0cf7b96cdefe983ead7bb62d1a46`. This file records exactly where work stopped. If the branch has advanced, keep later changes. Check local changes before switching branches.

## Start here

```sh
git clone --branch codex/wild-living-valleys https://github.com/zubersss/biomesss-wild.git
cd biomesss-wild
npm ci
npm run build
npm test
npm run serve
```

If you have a checkout already, fetch the branch and work from it. If using the archive, extract it and start at `npm ci`. Node 24 was used. After the build, open `http://127.0.0.1:8139/?demo=1&sky=2` for the night meadow, or add `&shore=1` for the lakeshore. Demo and shore modes disable saves. Add `&gl=1` for WebGL2. All runtime art and packed assets are in this repo. The project bundles into `dist/index.html`. Generated files, dependency folders and screenshots are excluded from Git.

## Next work in priority order

1. **Finish dynamic reflections.** The standalone draft in `src/reflection.js` is present but has no callers and has never been rendered. First inspect `createReflection`, `reflectView`, `src/light.js` and the draw loop in `src/main.js`. The active shader already traces a reflected ray against a sliding height map and shades the sky, clouds, waves and lantern. Preserve that fallback. Add the reflected camera for moving geometry and blend its sample only near the selected water level. Mark sky and lake with `userData.noMirror`, exclude runoff and any object sampling the same render target, and capture after scene updates just before the main render. Check render target initialization on dry frames, projection handedness, clipping above and below the waterline, and WebGPU versus WebGL texture orientation. Include a way to disable the extra pass on slower devices. Check that terrain and grain updates both consume local edit bounds efficiently.
2. **Test and tune lighting.** Look at the traveller, moon, fire, windows, lightning and moving lilies on the lake and in raised inland pools. Check for flickering between two bright windows, floating lights after destruction, and night readability in all biomes. Look for terrain light seams after large craters or crossing tile boundaries. The newest terrain shading changes need browser coverage. The shader and planar mirror are a hybrid approach. Full-scene hardware ray tracing remains unimplemented.
3. **Review play and performance.** Preserve the sandbox as the top priority, then the artistic landscape and responsive flower fields. Verify all five new powers through the third quick page and full wheel. Check portals at right angles, hill and passage cameras, save/load/rewind, charged throws, ice breakup, village destruction and wildlife response. Check repeated casts for exhausted instance buffers and make sure frozen plants absorb heat consistently. Test actual phone performance if available. Software GPU frame rates do not measure phone performance.
4. **Finish delivery.** Update README and ROADMAP after integration. Rebuild, run the full suite and check both renderers. Deliver the playable offline build with the Three.js license, source and an honest visual review. Keep work on this branch unless the user requests a merge. The separate original Biomesss repo was used for reference and remains unchanged.

## What is already in the checkpoint

- Four 4,096 × 3,840 m biomes, 15 times the original area. Original Biomesss cloud and water packs and touch controls were integrated in the earlier branch. Do not redo those ports.
- `src/illumination.js`, `light.js` and `terrain.js` add a star field, moon, auroral sky, window and fire light, fireflies and eight-direction terrain occlusion with colored bounce. The latter uses live height data.
- `src/nature.js`, `magic.js`, `controls.js` and `power-pad.js` bring the total to 40 spells. Light has Aurora (night updraft) and Moon lilies (drifting lights). Tide has Wellspring (flowing water) and Prism reef (editable stepping stones). Life has Briar net (snaring rubble). Nature sites are capped at 80 and support save and rewind.
- Water conducts lightning along connected wet cells. Ice blocks it. Wind moves water, fire and floating debris. Rain quenches and regrows vegetation. Vines catch debris and burn. The main lake is a fixed reservoir and inland water is limited to 6,400 samples. The nearest planted net controls the physics field while idle.
- `hero.js`, `guardian.js` and `life.js` include a 78-joint traveller with planted boots and folding feathers, four articulated guardians and a shared rig for villagers, deer and birds. Nearby grass in prairie and jungle increased from roughly 30 to 95 blades/m² with view culling. Terrain triangles, camera collisions, icy movement, swimming drift, portals, spell aiming and rigid contacts received fixes.

## Verification and limits
- At the code checkpoint, `npm run build` succeeded and `node --test --test-isolation=none tests/*.test.mjs` passed all 95 tests on Node 24.22.3. This does not exercise the unconnected reflection draft.

- A headless Chromium WebGPU run of `tools/valleys.mjs gpu` exercised all 40 spells with zero reported errors, plus travel, saves and water impacts. This preceded the final terrain shading edits. The reflection draft was never wired into that build.
- With Playwright Chromium available, run `node tools/valleys.mjs gpu`, `node tools/valleys.mjs gl`, `node tools/habitats.mjs gpu` and `node tools/habitats.mjs gl`. Set the CHROME environment variable to a compatible Chromium executable if needed. For fixed shots use `node tools/look.mjs night 'gl=1&sky=2' sky lake`. Inspect the generated images under `captures/`.
- The user offered Google Colab compute for lighting. No Colab connector was available here, the browser was signed out and no units were used. Desktop access is independent. If available, use Colab for useful offline light calculations or validation. Live rendering still runs on the player's GPU. The project builds without Colab.
