/**
 * Headless proof for the shared splat viewer component.
 *
 * Runs in plain Node: the pure framing math is exercised directly, and
 * the viewer class is driven through its sceneFactory seam with a fake
 * scene and a fake splat handle, so the load → framing → telemetry →
 * sample flow is proven without WebGL. The real render path (a live
 * PhotonicScene in a browser) is the consumer migration's proof, not
 * this file's.
 *
 * Run: node examples/splat-viewer/proof.mjs
 */

import assert from 'node:assert/strict';
import {
  computeSplatStartView,
  isFiniteSplatBox,
  transformSplatBox,
} from '../../src/splatViewerMath.js';
import { PhotonicSplatViewer, SPLAT_VIEWER_DEFAULTS } from '../../src/PhotonicSplatViewer.js';

let checks = 0;
const ok = (cond, label) => {
  assert.ok(cond, label);
  checks += 1;
  console.log(`ok ${checks} - ${label}`);
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// --- Pure framing math -------------------------------------------------

const box = { min: { x: -1, y: 0, z: -0.5 }, max: { x: 1, y: 2, z: 0.5 } };
ok(isFiniteSplatBox(box), 'finite box accepted');
ok(!isFiniteSplatBox({ min: { x: 0, y: 0, z: 0 }, max: { x: Infinity, y: 1, z: 1 } }), 'infinite box declined (the LOD-tree case)');
ok(!isFiniteSplatBox({ min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 1, z: 1 } }), 'degenerate box declined');
ok(!isFiniteSplatBox(null), 'null box declined');

// The private viewer's verified case: SHARP local box under [PI, 0, 0]
// maps (x, y, z) -> (x, -y, -z).
const sharpLocal = { min: { x: 0, y: -2, z: 1 }, max: { x: 0.6, y: 0, z: 3 } };
const world = transformSplatBox(sharpLocal, { rotation: [Math.PI, 0, 0] });
ok(near(world.min.x, 0) && near(world.max.x, 0.6), 'upright flip keeps x range');
ok(near(world.min.y, 0) && near(world.max.y, 2), 'upright flip negates and swaps y range');
ok(near(world.min.z, -3) && near(world.max.z, -1), 'upright flip negates and swaps z range');

const identity = transformSplatBox(box, {});
ok(near(identity.min.y, 0) && near(identity.max.y, 2), 'identity transform returns the same box');
const moved = transformSplatBox(box, { position: [10, 0, 0], scale: 2 });
ok(near(moved.min.x, 8) && near(moved.max.x, 12), 'scale and position apply');
ok(transformSplatBox({ min: { x: 0, y: 0, z: 0 }, max: { x: NaN, y: 1, z: 1 } }, {}) === null, 'non-finite box transforms to null');

const view = computeSplatStartView(box, { fovDeg: 75, aspect: 1, fitMargin: 1.4 });
ok(view !== null, 'start view computed from bounds');
ok(near(view.target.x, 0) && near(view.target.y, 1) && near(view.target.z, 0), 'start view targets the box centre');
const halfFov = Math.tan((75 * Math.PI) / 360);
const expectedDistance = Math.max(2 / 2 / halfFov, 2 / 2 / halfFov) * 1.4;
ok(near(view.distance, expectedDistance), 'distance fits height and width at the fit margin');
ok(near(view.position.z, expectedDistance) && near(view.position.y, 1), 'camera sits on +Z of the centre (the photograph viewpoint)');
ok(computeSplatStartView({ min: { x: 0, y: 0, z: 0 }, max: { x: Infinity, y: 1, z: 1 } }, {}) === null, 'infinite box yields no view (caller keeps fallback)');
const wide = computeSplatStartView(box, { fovDeg: 75, aspect: 2, fitMargin: 1 });
ok(wide.distance < computeSplatStartView(box, { fovDeg: 75, aspect: 0.5, fitMargin: 1 }).distance, 'wider aspect fits closer than narrow aspect');

// --- Viewer flow through the fake scene --------------------------------

function makeFakeScene(handle) {
  const calls = [];
  const scene = {
    calls,
    camera: { camera: { fov: 75, aspect: 1 }, controls: {} },
    setPixelRatioCap: (v) => calls.push(['pixelRatioCap', v]),
    setBackgroundColor: (v) => calls.push(['bg', v]),
    setGridVisible: (v) => calls.push(['grid', v]),
    setFloorVisible: (v) => calls.push(['floor', v]),
    setDefaultView: (v) => calls.push(['defaultView', v]),
    setFrameCallback: (fn) => { scene._frame = fn; },
    getCameraPosition: () => ({ x: 0, y: 1, z: 3 }),
    getCameraTarget: () => ({ x: 0, y: 1, z: 0 }),
    loadSplat: async (opts) => {
      calls.push(['loadSplat', { url: opts.url, lod: opts.lod, maxDrawnSplats: opts.maxDrawnSplats }]);
      queueMicrotask(() => opts.onLoad());
      return handle;
    },
  };
  return scene;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

{
  const events = [];
  let ready = false;
  const handle = {
    getBoundingBox: () => ({ min: { x: -1, y: -2, z: 1 }, max: { x: 1, y: 0, z: 3 } }),
    getSplatCount: () => 452451,
    getDrawnSplatCount: () => 499817,
    dispose: () => {},
  };
  const scene = makeFakeScene(handle);
  const viewer = new PhotonicSplatViewer({}, {
    url: 'https://example.invalid/asset.spz',
    rotation: [Math.PI, 0, 0],
    telemetrySampleDelaysMs: [1],
    sceneFactory: () => scene,
    onTelemetry: (e) => events.push(e),
    onReady: () => { ready = true; },
    onError: (e) => { throw e; },
  });
  await flush();
  await new Promise((r) => setTimeout(r, 10));
  const types = events.map((e) => e.type);
  ok(types[0] === 'loadsplat_called', 'telemetry opens with loadsplat_called');
  ok(types.includes('splat_loaded'), 'splat_loaded emitted');
  const framing = events.find((e) => e.type === 'framing_applied');
  ok(framing && framing.data.source === 'bounds', 'framing applied from bounds');
  ok(near(framing.data.worldBox.min.y, 0) && near(framing.data.worldBox.max.y, 2), 'framing world box carries the upright flip');
  ok(ready, 'onReady fired after load');
  const sample = events.find((e) => e.type === 'viewer_sample');
  ok(sample && sample.data.drawnSplats === 499817 && sample.data.splatCount === 452451, 'viewer_sample carries drawn and loaded counts');
  const loadCall = scene.calls.find((c) => c[0] === 'loadSplat');
  ok(loadCall[1].lod === true && loadCall[1].maxDrawnSplats === SPLAT_VIEWER_DEFAULTS.maxDrawnSplats, 'loadSplat receives the performance defaults');
  const prc = scene.calls.find((c) => c[0] === 'pixelRatioCap');
  ok(prc && prc[1] === 1.5, 'pixel ratio cap 1.5 applied');
  viewer.dispose();
}

{
  // Bounds decline: the handle reports an infinite box, so the
  // fallback view is kept and the telemetry says so.
  const events = [];
  const handle = {
    getBoundingBox: () => ({ min: { x: -Infinity, y: 0, z: 0 }, max: { x: Infinity, y: 1, z: 1 } }),
    getSplatCount: () => 0,
    getDrawnSplatCount: () => 0,
    dispose: () => {},
  };
  const scene = makeFakeScene(handle);
  const fallback = { position: { x: 0.05, y: 0.17, z: 0.15 }, target: { x: 0.05, y: 0.17, z: -2.07 } };
  const viewer = new PhotonicSplatViewer({}, {
    url: 'https://example.invalid/asset.spz',
    fallbackStartView: fallback,
    telemetrySampleDelaysMs: [],
    sceneFactory: () => scene,
    onTelemetry: (e) => events.push(e),
  });
  await flush();
  const framing = events.find((e) => e.type === 'framing_applied');
  ok(framing && framing.data.source === 'fallback', 'infinite bounds fall back, named in telemetry');
  ok(viewer.startView === fallback, 'fallback start view kept');
  viewer.dispose();
}

{
  // Host-owned scene (the codecube.net viz shape): the viewer must not
  // dispose a scene it did not create, must not claim the scene's
  // single frame-callback slot, and still reports its first frame.
  const events = [];
  const handle = {
    getBoundingBox: () => ({ min: { x: -1, y: -2, z: 1 }, max: { x: 1, y: 0, z: 3 } }),
    getSplatCount: () => 10,
    getDrawnSplatCount: () => 10,
    dispose: () => {},
  };
  const scene = makeFakeScene(handle);
  let sceneDisposed = false;
  scene.dispose = () => { sceneDisposed = true; };
  const viewer = new PhotonicSplatViewer({}, {
    url: 'https://example.invalid/asset.spz',
    telemetrySampleDelaysMs: [],
    sceneFactory: () => scene,
    onTelemetry: (e) => events.push(e),
  });
  await flush();
  await new Promise((r) => setTimeout(r, 40));
  ok(events.some((e) => e.type === 'first_frame_after_load'), 'first frame reported without claiming the scene frame callback');
  ok(scene._frame === undefined, 'scene frame-callback slot left untouched for the host loader');
  viewer.dispose();
  ok(!sceneDisposed, 'host-owned scene is not disposed with the viewer');
}

{
  // No source at all: one plain error, no scene created.
  let errors = 0;
  new PhotonicSplatViewer({}, { onError: () => { errors += 1; }, sceneFactory: () => { throw new Error('must not be called'); } });
  ok(errors === 1, 'missing source errors plainly, once');
}

console.log(`\n${checks} checks passed`);
