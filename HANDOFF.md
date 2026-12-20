# Wild Nightfall

Develop on [codex/wild-living-valleys](https://github.com/zubersss/biomesss-wild/tree/codex/wild-living-valleys). The desktop integration continues from dc0041c. See [the roadmap](ROADMAP.md) for simulation limits.

## Run

Use Node 24, install with `npm ci`, then run `npm run build` and `npm run serve`. The offline distribution needs `dist/index.html` and `dist/three-license.txt`. Three.js, the weather packs and lighting data are bundled. Colab is optional for rebuilding the sky tables.

- [Moon Garden](https://zubersss.github.io/biomesss-wild/nightfall/?garden=1) starts an interactive night scene with lilies, an aurora, a steam vent, fireflies and a bridge. Practice modes leave progress alone.
- [Play](https://zubersss.github.io/biomesss-wild/nightfall/) stores progress per biome under `nightfall.1.`. The root Wild game keeps its previous save keys.
- [Combined phone route](https://zubersss.github.io/biomesss-wild/nightfall/?bench=all) includes the Prairie and Dunes. Compare `mirror=0` at the shore for devices with limited GPU headroom.

## Integrated

### Original and Wild variants, Dec 20

- [High quality with the million-grain pool](https://zubersss.github.io/biomesss-wild/nightfall/?quality=high&million=1) enables antialiasing, a 2048² shadow map, 32 main cloud samples, 24 lower-bank samples, 12 for reflections and the larger mirror. The canvas still caps at 1.5 device pixels per CSS pixel. `aa=0` switches off multisampling independently. High settings carry a real GPU cost. Use `node tools/route.mjs high million` to test the desktop phone profile. The player's own benchmark is the authority on Samsung frame pacing.
- Tap the selected Gravity or Storm icon to alternate between I and II. I keeps the original power gestures. II is also selectable in Spells as Wild Gravity and Wild Storm. Only those two Nightfall alternatives remain. The book lists nine spells and the wheel provides 41 choices including related modes. Q opens Spells. E and R cast. Tab or P switches pages. C descends while flying. The fast flight button is still independent.
- Wild Gravity pulls immediately, compacts a heavier parcel and adds more local grains. Hold up to 1.35 seconds and release gently to drift or flick to throw on an arc. Wild Storm follows on release or travels on a flick. A gust moves nearby foliage, water and grains. A leader can strike a roof before reaching the water underneath. Fireballs are swept from the glove and respond to wind, gravity, time and water.
- Long shadows now use four additional sun and moon samples to a maximum 512 m north. Gameplay edits invalidate only projected shadow receivers on existing tiles. The outer ranges keep shape and relief in aerial perspective. Use `ridgelight=0` to compare shorter probes and the original far haze, or `branchcrown=0` to compare closed crowns with the new branch geometry. Neither toggle changes world collision.
- `node tools/dual-powers.mjs` and `node tools/dual-powers.mjs gl` test the new choices through real input, count held particles, check storm tracking and verify that High survives a biome change. The tests use isolated local browser contexts.

### Biomesss powers and the living prairie, Dec 20

- [Practice casting](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1) with two elemental pages, sword, sun and nine-spell book. There are 39 original selections, counting modes, and two Wild variants. The controls and timing come from Biomesss at `63970cd`. Casts use the traveller's animated glove. The other Wild-only spells are absent from both the selector and cast dispatch. Saved natural objects such as lilies in the practice garden still work.
- On a keyboard use 1–5 to select, P for the next page, G for sword, L for Light, R to cast and arrows to steer. A stroke before 450 ms steers immediately. Hold first, then slide to send a charged spell. A second tap within 350 ms activates the alternate action on Gravity, Storm, Bloom, Light or Fire. Keep Gravity or Bloom still at the minimum size for 2.2 seconds for a black hole or giant trees.
- A sideways early Gravity stroke pulls into the reticle. Gravity fields last 30 seconds. Tap Storm for Skystrike, hold for weather and double tap for ball lightning. Tap Space to blink, hold to fold a path or pull down to stretch it. Time changes the pace of objects in its zone. Rewind restores the last recorded world edit. It does not replay the entire simulation.
- Wide Bloom and Revive spread in 32 m tiles, with saveable progress. Large winds influence existing grains over their full disk. Ground interaction for wide weather resolves near the visitor, with a 50 m water brush and a 125 m wind brush. The water simulation retains its 6,400-cell limit. A whole-map climate does not simulate every puddle at once.
- The prairie has 40% more blades nearby and 31% more in the middle distance with the same grass draw count. The aerial field uses wind-dependent cover. [Fly at 300 m](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1&alt=300) to check distant trees, smoother terrain normals and the extended ridgelines. [Compare the sky](https://zubersss.github.io/biomesss-wild/nightfall/?outlook=1&alt=590&sky=1) with `airlight=0` to disable projected shade and the aerial light fit.
- Build the sky table offline with `node tools/sky-veil.mjs`. Use `--check` to compare against denser reference integration. The default near cloud bank uses 16 samples per vertex while flying through it. High-altitude terrain smooths the normal on coarse interior vertices. The 2 m shared edge and fan samples keep the same lighting after an edit.

### Fast Flight, cloud interaction and the distant valley

- Tap the double chevrons above the wing or press **B** to start Fast Flight. Tap again to cruise. The wing or **F** lands. The joystick and rise button still steer and ascend. Velocity builds smoothly toward 120 m/s forward or 84 m/s up. The collision probes subdivide the motion. The new hood, sleeves and back folds use one 5,312-triangle skin with 71 joints.
- [Try the clouds at dusk](https://zubersss.github.io/biomesss-wild/nightfall/?outlook=1&alt=278&sky=1). Try Whirl, Gather, Wind, Fire and Rain with the camera tilted up. Whirl opens a spiral, Gather pulls vapour in, Wind shears it, Fire evaporates it and Rain thickens it. When released, the wake blows across the field and fades. These are local deformations of one active region of a 3D field. Weather and time of day control the volume lighting. The water traces that same sky from the surface. At 420–620 m the camera can enter a bank and the moisture around the eye also dims the landscape. [Sky without clouds](https://zubersss.github.io/biomesss-wild/nightfall/?outlook=1&cloudlight=0) is the control.
- The old cell atlas is retired. Run `node tools/vapor.mjs` to regenerate `assets/vapor.gz`. The new continuous texture stores moisture plus three directional transmittances. A100 cell 47 compared 288 cases with higher resolution references. Two byte probes and the average density agree with the independent JS bake. The selected 24-tap, 1.6 exponent, 0.3 wetness bake trades some accuracy in heavy weather for a single 3D lookup. Cell 48 tested 512 flight configurations. The main view uses 20 intervals weighted toward cloud base. Reflections use eight. Samples are bounded toward the horizon to reduce banding. There is no extra fullscreen pass.
- [Fly above Prairie at 300 m](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1&alt=300). Grass has 14 tips per near tuft instead of 10 on the same triangle budget. The far tier recedes into wind-lit ground by 262 m. Tree coverage tapers out to 1,240 m on Prairie and Dunes, with shorter ranges in foggier biomes. Distant foothills meet the editable edge at every two metres. They are scenery outside the physics map. New mountain silhouettes continue behind them.
- The local terrain probe now integrates blocked sky relative to the slope. A100 cell 45 tested 192 synthetic height fields. Held-out RMS for diffuse occlusion fell from 0.0518 to 0.0145 with the same number of height taps. Cell 46 tested 896 lighting conditions. The moon now samples between grid nodes and an edit invalidates both contributing taps. These are numerical comparisons with idealized height fields.
- Both sound beds and contact sounds are generated locally with filtered, irregular noise. The master gain fell from 0.42 to 0.115. Footstep timing, weather, powers, immersion and shelter affect the mix. The browser test records Web Audio levels directly. The user's speaker volume is independent.
- Lightning has distance-delayed thunder. Animals turn toward it, steer away from recent strikes and move if their windbreak falls. A nearby facing ridge can return one softer rumble. Only audible thunder triggers the terrain queries. Mute and pause cancel pending returns.
- The debris renderer limits instance updates to changed ranges and skips distant intact buildings on relevant queries. Recording the Three.js upload queue showed 48% fewer instance bytes during collapse and 64% fewer in the five-blast fixture. This measures transfers only. Airborne grains inside a verified 48 m patch skip unnecessary surface lookups. The 4,096-grain comparison reads back identical buffers with and without this shortcut on each renderer.

### Water contact, trees and disrupted meadows

- [Try the shoreline](https://zubersss.github.io/biomesss-wild/nightfall/?driftwood=1). Look for the narrow shadow under each floating trunk, then cast Gather and throw. Long pieces make broad wakes. The sway of a fragment and the pitch of its splash depend on the material and the water around it. Splashes reuse the four existing wave slots. The audio mixer keeps the existing voice ceiling. Rain quiets under a vault and in high flight.
- Loose leaves and timber chips dip into moving water, ice rises, sand sinks, sparks go out and ice sheets support sliding grains. Whirl, Gather and Lift can move the same grains again. The lake and edited pools use the same watershed. A 16 m page directory shares ice and currents with WebGPU. Stream depth is quantized to millimetres up to 32.767 m and flow to 4 cm/s. This is a one-way contact approximation. Individual particles do not displace water volume. Large impacts do. The real-time simulation uses the mean surface and leaves small waves to shading.
- The A100 tested 144 combinations of wave strength, flow direction, entry speed and material, plus 42 convergence checks. Cell 40 tests the final pressure rule on held-out trajectories. At 30 Hz, combined radial and height RMS against the moving-wave reference was 7.06 cm. On the independent 480 Hz flat-water reference, XYZ RMS was 4.99 cm across the 24 inputs run at 30 Hz. These compare numerical models, not measured physical substances.
- The twelve tree meshes now sample sixteen sky directions per vertex at creation. The bake keeps area-weighted colour energy stable for each mesh. The four 12 × 24 direct-light profiles come from 4096-ray averages on sloping receivers. Shadows stay within the previous triangle budget and compress long shadows near the horizon. Use [the 300 m view](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1&alt=300) and compare with [both tree changes off](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1&alt=300&crownlight=0&grovelight=0). Use `waterline=0` to disable the underwater contact shading. Its one instanced draw is limited to 48 logs close to the eye. Cosmetic splinters extend slightly beyond the collision hull.
- Meadow edits now follow changed rows. Five separated 7 m cuts in a local CPU stress test took 2.48 ms median for the meadow update, previously 14.75 ms. Clustered edits or single small cuts can show much less benefit. Timings from this machine do not establish phone performance.
- Run `node tools/immersion-reference.mjs`, `node tools/grain-contact-smoke.mjs`, `node tools/grains-smoke.mjs` and `node tools/shore.mjs driftwood`. Run `node tools/crown-smoke.mjs` with and without the `gl` argument to compare the lighting at fixed camera positions, including the lake at sunset and at night. The Dunes starting view has no nearby canopy. Use the flight frame to check its palms.

### Driftwood and light in the shallows

- [Driftwood](https://zubersss.github.io/biomesss-wild/nightfall/?driftwood=1) drops four logs into the lake. Watch them settle, hold Gather, then flick to throw. This practice scene ignores existing progress and cannot overwrite it. The ordinary shore and other starting views stay separate.
- Water entry uses displaced volume. For split logs this is a circular segment integrated down the tilted shaft. For beams it is the submerged fraction of a rotated box. Irregular slabs use an ellipsoid approximation. Entry drag builds with immersion, logs catch more current broadside than end-on and a released cluster has a short window to penetrate before the pieces collide. Saved floating logs recover their buoyancy without a new save format.
- The original focus pattern was poorly aligned with wave slopes. The new scalar pattern comes from projecting sunlight through each of the 32 wave frames. The A100 sweep tested 560 cases with seven sun elevations and ten depths. At one metre the mean correlation to the numerical reference across 112 held-out cases went from −0.189 to 0.968 at matching coordinates. A further 240 cases checked the time between frames. These are optical model comparisons. The shape still represents a reference bed at one metre, with a depth-dependent contrast and refracted displacement.
- The shader samples the same 14 m wave field for normals and focused light. Surface impulses distort it. It fades under storm cover, at night, below four metres and during high flight. The build substitutes the new scalar for the old alpha channel inside the existing texture. The mirror term estimates how much sky is visible after one or two wave contacts. It uses weather-dependent coefficients from periodic height surfaces reconstructed from the packed normals. The detailed study ran offline.
- Compare [the daytime bank](https://zubersss.github.io/biomesss-wild/nightfall/?shore=1) against [no light focusing](https://zubersss.github.io/biomesss-wild/nightfall/?shore=1&caustics=0) or [the old sky weighting](https://zubersss.github.io/biomesss-wild/nightfall/?shore=1&waterlight=0). The reflection render target is still controlled by `mirror=0`.
- `graincull=1` is an experiment. It skips shading expired and off-camera grains without trimming the simulation. The mixed test rendered identical pixels on both backends, including near silhouettes on WebGPU. In two desktop GPU runs this did not improve median time, so it is off by default.

### Storm, shelter and wet ground

- [After rain in the Dunes](https://zubersss.github.io/biomesss-wild/nightfall/?place=dunes&afterrain=1) starts with wet ground that dries during play. [Disable the film](https://zubersss.github.io/biomesss-wild/nightfall/?place=dunes&afterrain=1&wetground=0) to compare the same ground. Both are unsaved practice views. In ordinary play, cast Storm. Water and Quench continue to affect a local patch through runoff, and Mist leaves the soil dry.
- Precipitation drives a shared surface film even while a second power controls particles. It dries more slowly after sunset. Sand, dirt and rock reflect a broad sky lobe according to viewing angle and the terrain horizon. Steep slopes drain quickly and grass catches less. Snow and the separate lake and ice shaders keep their previous appearance. The film is an optical approximation over the region. Local drainage and individual raindrops are outside this model.
- The A100 job traced visible facets over 24 height fields with two headings and ten viewing angles. We fitted four nonnegative coefficients per material using the six finest 3072² grids. Holdout mode uses longer rays, different grids, angles and slopes. The game uses the coefficients in the existing terrain draw with no added texture reads or passes. The CPU quick check validates the flat-film and occlusion limits. Its small field and coarse rays are unsuitable for fitting.
- Swifts land in stages and deer move together to windbreaks. Flooding, a nearby lightning strike and powers can dislodge them. Mist no longer triggers rain noise. Wet steps on soil and sand are quieter and shorter. The sound system still uses three ambient loops and the same voice pool.
- Storm used to pour Water at the centre every tenth of a second, enough to drown the grass. A tap now delivers about 10 cm there before flow and absorption. Water and Quench retain their original rates. The storm follows the player after release, keeps the selected radius when another power takes over and tapers off. A stationary 50 m replay at (514, 498) dropped average runoff triangles from 4,085 to 1,775 in Prairie and 4,932 to 1,787 in Dunes. Those are mesh counts for that particular nine-second storm.

### Rock faces and impact dust

- [Dunes from 300 m](https://zubersss.github.io/biomesss-wild/nightfall/?place=dunes&demo=1&alt=300) and [the same view with relief disabled](https://zubersss.github.io/biomesss-wild/nightfall/?place=dunes&demo=1&alt=300&relief=0) isolate the terrain changes. Two detail coordinates now follow height in different directions. The sandstone exposes bedding as slopes steepen. The same three noise samples feed the materials.
- A scalar response from offline surface tracing modulates direct sun and moonlight. The existing sky, local lights, cloud shadow and shadow maps are preserved. The model assumes diffuse facets and limits grazing contrast. On six independent 3072² grids with a 320-sample horizon, the normalized response RMS errors for fine, loose and broken material fell from 0.073, 0.272 and 0.438 to 0.002, 0.066 and 0.144. These are errors against idealized rough terrain for elevation sines of at least 0.16. The extra shader arithmetic still needs phone timing.
- Impact clouds follow the same simulated time and weather as the grain solver. A throw imparts one directional impulse and Whirl sets a rotating uplift. The 384³ velocity study supplied two calibrated impact strengths for each of four materials. The faster-wind cases may be affected by the finite domain, so the survival curves use 1.6 m/s reference wind.

### Flight and storm performance

- Compare the [300 m Prairie view](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1&alt=300) with the [full stand](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1&alt=300&treecull=0). The renderer can now skip off-camera distant trees during high flight. It keeps nearby trees, contact shade and tree physics active. Near water, reflection cameras retain the full stand.
- The smoke test fixes the camera and lighting at ground level and 180, 300 and 400 metres. It compares the canvas byte for byte and records triangles and WebGPU queue writes. At 300 m on the test view the triangle count fell from 157,751 to 113,831. With a stationary wet surface, versioning the water, village, trees and grove shadow buffers reduced repeated writes from 2,988,576 to 29,056 bytes per draw on the test WebGPU backend. A moving camera, changing water and active spells have different costs.
- Wet nodes link to adjacent cells. A fixed lookup table reuses shoreline vertices across the runoff mesh. A 168-tick local comparison preserved water state and rendered geometry through storms and a climb. Grain simulation skips velocity reads on vacant slots and uses a single wrap check to find the emission span. All live slots still advance.

### Falling keeps, wildlife and weather

[Sever the keep](https://zubersss.github.io/biomesss-wild/nightfall/?breach=1) starts an unsaved Prairie scene. Tap once to break the tower supports. The roof next door is outside the cut radius. The falling section must physically reach it to do damage. After the impact, the regular controls return for experimenting with the rubble. Reload to repeat.

- Existing tunnels can cross a foundation while the roof of a passage is intact. Ground edits check the bearing points, damaged walls admit the player and a moving section can strike a second building. A burst of impacts produces one directed splash per brief interval. Large terrain edits share a compact dependency mask for the normals, diffuse horizon and directional ridge samples.
- The village still uses three instanced draws. The block batch has one packed 512 × 256 surface atlas with mips. Try `craft=0` to isolate material detail. Keep updates merge pending attribute ranges so the rotating mill cannot discard a newly summoned tower before the renderer consumes it.
- Deer regroup, swifts rest at dusk and fish scatter around splashes. The sound graph starts on input, with three ambient noise layers and eight effect slots. The tests check audible signal levels and the pause and mute controls. Benchmarks keep sound disabled.
- The water columns use 0.15, 1 and 4 metre depths selected from a 76-case A100 sweep. The four ripple slots integrate group velocity and dispersion as the water depth changes. The shader warms up with one degenerate triangle behind the loading curtain. The dust pool fades with the simulated mass remaining at five ages, from the four-seed 384³ study. Lightning, flying debris, impacts and currents share their physical locations with the sound system. These are reduced models for the phone.

### Natural light and motion, Dec 20

- [Prairie](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1&sky=0) and [constant leaf response](https://zubersss.github.io/biomesss-wild/nightfall/?demo=1&sky=0&leaflight=0) compare the same start. `src/leaf-transport.js` uses 9 angles from a 19-angle, 8-density A100 study of green grass, dry blades, broad leaves and needles. The shader uses the scattered fraction after subtracting direct gaps. The grove shadow opacity includes transmitted light. `tools/leaf-study.py` reproduces this subset independently. These are idealized plant optics.
- The three independent CUDA convergence tests used 65,536, 262,144 and 524,288 grains for 3, 4 and 6 seconds respectively. All three favored keeping the production update. In the first comparison at 30 Hz the centered trial increased mean absolute impact time error from 12.85 to 16.70 ms. The test uses mathematical slopes rather than full game terrain.
- Ground return measurements are available separately for living, wet, sandy, snowy, charred and freshly exposed soil. These use paired samples for each canopy and view bin. They are pending visual checks on material transitions. A separate impact study divides a timestep at the estimated collision. Check landing, final position, rebound and settling together before applying a change.

- [Daylight shore](https://zubersss.github.io/biomesss-wild/nightfall/?shore=1&sky=0) and [sunset](https://zubersss.github.io/biomesss-wild/nightfall/?shore=1&sky=1) use the same practice camera. Use `cloudshade=0` to isolate the cost of the projected clouds and `mirror=0` for the lightweight water view. The ground samples the moving volume per vertex, using a representative height of 542 m. Diffuse light remains visible.
- `src/daylight.js` holds ten atmospheric integrations and eight rows of cloud transmission selected from a 22-angle, 20-depth A100 sweep. The latter used two seeds, 4,194,304 photons per condition and a 640-interaction limit. Maximum between-seed difference was 0.00138 and maximum reported residual was 0.00002. `tools/natural-light.py` reproduces the model with an independent sampling order. Both Python studies support `--quick` for local checks.
- Grass, bark, flowers, the traveller's cloth and water use softer colors. Weather and local forces animate the cloth. Crown shadows follow edited terrain. The milder rock seams are tied to elevation. Aurora veils come from active effects.
- Gather protects held grains under emitter pressure. Sliding, crest crossings, loss of support and blast wake-up have regression tests. Water carries momentum through shallow channels and saves. `tools/grain-study.py` compares several timestep choices on slopes and free flight using held-out grains. Its reference is a finer numerical model. Reject any trial that worsens landing or bounce accuracy.
- The mobile WebGPU default remains 196,608 slots. Use [a million grains](https://zubersss.github.io/biomesss-wild/nightfall/?million=1&shore=1) for a separate stress test. Local readback verified one million captured, then one million moving after release. WebGL2 has a 12,288-slot fallback. Both renderers moved 82.8496 cubic metres in the transport test with zero net error. Test the combined phone route for real frame pacing.

### Earlier Nightfall work

Water reflects nearby objects at the selected water level. The sky, heightfield trace and ripples still work without the auxiliary view. Terrain edits update the ridge angles, diffuse horizon, water height data and grain collision buffer. Calibrated atmosphere and water tables are in `src/skylight.js`, with the reproducer in `tools/nightfall-sky.py`. Trees, buildings, falling timber, wildlife, fish, swifts and ice interact with elemental effects.

## Verify

Run `node --test --test-isolation=none tests/*.test.mjs`. Set CHROME to the local Chrome executable and NATIVE_GPU to 1 when using a native adapter. Run the following after building.

```sh
node tools/valleys.mjs gpu
node tools/valleys.mjs gl
node tools/habitats.mjs gpu
node tools/habitats.mjs gl
node tools/nightfall.mjs gpu
node tools/nightfall.mjs gl
node tools/flight-smoke.mjs gpu
node tools/flight-smoke.mjs gl
node tools/relief-smoke.mjs gpu
node tools/relief-smoke.mjs gl
node tools/relief-smoke.mjs gpu rain
node tools/relief-smoke.mjs gl rain
node tools/storm-smoke.mjs gpu
node tools/storm-smoke.mjs gl
node tools/storm-budget.mjs
python tools/wet-reference.py --quick
python tools/wet-reference.py --quick --holdout
python tools/relief-reference.py --quick
node tools/shore.mjs
node tools/shore.mjs driftwood
node tools/refraction-smoke.mjs gl
node tools/refraction-smoke.mjs gpu
node tools/refraction-smoke.mjs gl waterlight
node tools/refraction-smoke.mjs gpu waterlight
python tools/caustic-reference.py --quick
node tools/grains-smoke.mjs
node tools/powers-smoke.mjs
node tools/powers-smoke.mjs gl
node tools/storm-smoke.mjs
node tools/storm-smoke.mjs gl
node tools/route.mjs
node tools/route.mjs million
node tools/collapse-smoke.mjs gpu
node tools/collapse-smoke.mjs gl
node tools/foley-smoke.mjs
node tools/glide-smoke.mjs
node tools/glide-smoke.mjs gl
node tools/cloud-smoke.mjs
node tools/cloud-smoke.mjs gl
python tools/water-reference.py --quick
```

The remaining performance check needs a real phone. Compare the default, reduced reflections and the optional million-grain run. Check p95 motion and hitches before increasing the mobile default. The browser renderer uses a hybrid of baked, traced, mirrored and rasterized lighting. It does not trace full scenes or solve collisions between every grain.
