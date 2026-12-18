# Biomesss Wild

[Play Wild](https://zubersss.github.io/biomesss-wild/) · [Try one million grains](https://zubersss.github.io/biomesss-wild/?million=1) · [Run the Prairie and Dunes stress test](https://zubersss.github.io/biomesss-wild/?bench=all&million=1)

Wild is an independent mobile browser game and physics playground. The original Biomesss repository remains separate. Run `npm ci`, `npm run build`, then `npm run serve` and open [the local game](http://127.0.0.1:8139/). The build bundles its art, shaders and game code into a single HTML page. Run the tests with Node 24 and `npm test`. The optional browser checks use a locally installed Google Chrome via Playwright.

## Try the world

- Drag on the left to move and on the right to look. The feather switches flight on and off. Rise with the arrow. To descend, look down and move forward. On a keyboard use WASD, F, Space, E and R.
- Open Spells and select a school and action. Adjust the reach below the reticle. Hold the large seal to cast. Slide away from the seal before letting go to send a Whirl or throw a Gather. On a keyboard use Shift during release.
- Pick Ember → Sunfall, aim at a slope, charge and release. Move near the rubble, then use Gravity → Gather and throw it toward a house. Try Blade → Sever halfway up the tower. Raise Keep places a replacement tower. Life → Revive repairs local terrain and buildings.
- Space → Bore opens a passage in sufficiently thick ground. Try Rewind after an edit. Rift places two connected doors. Freefall creates a vertical loop. Portal images are stylized.
- Select the biome name to open the journal. Each biome has one guardian. Time Blade → Riposte just before a shot lands. The journal also controls audio, sky and local saves. Each world uses its own browser storage key. The benchmarks never write your valley.
- [Shoreline practice](https://zubersss.github.io/biomesss-wild/?shore=1) opens a fresh lakeside area without reading or writing your saved valley. Hold Gather and slide up off the seal to throw. Pickups sample droplets on water and loose material on land. A moving bundle checks its path for masonry, guardians, ground, tunnel roofs and the water surface. An impact scatters its held particles. Heavy fragments splash, slow underwater and sink. Reflections respond with ripples and foam. The lake still has a fixed water level.
- A second crater can remove support under settled rubble. Affected fragments wake and settle again. Undisturbed fragments stay asleep. Use `node tools/shore.mjs` to test the actual touch interaction, release and save isolation on both renderers.

## Performance and scope

- The default WebGPU pool contains 196,608 independent slots. `?million=1` requests a million. `?grains=500000` selects a custom limit. On WebGL2 or a failed GPU compute initialization the CPU handles up to 12,288 grains. Use `?gl=1`, `?fps=1`, `?shadow=0` or `?cold=1` to compare. The mobile pixel ratio is capped at 1.5.
- The combined route samples both biomes at a target of 30 fps and reports actual frame intervals, p95, frames over 50 ms, live grains, moving grains, captured grains and submitted points. A slot can be submitted while inactive or outside the camera. A sparse subset also draws as flakes. `node tools/route.mjs million` runs the combined route in desktop Chrome. Results on a PC do not predict phone performance.
- World edits use a 2 m height grid with an extra solid layer for passages. Cuts can destroy the roof. This has geometric limits on overlapping tunnels. Water is a reflecting level surface. Reflection rays sample sky, terrain and the lantern. The rest of the lighting uses a shadow map, ambient light, a point source and the canopy estimates in src/canopy.js.
- Up to 192 terrain fragments and the building pieces use heavier contact physics. Airborne grains collide with terrain and respond to powers. They do not solve all pairwise contacts. In sand and snow, up to 512 sampled paths transfer a bounded volume from real pickup cells to real landing cells. Edits, rubble and vegetation persist in local saves. Airborne grains and active spell timers are transient.
- Rebuild the curved sunflower mesh using the Blender command in tools/sunflower.py. The offline canopy experiment in tools/Wild-canopy.ipynb is optional. The game makes no hosted model or compute API calls.
- Tests include `node tools/grains-smoke.mjs`, `node tools/interaction.mjs`, `node tools/interaction.mjs gl` and `node tools/check.mjs million`. The Chrome checks launch a private test context with local assets.

Three.js is distributed under its MIT license. See [three-license.txt](https://zubersss.github.io/biomesss-wild/three-license.txt).

## Streaming experiment

After building, run `node tools/stream-check.mjs` to connect two local WebRTC peers on the same computer. This sends only the game canvas, issues one Sunfall command over a data channel, checks that a crater produces fragments and records the received video resolution and frame count. No camera, microphone or desktop capture is involved. Chrome needs loopback network access. The experiment has no pairing service or external listener. Its frame rate excludes real Wi-Fi latency and the public preview still runs locally on the device that opens it.
