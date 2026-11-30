// Headless proof for @codecube/photonic-physics. Run: npm test (in physics/).
// Two scenes, no rendering: a box falls and comes to rest on a fixed ground
// body, and a link hung from a revolute joint swings like a pendulum while
// staying at its joint radius.
import { createPhysicsWorld } from '../src/index.js';

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

// Scene 1: falling box.
{
  const world = await createPhysicsWorld();
  world.addBody({ type: 'fixed', shape: { kind: 'cuboid', halfExtents: { x: 10, y: 0.5, z: 10 } }, position: { x: 0, y: -0.5, z: 0 } });
  const fakeObject = { position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, quaternion: { set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } } };
  const box = world.addBody({ shape: { kind: 'cuboid', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }, position: { x: 0, y: 5, z: 0 }, object: fakeObject });
  const startY = box.getPosition().y;
  for (let i = 0; i < 240; i++) world.step(1 / 60);
  const rest = box.getPosition();
  check('box starts at its drop height', Math.abs(startY - 5) < 1e-6, `y=${startY}`);
  check('box falls and rests on the ground', Math.abs(rest.y - 0.5) < 0.02, `rest y=${rest.y.toFixed(3)} after 4s`);
  check('bound object was synced to the rest pose', Math.abs(fakeObject.position.y - rest.y) < 1e-9, `object y=${fakeObject.position.y?.toFixed(3)}`);
  world.dispose();
}

// Scene 2: revolute pendulum — the articulated-mechanism shape.
{
  const world = await createPhysicsWorld();
  const anchor = world.addBody({ type: 'fixed', position: { x: 0, y: 3, z: 0 } });
  const link = world.addBody({ shape: { kind: 'cuboid', halfExtents: { x: 0.1, y: 1, z: 0.1 } }, position: { x: 1, y: 3, z: 0 } });
  world.addJoint({ type: 'revolute', bodyA: anchor, bodyB: link, anchorA: { x: 0, y: 0, z: 0 }, anchorB: { x: -1, y: 1, z: 0 }, axis: { x: 0, y: 0, z: 1 } });
  let minY = Infinity;
  for (let i = 0; i < 360; i++) {
    world.step(1 / 60);
    const p = link.getPosition();
    const radius = Math.hypot(p.x - 0, p.y - 3);
    if (p.y < minY) minY = p.y;
    if (i === 180 && Math.abs(radius - Math.SQRT2) > 0.05) check('link stays at joint radius mid-swing', false, `radius=${radius.toFixed(3)}`);
  }
  const end = link.getPosition();
  const endRadius = Math.hypot(end.x, end.y - 3);
  check('link stays at joint radius', Math.abs(endRadius - Math.SQRT2) < 0.05, `radius=${endRadius.toFixed(3)}, expected ${Math.SQRT2.toFixed(3)}`);
  check('link swings down under gravity', minY < 2.2, `lowest centre y=${minY.toFixed(3)} (started at 3, straight down is ~1.59)`);
  world.dispose();
}

if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('All physics proof checks passed.');
