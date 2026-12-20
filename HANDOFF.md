# Wild Nightfall

Develop on [codex/wild-living-valleys](https://github.com/zubersss/biomesss-wild/tree/codex/wild-living-valleys). The desktop integration continues from dc0041c. See [the roadmap](ROADMAP.md) for simulation limits.

## Run

Use Node 24, install with `npm ci`, then run `npm run build` and `npm run serve`. The offline distribution needs `dist/index.html` and `dist/three-license.txt`. Three.js, the weather packs and lighting data are bundled. Colab is optional for rebuilding the sky tables.

- [Moon Garden](https://zubersss.github.io/biomesss-wild/nightfall/?garden=1) starts an interactive night scene with lilies, an aurora, a steam vent, fireflies and a bridge. Practice modes leave progress alone.
- [Play](https://zubersss.github.io/biomesss-wild/nightfall/) stores progress per biome under `nightfall.1.`. The root Wild game keeps its previous save keys.
- [Combined phone route](https://zubersss.github.io/biomesss-wild/nightfall/?bench=all) includes the Prairie and Dunes. Compare `mirror=0` at the shore for devices with limited GPU headroom.

## Integrated

Water reflects nearby objects at the selected water level. The sky, heightfield trace and ripples still work without the auxiliary view. Terrain edits update the ridge angles, diffuse horizon, water height data and grain collision buffer. Calibrated atmosphere and water tables are in `src/skylight.js`, with the reproducer in `tools/nightfall-sky.py`. The 45 spells include five on the fourth page. Trees, buildings, falling timber, wildlife, fish, swifts and ice interact with the new effects.

## Verify

Run `node --test --test-isolation=none tests/*.test.mjs`. Set CHROME to the local Chrome executable and NATIVE_GPU to 1 when using a native adapter. Run the following after building.

```sh
node tools/valleys.mjs gpu
node tools/valleys.mjs gl
node tools/habitats.mjs gpu
node tools/habitats.mjs gl
node tools/nightfall.mjs gpu
node tools/nightfall.mjs gl
node tools/shore.mjs
node tools/grains-smoke.mjs
```

The remaining performance check needs a real phone. Compare the default, reduced reflections and the optional million-grain run. Check p95 motion and hitches before increasing the mobile default. The browser renderer uses a hybrid of baked, traced, mirrored and rasterized lighting. It does not trace full scenes or solve collisions between every grain.
