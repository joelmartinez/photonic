import test from 'node:test';
import assert from 'node:assert/strict';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PhotonicRenderer } from '../src/PhotonicRenderer.js';

test('film grain leaves the original output shader intact unless enabled', () => {
  const renderer = Object.create(PhotonicRenderer.prototype);
  const pass = renderer._outputPass = new OutputPass();
  const original = pass.material.fragmentShader;
  renderer._applyFilmGrain(0);
  assert.equal(pass.material.fragmentShader, original);
  renderer._applyFilmGrain(0.008);
  assert.equal(pass.uniforms.photonicGrainStrength.value, 0.008);
  assert.ok(pass.material.fragmentShader.indexOf('float grain') >
    pass.material.fragmentShader.indexOf('sRGBTransferOETF('));
  renderer._applyFilmGrain(0);
  assert.equal(pass.uniforms.photonicGrainStrength.value, 0);
  assert.equal(pass.uniforms.photonicGrainFrame.value, 0);
  pass.dispose();
});
