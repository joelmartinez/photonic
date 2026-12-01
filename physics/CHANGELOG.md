# Changelog — @codecube/photonic-physics

All notable changes to the physics package are recorded here. The package follows Semantic Versioning; the version in this folder's package.json is its source of truth. Nothing is published to npm except on the owner's explicit word.

## [0.3.0] - 2026-12-01

### Added

- Colliders built from a drawn object's geometry: `shapeFromGeometry(source, kind)` reads the plain data Photonic's `addGeometry` takes (`{ positions, indices }`), a THREE.BufferGeometry, or a mesh-like object carrying either under `.geometry`, and returns a `convexHull` shape (the default) or a `trimesh` shape; `addBody({ geometry, collider })` is the one-call form, and a `convexMesh` shape kind (vertices plus indices) is available directly. One engine behaviour found while proving this is recorded in `../design/PHYSICS.md`: this engine build returns a hull for flat, coplanar points instead of failing, so hull shapes first check that their points have real volume and throw plainly when they do not. The headless proof grows to fifteen checks: a hull built from drawn geometry falls and rests at the same height as its cuboid twin, a ball rests on a fixed trimesh built from drawn geometry, a hull built from a BufferGeometry-shaped source rests at the same height, and flat points throw.

## [0.2.0] - 2026-12-01

### Added

- Joint motors on revolute and prismatic joints: `addJoint` now returns a joint handle with `setMotorPosition` (drive to a target angle or position and hold it), `setMotorVelocity` (drive at a steady speed), `setMotor` (position and velocity in one call), and `stopMotor` (release the joint). A motor can also be set at creation with the `motor` option. Two engine behaviours found while proving this are recorded in `../design/PHYSICS.md`: velocity mode runs through the engine's combined motor call because the dedicated velocity call under-delivered, and releasing a motor re-creates the joint motorless because this engine build does not switch a configured motor off when its gains are zeroed. The headless proof grows to eleven checks: a driven link reaches and holds a target angle against gravity and hangs free again after `stopMotor`, and a driven slider reaches and holds a target position, moves at its target velocity, and holds where the velocity drive stopped.

## [0.1.0] - 2026-11-30

### Added

- First version: a rigid-body API over the Rapier engine (`@dimforge/rapier3d-compat`) — `createPhysicsWorld`, dynamic/fixed/kinematic bodies with cuboid, ball, capsule, cylinder, and cone shapes, revolute/prismatic/spherical/fixed joints, fixed-step simulation with an accumulator, and duck-typed syncing of body transforms into drawn objects. Design and engine-choice record in `../design/PHYSICS.md`; headless proof in `test/proof.mjs`.
