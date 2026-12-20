# Wild Nightfall

[Visit the Moon Garden](https://zubersss.github.io/biomesss-wild/nightfall/?garden=1) · [Compare dusk](https://zubersss.github.io/biomesss-wild/nightfall/?garden=1&sky=1)

Start among the floating lilies. Try a gust across the bridge, freeze the water at its source, then melt it with a Sun vent. The garden is a practice scene with saving disabled.

[Play Nightfall](https://zubersss.github.io/biomesss-wild/nightfall/) · [Try one million grains](https://zubersss.github.io/biomesss-wild/nightfall/?million=1) · [Run the Prairie and Dunes stress test](https://zubersss.github.io/biomesss-wild/nightfall/?bench=all&million=1)

Read the [review and implementation plan](ROADMAP.md). For a quick lighting test, open the [moonlit shore](https://zubersss.github.io/biomesss-wild/nightfall/?shore=1&sky=2) or [the same shore with the moving mirror off](https://zubersss.github.io/biomesss-wild/nightfall/?shore=1&sky=2&mirror=0). The preview stores progress separately from the original Wild game.

Wild is an independent mobile browser game and physics playground. The original Biomesss repository remains separate. Run `npm ci`, `npm run build`, then `npm run serve` and open [the local game](http://127.0.0.1:8139/). The build bundles its art, shaders and game code into a single HTML page. Run the tests with Node 24 and `npm test`. The optional browser checks use a locally installed Google Chrome via Playwright.

## Try the world

- Drag on the left to move and on the right to look. The wing switches flight on and off. Rise with the arrow. To descend, look down and move forward. On a keyboard use WASD, F, Space, E and R.
- Tap the icons above the pad to choose a power. Tap the selected icon again to cycle its actions. The dots change pages. The sword brings up blade actions and the sun selects Lantern or Sunshift. Open Spells for all 45 named actions. Drag the upright slider from 4 to 50 m. Hold the large pad to charge. Slide up to throw forward, sideways to redirect, or release gently to drift. Keyboard users hold R and release with Shift to throw.
- Hold Gather over water, then throw onto dry ground. Use Water on a fresh crater, freeze the pool with Ice and strike it with heavy debris. A gust moves surface water. Try flying to the Jade wheel from the journal, directing a gust at the sails, then cutting its support.
- Run through the flower beds at spawn. Stems bend, coloured petals fly and a wave travels through adjacent flowers. Use Bloom to restore a damaged field. Sound turns on with the first interaction and can be muted in the journal.
- Pick Ember → Sunfall, aim at a slope, charge and release. Move near the rubble, then use Gravity → Gather and throw it toward a house. Try Blade → Sever halfway up the tower. Raise Keep places a replacement tower. Life → Revive repairs local terrain and buildings.
- Space → Bore opens a passage in sufficiently thick ground. Try Rewind after an edit. Rift places two connected doors. Freefall creates a vertical loop. Portal images are stylized.
- Select the biome name to open the journal. Each biome has one guardian. Time Blade → Riposte just before a shot lands. The journal also controls audio, sky and local saves. Each world uses its own browser storage key. The benchmarks never write your valley.
- [Shoreline practice](https://zubersss.github.io/biomesss-wild/nightfall/?shore=1) opens a fresh lakeside area without reading or writing your saved valley. Hold Gather and slide up off the seal to throw. Pickups sample droplets on water and loose material on land. A moving bundle checks its path for masonry, guardians, ground, tunnel roofs and the water surface. An impact scatters its held particles. Heavy fragments splash, slow underwater and sink. Reflections respond with ripples and foam. The lake still has a fixed water level.
- A second crater can remove support under settled rubble. Affected fragments wake and settle again. Undisturbed fragments stay asleep. Use `node tools/shore.mjs` to test the actual touch interaction, release and save isolation on both renderers.

## Fourth quick page

The dots next to the pad switch pages. You can also use Shift and the indicated number.

| Key | Power | Try it |
| --- | --- | --- |
| 1 | Faultline | Aim through a ridge to open a chain of fractures. Pour water into the new channel. |
| 2 | Slipstream | Send a moving gust across petals, rubble or a lake full of lilies. |
| 3 | Sun vent | Thaw an icy stream and jump into its rising column. |
| 4 | Glow swarm | Lead fireflies through a meadow to pollinate flowers. Watch where the animals go. |
| 5 | Rain bridge | Cast on liquid, then choose an outlet within 64 m. Wind bends the stream. Freeze either end to interrupt it. |

## Master pad shortcuts

| Selected action | Hold and slide | Double tap | At 4 m |
| --- | --- | --- | --- |
| Gather | Throw | Lift | Black hole |
| Whirl | Moving whirlwind | | |
| Flame | Fireball | Quench | |
| Bloom | Overgrowth | Revive | Giant trees |
| Slow time | Slide down to rewind | | |
| Skystrike | | Ball lightning | |
| Lantern | | Sunshift | |
| Ice | | Frost nova | |
| Rift | | Freefall | |

## Performance and scope

- WebGPU starts with 196,608 slots for coarse pointers and 500,000 for fine pointers. `?million=1` requests a million. `?grains=500000` selects a custom limit. On WebGL2 or a failed GPU compute initialization the CPU handles up to 12,288 grains. Use `?gl=1`, `?fps=1`, `?shadow=0` or `?cold=1` to compare. The pixel ratio is capped at 1.5 and the drawing buffer at 2,304,000 pixels. Add `?aa=1` to request multisampling.
- The combined route samples both biomes at a target of 30 fps and reports actual frame intervals, p95, frames over 50 ms, live grains, moving grains, captured grains and submitted points. A slot can be submitted while inactive or outside the camera. A sparse subset also draws as flakes. `node tools/route.mjs million` runs the combined route in desktop Chrome. Results on a PC do not predict phone performance.
- Each biome covers 4,096 × 3,840 m. World edits use a 2 m height grid with an extra solid layer for passages. Cuts can destroy the roof. This has geometric limits on overlapping tunnels. The lake is a fixed reservoir. A bounded shallow-water layer carries rain and meltwater across edited ground, with 6,400 active samples and saved depth and ice. Reflection rays sample sky, terrain and the lantern. Near water, an optional clipped mirror adds moving geometry. Toggle Water mirrors in the journal or initialize without it using `?mirror=0`. The sky switches to the hand-tinted gradient with `?air=0`. The Colab calculations in `tools/nightfall-sky.py` are stored in `src/skylight.js`. The device computes terrain bounce, ridge occlusion, nearby shadows, fire and lamp lighting.
- Up to 192 terrain fragments and the building pieces use heavier contact physics. Airborne grains collide with terrain and respond to powers. They do not solve all pairwise contacts. In sand and snow, up to 512 sampled paths transfer a bounded volume from real pickup cells to real landing cells. Edits, rubble and vegetation persist in local saves. Airborne grains and active spell timers are transient. Fine debris can drift for up to a minute, subject to recapture, collisions and slot reuse.
- Rebuild the curved sunflower mesh using the Blender command in tools/sunflower.py. The offline canopy experiment in tools/Wild-canopy.ipynb is optional. The game makes no hosted model or compute API calls.
- Tests include `node tools/grains-smoke.mjs`, `node tools/interaction.mjs`, `node tools/interaction.mjs gl` and `node tools/check.mjs million`. The Chrome checks launch a private test context with local assets.

## Reproducing this branch

Run `npm ci`, `npm run build` and `npm test`. For the new browser checks install a current Chromium headless shell and set `CHROME` to its executable if it is outside Playwright’s cache. Run `node tools/valleys.mjs gl` and `node tools/valleys.mjs gpu` for the two renderers. Use `node tools/habitats.mjs gl` or `node tools/habitats.mjs gpu` to check all four biomes at phone-sized viewports. The tests serve the bundled file in an isolated context and keep screenshots in `captures/`. The GPU test requests Vulkan with SwiftShader for headless Linux. For fixed views use `node tools/look.mjs prairie gl=1 walk lake sky vane river`.

The included compressed assets are enough to build. To reproduce them from the [original Biomesss revision](https://github.com/zubersss/biomesss/tree/69ff6e8d941d56e8a92328605e76dbd1223a944d), run `node tools/import-weather.mjs ../original` with that checkout present. The script copies `site/assets/aaa/waterpack_v1.bin.gz` and extracts the sculpt, detail and weather channels of `site/assets/clouds/cloudpack_v4.bin.gz`. The mobile icons and layout in `src/power-pad.js` and `src/game.css` were adapted from its `src/ui/touch.js` and `site/index.html`.

To regenerate the precomputed wave focus, run `python tools/caustic-reference.py --bake assets/wave-focus.gz` with NumPy installed after importing the weather data. The build inserts this channel into the existing water texture. [Nightfall's handoff](HANDOFF.md) lists the optical checks and interactive water tests.

Three.js is distributed under its MIT license. See [three-license.txt](https://zubersss.github.io/biomesss-wild/nightfall/three-license.txt).

## Streaming experiment

After building, run `node tools/stream-check.mjs` to connect two local WebRTC peers on the same computer. This sends only the game canvas, issues one Sunfall command over a data channel, checks that a crater produces fragments and records the received video resolution and frame count. No camera, microphone or desktop capture is involved. Chrome needs loopback network access. The experiment has no pairing service or external listener. Its frame rate excludes real Wi-Fi latency and the public preview still runs locally on the device that opens it.
