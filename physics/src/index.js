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
    if (options.shape) {
      const cd = colliderDesc({
        ...options.shape,
        density: options.density ?? options.shape.density,
        friction: options.friction ?? options.shape.friction,
        restitution: options.restitution ?? options.shape.restitution,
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
