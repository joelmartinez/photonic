/**
 * PhotonicGrid - Infinite grid for Photonic framework
 *
 * One shared grid for every surface that consumes Photonic (app stage,
 * marketing hero, presets, self-taped, weekly renders). Surfaces only
 * compose: they pick colour/opacity/fade range. The grid behaviour itself
 * lives here and nowhere else; do not fork it per surface.
 *
 * Stability model (2026-12-15 rework; the previous shader's grid jumped
 * and pulsed while the camera orbited):
 *
 * - World-anchored pattern. Line positions are a pure function of world
 *   XZ coordinates, so lines never swim, snap, or follow the camera.
 *   The mesh itself recentres under the camera each frame purely so the
 *   fade disc is always covered; because the pattern is computed from
 *   world position, moving the mesh changes nothing on screen. No
 *   origin rebasing is needed at stage scale: highp fract() stays exact
 *   for |coord| up to ~1e4 m, far beyond any Photonic scene.
 * - Per-axis, footprint-based LOD. Each level (minor/major/super) fades
 *   by its own screen-space density (pixels per cell, from fwidth),
 *   computed separately for X and Z lines because at a grazing angle
 *   lines running away from the camera compress far faster than lines
 *   running across. The fade is smooth in log2(pixels-per-cell), so as
 *   the camera zooms or pitches, minor lines crossfade out while major
 *   lines are already present: no pop, no threshold sweep. (The old
 *   shader faded both axes together from a distance/view-angle heuristic
 *   that ignored FOV and resolution; at the KataPose stage's low pitch
 *   the minor grid sat at 17-34% strength and swung with every pitch
 *   change, which read as the grid jumping.)
 * - Anti-aliased lines of constant screen width. Coverage is a
 *   smoothstep over pixel distance to the line, so a line holds its
 *   width and brightness under sub-pixel camera motion instead of
 *   crawling. When cells shrink toward pixel size the density fade
 *   takes the level to zero before it can moire into a shimmering band
 *   at the horizon.
 * - Camera-relative radial fade. Alpha falls to zero between fadeStart
 *   and fadeEnd metres from the fade centre (the camera's XZ by
 *   default, or a fixed point via options.fadeCenter / setFadeCenter),
 *   so the grid always ends in a clean pool instead of a horizon line.
 *   With the defaults the pool is flat (fade = 1) across a stage viewed
 *   from a few metres, so orbiting does not pulse the lines near the
 *   subject.
 * - True axis lines. The old "axis" level drew strong unfaded lines
 *   every 10 m (getGrid(coord, 0.1)); the axis lines here are only at
 *   x = 0 and z = 0, and the 10 m level is an ordinary faded level.
 * - Below-plane guard. The grid is front-side only and fades out as the
 *   camera approaches the plane, so orbiting under the floor (polar
 *   angle past horizontal) cannot flip a full-screen grid into view.
 *
 * Options (all opt-in; unset keeps the studio/legacy defaults):
 *   studioLook   - false restores the pre-F15 floor and line values
 *   floorColor   - floor plane colour (e.g. a dark stage colour)
 *   floorOpacity - floor plane opacity; below 1 makes the floor transparent
 *   showFloor    - false starts with the floor plane hidden (grid only)
 *   gridColor    - grid line colour
 *   gridOpacity  - grid line opacity
 *   axisColor    - colour of the x=0 / z=0 axis lines (default: gridColor)
 *   fadeStart    - metres from the fade centre where the radial fade begins
 *   fadeEnd      - metres where the grid reaches zero alpha
 *   fadeCenter   - [x, z] fixed fade centre; default follows the camera
 *   minorSpacing - minor line spacing in metres (default 0.2)
 *   majorSpacing - major line spacing in metres (default 1)
 *   superSpacing - super line spacing in metres (default 10)
 */

import * as THREE from 'three';

const DEFAULT_FADE_START = 9;
const DEFAULT_FADE_END = 20;

export class PhotonicGrid {
  constructor(options = {}) {
    // The studio look (F15) warms the floor and softens the grid lines;
    // the legacy values remain for scenes that opt out of the look.
    this._studioLook = options.studioLook !== false;
    this._options = options;
    this._axisColorSet = options.axisColor !== undefined;
    this._fadeCenterFixed = Array.isArray(options.fadeCenter)
      ? new THREE.Vector2(options.fadeCenter[0] ?? 0, options.fadeCenter[1] ?? 0)
      : null;
    // Create a floor plane
    this.createFloorPlane();
    // Create an infinite grid using a shader
    this.createInfiniteGrid();
  }

  createFloorPlane() {
    // Create a large solid plane as the floor
    const geometry = new THREE.PlaneGeometry(10000, 10000);
    const material = this._studioLook
      ? new THREE.MeshStandardMaterial({
          color: 0xd8cdb6, // Warm cream (F15 studio floor)
          roughness: 0.96,
          metalness: 0
        })
      : new THREE.MeshStandardMaterial({
          color: 0xd3d3d3, // Light gray
          roughness: 0.8,
          metalness: 0.2
        });
    if (this._options.floorColor !== undefined) material.color.set(this._options.floorColor);
    if (this._options.floorOpacity !== undefined) {
      material.opacity = this._options.floorOpacity;
      material.transparent = this._options.floorOpacity < 1;
    }

    this.floorPlane = new THREE.Mesh(geometry, material);
    this.floorPlane.rotation.x = -Math.PI / 2; // Rotate to be horizontal
    this.floorPlane.position.y = -0.01; // Slightly below the grid to avoid z-fighting
    this.floorPlane.receiveShadow = true;
    if (this._options.showFloor === false) this.floorPlane.visible = false;
  }

  createInfiniteGrid() {
    const fadeStart = this._options.fadeStart ?? DEFAULT_FADE_START;
    const fadeEnd = Math.max(this._options.fadeEnd ?? DEFAULT_FADE_END, fadeStart + 0.01);
    const gridColor = new THREE.Color(
      this._options.gridColor ?? (this._studioLook ? 0x8a7f70 : 0x333333)
    );

    // Unit plane, scaled to cover the fade disc and recentred under the
    // camera in updateCameraPosition. The pattern is world-anchored, so
    // the mesh position never shows.
    const geometry = new THREE.PlaneGeometry(1, 1, 1, 1);

    const material = new THREE.ShaderMaterial({
      // Front side only: from below the plane the grid is gone, not a
      // full-screen mirror of itself (the old shader was DoubleSide).
      side: THREE.FrontSide,
      transparent: true,
      depthWrite: false,
      // Pull the grid toward the camera in the depth buffer so it does
      // not z-fight the floor plane 1 cm below it at grazing angles,
      // where depth precision is worst.
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      uniforms: {
        uColor: { value: gridColor },
        uAxisColor: {
          value: this._options.axisColor !== undefined
            ? new THREE.Color(this._options.axisColor)
            : gridColor.clone()
        },
        uOpacity: { value: this._options.gridOpacity ?? (this._studioLook ? 0.45 : 1.0) },
        uMinorSpacing: { value: this._options.minorSpacing ?? 0.2 },
        uMajorSpacing: { value: this._options.majorSpacing ?? 1.0 },
        uSuperSpacing: { value: this._options.superSpacing ?? 10.0 },
        uSpacingScale: { value: 1.0 },
        uFadeCenter: {
          value: this._fadeCenterFixed ? this._fadeCenterFixed.clone() : new THREE.Vector2(0, 0)
        },
        uFadeStart: { value: fadeStart },
        uFadeEnd: { value: fadeEnd },
        // Camera height above the grid plane, for the below-plane guard.
        // Starts well above so a scene that never calls
        // updateCameraPosition still shows its grid.
        uCameraHeight: { value: 10.0 },
        // Legacy LOD-threshold compatibility, as density-fade multipliers
        // (1 = default fade). See setFineLODThreshold.
        uMinorFadeScale: { value: 1.0 },
        uMajorFadeScale: { value: 1.0 }
      },
      vertexShader: `
        varying vec3 vWorldPosition;

        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPosition;
        uniform vec3 uColor;
        uniform vec3 uAxisColor;
        uniform float uOpacity;
        uniform float uMinorSpacing;
        uniform float uMajorSpacing;
        uniform float uSuperSpacing;
        uniform float uSpacingScale;
        uniform vec2 uFadeCenter;
        uniform float uFadeStart;
        uniform float uFadeEnd;
        uniform float uCameraHeight;
        uniform float uMinorFadeScale;
        uniform float uMajorFadeScale;

        // One axis of one level. Returns vec2(coverage, densityFade):
        // coverage is the anti-aliased line profile (constant screen
        // width), densityFade takes the level smoothly to zero as its
        // cells shrink toward pixel size, before they can moire.
        vec2 gridAxis(float coord, float spacing, float halfWidthPx, float fadeScale) {
          float cells = coord / spacing;
          float cellsPerPixel = fwidth(cells);
          // Distance to the nearest line, in cells, then in pixels.
          float distCells = abs(fract(cells - 0.5) - 0.5);
          float distPx = distCells / max(cellsPerPixel, 1e-6);
          float coverage = 1.0 - smoothstep(halfWidthPx - 0.5, halfWidthPx + 0.5, distPx);
          float pxPerCell = 1.0 / max(cellsPerPixel * fadeScale, 1e-6);
          // Full strength at >= 9 px per cell, gone at <= 2.75 px,
          // smooth in log space so the crossfade rate is even across
          // zoom and pitch instead of bunching at one end.
          float densityFade = smoothstep(1.46, 3.17, log2(pxPerCell));
          return vec2(coverage, densityFade);
        }

        // Both axes of one level, each with its own footprint fade:
        // at a grazing angle the two axes compress at very different
        // rates, and fading them together is what made the old grid
        // pulse as the camera pitched.
        float gridLevel(vec2 coord, float spacing, float halfWidthPx, float fadeScale) {
          vec2 ax = gridAxis(coord.x, spacing, halfWidthPx, fadeScale);
          vec2 az = gridAxis(coord.y, spacing, halfWidthPx, fadeScale);
          return max(ax.x * ax.y, az.x * az.y);
        }

        // A single line at coord = 0 (the true axis lines).
        float axisLine(float coord, float halfWidthPx) {
          float distPx = abs(coord) / max(fwidth(coord), 1e-6);
          return 1.0 - smoothstep(halfWidthPx - 0.5, halfWidthPx + 0.5, distPx);
        }

        void main() {
          vec2 coord = vWorldPosition.xz;
          float scale = uSpacingScale;

          float minor = gridLevel(coord, uMinorSpacing * scale, 0.65, uMinorFadeScale);
          float major = gridLevel(coord, uMajorSpacing * scale, 0.85, uMajorFadeScale);
          float superLevel = gridLevel(coord, uSuperSpacing * scale, 1.0, 1.0);
          float axis = max(axisLine(coord.x, 1.0), axisLine(coord.y, 1.0));

          float alpha = minor * 0.30;
          alpha = max(alpha, major * 0.60);
          alpha = max(alpha, superLevel * 0.72);
          float axisAlpha = axis * 0.80;
          alpha = max(alpha, axisAlpha);

          // Camera-relative radial fade: the grid ends in a pool, not
          // at a horizon band.
          float r = length(coord - uFadeCenter);
          alpha *= 1.0 - smoothstep(uFadeStart, uFadeEnd, r);

          // Below-plane guard: fade out as the camera reaches the
          // plane so crossing under the floor is a fade, not a flip.
          alpha *= smoothstep(-0.10, 0.55, uCameraHeight);

          alpha *= uOpacity;
          if (alpha < 0.003) discard;

          float axisShare = clamp(axisAlpha / max(alpha / max(uOpacity, 1e-6), 1e-6), 0.0, 1.0);
          vec3 color = mix(uColor, uAxisColor, axisShare);
          gl_FragColor = vec4(color, alpha);
        }
      `
    });

    this.gridHelper = new THREE.Mesh(geometry, material);
    this.gridHelper.rotation.x = -Math.PI / 2; // Rotate to be horizontal
    this.gridHelper.position.y = 0; // At ground level
    this.gridHelper.frustumCulled = false; // The fade disc moves with the camera
    this._sizeToFadeDisc();
  }

  // Scale the unit plane to cover the fade disc (plus a margin so the
  // disc edge, where alpha is already zero, is never the visible edge).
  _sizeToFadeDisc() {
    const fadeEnd = this.gridHelper.material.uniforms.uFadeEnd.value;
    const diameter = fadeEnd * 2.2;
    this.gridHelper.scale.set(diameter, diameter, 1);
  }

  /**
   * Scale all line spacings (1 = minor 0.2 m / major 1 m / super 10 m
   * with the default spacings). The previous shader declared this
   * uniform but never used it, so setScale was a no-op; it now does
   * what its name says. No in-tree consumer calls it.
   */
  setScale(scale) {
    if (!(scale > 0)) return;
    this.gridHelper.material.uniforms.uSpacingScale.value = scale;
  }

  /**
   * Update the grid for the current viewer position. Called every frame
   * by PhotonicScene. Recentres the fade disc under the camera (unless
   * a fixed fade centre was set) and feeds the below-plane guard. The
   * line pattern itself is world-anchored and does not move.
   */
  updateCameraPosition(cameraPosition) {
    const uniforms = this.gridHelper.material.uniforms;
    uniforms.uCameraHeight.value = cameraPosition.y - this.gridHelper.position.y;
    if (!this._fadeCenterFixed) {
      uniforms.uFadeCenter.value.set(cameraPosition.x, cameraPosition.z);
    }
    // Keep the mesh under the fade centre so the disc is always covered.
    this.gridHelper.position.x = uniforms.uFadeCenter.value.x;
    this.gridHelper.position.z = uniforms.uFadeCenter.value.y;
  }

  /**
   * Set the radial fade range in metres from the fade centre.
   */
  setFadeRange(fadeStart, fadeEnd) {
    const uniforms = this.gridHelper.material.uniforms;
    uniforms.uFadeStart.value = fadeStart;
    uniforms.uFadeEnd.value = Math.max(fadeEnd, fadeStart + 0.01);
    this._sizeToFadeDisc();
  }

  /**
   * Pin the fade centre to a fixed world point (e.g. the stage origin,
   * so the pool stays put while the camera orbits), or pass null to go
   * back to following the camera.
   */
  setFadeCenter(x, z) {
    if (x === null || x === undefined) {
      this._fadeCenterFixed = null;
      return;
    }
    this._fadeCenterFixed = new THREE.Vector2(x, z ?? 0);
    this.gridHelper.material.uniforms.uFadeCenter.value.copy(this._fadeCenterFixed);
    this.gridHelper.position.x = x;
    this.gridHelper.position.z = z ?? 0;
  }

  /**
   * Update grid divisions: minor lines every 1/divisions metres
   * (5 = every 0.2 m, the default).
   */
  setDivisions(divisions) {
    if (!(divisions > 0)) return;
    this.gridHelper.material.uniforms.uMinorSpacing.value = 1.0 / divisions;
  }

  /**
   * Set grid color
   */
  setColor(color) {
    this.gridHelper.material.uniforms.uColor.value.set(color);
    // The axis colour follows the grid colour until a surface sets it
    // separately; existing consumers call setColor after construction
    // and must not be left with the construction-time axis colour.
    if (!this._axisColorSet) {
      this.gridHelper.material.uniforms.uAxisColor.value.set(color);
    }
  }

  /**
   * Set the axis-line colour (x = 0 and z = 0). Defaults to the grid
   * colour; setColor does not move it once set separately.
   */
  setAxisColor(color) {
    this._axisColorSet = true;
    this.gridHelper.material.uniforms.uAxisColor.value.set(color);
  }

  /**
   * Set grid opacity
   */
  setOpacity(opacity) {
    this.gridHelper.material.uniforms.uOpacity.value = opacity;
  }

  /**
   * Legacy LOD threshold, kept for API compatibility. The old shader
   * faded lines by a distance/view-angle heuristic against this
   * threshold (default 0.0015); the current shader fades by true
   * screen-space density. The threshold now scales that fade: values
   * above 0.0015 fade the minor level earlier (at wider cell spacing
   * on screen), values below keep it longer, in proportion.
   */
  setFineLODThreshold(threshold) {
    if (!(threshold > 0)) return;
    this.gridHelper.material.uniforms.uMinorFadeScale.value = threshold / 0.0015;
  }

  /**
   * Legacy LOD threshold for the major level; see setFineLODThreshold.
   */
  setCenterLODThreshold(threshold) {
    if (!(threshold > 0)) return;
    this.gridHelper.material.uniforms.uMajorFadeScale.value = threshold / 0.0015;
  }

  /**
   * Set grid visibility
   */
  setVisible(visible) {
    this.gridHelper.visible = visible;
  }

  /**
   * Set floor plane visibility
   */
  setFloorVisible(visible) {
    this.floorPlane.visible = visible;
  }

  /**
   * Set floor plane color
   */
  setFloorColor(color) {
    this.floorPlane.material.color.set(color);
  }

  /**
   * Set floor plane opacity (below 1 makes the floor transparent)
   */
  setFloorOpacity(opacity) {
    this.floorPlane.material.opacity = opacity;
    this.floorPlane.material.transparent = opacity < 1;
    this.floorPlane.material.needsUpdate = true;
  }

  /**
   * Clean up resources
   */
  dispose() {
    this.gridHelper.geometry.dispose();
    this.gridHelper.material.dispose();
    this.floorPlane.geometry.dispose();
    this.floorPlane.material.dispose();
  }
}
