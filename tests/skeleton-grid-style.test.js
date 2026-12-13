import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PhotonicSkeleton, DEFAULT_SKELETON_STYLE } from '../src/PhotonicSkeleton.js';
import { PhotonicGrid } from '../src/PhotonicGrid.js';

const CONNECTIONS = [['hip', 'knee'], ['knee', 'ankle']];
const POSE = {
  hip: { x: 0, y: 1, z: 0, confidence: 1 },
  knee: { x: 0, y: 0.5, z: 0, confidence: 1 },
  ankle: { x: 0, y: 0, z: 0, confidence: 1 }
};

function makeSkeleton(options = {}) {
  const scene = new THREE.Scene();
  const skeleton = new PhotonicSkeleton(scene, { connections: CONNECTIONS, ...options });
  skeleton.setPose(POSE);
  return skeleton;
}

function boneMeshes(skeleton, key) {
  const group = skeleton.group.children.find((c) => c.userData.connection === key && c.userData.kind === 'bone');
  assert.ok(group, `bone group ${key}`);
  const [shell, fill] = group.children;
  return { group, shell, fill };
}

function jointMeshes(skeleton, name) {
  const group = skeleton.group.children.find((c) => c.userData.jointName === name);
  assert.ok(group, `joint group ${name}`);
  const [glow, hollow, core] = group.children;
  return { group, glow, hollow, core };
}

test('default skeleton style is unchanged: uniform bones, equal joints', () => {
  assert.equal(DEFAULT_SKELETON_STYLE.boneTaper, 0);
  const skeleton = makeSkeleton();
  const { fill, shell } = boneMeshes(skeleton, 'hip|knee');
  assert.equal(fill.geometry.parameters.radiusTop, 1);
  assert.equal(fill.geometry.parameters.radiusBottom, 1);
  assert.equal(fill.scale.x, DEFAULT_SKELETON_STYLE.boneRadius);
  assert.equal(shell.scale.x, DEFAULT_SKELETON_STYLE.boneRadius * DEFAULT_SKELETON_STYLE.outlineScale);
  assert.equal(jointMeshes(skeleton, 'knee').core.scale.x, DEFAULT_SKELETON_STYLE.jointRadius);
  skeleton.dispose();
});

test('boneTaper narrows the distal end; shell follows; setStyle restores uniform', () => {
  const skeleton = makeSkeleton({ style: { boneTaper: 0.5 } });
  const { fill, shell } = boneMeshes(skeleton, 'knee|ankle');
  // Cylinder top (+Y) maps onto proximal->distal, so radiusTop is distal.
  assert.equal(fill.geometry.parameters.radiusTop, 0.5);
  assert.equal(fill.geometry.parameters.radiusBottom, 1);
  assert.equal(shell.geometry, fill.geometry, 'shell shares the tapered geometry');
  assert.equal(fill.scale.x, DEFAULT_SKELETON_STYLE.boneRadius);
  assert.equal(shell.scale.x, DEFAULT_SKELETON_STYLE.boneRadius * DEFAULT_SKELETON_STYLE.outlineScale);

  skeleton.setStyle({ boneTaper: 0 });
  const restored = boneMeshes(skeleton, 'knee|ankle');
  assert.equal(restored.fill.geometry.parameters.radiusTop, 1);
  assert.equal(restored.fill.geometry.parameters.radiusBottom, 1);
  skeleton.dispose();
});

test('boneTaper is clamped to 0..0.95 and junk declines to uniform', () => {
  const over = makeSkeleton({ style: { boneTaper: 2 } });
  assert.ok(Math.abs(boneMeshes(over, 'hip|knee').fill.geometry.parameters.radiusTop - 0.05) < 1e-9);
  over.dispose();
  const junk = makeSkeleton({ style: { boneTaper: 'wide' } });
  assert.equal(boneMeshes(junk, 'hip|knee').fill.geometry.parameters.radiusTop, 1);
  junk.dispose();
});

test('boneRadiusFor scales per connection in authored order; declines fall back to 1', () => {
  const seen = [];
  const skeleton = makeSkeleton({
    boneRadiusFor: (a, b) => {
      seen.push(`${a}|${b}`);
      if (a === 'hip' && b === 'knee') return 2;
      if (a === 'knee') return undefined; // decline
      return 1;
    }
  });
  assert.deepEqual(seen.sort(), ['hip|knee', 'knee|ankle']);
  const thigh = boneMeshes(skeleton, 'hip|knee');
  assert.equal(thigh.fill.scale.x, DEFAULT_SKELETON_STYLE.boneRadius * 2);
  assert.equal(thigh.shell.scale.x, DEFAULT_SKELETON_STYLE.boneRadius * 2 * DEFAULT_SKELETON_STYLE.outlineScale);
  assert.equal(boneMeshes(skeleton, 'knee|ankle').fill.scale.x, DEFAULT_SKELETON_STYLE.boneRadius);
  skeleton.dispose();

  const invalid = makeSkeleton({ boneRadiusFor: () => Number.NaN });
  assert.equal(boneMeshes(invalid, 'hip|knee').fill.scale.x, DEFAULT_SKELETON_STYLE.boneRadius);
  invalid.dispose();
});

test('jointRadiusFor scales core, glow, and hollow together', () => {
  const skeleton = makeSkeleton({ jointRadiusFor: (name) => (name === 'knee' ? 1.5 : undefined) });
  const knee = jointMeshes(skeleton, 'knee');
  assert.equal(knee.core.scale.x, DEFAULT_SKELETON_STYLE.jointRadius * 1.5);
  assert.equal(knee.glow.scale.x, DEFAULT_SKELETON_STYLE.jointRadius * 1.5 * DEFAULT_SKELETON_STYLE.glowScale);
  assert.equal(knee.hollow.scale.x, DEFAULT_SKELETON_STYLE.jointRadius * 1.5 * DEFAULT_SKELETON_STYLE.hollowJointScale);
  assert.equal(jointMeshes(skeleton, 'hip').core.scale.x, DEFAULT_SKELETON_STYLE.jointRadius);
  skeleton.dispose();
});

test('taper and radius hooks compose', () => {
  const skeleton = makeSkeleton({
    style: { boneTaper: 0.4, boneRadius: 0.02 },
    boneRadiusFor: () => 3
  });
  const { fill } = boneMeshes(skeleton, 'hip|knee');
  assert.equal(fill.scale.x, 0.06); // proximal radius
  assert.ok(Math.abs(fill.geometry.parameters.radiusTop - 0.6) < 1e-9); // distal = 0.06 * 0.6
  skeleton.dispose();
});

test('grid defaults are unchanged (studio and legacy)', () => {
  const studio = new PhotonicGrid();
  assert.equal(studio.floorPlane.material.color.getHex(), 0xd8cdb6);
  assert.equal(studio.floorPlane.material.opacity, 1);
  assert.equal(studio.floorPlane.material.transparent, false);
  assert.equal(studio.floorPlane.visible, true);
  assert.equal(studio.gridHelper.material.uniforms.uColor.value.getHex(), 0x8a7f70);
  assert.equal(studio.gridHelper.material.uniforms.uOpacity.value, 0.45);
  studio.dispose();

  const legacy = new PhotonicGrid({ studioLook: false });
  assert.equal(legacy.floorPlane.material.color.getHex(), 0xd3d3d3);
  assert.equal(legacy.gridHelper.material.uniforms.uColor.value.getHex(), 0x333333);
  assert.equal(legacy.gridHelper.material.uniforms.uOpacity.value, 1);
  legacy.dispose();
});

test('grid floor options dress a dark stage; runtime setters match', () => {
  const grid = new PhotonicGrid({
    floorColor: 0x101418,
    floorOpacity: 0.6,
    gridColor: 0x3a4656,
    gridOpacity: 0.8
  });
  assert.equal(grid.floorPlane.material.color.getHex(), 0x101418);
  assert.equal(grid.floorPlane.material.opacity, 0.6);
  assert.equal(grid.floorPlane.material.transparent, true);
  assert.equal(grid.floorPlane.visible, true);
  assert.equal(grid.gridHelper.material.uniforms.uColor.value.getHex(), 0x3a4656);
  assert.equal(grid.gridHelper.material.uniforms.uOpacity.value, 0.8);

  grid.setFloorColor(0x000000);
  grid.setFloorOpacity(1);
  assert.equal(grid.floorPlane.material.color.getHex(), 0x000000);
  assert.equal(grid.floorPlane.material.transparent, false);
  grid.dispose();
});

test('showFloor false hides the floor but keeps the grid', () => {
  const grid = new PhotonicGrid({ showFloor: false });
  assert.equal(grid.floorPlane.visible, false);
  assert.equal(grid.gridHelper.visible, true);
  grid.setFloorVisible(true);
  assert.equal(grid.floorPlane.visible, true);
  grid.dispose();
});
