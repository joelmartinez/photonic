# Shared splat viewer — design record

Settled and built 2026-12-03, factoring the private Splat Viewer Space's bespoke engine into Photonic at the direction recorded that week: everything is built on the shared thing, so one viewer component serves codecube.net's viz, Turnaround's viewer, and private test Spaces alike, and framing, loading, and telemetry fixes land once.

## Where it lives, and why

In Photonic itself, as `src/PhotonicSplatViewer.js` (subpath export `@codecube/photonic/splat-viewer`), not in a sibling package. The component is a thin orchestration over PhotonicScene and its loadSplat path; it shares Photonic's release train, its Spark dependency, and its peer-checkout consumption pattern. A sibling package would need its own versioning and release gate to wrap an API it does not own, and every consumer already depends on Photonic. The pure framing math sits in `src/splatViewerMath.js` with no imports, so it can be proven in plain Node and reused by any surface that frames a splat without opening a viewer.

## What the component owns

- Loading with the 2026-12-02 performance defaults: Spark LOD tree on, a 500,000 drawn-splat budget, a 1.5 pixel-ratio cap, antialias off for the splat path. Every default is overridable per consumer.
- Start framing from the loaded splat's own bounds: the world box is the local box under the consumer's splat transform (rotation, position, scale), and the camera sits on the configured direction (default +Z, the source photograph's viewpoint for single-view captures) at the fit distance for the camera's field of view, scaled by the fit margin (default 1.4, the on-device-verified relationship from the private viewer). Non-finite bounds — a real case with a Spark LOD tree, whose mesh accessors can report an infinite box or a zero count — decline framing, and the consumer's fallback start view is kept; the LOD tree itself is then read directly for bounds and count, labelled as the source.
- Controls: full orbit with damping, with distance limits derived from the framed distance once bounds framing lands.
- Session telemetry through one sink: `loadsplat_called`, `splat_loaded`, `framing_applied` (bounds or fallback, with the world box and view), `first_frame_after_load`, `viewer_sample` (drawn count, loaded count and its source, camera position and target, at the configured sample delays), and `splat_load_error`. A throwing sink is swallowed; telemetry never breaks the viewer.

## Embedded use in a host-owned scene (added 2026-12-03, for the codecube.net viz adoption)

codecube.net's viz does not give the viewer its own page or scene: a host loader owns one PhotonicScene across modules and passes it to each module's Load. Two viewer behaviours had to change for that shape, and both are now structural. (1) The viewer never claims the scene's frame callback — PhotonicScene has exactly one such slot and the host loader claims it for its module update loop after Load returns, so a viewer callback would be silently replaced or would replace the host's; first-frame telemetry instead rides an animation-frame timer, which observes the first paint after load without owning host state. (2) The viewer never disposes a scene it did not create: a scene supplied through the sceneFactory seam is host-owned and outlives the viewer; dispose() releases only the splat handle, its timers, and — when the viewer created the scene itself — the scene. The viz adoption itself (rewiring its splat module onto the component) is the next step; it also waits on this package reaching the GitHub mirror the site consumes, which is an interactive-session push.

## What a consumer supplies

Only the asset source (a public URL, or the asset's bytes when the host already holds them — Spark's worker cannot fetch a page-minted blob: URL in every webview, so the bytes path exists and mirrors loadSplat's steps against the same scene), the splat transform, an optional fallback start view, and its own page: captions, branding, and any gate or payload route stay consumer code. The component knows nothing about gates, accounts, or asset provenance, and no asset-specific constant lives in it.

## Verification

`examples/splat-viewer/proof.mjs` runs in plain Node: 30 checks over the framing math (including the private viewer's verified upright-flip case and the infinite-box decline) and over the viewer flow driven through the sceneFactory seam with a fake scene and handle (defaults handed to loadSplat, bounds framing, fallback naming, telemetry shapes, sample counts, and the host-owned-scene rules: frame-callback slot untouched, first frame still reported, host scene not disposed). The real render path in a browser is proven at each consumer migration, starting with codecube.net's viz; that migration and the private viewer's re-base are the queue item's remaining steps.
