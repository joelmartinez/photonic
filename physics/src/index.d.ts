export interface Vec3Like { x?: number; y?: number; z?: number }
export interface QuatLike { x?: number; y?: number; z?: number; w?: number }
interface ShapeProps { density?: number; friction?: number; restitution?: number }
export interface GeometryLike {
  positions?: ArrayLike<number>; vertices?: ArrayLike<number>; indices?: ArrayLike<number>;
  attributes?: { position?: { array: ArrayLike<number> } };
  index?: { array: ArrayLike<number> } | ArrayLike<number> | null;
  geometry?: GeometryLike;
}
export type ShapeDesc =
  | ({ kind: 'cuboid'; halfExtents?: Vec3Like | number[] } & ShapeProps)
  | ({ kind: 'ball'; radius?: number } & ShapeProps)
  | ({ kind: 'capsule'; halfHeight?: number; radius?: number } & ShapeProps)
  | ({ kind: 'cylinder'; halfHeight?: number; radius?: number } & ShapeProps)
  | ({ kind: 'cone'; halfHeight?: number; radius?: number } & ShapeProps)
  | ({ kind: 'convexHull'; points?: ArrayLike<number> | (Vec3Like | number[])[]; geometry?: GeometryLike } & ShapeProps)
  | ({ kind: 'convexMesh'; vertices?: ArrayLike<number> | (Vec3Like | number[])[]; points?: ArrayLike<number> | (Vec3Like | number[])[]; indices?: ArrayLike<number>; geometry?: GeometryLike } & ShapeProps)
  | ({ kind: 'trimesh'; vertices?: ArrayLike<number> | (Vec3Like | number[])[]; points?: ArrayLike<number> | (Vec3Like | number[])[]; indices?: ArrayLike<number>; geometry?: GeometryLike } & ShapeProps);
export declare function shapeFromGeometry(source: GeometryLike, kind?: 'convexHull' | 'trimesh'): ShapeDesc;
export interface SyncableObject {
  position: { set(x: number, y: number, z: number): void };
  quaternion: { set(x: number, y: number, z: number, w: number): void };
}
export interface BodyOptions {
  type?: 'dynamic' | 'fixed' | 'kinematic';
  shape?: ShapeDesc;
  geometry?: GeometryLike;
  collider?: 'convexHull' | 'trimesh';
  position?: Vec3Like | number[];
  rotation?: QuatLike | number[];
  density?: number; friction?: number; restitution?: number;
  linearDamping?: number; angularDamping?: number; lockRotations?: boolean;
  object?: SyncableObject;
}
export interface MotorOptions {
  targetPosition?: number; targetVelocity?: number;
  stiffness?: number; damping?: number;
}
export interface JointOptions {
  type?: 'revolute' | 'fixed' | 'spherical' | 'prismatic';
  bodyA: PhysicsBody; bodyB: PhysicsBody;
  anchorA?: Vec3Like | number[]; anchorB?: Vec3Like | number[];
  axis?: Vec3Like | number[];
  frameA?: QuatLike | number[]; frameB?: QuatLike | number[];
  motor?: MotorOptions;
}
export declare class PhysicsJoint {
  readonly type: string;
  setMotorPosition(target: number, options?: { stiffness?: number; damping?: number }): this;
  setMotorVelocity(target: number): this;
  setMotor(options?: MotorOptions): this;
  stopMotor(): this;
  remove(): void;
}
export interface WorldOptions { gravity?: Vec3Like | number[]; stepSize?: number; maxSubSteps?: number }
export declare class PhysicsBody {
  getPosition(): { x: number; y: number; z: number };
  getRotation(): { x: number; y: number; z: number; w: number };
  setPosition(position: Vec3Like | number[]): void;
  setVelocity(velocity: Vec3Like | number[]): void;
  bind(object: SyncableObject | null): this;
  applyToObject(object: SyncableObject): void;
  sync(): void;
  remove(): void;
}
export declare class PhysicsWorld {
  readonly time: number;
  readonly bodyCount: number;
  stepSize: number; maxSubSteps: number;
  addBody(options?: BodyOptions): PhysicsBody;
  addJoint(options: JointOptions): PhysicsJoint;
  step(dt: number): number;
  sync(): void;
  dispose(): void;
}
export declare function createPhysicsWorld(options?: WorldOptions): Promise<PhysicsWorld>;
