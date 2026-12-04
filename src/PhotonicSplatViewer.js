/**
 * PhotonicSplatViewer — the shared splat viewer component.
 *
 * One viewer every splat surface consumes (codecube.net's viz,
 * Turnaround's viewer, private test Spaces), so framing, loading, and
 * telemetry fixes land once and lift all of them. Factored 2026-12-03
 * from the private Splat Viewer Space's bespoke engine, which carried
 * the on-device-verified learnings: bounds-based start framing, the
 * 2026-12-02 performance defaults, and the session telemetry shapes.
 *
 * A consumer supplies only: the asset source (a public URL, or bytes
 * the host already holds), its splat transform (single-view captures
 * are stored in the source camera's frame and are flipped upright by
 * the consumer's rotation), an optional fallback start view, and its
 * captions/branding in its own page around the canvas. A gate or a
 * payload route stays consumer code; the component knows nothing
 * about either.
 *
 * Bytes sources: Spark decodes in a Web Worker, and a blob: URL minted
 * by the page is not fetchable from that worker in every webview, so a
 * host that already holds the asset's bytes passes them directly and
 * no fetch exists to fail. PhotonicScene.loadSplat is URL-only, so the
 * bytes path mirrors its steps (SparkRenderer with the LOD budget,
 * mesh transform, the same handle shape) against the same scene.
 */

import { PhotonicScene } from './PhotonicScene.js';
import { computeSplatStartView, isFiniteSplatBox, transformSplatBox } from './splatViewerMath.js';

export { computeSplatStartView, isFiniteSplatBox, transformSplatBox } from './splatViewerMath.js';

export const SPLAT_VIEWER_DEFAULTS = {
  // Spark LOD tree on, drawn-splat budget at the phone performance tier.
  lod: true,
  maxDrawnSplats: 500000,
  // A 3x phone renders at half resolution; MSAA does not improve
  // Gaussian splatting and costs frame rate on tile-based phone GPUs.
  pixelRatioCap: 1.5,
  antialias: false,
  // Bounds-fit headroom: a pure fit frames the subject edge-to-edge;
  // 1.4 reproduces the verified on-device relationship (subject at
  // roughly 70% of frame height) at any asset size.
  fitMargin: 1.4,
  telemetrySampleDelaysMs: [2000, 5000],
};

export class PhotonicSplatViewer {
  /**
   * @param {HTMLElement} container
   * @param {Object} [options]
   * @param {string} [options.url] - Splat URL (.spz/.ply/.splat/.ksplat)
   * @param {Uint8Array} [options.bytes] - Splat bytes the host already holds (no fetch)
   * @param {string} [options.fileName] - Name for the bytes path (default 'splat.spz')
   * @param {[number,number,number]} [options.rotation] - Splat Euler rotation (default [0,0,0])
   * @param {[number,number,number]} [options.position] - Splat world position
   * @param {number|[number,number,number]} [options.scale] - Splat scale
   * @param {boolean|'quality'} [options.lod] - LOD tree (default true)
   * @param {number} [options.maxDrawnSplats] - Drawn-splat budget (default 500000)
   * @param {number} [options.pixelRatioCap] - Default 1.5
   * @param {number} [options.exposure]
   * @param {number|string} [options.backgroundColor]
   * @param {{position:Object, target:Object}} [options.fallbackStartView] - Kept when bounds framing declines
   * @param {number} [options.fitMargin] - Default 1.4
   * @param {[number,number,number]} [options.startDirection] - Camera side for framing (default +Z)
   * @param {number[]} [options.telemetrySampleDelaysMs]
   * @param {Function} [options.onTelemetry] - Sink for { type, data } events; sink failures are swallowed
   * @param {Function} [options.onReady]
   * @param {Function} [options.onError]
   * @param {Function} [options.sceneFactory] - Test seam: (container, opts) => scene-like object
   */
  constructor(container, options = {}) {
    const opts = { ...SPLAT_VIEWER_DEFAULTS, ...options };
    this.options = opts;
    this.container = container;
    this.scene = null;
    this.handle = null;
    this.startView = opts.fallbackStartView || null;
    this._settled = false;
    this._loadFired = false;
    this._firstFrameReported = false;
    this._sampleTimers = [];

    this._emit = (type, data) => {
      try {
        if (typeof opts.onTelemetry === 'function') opts.onTelemetry({ type, data: data || {} });
      } catch {
        // Telemetry is diagnostic only; a broken sink never breaks the viewer.
      }
    };

    if (!opts.url && !(opts.bytes instanceof Uint8Array)) {
      this._fail(new Error('PhotonicSplatViewer: pass a splat url or bytes to view.'));
      return;
    }

    // A sceneFactory scene belongs to the host (for example a viz page
    // whose loader owns the scene across modules): the viewer uses it
    // but never disposes it. Only a scene the viewer created is its own.
    this._ownsScene = typeof opts.sceneFactory !== 'function';
    try {
      const factory = typeof opts.sceneFactory === 'function'
        ? opts.sceneFactory
        : (el, sceneOpts) => new PhotonicScene(el, sceneOpts);
      this.scene = factory(container, { antialias: opts.antialias });
    } catch (err) {
      this._emit('webgl_context_failed', { message: err instanceof Error ? err.message : String(err) });
      this._fail(err);
      return;
    }
    const scene = this.scene;

    if (typeof scene.setPixelRatioCap === 'function') scene.setPixelRatioCap(opts.pixelRatioCap);
    if (typeof opts.exposure === 'number' && typeof scene.setExposure === 'function') scene.setExposure(opts.exposure);
    if (opts.backgroundColor !== undefined && typeof scene.setBackgroundColor === 'function') scene.setBackgroundColor(opts.backgroundColor);
    if (typeof scene.setGridVisible === 'function') scene.setGridVisible(false);
    if (typeof scene.setFloorVisible === 'function') scene.setFloorVisible(false);

    const controls = scene.camera && scene.camera.controls;
    if (controls) {
      controls.maxPolarAngle = Math.PI; // full orbit, over the top and underneath
      controls.minDistance = 0.35;
      controls.maxDistance = 9;
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
    }
    this._controls = controls || null;

    this._applyStartView();
    // First-frame detection deliberately does NOT use the scene's frame
    // callback: PhotonicScene has exactly one such slot, and a host
    // loader claims it for its module update loop after Load returns,
    // which would silently replace (or be replaced by) the viewer's
    // callback. An animation-frame timer observes the same moment —
    // the first paint after load — without owning any host state.
    const onPaint = () => {
      if (this._loadFired && !this._firstFrameReported) {
        this._firstFrameReported = true;
        this._emit('first_frame_after_load', {});
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      const tick = () => { onPaint(); if (!this._firstFrameReported && !this._disposed) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    } else {
      const timer = setInterval(() => {
        onPaint();
        if (this._firstFrameReported || this._disposed) clearInterval(timer);
      }, 16);
      this._firstFrameTimer = timer;
    }
    this._load();
  }

  _fail(err) {
    if (this._settled) return;
    this._settled = true;
    const error = err instanceof Error ? err : new Error(String(err));
    this._emit('splat_load_error', { message: error.message, name: error.name });
    if (typeof this.options.onError === 'function') this.options.onError(error);
  }

  _applyStartView() {
    if (!this.scene || !this.startView || typeof this.scene.setDefaultView !== 'function') return;
    this.scene.setDefaultView({ position: this.startView.position, target: this.startView.target });
  }

  /** Return the camera to the start view (the framing-applied or fallback view). */
  resetView() {
    this._applyStartView();
  }

  _readBounds() {
    const handle = this.handle;
    if (!handle) return null;
    try {
      const box = handle.getBoundingBox(true);
      if (isFiniteSplatBox(box)) return { box, source: 'mesh' };
    } catch {
      // Fall through to the LOD-tree read.
    }
    // With an LOD tree built, the mesh's base splat set is empty and its
    // own accessors can return an infinite box or a zero count; the LOD
    // set iterates every tree node and spans the same volume.
    const mesh = this._findSplatMesh();
    const lod = mesh
      ? (mesh.packedSplats && mesh.packedSplats.lodSplats) || (mesh.extSplats && mesh.extSplats.lodSplats) || null
      : null;
    if (lod && typeof lod.forEachSplat === 'function') {
      const min = { x: Infinity, y: Infinity, z: Infinity };
      const max = { x: -Infinity, y: -Infinity, z: -Infinity };
      let seen = 0;
      lod.forEachSplat((_index, center) => {
        seen += 1;
        if (center.x < min.x) min.x = center.x;
        if (center.y < min.y) min.y = center.y;
        if (center.z < min.z) min.z = center.z;
        if (center.x > max.x) max.x = center.x;
        if (center.y > max.y) max.y = center.y;
        if (center.z > max.z) max.z = center.z;
      });
      const box = { min, max };
      if (seen > 0 && isFiniteSplatBox(box)) return { box, source: 'lod-tree' };
    }
    return null;
  }

  _findSplatMesh() {
    if (!this.scene || !this.scene.scene || typeof this.scene.scene.traverse !== 'function') return null;
    let found = null;
    this.scene.scene.traverse((obj) => {
      if (!found && obj && (obj.packedSplats || obj.extSplats)) found = obj;
    });
    return found;
  }

  _readCount() {
    const handle = this.handle;
    if (handle) {
      try {
        const direct = handle.getSplatCount();
        if (typeof direct === 'number' && direct > 0) return { count: direct, source: 'handle' };
      } catch {
        // Fall through to the LOD-tree read.
      }
    }
    const mesh = this._findSplatMesh();
    const lod = mesh
      ? (mesh.packedSplats && mesh.packedSplats.lodSplats) || (mesh.extSplats && mesh.extSplats.lodSplats) || null
      : null;
    if (lod && typeof lod.numSplats === 'number' && lod.numSplats > 0) {
      // Tree nodes are source splats plus merged parents: an upper bound.
      return { count: lod.numSplats, source: 'lod-tree' };
    }
    return { count: null, source: null };
  }

  _frameFromBounds() {
    const opts = this.options;
    const bounds = this._readBounds();
    const worldBox = bounds
      ? transformSplatBox(bounds.box, {
          rotation: opts.rotation || [0, 0, 0],
          position: opts.position || [0, 0, 0],
          scale: opts.scale === undefined ? 1 : opts.scale,
        })
      : null;
    const camera = this.scene.camera && this.scene.camera.camera;
    const view = worldBox
      ? computeSplatStartView(worldBox, {
          fovDeg: camera && typeof camera.fov === 'number' ? camera.fov : 75,
          aspect: camera && typeof camera.aspect === 'number' ? camera.aspect : 1,
          fitMargin: opts.fitMargin,
          direction: opts.startDirection || [0, 0, 1],
        })
      : null;
    if (view) {
      this.startView = { position: view.position, target: view.target };
      if (this._controls) {
        this._controls.minDistance = Math.min(0.35, view.distance / 4);
        this._controls.maxDistance = Math.max(9, view.distance * 4);
      }
      this._emit('framing_applied', {
        source: 'bounds',
        boundsSource: bounds ? bounds.source : null,
        worldBox,
        view: this.startView,
        distance: view.distance,
      });
    } else {
      this._emit('framing_applied', {
        source: 'fallback',
        boundsSource: bounds ? bounds.source : null,
        worldBox,
        view: this.startView,
      });
    }
    this._applyStartView();
  }

  _sampleTelemetry(delayMs) {
    const scene = this.scene;
    const loaded = this._readCount();
    this._emit('viewer_sample', {
      delayMs,
      drawnSplats:
        this.handle && typeof this.handle.getDrawnSplatCount === 'function'
          ? this.handle.getDrawnSplatCount()
          : null,
      splatCount: loaded.count,
      splatCountSource: loaded.source,
      cameraPosition: typeof scene.getCameraPosition === 'function' ? scene.getCameraPosition() : null,
      cameraTarget: typeof scene.getCameraTarget === 'function' ? scene.getCameraTarget() : null,
    });
  }

  _handleLoaded() {
    if (this._settled) return;
    this._settled = true;
    this._loadFired = true;
    const loaded = this._readCount();
    this._emit('splat_loaded', { splatCount: loaded.count, splatCountSource: loaded.source });
    if (this.handle) this._frameFromBounds();
    else this._applyStartView();
    for (const delayMs of this.options.telemetrySampleDelaysMs || []) {
      this._sampleTimers.push(setTimeout(() => this._sampleTelemetry(delayMs), delayMs));
    }
    if (typeof this.options.onReady === 'function') this.options.onReady();
  }

  async _loadFromBytes(bytes) {
    const opts = this.options;
    const scene = this.scene;
    let SparkRenderer, SplatMesh;
    try {
      ({ SparkRenderer, SplatMesh } = await import('@sparkjsdev/spark'));
    } catch (err) {
      this._fail(err);
      return;
    }
    let sparkRenderer = scene._sparkRenderer || null;
    if (!sparkRenderer && scene.scene) {
      scene.scene.traverse((obj) => {
        if (!sparkRenderer && obj instanceof SparkRenderer) sparkRenderer = obj;
      });
    }
    if (!sparkRenderer) {
      sparkRenderer = new SparkRenderer({
        renderer: scene.renderer.renderer,
        enableLod: true,
        lodSplatCount: opts.maxDrawnSplats,
      });
      scene.scene.add(sparkRenderer);
    } else {
      sparkRenderer.lodSplatCount = opts.maxDrawnSplats;
      if (sparkRenderer.enableLod === false) sparkRenderer.enableLod = true;
    }
    scene._sparkRenderer = sparkRenderer;

    const mesh = new SplatMesh({
      fileBytes: bytes,
      fileName: opts.fileName || 'splat.spz',
      onLoad: () => this._handleLoaded(),
      ...(opts.lod ? { lod: opts.lod } : {}),
    });
    const rotation = opts.rotation || [0, 0, 0];
    const position = opts.position || [0, 0, 0];
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    mesh.position.set(position[0], position[1], position[2]);
    if (opts.scale !== undefined) {
      if (Array.isArray(opts.scale)) mesh.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
      else mesh.scale.setScalar(opts.scale);
    }
    scene.scene.add(mesh);
    this.handle = {
      getBoundingBox: (centersOnly = true) => mesh.getBoundingBox(centersOnly),
      getSplatCount: () => mesh.packedSplats?.numSplats ?? 0,
      getDrawnSplatCount: () => sparkRenderer.activeSplats ?? mesh.packedSplats?.numSplats ?? 0,
      dispose: () => {
        if (mesh.parent) mesh.parent.remove(mesh);
        if (typeof mesh.dispose === 'function') mesh.dispose();
      },
    };
    if (mesh.initialized && typeof mesh.initialized.catch === 'function') {
      mesh.initialized.catch((err) => this._fail(err));
    }
  }

  _load() {
    const opts = this.options;
    this._emit('loadsplat_called', {
      options: {
        source: opts.bytes instanceof Uint8Array ? 'bytes' : 'url',
        lod: opts.lod,
        maxDrawnSplats: opts.maxDrawnSplats,
        rotation: opts.rotation || [0, 0, 0],
      },
    });
    if (opts.bytes instanceof Uint8Array) {
      this._loadFromBytes(opts.bytes).catch((err) => this._fail(err));
      return;
    }
    // loadSplat hands its handle back through the returned promise,
    // which resolves once the mesh exists — before the asset finishes
    // loading — while its onLoad fires at actual load completion. The
    // loaded path needs both, in whichever order they arrive.
    let handleReady = false;
    let loadFired = false;
    const maybeLoaded = () => {
      if (handleReady && loadFired) this._handleLoaded();
    };
    let promise;
    try {
      promise = this.scene.loadSplat({
        url: opts.url,
        rotation: opts.rotation || [0, 0, 0],
        position: opts.position || [0, 0, 0],
        scale: opts.scale === undefined ? 1 : opts.scale,
        lod: opts.lod,
        maxDrawnSplats: opts.maxDrawnSplats,
        onLoad: () => {
          loadFired = true;
          maybeLoaded();
        },
        onError: (err) => this._fail(err),
      });
    } catch (err) {
      this._fail(err);
      return;
    }
    Promise.resolve(promise)
      .then((handle) => {
        this.handle = handle;
        handleReady = true;
        maybeLoaded();
      })
      .catch((err) => this._fail(err));
  }

  dispose() {
    this._disposed = true;
    if (this._firstFrameTimer) clearInterval(this._firstFrameTimer);
    for (const timer of this._sampleTimers) clearTimeout(timer);
    this._sampleTimers = [];
    if (this.handle && typeof this.handle.dispose === 'function') this.handle.dispose();
    // A host-supplied scene outlives the viewer; only a scene the
    // viewer created itself is disposed with it.
    if (this._ownsScene && this.scene && typeof this.scene.dispose === 'function') this.scene.dispose();
  }
}
