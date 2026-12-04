/**
 * PhotonicStudioLook - The engine's default studio look (roadmap F15).
 *
 * One recipe, applied by PhotonicScene at construction unless the scene opts
 * out with { studioLook: false }: a warm gradient backdrop, a soft key light
 * from the upper left with a hemisphere fill and a cool bounce fill, the
 * studio environment at low intensity, ACES grading at a gentle exposure,
 * the GTAO chain tuned to contact darkening, matte default materials, a
 * warm studio floor, and slightly beveled boxes. Every piece rides on a
 * control that already exists (setExposure, setStudioEnvironment,
 * disablePostProcessing, setGridVisible, the creators' own options), so the
 * look is a set of defaults, not a mode a scene is trapped in.
 *
 * The full recipe and the reasoning behind each value are in
 * design/F15-STUDIO-LOOK.md.
 */

import * as THREE from 'three';

export const STUDIO_LOOK = {
  // Backdrop: a warm neutral gradient, lighter toward the upper left where
  // the key light sits, deepening toward the bottom. Drawn once into a
  // canvas texture and used as the scene background.
  backdrop: {
    top: '#8a7554',
    middle: '#63543a',
    bottom: '#463722',
    glow: 'rgba(255, 242, 220, 0.3)',
    glowCenter: { x: 0.3, y: 0.2 },
    fallbackColor: 0x63543a
  },
  // Lighting rig. The key is the only shadow caster; the hemisphere fill
  // keeps shadow sides off black and the cool fill models bounce from the
  // room's other side.
  keyLight: {
    color: 0xfff1de,
    intensity: 2.6,
    position: { x: -5.5, y: 8.5, z: 4 },
    shadowMapSize: 2048,
    shadowCameraExtent: 7,
    shadowCameraNear: 1,
    shadowCameraFar: 30,
    shadowBias: -0.0002,
    shadowNormalBias: 0.02,
    shadowRadius: 6
  },
  hemisphereLight: { skyColor: 0xfff6ea, groundColor: 0x7d6c5c, intensity: 0.35 },
  fillLight: { color: 0xdde8f2, intensity: 0.25, position: { x: 6, y: 3.5, z: -3 } },
  // Image-based fill from the F12 studio environment, kept low so the
  // direct rig stays in charge of the modelling.
  environmentIntensity: 0.3,
  exposure: 1.05,
  // Contact darkening through the F8/F9 chain: the F9 retuned values with
  // the blend raised toward (never past) the chain's own ceiling.
  aoOptions: {
    blendIntensity: 0.7,
    radius: 0.9,
    distanceExponent: 1.5,
    distanceFallOff: 0.5,
    scale: 0.9,
    denoiseRadius: 14,
    denoiseSamples: 24
  },
  // Matte dielectric response for every default material the engine builds.
  material: { roughness: 0.82, metalness: 0 },
  // The default floor and grid, warmed to the backdrop's family.
  floor: { color: 0xd8cdb6, roughness: 0.96, metalness: 0 },
  grid: { color: 0x8a7f70, opacity: 0.45 },
  // Boxes are built with a small rounded edge so edges catch a thin soft
  // highlight: radius is this fraction of the smallest dimension.
  bevel: { fraction: 0.045, segments: 3 }
};

// Build the backdrop as a canvas texture: a vertical warm gradient with a
// soft radial glow toward the upper left. Returns a THREE.CanvasTexture in
// sRGB, ready for scene.background.
export function createStudioBackdropTexture() {
  const { top, middle, bottom, glow, glowCenter } = STUDIO_LOOK.backdrop;
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, 0, size);
  gradient.addColorStop(0, top);
  gradient.addColorStop(0.35, middle);
  gradient.addColorStop(1, bottom);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const glowGradient = context.createRadialGradient(
    glowCenter.x * size, glowCenter.y * size, 0,
    glowCenter.x * size, glowCenter.y * size, size * 0.75
  );
  glowGradient.addColorStop(0, glow);
  glowGradient.addColorStop(1, 'rgba(255, 242, 220, 0)');
  context.fillStyle = glowGradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
