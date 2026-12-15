// PhotonicGrid stability contract (2026-12-15 rework).
//
// The grid jumped/pulsed under camera orbit because its LOD fade was a
// distance/view-angle heuristic applied to both axes together. The
// replacement is world-anchored with per-axis footprint (fwidth) LOD.
// These tests pin the module-level contract the surfaces rely on: the
// legacy API keeps working, the pattern inputs are world coordinates
// only, the fade disc follows the camera without moving the pattern,
// and a fixed fade centre stays fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PhotonicGrid } from '../src/PhotonicGrid.js';

const uniforms = (grid) => grid.gridHelper.material.uniforms;

test('defaults keep the studio look and stage spacings', () => {
  const grid = new PhotonicGrid();
  assert.equal(uniforms(grid).uMinorSpacing.value, 0.2);
  assert.equal(uniforms(grid).uMajorSpacing.value, 1.0);
  assert.equal(uniforms(grid).uSuperSpacing.value, 10.0);
  assert.equal(uniforms(grid).uOpacity.value, 0.45);
  assert.equal(uniforms(grid).uFadeStart.value, 9);
  assert.equal(uniforms(grid).uFadeEnd.value, 20);
  assert.equal(grid.floorPlane.visible, true);
  grid.dispose();
});

test('dark-stage options pass through (app/hero composition)', () => {
  const grid = new PhotonicGrid({ showFloor: false, gridColor: 0x33505c, gridOpacity: 0.45 });
  assert.equal(grid.floorPlane.visible, false);
  assert.equal(uniforms(grid).uColor.value.getHex(), 0x33505c);
  // Axis colour follows the grid colour until set separately.
  assert.equal(uniforms(grid).uAxisColor.value.getHex(), 0x33505c);
  grid.setColor(0x406a7d);
  // Axis follows setColor until set separately (app/hero call setColor
  // after construction).
  assert.equal(uniforms(grid).uAxisColor.value.getHex(), 0x406a7d);
  grid.setAxisColor(0x2dd4bf);
  grid.setColor(0x33505c);
  assert.equal(uniforms(grid).uColor.value.getHex(), 0x33505c);
  assert.equal(uniforms(grid).uAxisColor.value.getHex(), 0x2dd4bf);
  grid.dispose();
});

test('fade disc follows the camera; pattern stays world-anchored', () => {
  const grid = new PhotonicGrid();
  grid.updateCameraPosition(new THREE.Vector3(3, 1.4, -4));
  assert.equal(uniforms(grid).uFadeCenter.value.x, 3);
  assert.equal(uniforms(grid).uFadeCenter.value.y, -4);
  assert.equal(grid.gridHelper.position.x, 3);
  assert.equal(grid.gridHelper.position.z, -4);
  assert.ok(Math.abs(uniforms(grid).uCameraHeight.value - 1.4) < 1e-9);
  // The shader pattern is a function of world position only: no camera
  // position uniform feeds line placement (the old uCameraPosition did).
  const frag = grid.gridHelper.material.fragmentShader;
  assert.match(frag, /vWorldPosition\.xz/);
  assert.doesNotMatch(frag, /uCameraPosition/);
  assert.match(frag, /fwidth/);
  grid.dispose();
});

test('fixed fade centre stays put while the camera moves', () => {
  const grid = new PhotonicGrid({ fadeCenter: [0, 0], fadeStart: 5, fadeEnd: 12 });
  grid.updateCameraPosition(new THREE.Vector3(8, 2, 8));
  assert.equal(uniforms(grid).uFadeCenter.value.x, 0);
  assert.equal(uniforms(grid).uFadeCenter.value.y, 0);
  assert.equal(grid.gridHelper.position.x, 0);
  // Mesh covers the fade disc.
  assert.ok(grid.gridHelper.scale.x >= 24);
  grid.setFadeCenter(null);
  grid.updateCameraPosition(new THREE.Vector3(8, 2, 8));
  assert.equal(uniforms(grid).uFadeCenter.value.x, 8);
  grid.dispose();
});

test('below-plane guard input tracks camera height above the plane', () => {
  const grid = new PhotonicGrid();
  grid.updateCameraPosition(new THREE.Vector3(0, -1.5, -3));
  assert.ok(uniforms(grid).uCameraHeight.value < 0);
  assert.equal(grid.gridHelper.material.side, THREE.FrontSide);
  grid.dispose();
});

test('legacy API: divisions, scale, LOD thresholds, visibility, floor', () => {
  const grid = new PhotonicGrid({ studioLook: false });
  assert.equal(uniforms(grid).uOpacity.value, 1.0);
  grid.setDivisions(10);
  assert.equal(uniforms(grid).uMinorSpacing.value, 0.1);
  grid.setScale(2);
  assert.equal(uniforms(grid).uSpacingScale.value, 2);
  grid.setScale(0); // junk declines
  assert.equal(uniforms(grid).uSpacingScale.value, 2);
  grid.setFineLODThreshold(0.003);
  assert.equal(uniforms(grid).uMinorFadeScale.value, 2);
  grid.setCenterLODThreshold(0.00075);
  assert.equal(uniforms(grid).uMajorFadeScale.value, 0.5);
  grid.setOpacity(0.65);
  assert.equal(uniforms(grid).uOpacity.value, 0.65);
  grid.setVisible(false);
  assert.equal(grid.gridHelper.visible, false);
  grid.setFloorVisible(false);
  assert.equal(grid.floorPlane.visible, false);
  grid.setFloorColor(0x10151a);
  assert.equal(grid.floorPlane.material.color.getHex(), 0x10151a);
  grid.setFloorOpacity(0.5);
  assert.equal(grid.floorPlane.material.transparent, true);
  grid.setFadeRange(4, 10);
  assert.equal(uniforms(grid).uFadeEnd.value, 10);
  assert.ok(grid.gridHelper.scale.x >= 20);
  grid.dispose();
});
