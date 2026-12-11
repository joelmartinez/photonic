import test from 'node:test';
import assert from 'node:assert/strict';
import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, ShaderLib, SRGBColorSpace } from 'three';
import { applySurfaceTextureFiltering, generateProceduralMaps, createProceduralMaterial, PROCEDURAL_SURFACES } from '../src/PhotonicMaterials.js';

test('same seed makes the same maps, different seed differs', () => {
  const a = generateProceduralMaps({ surface: 'painted-wall', seed: 7, size: 128 });
  const b = generateProceduralMaps({ surface: 'painted-wall', seed: 7, size: 128 });
  const c = generateProceduralMaps({ surface: 'painted-wall', seed: 8, size: 128 });
  assert.deepEqual(a.color, b.color);
  assert.notDeepEqual(a.color, c.color);
});

test('every surface generates bounded opaque maps with a floor fact where apt', () => {
  for (const surface of PROCEDURAL_SURFACES) {
    const maps = generateProceduralMaps({ surface, seed: 1, size: 64 });
    assert.equal(maps.color.length, 64 * 64 * 4);
    assert.equal(maps.roughness.length, 64 * 64 * 4);
    for (let i = 3; i < maps.color.length; i += 4) assert.equal(maps.color[i], 255);
  }
  assert.equal(generateProceduralMaps({ surface: 'carpet' }).floor, 'carpet');
  assert.equal(generateProceduralMaps({ surface: 'hardwood' }).floor, 'hardwood');
  assert.equal(generateProceduralMaps({ surface: 'tile' }).floor, 'tile');
  assert.equal(generateProceduralMaps({ surface: 'door' }).floor, null);
});

test('size is clamped and unknown surfaces fall back', () => {
  assert.equal(generateProceduralMaps({ size: 4096 }).size, 512);
  assert.equal(generateProceduralMaps({ size: 4 }).size, 64);
  assert.equal(generateProceduralMaps({ surface: 'nope' }).surface, 'painted-wall');
});

test('wear actually varies the surface and roughness', () => {
  const flat = generateProceduralMaps({ surface: 'door', seed: 3, size: 128, wear: 0, grime: 0, scratch: 0, stain: 0 });
  const worn = generateProceduralMaps({ surface: 'door', seed: 3, size: 128, wear: 1, grime: 1, scratch: 1, stain: 1 });
  assert.notDeepEqual(flat.color, worn.color);
  const roughValues = new Set(worn.roughness.filter((_, i) => i % 4 === 0));
  assert.ok(roughValues.size > 8, 'roughness map varies');
});

test('material carries maps and the surface fact', () => {
  const material = createProceduralMaterial({ surface: 'carpet', seed: 2, size: 64, repeat: [3, 3] });
  assert.ok(material.map);
  assert.ok(material.roughnessMap);
  assert.deepEqual(material.userData.photonicSurface, { surface: 'carpet', floor: 'carpet' });
  assert.equal(material.map.repeat.x, 3);
});

test('generated colour averages near the named base colour', () => {
  // The bytes go into an sRGB texture, so they must be sRGB values: with
  // wear and grime off, the mean sits near the base colour, not at its
  // much darker linear components.
  const maps = generateProceduralMaps({ surface: 'printed-plastic', baseColor: 0xb0b8c0, seed: 5, size: 128, wear: 0, grime: 0, scratch: 0, stain: 0 });
  const mean = [0, 0, 0];
  for (let i = 0; i < maps.color.length; i += 4) for (let ch = 0; ch < 3; ch++) mean[ch] += maps.color[i + ch];
  const pixels = maps.color.length / 4;
  [0xb0, 0xb8, 0xc0].forEach((want, ch) => assert.ok(Math.abs(mean[ch] / pixels - want) < 16, `channel ${ch}`));
});

test('carpet wraps smoothly in both axes and has low-contrast fibres', () => {
  const { size, color, roughness } = generateProceduralMaps({ surface: 'carpet', seed: 11, size: 128 });
  const edgeDifferences = data => {
    const sample = (x, y) => data[(y * size + x) * 4];
    let sum = 0;
    for (let i = 0; i < size; i++) {
      sum += Math.abs(sample(0, i) - sample(size - 1, i));
      sum += Math.abs(sample(i, 0) - sample(i, size - 1));
    }
    return sum / (2 * size);
  };
  assert.ok(edgeDifferences(color) < 2);
  assert.ok(edgeDifferences(roughness) < 2);
  const red = color.filter((_, i) => i % 4 === 0);
  assert.ok(Math.max(...red) - Math.min(...red) < 24);
});

test('surface textures filter both maps without changing the source texels or wrap', () => {
  for (const surface of PROCEDURAL_SURFACES) {
    const options = { surface, size: 128, seed: 11, repeat: [3, 2] };
    const raw = generateProceduralMaps(options);
    const material = createProceduralMaterial(options);
    assert.deepEqual(material.map.image.data, raw.color);
    assert.deepEqual(material.roughnessMap.image.data, raw.roughness);
    assert.equal(material.map.colorSpace, SRGBColorSpace);
    for (const texture of [material.map, material.roughnessMap]) {
      assert.equal(texture.magFilter, LinearFilter);
      assert.equal(texture.minFilter, LinearMipmapLinearFilter);
      assert.equal(texture.generateMipmaps, true);
      assert.equal(texture.anisotropy, 8);
      assert.equal(texture.wrapS, RepeatWrapping);
      assert.equal(texture.wrapT, RepeatWrapping);
      assert.deepEqual(texture.repeat.toArray(), [3, 2]);
    }
  }
  const canvas = new CanvasTexture({ width: 64, height: 64 });
  applySurfaceTextureFiltering(canvas);
  assert.equal(canvas.wrapS, ClampToEdgeWrapping);
  assert.equal(canvas.wrapT, ClampToEdgeWrapping);
  assert.equal(canvas.anisotropy, 8);
});

test('procedural shaders use the same footprint bias for the color and roughness maps', () => {
  const material = createProceduralMaterial({ size: 64 });
  const shader = { fragmentShader: ShaderLib.standard.fragmentShader };
  material.onBeforeCompile(shader);
  const cloneShader = { fragmentShader: ShaderLib.standard.fragmentShader };
  material.clone().onBeforeCompile(cloneShader);
  assert.equal(cloneShader.fragmentShader, shader.fragmentShader);
  assert.match(shader.fragmentShader, /dFdx\(texel\)/);
  assert.match(shader.fragmentShader, /dFdy\(texel\)/);
  assert.match(shader.fragmentShader, /photonicSurfaceMipBias\(vMapUv, textureSize\(map, 0\)\)/);
  assert.match(shader.fragmentShader, /photonicSurfaceMipBias\(vRoughnessMapUv, textureSize\(roughnessMap, 0\)\)/);
});
