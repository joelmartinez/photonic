# Photonic Physics — design record

Status: shape settled and skeleton landed, 2026-11-30; joint motors landed in 0.2.0, 2026-12-01. Package: `@codecube/photonic-physics`, in `physics/` in this repo. This record is the library's own design document: what it is, the engine it wraps and why, the API surface, the packaging, and what the first version deliberately does not do.

## What it is

Photonic draws scenes; it does not move them under physics. This library is the missing half: a rigid-body simulation that runs beside a Photonic scene and writes each body's position and rotation back into the object the scene draws. The first version serves scenes that need falling, resting, colliding, and hinged or sliding parts — rigid bodies and articulated mechanisms made of them — and nothing more exotic.

## Engine choice: Rapier, through @dimforge/rapier3d-compat

Two serious candidates were weighed, plus one smaller one.

- **Ammo.js (Bullet)** was the incumbent from an earlier skeleton experiment. Bullet is proven and full-featured, but ammo.js is an Emscripten port whose npm package has been effectively unmaintained for years, its API is the C++ API transliterated (manual memory management, verbose setup for joints), and the bundle is large. Building a clean, small API on top of it means fighting the port the whole way.
- **Rapier** (Dimforge) is a modern physics engine written in Rust, compiled to WebAssembly, with a first-class JavaScript/TypeScript API designed for the web rather than transliterated onto it. It has the joint set articulated mechanisms need (revolute, prismatic, spherical, fixed, with motors on the roadmap below), fixed-step deterministic simulation, and active maintenance. The `rapier3d-compat` build inlines the WebAssembly as base64, so there is no separate .wasm file to serve, fetch, or mis-path — the library loads the same way in a browser page, a bundler, and Node, which is what makes the headless proof below possible with no harness tricks. Its cost is bundle size (the compat build is roughly a megabyte before compression), accepted for this version because correctness and loading simplicity matter more than bytes at this stage; the non-compat build, which loads its .wasm separately, is the named switch if size becomes the problem.
- **cannon-es** is small and pleasant but is no longer actively developed and its joint and contact behaviour is a generation behind Rapier's; it was not chosen.

Decision: **Rapier, `@dimforge/rapier3d-compat` ^0.17.3**, wrapped — no Rapier type crosses this library's public surface, so the engine can be swapped behind the API if that ever becomes necessary.

One packaging fact found while verifying, recorded so it is not rediscovered: the compat package declares no `exports` map and its package `main` is a CommonJS file, which Node's ES module loader rejects outright. The library therefore imports the package's ES build by path (`@dimforge/rapier3d-compat/rapier.es.js`) — the same file bundlers select through the `module` field — and that import works unchanged in Node, in browsers through an import map, and in bundlers.

## API surface

The whole first-version surface is one factory, one world, and body handles:

- `createPhysicsWorld({ gravity, stepSize, maxSubSteps })` — async only because the engine's WebAssembly initialises once, behind it. Gravity defaults to Earth-down; the step defaults to a fixed 1/60 s.
- `world.addBody({ type, shape, position, rotation, density, friction, restitution, object, ... })` — `type` is `dynamic`, `fixed`, or `kinematic`. Shapes are plain data: `cuboid` (half extents), `ball`, `capsule`, `cylinder`, `cone`. The returned handle reads and writes position and velocity, and can `bind` a drawn object.
- `world.addJoint({ type, bodyA, bodyB, anchorA, anchorB, axis })` — `revolute`, `prismatic`, `spherical`, or `fixed`. Anchors are in each body's local space; that is the whole vocabulary an articulated chain of links needs. The call returns a joint handle.
- Joint motors (added 0.2.0, 2026-12-01): on revolute and prismatic joints, the handle's `setMotorPosition(target, { stiffness, damping })` drives the joint to a target along its free axis — radians for a hinge, metres for a slider, both measured from the pose the joint was created in — and holds it there; `setMotorVelocity(target)` drives at a steady speed; `setMotor({...})` combines the two; `stopMotor()` releases the joint. A `motor` option on `addJoint` sets the first three at creation. Three engine behaviours were found while proving this, recorded here so they are not rediscovered: (1) velocity mode runs through the engine's combined motor call with the position terms zeroed, because the dedicated velocity call's factor term under-delivered in testing (0.37 m in 1 s at a 1 m/s target, against exactly 1.0 m through the combined call); (2) this engine build does not switch a configured motor off when its gains are zeroed — a zeroed motor still held a link at its target against gravity — so `stopMotor` re-creates the same joint without a motor, keeping its anchors, axis, and bodies; (3) a body a motor held still can be asleep, so every motor call wakes both bodies — without that, a released body stays frozen mid-pose. This engine build also exposes no per-motor force limit, so the wrapper offers none; stiffness and damping are the tuning a caller gets.
- `world.step(dt)` — advances in fixed steps from an accumulator (a slow frame takes more steps, never a bigger step, so behaviour does not depend on frame rate; steps are capped per call and any excess time is dropped rather than spiralling), then syncs every bound object. Syncing is duck-typed: the body's translation and rotation are written through `position.set(...)` and `quaternion.set(...)`, so a THREE.Object3D works, and so does the mesh behind a Photonic handle (`handle.getMesh()`). The physics package does not import the renderer.
- `body.remove()` and `world.dispose()` close what was opened.

## Packaging

A second package out of this repo, as its own folder with its own `package.json`, version, and changelog discipline: the renderer stays dependency-light, a consumer that needs physics takes both, and a consumer that does not never pays the engine's size. Until npm publishing — the owner's word only, as with the renderer — consumers use the peer-checkout convention: `"@codecube/photonic-physics": "file:../photonic/physics"` with imports from `@codecube/photonic-physics`. Three is an optional peer, declared for version alignment only; the runtime never imports it.

## Verification

`physics/test/proof.mjs` (`npm test` in `physics/`) runs four headless scenes in Node against the real engine, eleven checks in all: a box dropped from y=5 comes to rest at y=0.5 — exactly its half height above a ground whose top is y=0 — with a bound stand-in object synced to the same pose; a link hung from a revolute joint swings down under gravity while holding its joint radius (√2) to within tolerance across the swing; a revolute motor drives a hanging link to a 45° target, holds it against gravity, and frees it to hang again on `stopMotor`; and a prismatic motor drives a slider to a target position, then at a steady −1 m/s for exactly the metre that predicts, then holds it there. A motor call on a spherical joint (no free axis) throws. All eleven pass.

## Deliberately not in this version

- **Colliders from arbitrary geometry** (convex hulls and triangle meshes from a drawn object's vertices). The five primitive shapes cover the skeleton's scenes; geometry-derived colliders come when a real scene needs them.
- **A Photonic-scene binding helper** (creating bodies straight from scene handles with matching shapes). The duck-typed bind is enough for the first consumers; a helper earns its place when a second consumer repeats the same wiring.
- **Events, raycasts, and character controllers** — Rapier has them; no scene here needs them yet.
