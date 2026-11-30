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

## Proof

`npm test` in this folder runs the headless proof: a box falls and rests on a fixed ground body at the height its shape predicts, and a link on a revolute joint swings under gravity while holding its joint radius.
