# F15 — The studio look as the default scene

Filed 2026-12-04 by Joel, with a reference render: a soft matte pastel
product shot of a portable cassette player — mint and coral beveled boxes
on a cream stand, a warm brown studio backdrop, shadows that pool softly
and never go black. His words: this is what a default Photonic scene
should look like, and ambient occlusion alone never got him there,
because the look is a recipe, not a single effect. This item implements
the recipe as the engine's default scene configuration, so a consumer
gets the look by constructing a scene and adding geometry — nothing
else to ask for.

## The recipe, decomposed

The reference look has five ingredients, and AO is only one of them:

1. **One dominant soft key.** A single warm key light from the upper
   left does the modelling. Everything else is fill. There are no hard
   shadow edges anywhere in the reference.
2. **Gentle fill from every other direction.** Shadow sides stay clearly
   readable — lifted, warm, never black. Hemisphere light, a cool fill
   from the opposite side, and a low-intensity image-based environment
   share this job.
3. **Soft contact darkening.** Where parts meet the ground and each
   other, a soft dark pool grounds them: screen-space ambient occlusion
   for the live view, with the engine's baked occlusion (F11) available
   for static scenes that want it stronger.
4. **Matte materials, beveled edges.** Surfaces are high-roughness PBR
   with no sharp speculars, and every box edge is slightly rounded, so
   edges catch a thin soft highlight instead of a hard CG line. The
   bevel is a large part of why the reference reads as a photograph of
   a physical object rather than a render of boxes.
5. **Film grading and a studio backdrop.** ACES filmic tone mapping at
   gentle exposure (the engine's default since F8), low overall
   contrast, and a warm-grey studio backdrop: a large soft vertical
   gradient, darker than the floor, with a faint warm glow upper left,
   over a cream floor that catches the shadow.

Depth of field is present in the reference but is a framing choice, not
a scene default; it is not part of this item.

## What a default scene is now

`src/PhotonicStudioLook.js` carries the recipe as one named constant,
`STUDIO_LOOK`, and every default below reads from it:

- **Backdrop:** a generated 1024×1024 gradient texture (warm taupe at
  the top through olive-brown to deep brown at the bottom, with a soft
  radial warm glow upper left) as the scene background, replacing the
  flat cornflower blue. A scene can still pass its own `background`
  color or texture; the constructor option wins.
- **Key light:** warm white (`0xfff1de`) at intensity 2.6 from
  (−5.5, 8.5, 4) — upper left — casting, 2048 shadow map, ±7 m shadow
  camera, bias −0.0002, normal bias 0.02, shadow radius 6 (the F7
  baseline, re-aimed and warmed).
- **Fill:** hemisphere light (warm sky `0xfff6ea`, warm ground
  `0x7d6c5c`, 0.35) standing in the ambient slot, so `setAmbientLight`
  and `getAmbientIntensity` keep working on it; a cool fill directional
  (`0xdde8f2`, 0.25) from the lower right; and the F12 studio
  environment at intensity 0.30.
- **Occlusion:** the F8/F9 composer chain on by default with a retuned
  GTAO preset — blend 0.7 (up from the F9 default 0.55), radius 0.9,
  distance exponent 1.5, distance falloff 0.5, scale 0.9, denoise
  14/24 — the retune being blend only; the F9 values otherwise stand.
  The 0.85 blend ceiling from F8 is unchanged. A scene that disables
  antialiasing is treated as splat-first (the renderer's own stated
  signal) and keeps the direct path unless it asks for post-processing
  explicitly.
- **Materials:** every default material path — the primitive creators,
  `createMaterial`, and `addGeometry`'s default material — now defaults
  to roughness 0.82, metalness 0. Explicit per-call values always win.
- **Boxes:** `createBox` builds a rounded box by default (radius 4.5% of
  the smallest dimension, 3 segments). `bevel: <number>` sets an
  explicit radius in any scene; `bevel: 0` or `bevel: false` asks for
  the sharp box back.
- **Floor and grid:** the grid floor takes the look's cream
  (`0xd8cdb6`, roughness 0.96, metalness 0 — it was 0.2 metal, which
  read grey under the old rig), and the grid lines soften to a warm
  taupe at 45% opacity. A gridless scene keeps the warm floor material
  on its ground plane.
- **Exposure:** 1.05 when the caller does not set one.

`scene.getStudioLookInfo()` reports the live configuration (enabled,
backdrop kind, key light, fill intensities, environment, exposure,
tone mapping, post-processing state, material defaults, box bevel) so
consumers and tests can verify the look is in force.

## The opt-out, and what it preserves

`new PhotonicScene(container, { studioLook: false })` returns the
pre-F15 scene exactly: cornflower background, the F7 key with its 0.5
ambient, the grey metal-flecked grid floor at full-opacity lines, sharp
boxes, bare three.js material defaults on the creators, and no
post-processing unless asked. Every pre-F15 behavior remains reachable;
F15 changes only what a scene gets when it does not say.

One deliberate asymmetry: `createMaterial` and `addGeometry` default
roughness/metalness changed for all scenes, including opted-out ones —
those defaults were bare library numbers (three's 1/0 and this
engine's 0.5/0.5 and 0.65/0.15), not a look anyone chose, and 0.82/0 is
the honest neutral for a shared default material. Callers who set
values explicitly are untouched.

## Verification

Proof scene: `examples/studio-look-demo/` — a stacked pastel product
object (cream stand, coral body, mint top block, pale slab, dark window
and dials, a saturated blue slab with a pale sphere) built using only
creator calls and plain colors, so everything visible in the captures
comes from the defaults. Captures are headless Chromium renders
(software GL) at 900×1100, in `design/evidence/`:

- `f15-look-legacy.png` — the same scene with `studioLook: false`: the
  pre-F15 default. Cornflower sky, hard dark shadows, sharp box edges,
  deep crushed shadow sides.
- `f15-look-default.png` — the F15 default. Warm gradient backdrop,
  soft pooled shadows, beveled edges catching light, shadow sides
  lifted (sampled coral shadow-side luminance 146 against the legacy
  render's 75, with the lit side still clearly modelled), pastel
  saturation held by the ACES grade.
- `f15-look-baked.png` — the default plus `scene.bakeAmbientOcclusion()`:
  the static-scene variant, with deeper contact pooling under the
  stand and around the sphere.

The tuning took four passes against the reference. Pass 1 (key 2.0,
hemisphere 0.55, environment 0.45, fill 0.4, exposure 1.1, pale beige
backdrop) read washed out and flat — the fill was doing the modelling
that belongs to the key, and the pastels lost saturation. Pass 2 raised
the key to 2.6, cut the fill stack roughly in half, dropped exposure
to 1.05, and deepened the backdrop and floor; modelling and saturation
returned. Pass 3 deepened the backdrop stops, which barely registered:
a screen-space background shows only the gradient's top band behind a
subject at this framing. Pass 4 compressed the gradient (middle stop
at 0.35, deeper stops throughout), which is the version in the
captures.

Regressions checked: the package still imports in plain Node (37
exports; `STUDIO_LOOK` and `createStudioBackdropTexture` are internal —
the look is a default, not a new public surface, beyond the documented
scene option, the `createBox` bevel option, and `getStudioLookInfo()`);
the splat viewer's headless proof passes 30/30 (splat scenes are
untouched — the `antialias: false` signal keeps them off the composer,
and the viewer's own scene options still win); the standalone host page
renders its box module under the new defaults with no page errors.

## Honest limits

- **Shadow softness is the soft spot.** three 0.187 removed the
  PCF-soft shader path (CHANGELOG 0.4.0), so the key's shadow radius
  blurs a PCF map rather than producing a true area-light penumbra.
  The captures show soft-edged shadows, and the GTAO contact layer
  does much of the grounding work, but the reference's fully diffused
  shadow wash is softer than what this stack produces. A PCSS or
  VSM investigation is a follow-on candidate, not part of this item.
- **The backdrop is a flat gradient, not a set.** The reference has a
  real corner and directional falloff across the wall; the default
  texture reads flatter, and the floor-to-backdrop horizon is a clean
  line. A cyclorama-style curved floor is a possible follow-on.
- **Software-rendering cost.** Under headless software GL the composer
  path runs seconds per frame at proof resolution (the F8/F9 records
  carry the same caveat); on hardware the F8 measurements put the
  chain at interactive rates. The defaults are chosen for the look,
  not for the proof rig.
- **No depth of field by default** (see the recipe note above).

## Consumer notes

- Scenes that pass explicit construction options (background, exposure,
  environment, postProcessing, their own lights) keep them; the look
  fills only the gaps.
- A consumer that sets its own scene background texture still gets the
  look's lights, materials, and occlusion.
- `bakeAmbientOcclusion()` composes with the look unchanged; its
  tessellation still targets sharp `BoxGeometry`, and beveled boxes
  (a different geometry type) are skipped by the tessellator and keep
  their authored normals — the baked capture above shows the two
  working together.
- The vendored docs copy under `docs/` is refreshed with releases, as
  with F9; it does not carry F15 yet.
