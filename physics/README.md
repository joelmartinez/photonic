# Photonic Physics

Rigid-body physics for Photonic scenes: a small API over the Rapier engine, so a scene can drop, collide, and articulate the objects it draws. It is a separate package from the renderer — `@codecube/photonic-physics` — living in this folder of the Photonic repo, with its own version. The design record, the engine choice and its reasons, and the limits of this first version are in `../design/PHYSICS.md`.

```js
import { createPhysicsWorld } from '@codecube/photonic-physics';
```

Until npm publishing (which happens only on the owner's word), consumers use the peer-checkout convention: the photonic repo sits beside the consuming project, referenced by relative path under the package name — `"@codecube/photonic-physics": "file:../photonic/physics"`.

## Smallest use

```js
import { createPhysicsWorld } from '@codecube/photonic-physics';

const world = await createPhysicsWorld();
world.addBody({ type: 'fixed', shape: { kind: 'cuboid', halfExtents: { x: 10, y: 0.5, z: 10 } }, position: { x: 0, y: -0.5, z: 0 } });
const box = world.addBody({ shape: { kind: 'cuboid', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }, position: { x: 0, y: 5, z: 0 } });

// Per frame, with the elapsed seconds:
world.step(dt);
const { x, y, z } = box.getPosition();
```

Bind a body to a drawn object and the step keeps it in place: `world.addBody({ ..., object: mesh })`, or `body.bind(mesh)` later. Any object with `position.set(...)` and `quaternion.set(...)` works — a THREE.Object3D, or a Photonic handle's mesh. Joints are one call: `world.addJoint({ type: 'revolute', bodyA, bodyB, anchorA, anchorB, axis })`.

Revolute and prismatic joints carry motors. The joint call returns a handle: `joint.setMotorPosition(angle)` drives a hinge to a target angle (radians, measured from the pose the joint was created in) and holds it there; `joint.setMotorVelocity(speed)` drives at a steady speed; `joint.stopMotor()` releases the joint. A motor can start at creation: `world.addJoint({ ..., motor: { targetPosition: Math.PI / 4 } })`.

A body's collider can come from a drawn object's geometry instead of a named shape: `world.addBody({ geometry, collider: 'convexHull' })` wraps the geometry in its convex hull (right for a moving part), and `collider: 'trimesh'` uses the geometry's own triangles (right for a fixed shape other bodies collide against). The geometry can be the plain data Photonic's `addGeometry` takes (`{ positions, indices }`), a THREE.BufferGeometry, or a mesh carrying one. `shapeFromGeometry(source, kind)` builds the same shapes for the `shape` option. Points that all lie in one plane throw — a hull needs volume; a flat shape wants a cuboid or a trimesh.

## Proof

`npm test` in this folder runs the headless proof: a box falls and rests on a fixed ground body at the height its shape predicts, a link on a revolute joint swings under gravity while holding its joint radius, a motor drives a hanging link to a target angle and holds it (and frees it again on `stopMotor`), a motor drives a slider to a target position and then at a steady velocity, and colliders built from a drawn object's geometry — a hull that falls and rests like the shape it wraps, a fixed trimesh a ball rests on, and a BufferGeometry-shaped source — behave the same way, while flat points that form no hull throw.
