/**
 * PhotonicMaterials - programmable procedural materials.
 *
 * One seeded recipe makes a surface read as a physical material instead of
 * a flat color: wear, grime, scratches, stains, and roughness variation are
 * generated into color and roughness maps, so a consumer names the surface
 * it wants ("a smoked-in office wall, seed 7") and inherits the result.
 * The same floor-material fact a consumer picks here (carpet, hardwood,
 * tile) is the fact its audio layer can key footsteps on.
 *
 * Generation is pure pixel math with no DOM access: the same seed always
 * makes the same maps, on any machine, and the buffers are testable
 * headlessly. createProceduralMaterial wraps the buffers in three.js
 * DataTextures on a MeshStandardMaterial. Sizes are bounded (64..512) so
 * generation stays inside a room-build time slice; generate once per
 * surface type and share the material.
 */

import * as THREE from 'three';

export const PROCEDURAL_SURFACES = Object.freeze([
  'painted-wall',
  'door',
  'carpet',
  'hardwood',
  'tile',
  'smoked-furniture',
  'scratched-metal',
  'printed-plastic'
]);

// Preset defaults per surface. Every value is overridable per call; the
// preset is a starting recipe, not a mode. roughness is the [worn, rough]
// range the roughness map spans; floor names the surface fact audio keys on.
const PRESETS = {
  'painted-wall': { baseColor: 0xcfc8b4, wear: 0.35, grime: 0.45, scratch: 0.25, stain: 0.3, roughness: [0.72, 0.95], floor: null },
  'door': { baseColor: 0x8a7a63, wear: 0.55, grime: 0.6, scratch: 0.5, stain: 0.35, roughness: [0.55, 0.9], floor: null },
  'carpet': { baseColor: 0x5d6066, wear: 0.25, grime: 0.33, scratch: 0, stain: 0.24, roughness: [0.92, 1], floor: 'carpet' },
  'hardwood': { baseColor: 0x9a7448, wear: 0.4, grime: 0.3, scratch: 0.35, stain: 0.2, roughness: [0.45, 0.8], floor: 'hardwood' },
  'tile': { baseColor: 0xb9bcb4, wear: 0.2, grime: 0.4, scratch: 0.15, stain: 0.3, roughness: [0.25, 0.6], floor: 'tile' },
  'smoked-furniture': { baseColor: 0xa89878, wear: 0.45, grime: 0.75, scratch: 0.3, stain: 0.5, roughness: [0.6, 0.92], floor: null },
  'scratched-metal': { baseColor: 0x9aa0a6, wear: 0.5, grime: 0.25, scratch: 0.8, stain: 0.15, roughness: [0.3, 0.65], floor: null },
  'printed-plastic': { baseColor: 0xb8bcc0, wear: 0.2, grime: 0.15, scratch: 0.2, stain: 0.1, roughness: [0.5, 0.78], floor: null }
};

function hashSeed(seed) {
  const text = String(seed ?? 'photonic');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(state) {
  let a = state >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;

function colorChannels(value) {
  // THREE.Color stores linear working-space components, but the generated
  // bytes land in an sRGB texture: convert back, or every surface renders
  // far darker than the colour it names (a 0xb0b8c0 base averaged ~108
  // instead of ~176 before this fix, caught by the HootCAD adoption).
  const c = new THREE.Color(value);
  c.convertLinearToSRGB();
  return [c.r, c.g, c.b];
}

// Tileable value noise: lattice points wrap, so maps repeat without seams.
function makeNoise(rand, cells) {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand();
  const at = (x, y) => lattice[((y % cells + cells) % cells) * cells + ((x % cells + cells) % cells)];
  return (u, v) => {
    const x = u * cells, y = v * cells;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(at(x0, y0), at(x0 + 1, y0), sx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), sx), sy);
  };
}

function fbm(noises, u, v) {
  let sum = 0, amp = 0.55, total = 0;
  for (const noise of noises) {
    sum += noise(u, v) * amp;
    total += amp;
    amp *= 0.55;
  }
  return sum / total;
}

/**
 * Generate the color and roughness pixel buffers for one surface recipe.
 * Pure and deterministic: same options, same bytes.
 * @returns {{size:number, color:Uint8Array, roughness:Uint8Array, floor:(string|null), surface:string}}
 */
export function generateProceduralMaps(options = {}) {
  const surface = PROCEDURAL_SURFACES.includes(options.surface) ? options.surface : 'painted-wall';
  const preset = PRESETS[surface];
  const carpet = surface === 'carpet';
  const size = Math.min(512, Math.max(64, Math.round(options.size ?? 256)));
  const wear = clamp01(options.wear ?? preset.wear);
  const grime = clamp01(options.grime ?? preset.grime);
  const scratchAmount = clamp01(options.scratch ?? preset.scratch);
  const stain = clamp01(options.stain ?? preset.stain);
  const [roughLow, roughHigh] = options.roughness ?? preset.roughness;
  const base = colorChannels(options.baseColor ?? preset.baseColor);
  // Grime and nicotine tint toward a warm brown; wear lightens toward the
  // material under the surface finish.
  const grimeTint = [0.32, 0.26, 0.18];
  const wornTint = base.map((c) => clamp01(c * 1.18 + 0.06));

  const rand = mulberry32(hashSeed(`${surface}:${options.seed ?? 0}`));
  const blotch = [makeNoise(rand, 4), makeNoise(rand, 8), makeNoise(rand, 16)];
  const grain = [makeNoise(rand, 32), makeNoise(rand, 64)];
  const stainNoise = [makeNoise(rand, 3), makeNoise(rand, 6)];

  const scratchCount = Math.round(scratchAmount * 48);
  const scratches = [];
  for (let i = 0; i < scratchCount; i++) {
    const angle = rand() * Math.PI;
    const length = 0.05 + rand() * 0.35;
    scratches.push({
      x: rand(), y: rand(),
      dx: Math.cos(angle) * length, dy: Math.sin(angle) * length,
      strength: 0.35 + rand() * 0.65,
      minX: 0, maxX: 0, minY: 0, maxY: 0
    });
    const s = scratches[scratches.length - 1];
    s.minX = Math.min(s.x, s.x + s.dx) - 0.01; s.maxX = Math.max(s.x, s.x + s.dx) + 0.01;
    s.minY = Math.min(s.y, s.y + s.dy) - 0.01; s.maxY = Math.max(s.y, s.y + s.dy) + 0.01;
  }

  const color = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = (y * size + x) * 4;

      const mottling = fbm(blotch, u, v);
      const fibre = fbm(grain, u, v);
      let shade = 0.88 + mottling * 0.24;
      let wearHere = clamp01((fibre - 0.45) * 2) * wear;
      const edge = Math.min(u, 1 - u, v, 1 - v);
      // Carpet UVs represent a repeating floor, without a privileged edge.
      if (!carpet) wearHere = clamp01(wearHere + clamp01((0.08 - edge) / 0.08) * wear * 0.7);
      const grimeBias = carpet ? 0.62 : 0.35 + 0.65 * (1 - v);
      const grimeHere = clamp01(grime * grimeBias * (0.5 + fbm(blotch, v, u)));
      const stainHere = clamp01((fbm(stainNoise, u, v) - 0.58) * 3) * stain;

      if (carpet) {
        shade = (0.95 + mottling * 0.10) * (0.98 + fibre * 0.04);
      } else if (surface === 'tile') {
        const grout = Math.min((u * 4) % 1, (v * 4) % 1);
        if (grout < 0.035) { shade *= 0.55; wearHere *= 0.3; }
      } else if (surface === 'hardwood') {
        const plank = Math.floor(v * 5);
        const seam = (v * 5) % 1;
        shade *= 0.9 + ((plank * 37) % 10) / 50 + Math.sin((u * 90) + fibre * 9) * 0.045;
        if (seam < 0.02) shade *= 0.6;
      } else if (surface === 'printed-plastic') {
        // Faint layer lines from the print bed.
        shade *= 0.97 + Math.sin(v * size * Math.PI) * 0.03;
      }

      let scratchHere = 0;
      for (const s of scratches) {
        if (u < s.minX || u > s.maxX || v < s.minY || v > s.maxY) continue;
        const px = u - s.x, py = v - s.y;
        const len2 = s.dx * s.dx + s.dy * s.dy;
        const t = clamp01((px * s.dx + py * s.dy) / len2);
        const dist = Math.hypot(px - s.dx * t, py - s.dy * t);
        if (dist < 0.004) scratchHere = Math.max(scratchHere, s.strength * (1 - dist / 0.004));
      }
      if (carpet) scratchHere *= clamp01(edge / 0.025);
      wearHere = clamp01(wearHere + scratchHere * 0.8);

      for (let ch = 0; ch < 3; ch++) {
        let c = base[ch] * shade;
        c = lerp(c, wornTint[ch], wearHere * 0.55);
        c = lerp(c, grimeTint[ch], grimeHere * 0.45 + stainHere * 0.5);
        color[i + ch] = Math.round(clamp01(c) * 255);
      }
      color[i + 3] = 255;

      // Worn and scratched places polish smoother; grime stays matte.
      const rough = clamp01(lerp(roughHigh, roughLow, wearHere) + grimeHere * 0.08);
      const roughByte = Math.round(rough * 255);
      roughness[i] = roughness[i + 1] = roughness[i + 2] = roughByte;
      roughness[i + 3] = 255;
    }
  }

  return { size, color, roughness, floor: preset.floor, surface };
}

/**
 * Use the projected texel footprint to filter repeating or finely detailed
 * surface maps. The renderer clamps anisotropy to the device limit.
 */
export function applySurfaceTextureFiltering(texture) {
  // Implicit UV derivatives select the mip levels. Trilinear filtering
  // blends their averages, and anisotropy keeps grazing detail along the
  // better-resolved axis. Magnification still samples the original image.
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
}

function dataTexture(buffer, size, srgb) {
  const texture = new THREE.DataTexture(buffer, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  applySurfaceTextureFiltering(texture);
  return texture;
}

class ProceduralSurfaceMaterial extends THREE.MeshStandardMaterial {
  onBeforeCompile(shader) {
    // Anisotropic lookup alone can retain high-frequency contrast at grazing
    // angles. Bias toward coarser local averages once the largest projected
    // pixel footprint spans several source texels.
    shader.fragmentShader = `
      float photonicSurfaceMipBias(vec2 uv, ivec2 size) {
        vec2 texel = uv * vec2(size);
        float footprint = max(length(dFdx(texel)), length(dFdy(texel)));
        return 0.85 * smoothstep(1.25, 4.0, footprint);
      }
      ${shader.fragmentShader}
    `
      .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment
        .replace('texture2D( map, vMapUv )',
          'texture2D( map, vMapUv, photonicSurfaceMipBias(vMapUv, textureSize(map, 0)) )'))
      .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment
        .replace('texture2D( roughnessMap, vRoughnessMapUv )',
          'texture2D( roughnessMap, vRoughnessMapUv, photonicSurfaceMipBias(vRoughnessMapUv, textureSize(roughnessMap, 0)) )'));
  }
}

/**
 * Build a MeshStandardMaterial from a procedural surface recipe.
 * The material carries userData.photonicSurface = { surface, floor } so a
 * consumer (or its audio layer) can read the floor fact back off the mesh.
 * Dispose the material and its two maps when the surface goes away.
 */
export function createProceduralMaterial(options = {}) {
  const maps = generateProceduralMaps(options);
  const material = new ProceduralSurfaceMaterial({
    map: dataTexture(maps.color, maps.size, true),
    roughnessMap: dataTexture(maps.roughness, maps.size, false),
    roughness: 1,
    metalness: options.metalness ?? (maps.surface === 'scratched-metal' ? 0.85 : 0)
  });
  if (options.repeat) {
    material.map.repeat.set(options.repeat[0], options.repeat[1]);
    material.roughnessMap.repeat.copy(material.map.repeat);
  }
  material.userData.photonicSurface = { surface: maps.surface, floor: maps.floor };
  return material;
}
