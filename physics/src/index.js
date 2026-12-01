// Photonic Physics — a small rigid-body API over Rapier. See design/PHYSICS.md.
// The ES build of rapier3d-compat is imported by path: the package has no
// exports map and its package "main" is a CommonJS file, which Node's ESM
// loader rejects; the .es.js file is the same build bundlers pick anyway.
import * as RAPIER from '@dimforge/rapier3d-compat/rapier.es.js';

let rapierReady = null;
function ensureRapier() {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

const V = (v, fallback = 0) => (v == null ? fallback : v);
function vec3(v, fallback) {
  if (!v) return fallback;
  if (Array.isArray(v)) return { x: V(v[0]), y: V(v[1]), z: V(v[2]) };
  return { x: V(v.x), y: V(v.y), z: V(v.z) };
}
function quat(q) {
  if (!q) return { x: 0, y: 0, z: 0, w: 1 };
  if (Array.isArray(q)) return { x: V(q[0]), y: V(q[1]), z: V(q[2]), w: V(q[3], 1) };
  return { x: V(q.x), y: V(q.y), z: V(q.z), w: V(q.w, 1) };
}

// Points arrive as a flat number list, or as a list of [x, y, z] / {x, y, z}.
function flatPoints(points, what) {
  if (!points) throw new Error(`photonic-physics: ${what} needs points`);
  const arr = Array.from(points);
  if (!arr.length) throw new Error(`photonic-physics: ${what} needs points`);
  if (typeof arr[0] === 'number') {
    if (arr.length % 3) throw new Error(`photonic-physics: ${what} points must come in threes (x, y, z)`);
    return new Float32Array(arr);
  }
  const out = new Float32Array(arr.length * 3);
  arr.forEach((p, i) => {
    const v = vec3(p, { x: 0, y: 0, z: 0 });
    out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
  });
  return out;
}

function flatIndices(indices, vertexCount, what) {
  if (indices != null) return new Uint32Array(Array.from(indices));
  // No index list: the vertices are a triangle soup, in order.
  if (vertexCount % 3) throw new Error(`photonic-physics: ${what} without indices needs a vertex count divisible by three`);
  const out = new Uint32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) out[i] = i;
  return out;
}

// This engine build happily returns a "hull" for flat, coplanar points — a
// collider with no volume that collides like a sheet, not a solid (found by
// the proof, 2026-12-01). Hull shapes therefore check for real volume first:
// the points must not all lie in one plane.
function assertHasVolume(pts, what) {
  const n = pts.length / 3;
  const at = (i) => [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const p0 = at(0);
  let p1 = null, d1 = 0;
  for (let i = 1; i < n; i++) { const d = len(sub(at(i), p0)); if (d > d1) { d1 = d; p1 = at(i); } }
  if (!p1 || d1 === 0) throw new Error(`photonic-physics: ${what} points are all the same point; a hull needs volume`);
  const axis = sub(p1, p0);
  let p2 = null, d2 = 0;
  for (let i = 1; i < n; i++) {
    const v = sub(at(i), p0);
    const cross = [axis[1] * v[2] - axis[2] * v[1], axis[2] * v[0] - axis[0] * v[2], axis[0] * v[1] - axis[1] * v[0]];
    const d = len(cross) / d1;
    if (d > d2) { d2 = d; p2 = at(i); }
  }
  if (!p2 || d2 === 0) throw new Error(`photonic-physics: ${what} points all lie on one line; a hull needs volume`);
  const e1 = sub(p1, p0), e2 = sub(p2, p0);
  const normal = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const nl = len(normal);
  let maxOff = 0;
  for (let i = 0; i < n; i++) {
    const v = sub(at(i), p0);
    maxOff = Math.max(maxOff, Math.abs((v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2]) / nl));
  }
  if (maxOff < 1e-6) throw new Error(`photonic-physics: ${what} points all lie in one plane; a hull needs volume, and a flat shape wants a cuboid or a trimesh instead`);
}

// Pull plain vertex/index arrays out of a drawn object's geometry: the
// JSCAD-shaped data Photonic's addGeometry takes ({ positions, indices }),
// a THREE.BufferGeometry ({ attributes.position.array, index.array }), or a
// mesh-like object carrying one under .geometry. No engine type is imported.
function geometryArrays(source, what) {
  if (!source) throw new Error(`photonic-physics: ${what} needs a geometry`);
  const g = source.geometry || source;
  const rawPositions = g.positions ?? g.vertices ?? g.attributes?.position?.array;
  if (!rawPositions) throw new Error(`photonic-physics: ${what} could not find vertex positions on the geometry given`);
  const vertices = flatPoints(rawPositions, what);
  const rawIndices = g.indices ?? (g.index ? (g.index.array ?? g.index) : null);
  return { vertices, indices: rawIndices == null ? null : Array.from(rawIndices) };
}

// Build a shape from a drawn object's geometry. kind is 'convexHull' (the
// default: the smallest convex shape wrapping the geometry — right for a
// moving part) or 'trimesh' (the geometry's own triangles — right for a
// fixed shape other bodies collide against; a dynamic trimesh cannot spin
// reliably, and the engine treats its mass as coming from its surface).
export function shapeFromGeometry(source, kind = 'convexHull') {
  const { vertices, indices } = geometryArrays(source, 'shapeFromGeometry');
  if (kind === 'convexHull') return { kind, points: vertices };
  if (kind === 'trimesh') return { kind, vertices, indices };
  throw new Error(`photonic-physics: shapeFromGeometry kind must be "convexHull" or "trimesh", not "${kind}"`);
}

function colliderDesc(shape) {
  if (!shape || !shape.kind) throw new Error('photonic-physics: a body needs a shape with a kind');
  let desc;
  switch (shape.kind) {
    case 'cuboid': {
      const h = vec3(shape.halfExtents, { x: 0.5, y: 0.5, z: 0.5 });
      desc = RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z);
      break;
    }
    case 'ball':
      desc = RAPIER.ColliderDesc.ball(V(shape.radius, 0.5));
      break;
    case 'capsule':
      desc = RAPIER.ColliderDesc.capsule(V(shape.halfHeight, 0.5), V(shape.radius, 0.25));
      break;
    case 'cylinder':
      desc = RAPIER.ColliderDesc.cylinder(V(shape.halfHeight, 0.5), V(shape.radius, 0.5));
      break;
    case 'cone':
      desc = RAPIER.ColliderDesc.cone(V(shape.halfHeight, 0.5), V(shape.radius, 0.5));
      break;
    case 'convexHull': {
      const source = shape.geometry ? geometryArrays(shape.geometry, 'a convexHull shape').vertices : shape.points;
      const points = flatPoints(source, 'a convexHull shape');
      assertHasVolume(points, 'a convexHull shape\'s');
      desc = RAPIER.ColliderDesc.convexHull(points);
      if (!desc) throw new Error('photonic-physics: the points given do not form a convex hull (they may be flat or degenerate)');
      break;
    }
    case 'convexMesh': {
      const arrays = shape.geometry
        ? geometryArrays(shape.geometry, 'a convexMesh shape')
        : { vertices: flatPoints(shape.vertices ?? shape.points, 'a convexMesh shape'), indices: shape.indices ?? null };
      const vertices = arrays.vertices instanceof Float32Array ? arrays.vertices : flatPoints(arrays.vertices, 'a convexMesh shape');
      assertHasVolume(vertices, 'a convexMesh shape\'s');
      const indices = flatIndices(arrays.indices, vertices.length / 3, 'a convexMesh shape');
      desc = RAPIER.ColliderDesc.convexMesh(vertices, indices);
      if (!desc) throw new Error('photonic-physics: the geometry given does not form a convex mesh (it may be flat or degenerate)');
      break;
    }
    case 'trimesh': {
      const arrays = shape.geometry
        ? geometryArrays(shape.geometry, 'a trimesh shape')
        : { vertices: flatPoints(shape.vertices ?? shape.points, 'a trimesh shape'), indices: shape.indices ?? null };
      const vertices = arrays.vertices instanceof Float32Array ? arrays.vertices : flatPoints(arrays.vertices, 'a trimesh shape');
      const indices = flatIndices(arrays.indices, vertices.length / 3, 'a trimesh shape');
      desc = RAPIER.ColliderDesc.trimesh(vertices, indices);
      break;
    }
    default:
      throw new Error(`photonic-physics: unknown shape kind "${shape.kind}"`);
  }
  if (shape.density != null) desc.setDensity(shape.density);
  if (shape.friction != null) desc.setFriction(shape.friction);
  if (shape.restitution != null) desc.setRestitution(shape.restitution);
  return desc;
}

class PhysicsBody {
  constructor(world, rigidBody, collider) {
    this._world = world;
    this._rigidBody = rigidBody;
    this._collider = collider;
    this._object = null;
  }
  get raw() { return this._rigidBody; }
  getPosition() { const t = this._rigidBody.translation(); return { x: t.x, y: t.y, z: t.z }; }
  getRotation() { const r = this._rigidBody.rotation(); return { x: r.x, y: r.y, z: r.z, w: r.w }; }
  setPosition(position) {
    const p = vec3(position, { x: 0, y: 0, z: 0 });
    this._rigidBody.setTranslation(p, true);
  }
  setVelocity(velocity) {
    const v = vec3(velocity, { x: 0, y: 0, z: 0 });
    this._rigidBody.setLinvel(v, true);
  }
  // Bind any object with position/quaternion fields (a THREE.Object3D, or a
  // Photonic handle's mesh). sync() writes the body's transform into it.
  bind(object) { this._object = object; if (object) this.applyToObject(object); return this; }
  applyToObject(object) {
    const t = this._rigidBody.translation();
    const r = this._rigidBody.rotation();
    object.position.set(t.x, t.y, t.z);
    object.quaternion.set(r.x, r.y, r.z, r.w);
  }
  sync() { if (this._object) this.applyToObject(this._object); }
  remove() {
    if (this._object) this._object = null;
    this._world._removeBody(this);
  }
}

class PhysicsJoint {
  constructor(world, joint, type) {
    this._world = world;
    this._joint = joint;
    this.type = type;
  }
  get raw() { return this._joint; }
  _requireMotor() {
    if (this.type !== 'revolute' && this.type !== 'prismatic')
      throw new Error(`photonic-physics: a "${this.type}" joint has no motor; motors exist on revolute and prismatic joints`);
  }
  // A body the motor held still can be asleep; a motor change must wake both
  // bodies or a cleared motor leaves the body frozen mid-pose (found by the
  // proof's stop check, 2026-12-01).
  _wakeBodies() {
    this._joint.body1().wakeUp();
    this._joint.body2().wakeUp();
  }
  // Drive the joint to a target along its free axis and hold it there:
  // radians for a revolute joint, metres for a prismatic one, both measured
  // from the pose the joint was created in. Stiffness and damping tune the
  // hold; the defaults held every proof scene.
  setMotorPosition(target, options = {}) {
    this._requireMotor();
    this._joint.configureMotorPosition(target, V(options.stiffness, 1e5), V(options.damping, 1e3));
    this._wakeBodies();
    return this;
  }
  // Drive the joint at a steady speed along its free axis (radians or metres
  // per second). Goes through the engine's combined motor call with the
  // position terms zeroed: the dedicated velocity call's factor term
  // under-delivered in testing (0.37 m in 1 s at a 1 m/s target, 2026-12-01).
  setMotorVelocity(target) {
    this._requireMotor();
    this._joint.configureMotor(0, target, 0, 0);
    this._wakeBodies();
    return this;
  }
  // Position and velocity in one call, for a drive that should arrive at a
  // target while moving at a capped speed.
  setMotor(options = {}) {
    this._requireMotor();
    const hasPosition = options.targetPosition != null;
    this._joint.configureMotor(
      V(options.targetPosition),
      V(options.targetVelocity),
      V(options.stiffness, hasPosition ? 1e5 : 0),
      V(options.damping, hasPosition ? 1e3 : 0),
    );
    this._wakeBodies();
    return this;
  }
  // Release the joint: free to move under gravity and contacts again. This
  // engine build does not switch a configured motor off when its gains are
  // zeroed (verified 2026-12-01: a zeroed motor still held a link at its
  // target against gravity), so releasing re-creates the same joint without
  // a motor, keeping its anchors, axis, and bodies.
  stopMotor() {
    this._requireMotor();
    if (this._recreate) {
      this._world._world.removeImpulseJoint(this._joint);
      this._joint = this._recreate();
    } else {
      this._joint.configureMotor(0, 0, 0, 0);
    }
    this._wakeBodies();
    return this;
  }
  remove() { this._world._removeJoint(this); }
}

class PhysicsWorld {
  constructor(options = {}) {
    const gravity = vec3(options.gravity, { x: 0, y: -9.81, z: 0 });
    this._world = new RAPIER.World(gravity);
    this.stepSize = V(options.stepSize, 1 / 60);
    this.maxSubSteps = V(options.maxSubSteps, 8);
    this._accumulator = 0;
    this._bodies = new Set();
    this._joints = new Set();
    this.time = 0;
  }
  get raw() { return this._world; }

  addBody(options = {}) {
    const type = options.type || 'dynamic';
    let desc;
    if (type === 'dynamic') desc = RAPIER.RigidBodyDesc.dynamic();
    else if (type === 'fixed') desc = RAPIER.RigidBodyDesc.fixed();
    else if (type === 'kinematic') desc = RAPIER.RigidBodyDesc.kinematicPositionBased();
    else throw new Error(`photonic-physics: unknown body type "${type}"`);
    const p = vec3(options.position, { x: 0, y: 0, z: 0 });
    desc.setTranslation(p.x, p.y, p.z);
    const q = quat(options.rotation);
    desc.setRotation(q);
    if (options.linearDamping != null) desc.setLinearDamping(options.linearDamping);
    if (options.angularDamping != null) desc.setAngularDamping(options.angularDamping);
    if (options.lockRotations) desc.lockRotations();
    const rigidBody = this._world.createRigidBody(desc);
    let collider = null;
    // A body can be built straight from a drawn object's geometry instead of
    // a named shape: addBody({ geometry, collider: 'convexHull' | 'trimesh' }).
    const shape = options.shape ?? (options.geometry ? shapeFromGeometry(options.geometry, options.collider || 'convexHull') : null);
    if (shape) {
      const cd = colliderDesc({
        ...shape,
        density: options.density ?? shape.density,
        friction: options.friction ?? shape.friction,
        restitution: options.restitution ?? shape.restitution,
      });
      collider = this._world.createCollider(cd, rigidBody);
    }
    const body = new PhysicsBody(this, rigidBody, collider);
    this._bodies.add(body);
    if (options.object) body.bind(options.object);
    return body;
  }

  addJoint(options = {}) {
    const { bodyA, bodyB } = options;
    if (!bodyA || !bodyB) throw new Error('photonic-physics: a joint needs bodyA and bodyB');
    const anchorA = vec3(options.anchorA, { x: 0, y: 0, z: 0 });
    const anchorB = vec3(options.anchorB, { x: 0, y: 0, z: 0 });
    let data;
    switch (options.type || 'revolute') {
      case 'revolute': {
        const axis = vec3(options.axis, { x: 0, y: 0, z: 1 });
        data = RAPIER.JointData.revolute(anchorA, anchorB, axis);
        break;
      }
      case 'fixed':
        data = RAPIER.JointData.fixed(anchorA, quat(options.frameA), anchorB, quat(options.frameB));
        break;
      case 'spherical':
        data = RAPIER.JointData.spherical(anchorA, anchorB);
        break;
      case 'prismatic': {
        const axis = vec3(options.axis, { x: 1, y: 0, z: 0 });
        data = RAPIER.JointData.prismatic(anchorA, anchorB, axis);
        break;
      }
      default:
        throw new Error(`photonic-physics: unknown joint type "${options.type}"`);
    }
    const joint = this._world.createImpulseJoint(data, bodyA.raw, bodyB.raw, true);
    const handle = new PhysicsJoint(this, joint, options.type || 'revolute');
    handle._recreate = () => this._world.createImpulseJoint(data, bodyA.raw, bodyB.raw, true);
    this._joints.add(handle);
    if (options.motor) {
      if (options.motor.targetPosition != null && options.motor.targetVelocity != null) handle.setMotor(options.motor);
      else if (options.motor.targetPosition != null) handle.setMotorPosition(options.motor.targetPosition, options.motor);
      else if (options.motor.targetVelocity != null) handle.setMotorVelocity(options.motor.targetVelocity);
    }
    return handle;
  }

  // Advance by dt seconds in fixed steps, then sync every bound object.
  // Returns the number of fixed steps taken.
  step(dt) {
    if (!(dt > 0)) { this.sync(); return 0; }
    this._accumulator += dt;
    let steps = 0;
    this._world.timestep = this.stepSize;
    while (this._accumulator >= this.stepSize && steps < this.maxSubSteps) {
      this._world.step();
      this._accumulator -= this.stepSize;
      this.time += this.stepSize;
      steps++;
    }
    if (steps === this.maxSubSteps) this._accumulator = 0;
    this.sync();
    return steps;
  }

  sync() { for (const body of this._bodies) body.sync(); }
  get bodyCount() { return this._bodies.size; }
  _removeBody(body) {
    if (!this._bodies.delete(body)) return;
    this._world.removeRigidBody(body.raw);
  }
  _removeJoint(joint) {
    if (!this._joints.delete(joint)) return;
    this._world.removeImpulseJoint(joint.raw);
  }
  dispose() {
    this._bodies.clear();
    this._joints.clear();
    this._world.free();
  }
}

export async function createPhysicsWorld(options = {}) {
  await ensureRapier();
  return new PhysicsWorld(options);
}

export { PhysicsWorld, PhysicsBody, PhysicsJoint };
