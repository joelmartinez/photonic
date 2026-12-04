/**
 * Pure framing math for the shared splat viewer (PhotonicSplatViewer).
 *
 * No imports: these functions run anywhere, including a plain Node
 * process, so the headless proof (examples/splat-viewer/proof.mjs) can
 * exercise the exact code the viewer ships. The framing approach comes
 * from the private Splat Viewer Space's engine, where it was verified
 * on-device: frame the subject from the loaded splat's own bounds, not
 * from per-page constants, and decline (return null) when the bounds
 * are not finite — with a Spark LOD tree built, a splat mesh can report
 * an infinite box, and framing from it would put the camera at NaN.
 */

export function isFiniteSplatBox(box) {
  return (
    !!box &&
    [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].every(
      (v) => typeof v === 'number' && Number.isFinite(v),
    ) &&
    box.max.x > box.min.x &&
    box.max.y > box.min.y &&
    box.max.z > box.min.z
  );
}

function rotateEulerXYZ(v, [rx, ry, rz]) {
  // three.js default Euler order 'XYZ': R = Rx * Ry * Rz applied to v
  // as Rz first, then Ry, then Rx.
  let { x, y, z } = v;
  const cz = Math.cos(rz), sz = Math.sin(rz);
  [x, y] = [x * cz - y * sz, x * sz + y * cz];
  const cy = Math.cos(ry), sy = Math.sin(ry);
  [x, z] = [x * cy + z * sy, -x * sy + z * cy];
  const cx = Math.cos(rx), sx = Math.sin(rx);
  [y, z] = [y * cx - z * sx, y * sx + z * cx];
  return { x, y, z };
}

/**
 * Transform a splat-local bounding box into world space under an Euler
 * rotation, a uniform-or-per-axis scale, and a position offset — the
 * same transform PhotonicScene.loadSplat applies to the splat mesh.
 * Returns the axis-aligned world box enclosing the eight corners.
 */
export function transformSplatBox(box, { rotation = [0, 0, 0], position = [0, 0, 0], scale = 1 } = {}) {
  if (!isFiniteSplatBox(box)) return null;
  const s = Array.isArray(scale) ? scale : [scale, scale, scale];
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const cx of [box.min.x, box.max.x]) {
    for (const cy of [box.min.y, box.max.y]) {
      for (const cz of [box.min.z, box.max.z]) {
        const scaled = { x: cx * s[0], y: cy * s[1], z: cz * s[2] };
        const r = rotateEulerXYZ(scaled, rotation);
        const w = { x: r.x + position[0], y: r.y + position[1], z: r.z + position[2] };
        if (w.x < min.x) min.x = w.x;
        if (w.y < min.y) min.y = w.y;
        if (w.z < min.z) min.z = w.z;
        if (w.x > max.x) max.x = w.x;
        if (w.y > max.y) max.y = w.y;
        if (w.z > max.z) max.z = w.z;
      }
    }
  }
  const world = { min, max };
  return isFiniteSplatBox(world) ? world : null;
}

/**
 * Compute the start view that frames a splat from its world-space
 * bounding box: the camera sits along `direction` from the box centre
 * (default +Z, the source photograph's viewpoint for single-view
 * captures after the usual upright flip) at the distance that fits the
 * box's height and width inside the camera's field of view, scaled by
 * fitMargin. Returns null when the box is empty or non-finite; callers
 * keep their fallback view in that case.
 */
export function computeSplatStartView(worldBox, { fovDeg = 75, aspect = 1, fitMargin = 1.4, direction = [0, 0, 1] } = {}) {
  if (!isFiniteSplatBox(worldBox)) return null;
  const center = {
    x: (worldBox.min.x + worldBox.max.x) / 2,
    y: (worldBox.min.y + worldBox.max.y) / 2,
    z: (worldBox.min.z + worldBox.max.z) / 2,
  };
  const size = {
    x: worldBox.max.x - worldBox.min.x,
    y: worldBox.max.y - worldBox.min.y,
    z: worldBox.max.z - worldBox.min.z,
  };
  const safeFovDeg = typeof fovDeg === 'number' && fovDeg > 0 ? fovDeg : 75;
  const safeAspect = typeof aspect === 'number' && aspect > 0 ? aspect : 1;
  const halfFovY = Math.tan(((safeFovDeg * Math.PI) / 180) / 2);
  const halfFovX = halfFovY * safeAspect;
  const fitDistance = Math.max(size.y / 2 / halfFovY, size.x / 2 / halfFovX);
  if (!Number.isFinite(fitDistance) || fitDistance <= 0) return null;
  const distance = fitDistance * fitMargin;
  const len = Math.hypot(direction[0], direction[1], direction[2]) || 1;
  return {
    position: {
      x: center.x + (direction[0] / len) * distance,
      y: center.y + (direction[1] / len) * distance,
      z: center.z + (direction[2] / len) * distance,
    },
    target: center,
    distance,
  };
}
