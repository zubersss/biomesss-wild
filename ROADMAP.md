# Living valleys · Wild Nightfall

[Baseline e8cc16c](https://github.com/zubersss/biomesss-wild/commit/e8cc16c) · [Source game 69ff6e8](https://github.com/zubersss/biomesss/tree/69ff6e8d941d56e8a92328605e76dbd1223a944d)

The design goal is a natural playground where the player can predict the next consequence by looking at the scene. The first priority is the chain from a force to a change in the world. The second is a landscape that communicates that change through movement, lighting and colour.

## 1. Physical scale and contact

**Diagnosis.** The old 513 × 513 grid, grain compute shader, soil transfers, passage addressing, tree generation and player each carried their own limits. Enlarging the terrain alone would let players leave the simulation. A second problem was that most weather effects ended when the particles expired.

**Implementation.** Each of the four biomes now spans 4,096 × 3,840 m, exactly 15 times the previous area. The 2 m sample spacing preserves the scale of impacts. The original village occupies the same coordinates. A river system, highland shelves and four destructible solar wheels give the outer terrain distinct destinations. Wind can accelerate the rotors. The journal offers jumps within the current biome.

Terrain tiles retain full-resolution perimeter samples across three detail levels. The near field, reflection heights and plant responses move with the player. The complete ground and vegetation state remain in memory. Edited samples drive terrain updates and the WebGPU collision buffer. Checkpoints translate old heights, roots, passages, giant trees and summoned tower indices.

## 2. Water, fire and force

**Diagnosis.** The original mirror plane could show a ripple at a fixed height. It could not tell whether the player had cut a channel or where rain should collect. A visual wave alone cannot solve either problem.

**Implementation.** A 10 Hz finite-volume step exchanges water between cardinal neighbours using the difference in surface height. Each sample represents 4 m². Rain extinguishes fire, frost locks water in place, heat melts it and heavy strikes fracture it. Gusts transport water. Gather can move a measured volume into another basin. Timber feels buoyancy. Masonry and terrain fragments slow on entry and sink. A swimmer bobs with damped motion. The original BMWT spectral frames supply time-varying slopes, foam and caustics. The reflected sky uses the same clouds as the direct view.

**Limits.** The ocean and original lake are an open reservoir at zero metres. Inland runoff is limited to 6,400 active samples per biome. Films below 0.5 mm soak away. Water in flight, active fires and wildlife are transient. The model has no vertical fluid columns or pressure solver inside intersecting caves. Grains use the bed and reservoir for collisions. The sparse runoff layer acts on players, heavy pieces and spells. The ray fallback omits moving geometry. The new optional planar view adds moving actors, structures and lights to a single nearby surface. It skips individual grains, dust, tall grasses and the water itself.

## 3. Art direction and the field

**Diagnosis.** In the opening image, the brightest grass, leaves and roofs competed with the traveller. The teal cape disappeared against shaded grass. Isolated oversized distant blossoms read as speckles. Wind moved individual vertices, but the player left little visual evidence in the meadow. Low cloud noise gave the peaks very little depth.

**Implementation.** Cool jade shadows meet warm highlights. The red stitched mantle and gold crest carry the focal point. Flower banks follow a continuous field of curved bands. The same field colours the distant turf, so the composition survives a climb. Taller heads retain the original curved sunflower geometry. Neighbouring plants share gust phase. A crossing bends roots, carries folded petals in the local pigment and sends a radial wave into nearby grass. Colour banks sound different notes. Bloom uses the same wave. A passing wake recovers, while fire and crushing leave a saved scar.

The atmospheric pass uses the original 16 cloud sculpts and their core density, detail and weather fields. Directional sampling gives the underside a cooler value. The direct and reflected rays have different sample counts. Colour and fog change with altitude, weather and time of day. The meadow geometry and interactions are original work.

## 4. Inhabitants

**Diagnosis.** A turning mill and a summonable guardian left long stretches of terrain without independent behaviour. The traveller had a single casting silhouette and a very similar gait through different movement states.

**Implementation.** The 42-joint traveller stays within 3,848 triangles. Crest halves, a weighted mantle and two scarf chains move with the turn. Two-handed magic, blade strikes, swimming, landing and release have separate poses. All four guardians have new jointed plumes that open during a charge. Villagers move around the settlement. Deer graze, separate, flee in groups and return. Birds bank over moving habitats. Nearby impacts, fire and force fields disturb them. Articulated parts share an instance buffer.

**Limits.** The herd and flock are local simulations. Crossing a habitat boundary repopulates them. Villagers have home and wander behaviour. There is no persistent economy, dialogue, breeding or offline population simulation.

## 5. Powers and verification

The original SVG glyphs, four selectable pages, sword and sun shortcuts, moving pad, arrow, charge ring and vertical reach control are adapted to Wild's 45 actions. Repeat taps cycle spells. Sliding, double-tapping and selecting minimum reach provide shortcuts. The full spell wheel remains available. See README for the gesture map.

Use the same camera at spawn, in the flower beds, at the North fork and in front of the Jade wheel. Check the skyline, drifting petals, crest silhouette, shoreline and text legibility. Test terrain and water saves on each renderer. Node tests cover closed-basin volume, wind transport, freeze and thaw, support failure, hit sweeps, save migration, habitat transfer and rig integrity. Browser checks exercise the touch arc, charge and throw, a flooded crater, ice, a lake hit, edited ground at (3890, 3572), replay after reload and all 45 actions.

## Next work ranked by risk

1. Profile a 10 minute flight and repeated floods on the target phone. Record p95 frame time, peak memory and battery use. The ground and root arrays still scale with map area. Page the base data if startup or memory becomes the limiting factor.
2. Improve the water solver where steep slopes meet the 2 m grid. Test narrow channels, shore ice, boundaries and repeated large storms. Add a budget for connected basins before expanding the active sample cap.
3. Refine the transitions between flower geometry and distant pigment. Steep banks and high flight still expose the coarse mesh. Test the optional antialiasing mode against sustained device speed.
4. Add persistent herd ranges, stable identities, scene-specific village work and longer behavioural arcs. Capture hand, boot and wing motion from several angles before increasing mesh density.

## Regional art pass

The first small-screen comparison showed the same green-and-red field across much of Jungle, bare flat sand around the Dunes start and dark undifferentiated pine cones in Snow. Jungle now uses a taller canopy, vines, darker grass, scattered pink and gold blooms and denser air. Dunes uses wind ripples, scrub colonies and low drifting dust. Snow uses layered snow shelves on the firs, cooler reflected light and a local flurry that reacts to wind. The village plan is shared across all four biomes, so landmarks, houses and resident routines still need more regional variation.


## Nightfall delivery

The Colab study integrates curved atmospheric paths for high sun, low sun and moonlight. The GPU samples a 12 × 10 × 3 sky texture and a 32 × 2 table of water highlights. Edits also refresh a pair of directional ridge angles beside the eight diffuse horizon probes. Only direct directional light uses those angles, so a torch can still illuminate the bottom of a cut.

The reflection camera places its near plane on the selected water surface. Projection from world coordinates allows the previous capture to follow the camera between mobile updates. A stable phone view refreshes on alternate frames at 36% of each screen dimension, limited to 520 pixels on the long edge. The fallback sky and terrain rays remain active on other water levels. Inland foam follows the wet grid's signed current and stops on ice.

Faultline, Slipstream, Sun vent, Glow swarm and Rain bridge combine with the existing simulation. Steam displaces the player. Frost must thaw before affected vegetation burns. Falling trees create timber that can float and respond to powers. Swifts check for crowns ahead. Fish breach, turn and react near the player. The fixed lake, finite local wildlife and capped fragment budgets are intentional limits.

## Next measurements

Run the combined phone route at the default limit before testing one million slots. Compare the same lake camera with and without mirrors and collect p95 frame intervals. Inspect close-up splash density, movement through busy groves, the transition to handheld light and the stability of shadows on a damaged hillside. Desktop times are not a phone performance result.
