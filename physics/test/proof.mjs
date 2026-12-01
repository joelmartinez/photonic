// Headless proof for @codecube/photonic-physics. Run: npm test (in physics/).
// Four scenes, no rendering: a box falls and comes to rest on a fixed ground
// body; a link hung from a revolute joint swings like a pendulum while
// staying at its joint radius; a revolute motor drives a hanging link to a
// target angle, holds it, and frees it again; and a prismatic motor drives
// a slider to a target position, then at a steady velocity, then holds it.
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

// Scene 3: revolute motor — a hanging link is driven to a target angle,
// holds it against gravity, and swings free again when the motor stops.
{
  const world = await createPhysicsWorld();
  const anchor = world.addBody({ type: 'fixed', position: { x: 0, y: 3, z: 0 } });
  const link = world.addBody({ shape: { kind: 'cuboid', halfExtents: { x: 0.1, y: 1, z: 0.1 } }, position: { x: 0, y: 2, z: 0 }, angularDamping: 1.0 });
  const joint = world.addJoint({ type: 'revolute', bodyA: anchor, bodyB: link, anchorA: { x: 0, y: 0, z: 0 }, anchorB: { x: 0, y: 1, z: 0 }, axis: { x: 0, y: 0, z: 1 }, motor: { targetPosition: Math.PI / 4 } });
  for (let i = 0; i < 360; i++) world.step(1 / 60);
  const held = link.getPosition();
  check('motor drives the link to its target angle and holds it', Math.abs(held.x - Math.SQRT1_2) < 0.02 && Math.abs(held.y - (3 - Math.SQRT1_2)) < 0.02, `centre=(${held.x.toFixed(3)}, ${held.y.toFixed(3)}), expected (0.707, 2.293)`);
  joint.stopMotor();
  for (let i = 0; i < 600; i++) world.step(1 / 60);
  const freed = link.getPosition();
  check('stopping the motor frees the link to hang again', Math.abs(freed.x) < 0.05 && Math.abs(freed.y - 2) < 0.05, `centre=(${freed.x.toFixed(3)}, ${freed.y.toFixed(3)}), expected (0, 2)`);
  world.dispose();
}

// Scene 4: prismatic motor — a slider is driven to a target position, then
// at a steady velocity, then held where the velocity drive left it.
{
  const world = await createPhysicsWorld();
  const anchor = world.addBody({ type: 'fixed', position: { x: 0, y: 2, z: 0 } });
  const slider = world.addBody({ shape: { kind: 'cuboid', halfExtents: { x: 0.25, y: 0.25, z: 0.25 } }, position: { x: 0, y: 2, z: 0 } });
  const joint = world.addJoint({ type: 'prismatic', bodyA: anchor, bodyB: slider, anchorA: { x: 0, y: 0, z: 0 }, anchorB: { x: 0, y: 0, z: 0 }, axis: { x: 1, y: 0, z: 0 } });
  joint.setMotorPosition(1.5);
  for (let i = 0; i < 360; i++) world.step(1 / 60);
  const atTarget = slider.getPosition();
  check('motor drives the slider to its target position and holds it', Math.abs(atTarget.x - 1.5) < 0.02 && Math.abs(atTarget.y - 2) < 0.02, `centre=(${atTarget.x.toFixed(3)}, ${atTarget.y.toFixed(3)}), expected (1.5, 2)`);
  joint.setMotorVelocity(-1);
  for (let i = 0; i < 60; i++) world.step(1 / 60);
  const afterVelocity = slider.getPosition();
  check('velocity motor moves the slider at its target speed', Math.abs(afterVelocity.x - 0.5) < 0.05, `x=${afterVelocity.x.toFixed(3)} after 1s at -1 m/s, expected 0.5`);
  joint.setMotorPosition(0.5);
  for (let i = 0; i < 120; i++) world.step(1 / 60);
  const reheld = slider.getPosition();
  check('position motor holds the slider where the velocity drive stopped', Math.abs(reheld.x - 0.5) < 0.02, `x=${reheld.x.toFixed(3)}, expected 0.5`);
  world.dispose();
}

// A motor call on a joint type with no free axis fails plainly.
{
  const world = await createPhysicsWorld();
  const a = world.addBody({ type: 'fixed', position: { x: 0, y: 0, z: 0 } });
  const b = world.addBody({ shape: { kind: 'ball', radius: 0.5 }, position: { x: 1, y: 0, z: 0 } });
  const joint = world.addJoint({ type: 'spherical', bodyA: a, bodyB: b, anchorA: { x: 0, y: 0, z: 0 }, anchorB: { x: 0, y: 0, z: 0 } });
  let threw = false;
  try { joint.setMotorPosition(1); } catch { threw = true; }
  check('a motor call on a spherical joint throws', threw);
  world.dispose();
}

if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('All physics proof checks passed.');
