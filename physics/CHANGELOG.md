# Changelog — @codecube/photonic-physics

All notable changes to the physics package are recorded here. The package follows Semantic Versioning; the version in this folder's package.json is its source of truth. Nothing is published to npm except on the owner's explicit word.

## [0.1.0] - 2026-11-30

### Added

- First version: a rigid-body API over the Rapier engine (`@dimforge/rapier3d-compat`) — `createPhysicsWorld`, dynamic/fixed/kinematic bodies with cuboid, ball, capsule, cylinder, and cone shapes, revolute/prismatic/spherical/fixed joints, fixed-step simulation with an accumulator, and duck-typed syncing of body transforms into drawn objects. Design and engine-choice record in `../design/PHYSICS.md`; headless proof in `test/proof.mjs`.
