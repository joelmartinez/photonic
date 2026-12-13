/**
 * PhotonicScene - Main API for the Photonic 3D visualization framework
 * 
 * This is the primary entry point for creating and managing 3D scenes.
 * It provides a retained-mode API that abstracts Three.js complexity.
 */

import * as THREE from 'three';
import { PhotonicCamera } from './PhotonicCamera.js';
import { PhotonicRenderer } from './PhotonicRenderer.js';
import { PhotonicGrid } from './PhotonicGrid.js';
import { PhotonicInput } from './PhotonicInput.js';
import { PhotonicXRManager } from './PhotonicXRManager.js';
import { PhotonicControlSystem } from './PhotonicControlSystem.js';
import { bakeAmbientOcclusion as bakeOcclusion, clearBakedAmbientOcclusion as clearOcclusion } from './PhotonicBakedAO.js';
import { createStudioEnvironment } from './PhotonicEnvironment.js';
import { STUDIO_LOOK, createStudioBackdropTexture } from './PhotonicStudioLook.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { loadGLTFModel, loadSTLModel, loadOBJModel, resolveModelSource, modelFormatFor } from './PhotonicModelLoader.js';

export class PhotonicScene {
  constructor(containerElement, options = {}) {
    this.container = containerElement;
    this.THREE = THREE;

    // Create Three.js scene
    this.scene = new THREE.Scene();

    // The studio look (F15) is the engine's default scene configuration;
    // { studioLook: false } restores the pre-F15 defaults throughout.
    this._studioLook = options.studioLook !== false;
    this._backdropTexture = null;
    if (this._studioLook) {
      // A warm gradient backdrop in place of the old flat "sky" colour
      this._backdropTexture = createStudioBackdropTexture();
      this.scene.background = this._backdropTexture;
    } else {
      // Set cornflower blue background to suggest "sky"
      this.scene.background = new THREE.Color(0x6495ed); // Cornflower blue
    }

    // Initialize renderer (grading and pixel-ratio options ride along, F8)
    this.renderer = new PhotonicRenderer(this.container, options);

    // Initialize camera (positioned about 1 meter up and back from origin)
    this.camera = new PhotonicCamera(this.container, this.renderer.renderer);
    this.scene.add(this.camera.getRig());

    // Initialize grid. options.grid carries PhotonicGrid options through
    // (floorColor, floorOpacity, showFloor, gridColor, gridOpacity) so a
    // dark stage can dress the floor at construction; the scene's own
    // studioLook choice stays authoritative over a grid-level one.
    this.grid = new PhotonicGrid({ ...(options.grid || {}), studioLook: this._studioLook });
    this.scene.add(this.grid.floorPlane);
    this.scene.add(this.grid.gridHelper);
    
    // Add lighting
    this._setupLighting();
    
    // Baked ambient occlusion state (F9), set by bakeAmbientOcclusion
    this._bakedAO = null;

    // Image-based environment state (F12), set by setStudioEnvironment / setEnvironment
    this._environment = null;
    this._environmentIntensity = 1;

    // Track created objects
    this.objects = new Map();
    this.nextObjectId = 1;
    this.clickHandlers = new Map();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._isWatchingClicks = false;
    this._onSceneClick = this._handleSceneClick.bind(this);
    
    // Track lights for dynamic lighting
    this.lights = new Map();
    this.nextLightId = 1;
    
    // Initialize input system (disabled by default)
    this.input = new PhotonicInput(this.camera.camera, this.renderer.renderer.domElement);
    this.xrManager = new PhotonicXRManager({
      renderer: this.renderer,
      camera: this.camera,
      getSpawnPose: () => this.getDefaultViewerPose()
    });
    this.controls = new PhotonicControlSystem({
      camera: this.camera,
      input: this.input,
      xrManager: this.xrManager
    });
    this._defaultViewerPose = this.camera.captureWorldPose();
    
    // Description callback for UX updates
    this._descriptionCallback = null;
    this._currentDescription = '';
    
    // Last frame time for delta calculation
    this._lastTime = null;
    this._frameCallback = null;
    this._frameElapsedTime = 0;
    this._frameNumber = 0;

    // Studio look defaults (F15), applied before the explicit construction
    // options below so a consumer's own choice always wins: gentle exposure,
    // the studio environment as image-based fill, and the GTAO chain for
    // contact darkening. Splat-first scenes (antialias: false) skip the
    // chain, as do scenes that pass their own postProcessing option.
    if (this._studioLook) {
      if (options.exposure === undefined) this.renderer.setExposure(STUDIO_LOOK.exposure);
      this.setStudioEnvironment({ intensity: STUDIO_LOOK.environmentIntensity });
      if (options.postProcessing === undefined && options.antialias !== false) {
        this.enablePostProcessing({ ...STUDIO_LOOK.aoOptions });
      }
    }

    // Optional composer chain from construction options (F8)
    if (options.postProcessing) {
      this.enablePostProcessing(options.postProcessing === true ? {} : options.postProcessing);
    }

    // Optional studio environment from construction options (F12)
    if (options.environment) {
      this.setStudioEnvironment(options.environment === true ? {} : options.environment);
    }

    // Start the shared render loop used by standard rendering and WebXR.
    this._animationLoop = (time, xrFrame) => this.animate(time, xrFrame);
    this._isRenderingEnabled = true;
    this.renderer.setAnimationLoop(this._animationLoop);
    
    // Handle window resize
    this._resizeHandler = this.handleResize.bind(this);
    window.addEventListener('resize', this._resizeHandler);
  }
  
  _setupLighting() {
    if (this._studioLook) {
      this._setupStudioLighting();
      return;
    }
    // Add ambient light for overall illumination
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambientLight);
    this.defaultAmbientLight = ambientLight;

    // Add directional light for shadows and definition (F7: casts by default)
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(5, 10, 7.5);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.set(2048, 2048);
    directionalLight.shadow.camera.left = -7;
    directionalLight.shadow.camera.right = 7;
    directionalLight.shadow.camera.top = 7;
    directionalLight.shadow.camera.bottom = -7;
    directionalLight.shadow.camera.near = 1;
    directionalLight.shadow.camera.far = 30;
    directionalLight.shadow.camera.updateProjectionMatrix();
    directionalLight.shadow.bias = -0.0002;
    directionalLight.shadow.normalBias = 0.02;
    this.scene.add(directionalLight);
    this.scene.add(directionalLight.target);
    this.defaultDirectionalLight = directionalLight;
  }

  // The studio look's lighting rig (F15): a warm key from the upper left as
  // the only shadow caster, a hemisphere fill so shadow sides never reach
  // black, and a cool fill from the opposite side modelling room bounce.
  // setAmbientLight drives the hemisphere's sky colour and intensity, the
  // same control surface the old ambient light exposed.
  _setupStudioLighting() {
    const rig = STUDIO_LOOK;
    const hemisphere = new THREE.HemisphereLight(
      rig.hemisphereLight.skyColor,
      rig.hemisphereLight.groundColor,
      rig.hemisphereLight.intensity
    );
    this.scene.add(hemisphere);
    this.defaultAmbientLight = hemisphere;

    const key = rig.keyLight;
    const directionalLight = new THREE.DirectionalLight(key.color, key.intensity);
    directionalLight.position.set(key.position.x, key.position.y, key.position.z);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.set(key.shadowMapSize, key.shadowMapSize);
    directionalLight.shadow.camera.left = -key.shadowCameraExtent;
    directionalLight.shadow.camera.right = key.shadowCameraExtent;
    directionalLight.shadow.camera.top = key.shadowCameraExtent;
    directionalLight.shadow.camera.bottom = -key.shadowCameraExtent;
    directionalLight.shadow.camera.near = key.shadowCameraNear;
    directionalLight.shadow.camera.far = key.shadowCameraFar;
    directionalLight.shadow.camera.updateProjectionMatrix();
    directionalLight.shadow.bias = key.shadowBias;
    directionalLight.shadow.normalBias = key.shadowNormalBias;
    directionalLight.shadow.radius = key.shadowRadius;
    this.scene.add(directionalLight);
    this.scene.add(directionalLight.target);
    this.defaultDirectionalLight = directionalLight;

    const fill = rig.fillLight;
    const fillLight = new THREE.DirectionalLight(fill.color, fill.intensity);
    fillLight.position.set(fill.position.x, fill.position.y, fill.position.z);
    this.scene.add(fillLight);
    this.scene.add(fillLight.target);
    this.defaultFillLight = fillLight;
  }

  // The material a creator builds when the call supplies none (F15): the
  // studio look's matte dielectric response by default — high roughness, no
  // metalness — with per-call roughness and metalness options steering it.
  // Scenes that opted out of the look keep three's own bare defaults.
  _defaultMaterial(color, options = {}) {
    if (!this._studioLook) return new THREE.MeshStandardMaterial({ color });
    return new THREE.MeshStandardMaterial({
      color,
      roughness: options.roughness ?? STUDIO_LOOK.material.roughness,
      metalness: options.metalness ?? STUDIO_LOOK.material.metalness
    });
  }

  // Shadow flags for a created object (F7): cast and receive by default, cast off for transparent or emissive materials, both overridable per call.
  _applyShadowFlags(mesh, options = {}) {
    const material = mesh.material;
    const transparent = Boolean(material && material.transparent);
    const emissive = Boolean(material && material.emissive && material.emissive.getHex() !== 0 && (material.emissiveIntensity ?? 1) > 0);
    mesh.castShadow = options.castShadow !== undefined ? options.castShadow : !(transparent || emissive);
    mesh.receiveShadow = options.receiveShadow !== undefined ? options.receiveShadow : true;
  }
  
  // ==================== Input API ====================
  
  /**
   * Enable FPS-style WASD controls
   * @param {Object} options - Configuration options
   * @param {number} options.moveSpeed - Movement speed in meters per second (default: 5)
   * @param {Function} options.onLockChange - Callback when pointer lock state changes
   * @param {Object} options.movementTuning - Optional advanced movement tuning
   */
  enableFPSControls(options = {}) {
    this.controls.enableFPSControls(options);
  }
  
  /**
   * Disable FPS-style controls and restore orbit controls
   */
  disableFPSControls() {
    this.controls.disableFPSControls();
  }
  
  /**
   * Check if FPS controls are currently active
   */
  isFPSControlsEnabled() {
    return this.controls.isFPSControlsEnabled();
  }
  
  /**
   * Get the input state for the current frame
   */
  getInputState() {
    return this.controls.getInputState();
  }

  async refreshXRSupport() {
    return this.controls.refreshXRSupport();
  }

  getXRState() {
    return this.controls.getXRState();
  }

  onXRStateChange(callback) {
    this.controls.onXRStateChange(callback);
  }

  async enterXR() {
    return this.controls.enterXR();
  }

  async exitXR() {
    return this.controls.exitXR();
  }

  isXRPresenting() {
    return this.xrManager.isPresenting();
  }

  setFrameCallback(callback) {
    this._frameCallback = callback;
    this._frameElapsedTime = 0;
    this._frameNumber = 0;
  }

  clearFrameCallback() {
    this._frameCallback = null;
    this._frameElapsedTime = 0;
    this._frameNumber = 0;
  }

  setRenderingEnabled(enabled) {
    if (this._isRenderingEnabled === enabled || (!enabled && this.isXRPresenting())) {
      return;
    }

    this._isRenderingEnabled = enabled;
    this.renderer.setAnimationLoop(enabled ? this._animationLoop : null);
  }

  setDefaultView({ position, target = null }) {
    const positionVector = position instanceof THREE.Vector3
      ? position.clone()
      : new THREE.Vector3(position.x, position.y, position.z);

    let targetVector = null;
    if (target) {
      targetVector = target instanceof THREE.Vector3
        ? target.clone()
        : new THREE.Vector3(target.x, target.y, target.z);
    }

    const orientationProbe = new THREE.Object3D();
    orientationProbe.position.copy(positionVector);

    if (targetVector) {
      orientationProbe.lookAt(targetVector);
    } else {
      orientationProbe.quaternion.copy(this.camera.getWorldQuaternion(new THREE.Quaternion()));
    }

    this._defaultViewerPose = {
      position: positionVector.clone(),
      quaternion: orientationProbe.quaternion.clone()
    };

    if (this.isXRPresenting()) {
      this.xrManager.realignViewerPose(this._defaultViewerPose);
      return;
    }

    this.camera.setPosition(positionVector.x, positionVector.y, positionVector.z);
    if (targetVector) {
      this.camera.lookAt(targetVector.x, targetVector.y, targetVector.z);
    }
  }

  getDefaultViewerPose() {
    return {
      position: this._defaultViewerPose.position.clone(),
      quaternion: this._defaultViewerPose.quaternion.clone()
    };
  }
  
  // ==================== Description API ====================
  
  /**
   * Set a callback for description updates
   * The callback receives the description string when it changes
   * @param {Function} callback - Function to call with description updates
   */
  onDescriptionChange(callback) {
    this._descriptionCallback = callback;
  }
  
  /**
   * Update the scene description (displayed in UX)
   * @param {string} description - The description text to display
   */
  setDescription(description) {
    this._currentDescription = description;
    if (this._descriptionCallback) {
      this._descriptionCallback(description);
    }
  }
  
  /**
   * Get the current description
   */
  getDescription() {
    return this._currentDescription;
  }
  
  // ==================== Lighting API ====================
  
  /**
   * Set the scene background color
   * @param {number|string} color - Hex color value
   */
  setBackgroundColor(color) {
    this.scene.background = new THREE.Color(color);
  }
  
  /**
   * Set the ambient light intensity and color
   * @param {Object} options - Light options {intensity, color}
   */
  setAmbientLight(options = {}) {
    const { intensity = 0.6, color = 0xffffff } = options;
    this.defaultAmbientLight.intensity = intensity;
    this.defaultAmbientLight.color.setHex(color);
  }
  
  // ==================== Grading and output (F8) ====================

  // Tone mapping mode by friendly name ('aces' by default) or a THREE constant.
  setToneMapping(mode) {
    this.renderer.setToneMapping(mode);
    return this;
  }

  getToneMapping() {
    return this.renderer.getToneMapping();
  }

  // ACES exposure control (F8)
  setExposure(exposure) {
    this.renderer.setExposure(exposure);
    return this;
  }

  getExposure() {
    return this.renderer.getExposure();
  }

  setPixelRatioCap(cap) {
    this.renderer.setPixelRatioCap(cap);
    return this;
  }

  getPixelRatioCap() {
    return this.renderer.getPixelRatioCap();
  }

  // Optional GTAO composer chain (F8): ambient occlusion plus the output pass that applies grading.
  enablePostProcessing(options = {}) {
    this.renderer.enablePostProcessing(this.scene, this.camera.camera, options);
    return this;
  }

  disablePostProcessing() {
    this.renderer.disablePostProcessing();
    return this;
  }

  isPostProcessingEnabled() {
    return this.renderer.isPostProcessingEnabled();
  }

  setPostProcessingOptions(options = {}) {
    this.renderer.setPostProcessingOptions(options);
    return this;
  }

  getPostProcessingInfo() {
    return this.renderer.getPostProcessingInfo();
  }

  // ==================== Studio look (F15) ====================

  // Report the studio look's state: whether it is on, and the live values
  // of the pieces it sets (lights, environment, grading, output chain).
  getStudioLookInfo() {
    if (!this._studioLook) return { enabled: false };
    const key = this.defaultDirectionalLight;
    return {
      enabled: true,
      backdrop: this._backdropTexture ? 'gradient' : 'color',
      keyLight: key ? {
        color: key.color.getHex(),
        intensity: key.intensity,
        castShadow: key.castShadow,
        shadowRadius: key.shadow.radius
      } : null,
      hemisphereIntensity: this.defaultAmbientLight ? this.defaultAmbientLight.intensity : null,
      fillIntensity: this.defaultFillLight ? this.defaultFillLight.intensity : null,
      environment: this.getEnvironmentInfo(),
      exposure: this.getExposure(),
      toneMapping: this.getToneMapping(),
      postProcessingEnabled: this.isPostProcessingEnabled(),
      materialDefaults: { ...STUDIO_LOOK.material },
      boxBevel: 'auto'
    };
  }

  // ==================== Baked ambient occlusion (F9) ====================

  // Leaf meshes under a registered object: a plain mesh yields itself, a group (external geometry, F10/F11) yields every mesh inside it.
  _collectObjectMeshes(root) {
    const meshes = [];
    if (!root) return meshes;
    if (root.isMesh) meshes.push(root);
    if (typeof root.traverse === 'function') {
      root.traverse((child) => {
        if (child !== root && child.isMesh) meshes.push(child);
      });
    }
    return meshes;
  }

  // Bake occlusion from the real geometry at scene build time: per-vertex on the created objects and authored planes, plus a ground texture for the default floor. Static scenes only; handles named in options.exclude neither receive nor cast baked occlusion, so moving objects stay with the screen-space pass.
  bakeAmbientOcclusion(options = {}) {
    this.clearBakedAmbientOcclusion();
    this.scene.updateMatrixWorld(true);
    const excludedIds = new Set((options.exclude || []).map((handle) => handle?.id));
    const meshes = [];
    for (const [id, entry] of this.objects.entries()) {
      if (excludedIds.has(id)) continue;
      meshes.push(...this._collectObjectMeshes(entry.mesh));
    }
    const state = bakeOcclusion({
      receivers: meshes,
      occluders: meshes,
      floorMesh: this.grid.floorPlane,
      options
    });
    if (state.ground) this.scene.add(state.ground.mesh);
    this._bakedAO = state;
    return this.getBakedAOInfo();
  }

  clearBakedAmbientOcclusion() {
    if (!this._bakedAO) return this;
    clearOcclusion(this._bakedAO);
    this._bakedAO = null;
    return this;
  }

  getBakedAOInfo() {
    if (!this._bakedAO) return { baked: false };
    const { stats, options, ground } = this._bakedAO;
    return {
      baked: true,
      ...stats,
      options: { ...options },
      ground: ground ? { size: ground.size, resolution: ground.resolution, texelsShaded: ground.texelsShaded } : null
    };
  }

  // ==================== Image-based environment (F12) ====================

  // Apply the neutral studio environment (Three's RoomEnvironment through PMREM) as scene.environment, so metals and clearcoat read under image-based light as well as the direct lights. Options: intensity (default 1), background (also show the environment as the scene background, default false).
  setStudioEnvironment(options = {}) {
    const built = createStudioEnvironment(this.renderer.renderer, options);
    this._setEnvironmentTexture(built.texture, 'studio', options, () => built.dispose());
    return this;
  }

  // Adopt a caller-supplied environment texture (for example their own PMREM or HDR result). Options: intensity (default 1), background (default false). The scene does not dispose a caller texture on clear; the caller keeps ownership.
  setEnvironment(texture, options = {}) {
    if (!texture) throw new Error('PhotonicScene.setEnvironment: pass an environment texture');
    this._setEnvironmentTexture(texture, 'custom', options, null);
    return this;
  }

  _setEnvironmentTexture(texture, source, options, disposeOwned) {
    this.clearEnvironment();
    this.scene.environment = texture;
    this._environment = { texture, source, disposeOwned };
    this._environmentIntensity = options.intensity ?? 1;
    this.scene.environmentIntensity = this._environmentIntensity;
    if (options.background) this.scene.background = texture;
  }

  // Environment light strength (scene.environmentIntensity). Applies to the studio and custom environments alike.
  setEnvironmentIntensity(intensity) {
    this._environmentIntensity = intensity;
    if (this._environment) this.scene.environmentIntensity = intensity;
    return this;
  }

  getEnvironmentIntensity() {
    return this._environmentIntensity;
  }

  // Remove the environment and free the studio texture the scene built. A background the environment supplied goes with it.
  clearEnvironment() {
    if (!this._environment) return this;
    if (this.scene.background === this._environment.texture) this.scene.background = new THREE.Color(0x6495ed);
    if (this.scene.environment === this._environment.texture) this.scene.environment = null;
    this._environment.disposeOwned?.();
    this._environment = null;
    return this;
  }

  getEnvironmentInfo() {
    return {
      enabled: this._environment !== null,
      source: this._environment ? this._environment.source : null,
      intensity: this._environmentIntensity
    };
  }

  /**
   * Create a point light
   * @param {Object} options - Light configuration
   * @returns {Object} Handle to manipulate the light
   */
  createPointLight(options = {}) {
    const {
      color = 0xffffff,
      intensity = 1,
      distance = 0,
      decay = 2,
      position = { x: 0, y: 5, z: 0 },
      castShadow = false,
      shadowMapSize = 1024
    } = options;

    const light = new THREE.PointLight(color, intensity, distance, decay);
    light.position.set(position.x, position.y, position.z);
    light.castShadow = castShadow;
    light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    this.scene.add(light);
    
    const lightId = this.nextLightId++;
    const handle = this._createLightHandle(light, lightId);
    this.lights.set(lightId, { light, handle });
    
    return handle;
  }
  
  /**
   * Create a spot light
   * @param {Object} options - Light configuration
   * @returns {Object} Handle to manipulate the light
   */
  createSpotLight(options = {}) {
    const {
      color = 0xffffff,
      intensity = 1,
      distance = 0,
      angle = Math.PI / 3,
      penumbra = 0,
      decay = 2,
      position = { x: 0, y: 10, z: 0 },
      target = { x: 0, y: 0, z: 0 },
      castShadow = false,
      shadowMapSize = 1024
    } = options;

    const light = new THREE.SpotLight(color, intensity, distance, angle, penumbra, decay);
    light.castShadow = castShadow;
    light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    light.position.set(position.x, position.y, position.z);
    light.target.position.set(target.x, target.y, target.z);
    this.scene.add(light);
    this.scene.add(light.target);
    
    const lightId = this.nextLightId++;
    const handle = this._createLightHandle(light, lightId);
    this.lights.set(lightId, { light, handle });
    
    return handle;
  }
  
  /**
   * Create a handle for manipulating lights
   */
  _createLightHandle(light, lightId) {
    const sceneRef = this;
    
    return {
      id: lightId,
      
      setPosition(x, y, z) {
        light.position.set(x, y, z);
        return this;
      },
      
      getPosition() {
        return {
          x: light.position.x,
          y: light.position.y,
          z: light.position.z
        };
      },
      
      setColor(color) {
        light.color.setHex(color);
        return this;
      },
      
      setIntensity(intensity) {
        light.intensity = intensity;
        return this;
      },

      // Turn shadow casting on or off for this light (F7)
      setCastShadow(enabled) {
        light.castShadow = enabled;
        return this;
      },

      getCastShadow() {
        return light.castShadow;
      },

      remove() {
        sceneRef.scene.remove(light);
        sceneRef.lights.delete(lightId);
      }
    };
  }
  
  // ==================== Material/Shader Helpers ====================
  
  /**
   * Create a material with custom options
   * @param {Object} options - Material configuration
   * @returns {THREE.Material} The created material
   */
  // Whether an options bag asks for a physical material (F12): an explicit physical type or flag, or any clearcoat value, which only MeshPhysicalMaterial carries.
  _wantsPhysicalMaterial(options = {}) {
    return options.type === 'physical' || options.materialType === 'physical' || options.physical === true ||
      options.clearcoat !== undefined || options.clearcoatRoughness !== undefined;
  }

  // Build a MeshPhysicalMaterial from the shared option shape (F12). When no clearcoat value is given the coat defaults to fully on at roughness 0.12: asking for physical in Photonic means asking for the clearcoat look, and clearcoat: 0 opts out.
  _buildPhysicalMaterial(params, options = {}) {
    return new THREE.MeshPhysicalMaterial({
      ...params,
      clearcoat: options.clearcoat ?? 1,
      clearcoatRoughness: options.clearcoatRoughness ?? 0.12,
      ...(options.clearcoatMap ? { clearcoatMap: options.clearcoatMap } : {}),
      ...(options.clearcoatRoughnessMap ? { clearcoatRoughnessMap: options.clearcoatRoughnessMap } : {}),
      ...(options.clearcoatNormalMap ? { clearcoatNormalMap: options.clearcoatNormalMap } : {})
    });
  }

  // Give a material the physical clearcoat surface (F12): a physical material is tuned in place; any other material is replaced by a physical one that copies its colour, roughness, metalness, maps, and flags, with the replaced material left undisposed for its owner.
  _applyPhysicalMaterial(material, options = {}) {
    if (Array.isArray(material)) return material.map((entry) => this._applyPhysicalMaterial(entry, options));
    if (!material) return material;
    if (material.isMeshPhysicalMaterial) {
      material.clearcoat = options.clearcoat ?? 1;
      material.clearcoatRoughness = options.clearcoatRoughness ?? 0.12;
      if (options.envMapIntensity !== undefined) material.envMapIntensity = options.envMapIntensity;
      material.needsUpdate = true;
      return material;
    }
    const physical = new THREE.MeshPhysicalMaterial({
      color: material.color ? material.color.clone() : 0xffffff,
      roughness: material.roughness ?? 0.5,
      metalness: material.metalness ?? 0,
      emissive: material.emissive ? material.emissive.clone() : 0x000000,
      emissiveIntensity: material.emissiveIntensity ?? 1,
      opacity: material.opacity ?? 1,
      transparent: material.transparent ?? false,
      side: material.side ?? THREE.FrontSide,
      wireframe: material.wireframe ?? false,
      vertexColors: material.vertexColors ?? false,
      envMapIntensity: options.envMapIntensity ?? material.envMapIntensity ?? 1,
      clearcoat: options.clearcoat ?? 1,
      clearcoatRoughness: options.clearcoatRoughness ?? 0.12
    });
    for (const key of ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'envMap']) {
      if (material[key]) physical[key] = material[key];
    }
    if (material.normalScale && physical.normalScale) physical.normalScale.copy(material.normalScale);
    return physical;
  }

  createMaterial(options = {}) {
    const {
      type = 'standard',
      color = 0xffffff,
      emissive = 0x000000,
      emissiveIntensity = 1,
      roughness = 0.82,
      metalness = 0,
      opacity = 1,
      transparent = false,
      side = 'front',
      wireframe = false,
      map = null,
      normalMap = null,
      emissiveMap = null
    } = options;
    
    const sideValue = side === 'double' ? THREE.DoubleSide : 
                      side === 'back' ? THREE.BackSide : THREE.FrontSide;
    
    let material;
    
    switch (type) {
      case 'basic':
        material = new THREE.MeshBasicMaterial({
          color,
          opacity,
          transparent,
          side: sideValue,
          wireframe,
          map
        });
        break;
        
      case 'phong':
        material = new THREE.MeshPhongMaterial({
          color,
          emissive,
          emissiveIntensity,
          opacity,
          transparent,
          side: sideValue,
          wireframe,
          map,
          normalMap,
          emissiveMap
        });
        break;
        
      case 'shader':
        // Return a basic shader material for custom shaders
        material = new THREE.ShaderMaterial({
          uniforms: options.uniforms || {},
          vertexShader: options.vertexShader || '',
          fragmentShader: options.fragmentShader || '',
          side: sideValue,
          transparent
        });
        break;
        
      case 'physical':
        // Physical material with clearcoat (F12); requesting clearcoat on the standard path lands here too, handled below.
        material = this._buildPhysicalMaterial({
          color,
          emissive,
          emissiveIntensity,
          roughness,
          metalness,
          opacity,
          transparent,
          side: sideValue,
          wireframe,
          map,
          normalMap,
          emissiveMap,
          ...(options.envMapIntensity !== undefined ? { envMapIntensity: options.envMapIntensity } : {})
        }, options);
        break;

      case 'standard':
      default:
        if (this._wantsPhysicalMaterial(options)) {
          material = this._buildPhysicalMaterial({
            color,
            emissive,
            emissiveIntensity,
            roughness,
            metalness,
            opacity,
            transparent,
            side: sideValue,
            wireframe,
            map,
            normalMap,
            emissiveMap,
            ...(options.envMapIntensity !== undefined ? { envMapIntensity: options.envMapIntensity } : {})
          }, options);
          break;
        }
        material = new THREE.MeshStandardMaterial({
          color,
          emissive,
          emissiveIntensity,
          roughness,
          metalness,
          opacity,
          transparent,
          side: sideValue,
          wireframe,
          map,
          normalMap,
          emissiveMap,
          ...(options.envMapIntensity !== undefined ? { envMapIntensity: options.envMapIntensity } : {})
        });
        break;
    }

    return material;
  }
  
  /**
   * Load a texture from URL
   * @param {string} url - URL to the texture image
   * @param {Object} options - Texture options
   * @returns {Promise<THREE.Texture>} The loaded texture
   */
  async loadTexture(url, options = {}) {
    const { repeat = { x: 1, y: 1 }, wrapS = 'repeat', wrapT = 'repeat' } = options;
    
    return new Promise((resolve, reject) => {
      const loader = new THREE.TextureLoader();
      loader.load(
        url,
        (texture) => {
          texture.wrapS = wrapS === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
          texture.wrapT = wrapT === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
          texture.repeat.set(repeat.x, repeat.y);
          resolve(texture);
        },
        undefined,
        (error) => {
          reject(error);
        }
      );
    });
  }
  
  // ==================== Geometry Creation ====================
  
  /**
   * Create a plane in the scene (useful for floors, walls, etc.)
   * @param {Object} options - Plane configuration
   * @returns {Object} Handle to manipulate the plane
   */
  createPlane(options = {}) {
    const {
      width = 10,
      height = 10,
      color = 0x888888,
      position = { x: 0, y: 0, z: 0 },
      rotation = { x: -Math.PI / 2, y: 0, z: 0 }, // Default horizontal
      material = null,
      doubleSided = false
    } = options;
    
    const geometry = new THREE.PlaneGeometry(width, height);
    const mat = material || (() => {
      const built = this._defaultMaterial(color, options);
      built.side = doubleSided ? THREE.DoubleSide : THREE.FrontSide;
      return built;
    })();
    const mesh = new THREE.Mesh(geometry, mat);
    
    mesh.position.set(position.x, position.y, position.z);
    mesh.rotation.set(rotation.x, rotation.y, rotation.z);
    this._applyShadowFlags(mesh, options);

    this.scene.add(mesh);

    return this._registerSceneObject(mesh, options);
  }

  /**
   * Create a wall (vertical plane) in the scene
   * @param {Object} options - Wall configuration
   * @returns {Object} Handle to manipulate the wall
   */
  createWall(options = {}) {
    const {
      width = 10,
      height = 3,
      color = 0xcccccc,
      position = { x: 0, y: 1.5, z: 0 },
      rotationY = 0, // Rotation around Y axis in radians
      material = null,
      doubleSided = true
    } = options;
    
    // Create a vertical plane
    return this.createPlane({
      width,
      height,
      color,
      position,
      rotation: { x: 0, y: rotationY, z: 0 },
      material,
      doubleSided
    });
  }
  
  /**
   * Create a cylinder in the scene
   * @param {Object} options - Cylinder configuration
   * @returns {Object} Handle to manipulate the cylinder
   */
  createCylinder(options = {}) {
    const {
      radiusTop = 0.5,
      radiusBottom = 0.5,
      height = 1,
      radialSegments = 32,
      color = 0x00ff00,
      position = { x: 0, y: 0, z: 0 },
      rotation = { x: 0, y: 0, z: 0 },
      material = null
    } = options;
    
    const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments);
    const mat = material || this._defaultMaterial(color, options);
    const mesh = new THREE.Mesh(geometry, mat);
    
    mesh.position.set(position.x, position.y, position.z);
    mesh.rotation.set(rotation.x, rotation.y, rotation.z);
    this._applyShadowFlags(mesh, options);

    this.scene.add(mesh);

    return this._registerSceneObject(mesh, options);
  }

  /**
   * Create a sphere in the scene
   * @param {Object} options - Sphere configuration
   * @returns {Object} Handle to manipulate the sphere
   */
  createSphere(options = {}) {
    const {
      radius = 0.5,
      widthSegments = 32,
      heightSegments = 16,
      color = 0x00ff00,
      position = { x: 0, y: 0, z: 0 },
      material = null
    } = options;
    
    const geometry = new THREE.SphereGeometry(radius, widthSegments, heightSegments);
    const mat = material || this._defaultMaterial(color, options);
    const mesh = new THREE.Mesh(geometry, mat);

    mesh.position.set(position.x, position.y, position.z);
    this._applyShadowFlags(mesh, options);

    this.scene.add(mesh);

    return this._registerSceneObject(mesh, options);
  }

  // ==================== Grid/Floor Control ====================
  
  /**
   * Show or hide the default grid
   */
  setGridVisible(visible) {
    this.grid.gridHelper.visible = visible;
  }
  
  /**
   * Show or hide the floor plane
   */
  setFloorVisible(visible) {
    this.grid.floorPlane.visible = visible;
  }

  /**
   * Create a box in the scene
   * @param {Object} options - Box configuration {width, height, depth, color, position, rotation, material}
   * @returns {Object} Handle to manipulate the box
   */
  createBox(options = {}) {
    const {
      width = 1,
      height = 1,
      depth = 1,
      color = 0x00ff00,
      position = { x: 0, y: 0, z: 0 },
      rotation = { x: 0, y: 0, z: 0 },
      material = null
    } = options;

    // Slightly rounded edges by default under the studio look (F15), so
    // edges catch a thin soft highlight instead of a hard CG corner:
    // bevel: true takes the look's automatic radius, a number is an
    // explicit radius in metres, and bevel: 0 or false keeps the sharp box.
    const geometry = this._boxGeometry(width, height, depth, options.bevel);
    const mat = material || this._defaultMaterial(color, options);
    const mesh = new THREE.Mesh(geometry, mat);
    
    mesh.position.set(position.x, position.y, position.z);
    mesh.rotation.set(rotation.x, rotation.y, rotation.z);
    this._applyShadowFlags(mesh, options);

    this.scene.add(mesh);

    return this._registerSceneObject(mesh, options);
  }

  // Box geometry for createBox: a RoundedBoxGeometry when the bevel is on
  // (the studio look's default), a plain BoxGeometry otherwise. The radius
  // is clamped below half the smallest dimension, as rounded boxes require.
  _boxGeometry(width, height, depth, bevel) {
    // An explicit bevel works in any scene; only the automatic default
    // belongs to the studio look.
    if (bevel === false || bevel === 0) return new THREE.BoxGeometry(width, height, depth);
    if (bevel === undefined && !this._studioLook) return new THREE.BoxGeometry(width, height, depth);
    const minDimension = Math.min(width, height, depth);
    const requested = typeof bevel === 'number' ? bevel : minDimension * STUDIO_LOOK.bevel.fraction;
    const radius = Math.max(0.001, Math.min(requested, minDimension * 0.49));
    return new RoundedBoxGeometry(width, height, depth, STUDIO_LOOK.bevel.segments, radius);
  }

  /**
   * Create an arrow in the scene
   * @param {Object} options - Arrow configuration {origin, direction, length, color}
   * @returns {Object} Handle to manipulate the arrow
   */
  createArrow(options = {}) {
    const {
      origin = {x: 0, y: 0, z: 0},
      direction = {x: 0, y: 1, z: 0},
      length = 1,
      color = 0xff0000,
      headLength = 0.2,
      headWidth = 0.1
    } = options;
    
    const dir = new THREE.Vector3(direction.x, direction.y, direction.z).normalize();
    const orig = new THREE.Vector3(origin.x, origin.y, origin.z);
    
    const arrow = new THREE.ArrowHelper(dir, orig, length, color, headLength, headWidth);
    this.scene.add(arrow);

    return this._registerSceneObject(arrow, options);
  }

  // ==================== External geometry (F10) ====================

  // Add geometry the caller built — the JSCAD shape of data: flat positions with optional normals, indices, per-vertex colours, and uvs, or a ready BufferGeometry in options.geometry. Returns the same handle the creators return (roadmap F10).
  addGeometry(options = {}) {
    let geometry = options.geometry || null;
    if (!geometry) {
      const { positions, normals = null, indices = null, colors = null, uvs = null } = options;
      if (!positions || positions.length === 0 || positions.length % 3 !== 0) {
        throw new Error('PhotonicScene.addGeometry: options.positions must be a non-empty xyz array (or pass a BufferGeometry as options.geometry)');
      }
      const vertexCount = positions.length / 3;
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      if (indices) geometry.setIndex(Array.from(indices));
      if (normals) {
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      } else {
        geometry.computeVertexNormals();
      }
      if (colors) {
        const itemSize = colors.length / vertexCount;
        if (itemSize !== 3 && itemSize !== 4) {
          throw new Error('PhotonicScene.addGeometry: options.colors must carry 3 or 4 components per vertex');
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, itemSize));
      }
      if (uvs) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.computeBoundingSphere();
    }

    if (!geometry.attributes.normal && geometry.attributes.position) geometry.computeVertexNormals();
    const hasVertexColors = Boolean(geometry.attributes.color);
    // Default material: standard, or physical with clearcoat when the call asks for it (F12).
    const defaultParams = {
      color: options.color !== undefined ? options.color : (hasVertexColors ? 0xffffff : 0xb8bcc2),
      roughness: options.roughness ?? 0.82,
      metalness: options.metalness ?? 0,
      transparent: options.transparent ?? false,
      opacity: options.opacity ?? 1,
      vertexColors: hasVertexColors,
      side: options.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      ...(options.envMapIntensity !== undefined ? { envMapIntensity: options.envMapIntensity } : {})
    };
    const mat = options.material || (this._wantsPhysicalMaterial(options)
      ? this._buildPhysicalMaterial(defaultParams, options)
      : new THREE.MeshStandardMaterial(defaultParams));
    if (hasVertexColors && mat.vertexColors !== true && options.material) {
      mat.vertexColors = true;
      mat.needsUpdate = true;
    }

    const mesh = new THREE.Mesh(geometry, mat);
    return this._adoptExternalObject(mesh, options);
  }

  // Add a mesh (or group of meshes) the caller built with THREE directly. Takes addMesh(mesh, options) or addMesh({ mesh, ...options }); a bare BufferGeometry routes to addGeometry. The object joins the scene under the same defaults the creators use (roadmap F10).
  addMesh(meshOrOptions, maybeOptions = {}) {
    let target = meshOrOptions;
    let options = maybeOptions;
    if (target && !target.isObject3D && !target.isBufferGeometry && typeof target === 'object') {
      options = { ...target, ...maybeOptions };
      target = options.mesh || options.object || options.group || options.geometry || null;
    }
    if (target && target.isBufferGeometry) {
      return this.addGeometry({ ...options, geometry: target });
    }
    if (!target || !target.isObject3D) {
      throw new Error('PhotonicScene.addMesh: pass a THREE.Mesh, Group, or Object3D (or a BufferGeometry)');
    }
    return this._adoptExternalObject(target, options);
  }

  // Shared adoption path for addGeometry and addMesh: transforms from options when given, shadow flags on every mesh inside, scene membership, registration.
  _adoptExternalObject(root, options = {}) {
    const { position = null, rotation = null, scale = null } = options;
    if (position) root.position.set(position.x ?? 0, position.y ?? 0, position.z ?? 0);
    if (rotation) root.rotation.set(rotation.x ?? 0, rotation.y ?? 0, rotation.z ?? 0);
    if (scale !== null && scale !== undefined) {
      if (typeof scale === 'number') root.scale.setScalar(scale);
      else root.scale.set(scale.x ?? 1, scale.y ?? 1, scale.z ?? 1);
    }
    if (options.name) {
      root.name = options.name;
      root.userData.photonicName = options.name;
    }
    root.userData.photonicExternal = true;
    // A physical request on adoption (F12) upgrades every adopted mesh's material to physical, unless the call supplies its own material, which is honoured as-is.
    const upgradePhysical = !options.material && this._wantsPhysicalMaterial(options);
    for (const mesh of this._collectObjectMeshes(root)) {
      mesh.userData.photonicExternal = true;
      if (!mesh.geometry.attributes.normal && mesh.geometry.attributes.position) mesh.geometry.computeVertexNormals();
      if (options.material && mesh.isMesh) mesh.material = options.material;
      else if (upgradePhysical && mesh.isMesh) mesh.material = this._applyPhysicalMaterial(mesh.material, options);
      this._applyShadowFlags(mesh, options);
    }
    if (root.parent !== this.scene) this.scene.add(root);
    return this._registerSceneObject(root, options);
  }

  // ==================== Model loading (F13) ====================

  // Load an existing model file into the scene (roadmap F13, extended by F14). Formats: glTF/GLB, which carries hierarchy and materials; STL, binary and ASCII, which carries geometry only and so arrives wearing the engine's default material; and OBJ, whose groups and MTL materials map across as far as the format allows. The format is read from an explicit format option, the URL's extension, or the data's own content. Call as loadModel(url, options), loadModel({ url, ...options }), or with raw model bytes as loadModel({ data }) / loadModel(arrayBuffer). The parsed model is adopted through the same registration the creators and addMesh use, so the returned handle is the standard one — transforms, materials, shadow flags under the creators' rule, removal, and the F11 bake — with the parse result riding on it as getModelInfo() (format, animations, cameras, asset metadata, mesh count). Adoption options are addMesh's: position, rotation, scale, name, castShadow, receiveShadow, a material override, the F12 physical upgrade options, disposeOnRemove, and onClick; loading options are resourcePath (for a .gltf file's external resources and an .obj file's material file), dracoDecoderPath (glTF only), format, mtlUrl and mtlData (OBJ only), color, roughness, and metalness (the STL default material only), onProgress, onLoad(handle, info), and onError.
  async loadModel(source, options = {}) {
    let opts = options;
    if (source && typeof source === 'object' && !(source instanceof ArrayBuffer) && !(typeof Blob !== 'undefined' && source instanceof Blob)) {
      opts = { ...source, ...options };
    }
    const { url, data } = resolveModelSource(source, opts);
    if (!url && data === null) {
      const err = new Error('PhotonicScene.loadModel: pass a model URL, e.g. scene.loadModel(url, options), or model data in options.data');
      if (typeof opts.onError === 'function') opts.onError(err);
      throw err;
    }
    // A Blob's bytes are read once here: the format sniff needs them, and the helpers then parse the buffer instead of reading the Blob again.
    let loadOpts = opts;
    let sniffData = data;
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      try {
        const bytes = await data.arrayBuffer();
        sniffData = bytes;
        loadOpts = { ...opts, data: bytes };
      } catch { sniffData = null; }
    }
    const format = modelFormatFor(url, sniffData, opts.format);
    let parsed;
    try {
      if (format === 'stl') parsed = await loadSTLModel(source, loadOpts);
      else if (format === 'obj') parsed = await loadOBJModel(source, loadOpts);
      else parsed = await loadGLTFModel(source, loadOpts);
    } catch (err) {
      if (typeof opts.onError === 'function') opts.onError(err);
      throw err;
    }
    if (!parsed || !parsed.scene) {
      const err = new Error(`PhotonicScene.loadModel: the model from "${url || 'model data'}" parsed without a scene`);
      if (typeof opts.onError === 'function') opts.onError(err);
      throw err;
    }
    const handle = this._adoptExternalObject(parsed.scene, opts);
    const info = {
      format,
      url: url || null,
      animations: parsed.animations || [],
      cameras: parsed.cameras || [],
      asset: parsed.asset || null,
      meshCount: this._collectObjectMeshes(parsed.scene).length
    };
    if (format === 'obj') info.materialLibraries = parsed.materialLibraries || [];
    if (format === 'stl') info.hasColors = Boolean(parsed.hasColors);
    handle.getModelInfo = () => info;
    handle.modelInfo = info;
    if (typeof opts.onLoad === 'function') opts.onLoad(handle, info);
    return handle;
  }

  _registerSceneObject(mesh, options = {}) {
    const objectId = this.nextObjectId++;
    const handle = this._createObjectHandle(mesh, objectId, options);
    this.objects.set(objectId, { mesh, handle });

    if (typeof options.onClick === 'function') {
      handle.onClick(options.onClick);
    }

    return handle;
  }

  _setObjectClickHandler(objectId, mesh, handle, handler) {
    this.clickHandlers.set(objectId, { mesh, handle, handler });
    mesh.userData.photonicClickableObjectId = objectId;
    this._syncClickWatching();
  }

  _clearObjectClickHandler(objectId) {
    const clickableObject = this.clickHandlers.get(objectId);
    if (!clickableObject) {
      return;
    }

    delete clickableObject.mesh.userData.photonicClickableObjectId;
    this.clickHandlers.delete(objectId);
    this._syncClickWatching();
  }

  _syncClickWatching() {
    const domElement = this.renderer.renderer.domElement;

    if (this.clickHandlers.size > 0 && !this._isWatchingClicks) {
      domElement.addEventListener('click', this._onSceneClick);
      this._isWatchingClicks = true;
      return;
    }

    if (this.clickHandlers.size === 0 && this._isWatchingClicks) {
      domElement.removeEventListener('click', this._onSceneClick);
      this._isWatchingClicks = false;
    }
  }

  _findClickableIntersection(intersectionObject) {
    let current = intersectionObject;

    while (current) {
      const objectId = current.userData?.photonicClickableObjectId;
      if (objectId !== undefined) {
        return this.clickHandlers.get(objectId) || null;
      }
      current = current.parent;
    }

    return null;
  }

  _handleSceneClick(event) {
    if (this.clickHandlers.size === 0) {
      return;
    }

    const domElement = this.renderer.renderer.domElement;
    const rect = domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }

    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera.camera);

    const clickableMeshes = Array.from(this.clickHandlers.values(), ({ mesh }) => mesh);
    const intersections = this.raycaster.intersectObjects(clickableMeshes, true);

    for (const intersection of intersections) {
      const clickableObject = this._findClickableIntersection(intersection.object);
      if (!clickableObject) {
        continue;
      }

      clickableObject.handler({
        event,
        scene: this,
        handle: clickableObject.handle,
        objectId: clickableObject.handle.id,
        point: intersection.point.clone(),
        distance: intersection.distance,
        face: intersection.face,
        normal: intersection.face?.normal?.clone?.() || null,
        uv: intersection.uv?.clone?.() || null
      });
      return;
    }
  }
  
  /**
   * Create a handle for manipulating scene objects
   */
  _createObjectHandle(mesh, objectId, options = {}) {
    const sceneRef = this; // Capture reference to PhotonicScene instance
    const disposeOnRemove = options.disposeOnRemove !== false;
    // Every mesh at or under the handled object (a group of external geometry carries several, F10).
    const allMeshes = () => {
      const list = [];
      if (mesh.isMesh) list.push(mesh);
      if (typeof mesh.traverse === 'function') {
        mesh.traverse((child) => { if (child !== mesh && child.isMesh) list.push(child); });
      }
      return list;
    };

    return {
      id: objectId,

      // The underlying THREE object (a Mesh, or the Group an addMesh call adopted).
      getMesh() {
        return mesh;
      },
      
      // Position methods
      setPosition(x, y, z) {
        mesh.position.set(x, y, z);
        return this;
      },
      
      getPosition() {
        return {
          x: mesh.position.x,
          y: mesh.position.y,
          z: mesh.position.z
        };
      },
      
      // Rotation methods (in radians)
      setRotation(x, y, z) {
        mesh.rotation.set(x, y, z);
        return this;
      },
      
      getRotation() {
        return {
          x: mesh.rotation.x,
          y: mesh.rotation.y,
          z: mesh.rotation.z
        };
      },
      
      // Scale methods
      setScale(x, y, z) {
        mesh.scale.set(x, y, z);
        return this;
      },
      
      getScale() {
        return {
          x: mesh.scale.x,
          y: mesh.scale.y,
          z: mesh.scale.z
        };
      },
      
      // Color method (for materials that support it; a group recolors every mesh inside it)
      setColor(color) {
        for (const target of allMeshes()) {
          if (target.material && target.material.color) {
            target.material.color.setHex(color);
          }
        }
        return this;
      },

      // Shadow flags (F7; a group sets them on every mesh inside it)
      setCastShadow(enabled) {
        for (const target of allMeshes()) target.castShadow = enabled;
        return this;
      },

      setReceiveShadow(enabled) {
        for (const target of allMeshes()) target.receiveShadow = enabled;
        return this;
      },

      // Visibility
      setVisible(visible) {
        mesh.visible = visible;
        return this;
      },
      
      isVisible() {
        return mesh.visible;
      },
      
      // Parent-child attachment methods
      attach(childHandle) {
        if (!childHandle || !childHandle.id) {
          console.error('Invalid child handle provided to attach()');
          return this;
        }
        
        const childObj = sceneRef.objects.get(childHandle.id);
        if (!childObj) {
          console.error('Child object not found in scene');
          return this;
        }
        
        // Remove child from its current parent (scene or another object)
        if (childObj.mesh.parent) {
          childObj.mesh.parent.remove(childObj.mesh);
        }
        
        // Add child to this object
        mesh.add(childObj.mesh);
        
        return this;
      },
      
      detach() {
        if (mesh.parent && mesh.parent !== sceneRef.scene) {
          // Remove from current parent
          mesh.parent.remove(mesh);
          
          // Add back to the main scene
          sceneRef.scene.add(mesh);
        }
        
        return this;
      },
      
      getParent() {
        // Return the parent handle if it exists and is tracked in our objects map
        if (mesh.parent && mesh.parent !== sceneRef.scene) {
          // Find the parent's handle by searching through our objects
          for (const [id, obj] of sceneRef.objects.entries()) {
            if (obj.mesh === mesh.parent) {
              return obj.handle;
            }
          }
        }
        return null;
      },
      
      getChildren() {
        // Return handles for all children that are tracked in our objects map
        const children = [];
        
        for (const child of mesh.children) {
          // Find the child's handle by searching through our objects
          for (const [id, obj] of sceneRef.objects.entries()) {
            if (obj.mesh === child) {
              children.push(obj.handle);
              break;
            }
          }
        }
        
        return children;
      },

      onClick(handler) {
        if (handler == null) {
          sceneRef._clearObjectClickHandler(objectId);
          return this;
        }

        if (typeof handler !== 'function') {
          console.error('Invalid click handler provided to onClick()');
          return this;
        }

        sceneRef._setObjectClickHandler(objectId, mesh, this, handler);
        return this;
      },

      clearClickHandler() {
        return this.onClick(null);
      },
      
      // Remove from scene (a group removes and, unless disposeOnRemove was false at creation, disposes every mesh inside it)
      remove() {
        sceneRef._clearObjectClickHandler(objectId);
        mesh.parent?.remove(mesh);
        sceneRef.objects.delete(objectId);
        if (!disposeOnRemove) return;
        const disposables = [mesh];
        if (typeof mesh.traverse === 'function') {
          mesh.traverse((child) => { if (child !== mesh) disposables.push(child); });
        }
        for (const target of disposables) {
          target.geometry?.dispose();
          if (target.material) {
            if (Array.isArray(target.material)) {
              target.material.forEach(m => m.dispose());
            } else {
              target.material.dispose();
            }
          }
        }
      }
    };
  }
  
  /**
   * Remove an object from the scene
   */
  removeObject(handle) {
    if (this.objects.has(handle.id)) {
      const obj = this.objects.get(handle.id);
      obj.handle.remove();
      this.objects.delete(handle.id);
    }
  }
  
  /**
   * Clear all objects from the scene
   */
  clearObjects() {
    this.objects.forEach((obj) => {
      obj.handle.remove();
    });
    this.objects.clear();
  }

  _getViewerWorldPosition() {
    const viewerPose = this.xrManager.getViewerWorldPose();
    return viewerPose?.position ?? this.camera.getWorldPosition(new THREE.Vector3());
  }
  
  /**
   * Animation loop
   */
  animate(currentTime = performance.now(), xrFrame = null) {
    if (this._lastTime === null) {
      this._lastTime = currentTime;
    }

    const deltaTime = Math.max(0, (currentTime - this._lastTime) / 1000);
    this._lastTime = currentTime;

    this.controls.beginFrame(xrFrame);
    this.controls.update(deltaTime);

    if (this._frameCallback) {
      this._frameElapsedTime += deltaTime;
      this._frameNumber += 1;
      this._frameCallback(deltaTime, {
        deltaTime,
        elapsedTime: this._frameElapsedTime,
        frame: this._frameNumber,
        xrFrame,
        isXRPresenting: this.isXRPresenting()
      });
    }

    // Update grid LOD based on the current viewer position.
    this.grid.updateCameraPosition(this._getViewerWorldPosition());

    // Render the scene
    this.renderer.render(this.scene, this.camera.camera);
  }
  
  /**
   * Get camera position
   */
  getCameraPosition() {
    const position = this._getViewerWorldPosition();
    return {
      x: position.x,
      y: position.y,
      z: position.z
    };
  }

  /**
   * Get the camera look target.
   */
  getCameraTarget() {
    if (this.isXRPresenting()) {
      const viewerPose = this.xrManager.getViewerWorldPose();
      if (!viewerPose) {
        return null;
      }

      const target = new THREE.Vector3(0, 0, -1)
        .applyQuaternion(viewerPose.quaternion)
        .add(viewerPose.position);

      return {
        x: target.x,
        y: target.y,
        z: target.z
      };
    }

    const target = this.camera.controls?.target ?? this.camera.target;
    if (!target) {
      return null;
    }

    return {
      x: target.x,
      y: target.y,
      z: target.z
    };
  }

  /**
   * Get the current player position when FPS controls are active.
   */
  getPlayerPosition() {
    if (!this.isFPSControlsEnabled() && !this.isXRPresenting()) {
      return null;
    }

    return this.getCameraPosition();
  }
  
  /**
   * Set camera position directly
   */
  setCameraPosition(x, y, z) {
    if (this.isXRPresenting()) {
      return;
    }

    this.camera.setPosition(x, y, z);
  }

  /**
   * Set camera look target directly.
   */
  setCameraTarget(x, y, z) {
    if (this.isXRPresenting()) {
      return;
    }

    this.camera.lookAt(x, y, z);
  }
  
  /**
   * Handle window resize
   */
  handleResize() {
    this.camera.handleResize();
    this.renderer.handleResize();
  }
  
  // ==================== Gaussian Splat API ====================

  /**
   * Load a Gaussian Splat asset into the scene.
   *
   * Supported formats: .spz (Scaniverse), .ply, .splat, .ksplat
   * Backed by @sparkjsdev/spark (lazy-loaded on first call).
   *
   * @param {Object} options
   * @param {string}  options.url      - URL to the splat file
   * @param {string}  [options.format] - Force format: 'spz'|'ply'|'splat'|'ksplat'|'auto'
   * @param {[number,number,number]} [options.position] - World position [x,y,z]
   * @param {[number,number,number]} [options.rotation] - Euler rotation in radians [x,y,z]
   * @param {number|[number,number,number]} [options.scale] - Uniform or per-axis scale
   * @param {boolean|'quality'} [options.lod] - Build Spark's level-of-detail tree at load
   *   (default true; 'quality' builds the slower, higher-quality tree). Without a tree the
   *   renderer draws every splat every frame, which drags on phone-class GPUs for
   *   million-plus-splat assets. Pass false to opt out.
   * @param {number} [options.maxDrawnSplats] - Drawn-splat budget handed to Spark's LOD
   *   (its lodSplatCount): the renderer keeps the drawn count at or under this by picking
   *   coarser LOD splats as the camera moves. Unset leaves Spark's platform default
   *   (about 1-1.5M on mobile, 2.5M on desktop), which does not bite on assets near that
   *   size; phone-first hosts should set an explicit budget (500k is a good start).
   * @param {number} [options.lodScale] - Multiplier on Spark's LOD target count.
   * @param {number} [options.lodRenderScale] - Minimum screen size in pixels for LOD
   *   splats (Spark default 1.0); higher values draw fewer, larger splats.
   * @param {number} [options.minSortIntervalMs] - Minimum interval between Spark sort
   *   passes; a small floor (e.g. 50) can smooth orbiting on weak devices.
   * @param {Function} [options.onLoad]  - Called when the splat finishes loading
   * @param {Function} [options.onError] - Called if loading fails
   * @returns {Promise<Object>} Handle with setPosition/setRotation/setScale/dispose
   */
  async loadSplat(options = {}) {
    const {
      url,
      position = [0, 0, 0],
      rotation = [0, 0, 0],
      scale = 1,
      lod = true,
      maxDrawnSplats = null,
      lodScale = null,
      lodRenderScale = null,
      minSortIntervalMs = null,
      onLoad = null,
      onError = null
    } = options;

    if (!url) {
      throw new Error('PhotonicScene.loadSplat: options.url is required');
    }
    const splatScene = this;

    // Lazy-load Spark so it is not included in the core viz bundle.
    let SplatMesh, SparkRenderer;
    try {
      ({ SplatMesh, SparkRenderer } = await import('@sparkjsdev/spark'));
    } catch (err) {
      const msg = `PhotonicScene.loadSplat: failed to load @sparkjsdev/spark – ${err.message}. ` +
        'Ensure @sparkjsdev/spark is installed: it is a declared dependency of @codecube/photonic, so install this package\'s dependencies and try again.';
      console.error(msg, err);
      if (onError) onError(new Error(msg));
      throw new Error(msg);
    }

    // Spark 2.x does not auto-create its renderer (0.1's SplatMesh did): a scene needs one
    // SparkRenderer or splats load but never draw. Create it once per scene, reusing any
    // SparkRenderer the host already added. LOD is enabled on the renderer and the
    // caller's budget knobs are applied at creation; when the renderer already exists
    // they are assigned onto it, since they are plain properties.
    const sparkRendererOptions = { renderer: this.renderer.renderer, enableLod: true };
    if (maxDrawnSplats !== null) sparkRendererOptions.lodSplatCount = maxDrawnSplats;
    if (lodScale !== null) sparkRendererOptions.lodSplatScale = lodScale;
    if (lodRenderScale !== null) sparkRendererOptions.lodRenderScale = lodRenderScale;
    if (minSortIntervalMs !== null) sparkRendererOptions.minSortIntervalMs = minSortIntervalMs;
    if (SparkRenderer && !this._sparkRenderer) {
      this.scene.traverse((obj) => {
        if (!this._sparkRenderer && obj instanceof SparkRenderer) this._sparkRenderer = obj;
      });
      if (!this._sparkRenderer) {
        this._sparkRenderer = new SparkRenderer(sparkRendererOptions);
        this.scene.add(this._sparkRenderer);
      }
    }
    if (this._sparkRenderer) {
      for (const key of ['lodSplatCount', 'lodSplatScale', 'lodRenderScale', 'minSortIntervalMs']) {
        if (sparkRendererOptions[key] !== undefined) this._sparkRenderer[key] = sparkRendererOptions[key];
      }
      if (this._sparkRenderer.enableLod === false) this._sparkRenderer.enableLod = true;
    }

    // Create the Spark SplatMesh (a THREE.Object3D subclass). The lod option is what
    // makes Spark build the mesh's LOD tree at load; without it the renderer's LOD
    // machinery has nothing to page and every splat is drawn every frame.
    const splatMesh = new SplatMesh({ url, onLoad, ...(lod ? { lod } : {}) });
    splatMesh.initialized.catch((err) => {
      console.error(`PhotonicScene.loadSplat: failed to load splat from "${url}"`, err);
      if (onError) onError(err);
    });

    // Apply initial transform.
    splatMesh.position.set(position[0], position[1], position[2]);
    splatMesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    if (Array.isArray(scale)) {
      splatMesh.scale.set(scale[0], scale[1], scale[2]);
    } else {
      splatMesh.scale.setScalar(scale);
    }

    this.scene.add(splatMesh);

    // Return a Photonic-style handle for the caller.
    return {
      setPosition(x, y, z) {
        splatMesh.position.set(x, y, z);
        return this;
      },
      setRotation(x, y, z) {
        splatMesh.rotation.set(x, y, z);
        return this;
      },
      setScale(x, y, z) {
        if (y === undefined) {
          splatMesh.scale.setScalar(x);
        } else {
          splatMesh.scale.set(x, y, z);
        }
        return this;
      },
      getPosition() {
        return { x: splatMesh.position.x, y: splatMesh.position.y, z: splatMesh.position.z };
      },
      getRotation() {
        return { x: splatMesh.rotation.x, y: splatMesh.rotation.y, z: splatMesh.rotation.z };
      },
      getScale() {
        return { x: splatMesh.scale.x, y: splatMesh.scale.y, z: splatMesh.scale.z };
      },
      getSplatCount() {
        return splatMesh.packedSplats?.numSplats ?? 0;
      },
      // Splats the SparkRenderer actually drew on its last pass: with LOD and a budget
      // this is at or under maxDrawnSplats; without a LOD tree it equals getSplatCount().
      getDrawnSplatCount() {
        return splatScene._sparkRenderer?.activeSplats ?? splatMesh.packedSplats?.numSplats ?? 0;
      },
      getSplat(index) {
        return splatMesh.packedSplats?.getSplat(index) ?? null;
      },
      getBoundingBox(centersOnly = false) {
        return splatMesh.getBoundingBox(centersOnly);
      },
      setVisible(visible) {
        splatMesh.visible = visible;
        return this;
      },
      dispose() {
        if (splatMesh.parent) {
          splatMesh.parent.remove(splatMesh);
        }
        if (typeof splatMesh.dispose === 'function') {
          splatMesh.dispose();
        }
      }
    };
  }

  /**
   * Clean up resources
   */
  dispose() {
    window.removeEventListener('resize', this._resizeHandler);
    this.clearFrameCallback();
    this.controls.dispose();
    this.clearEnvironment();
    this.clearBakedAmbientOcclusion();
    this.clearObjects();
    if (this._isWatchingClicks) {
      this.renderer.renderer.domElement.removeEventListener('click', this._onSceneClick);
      this._isWatchingClicks = false;
    }
    // Dispose the scene's SparkRenderer, if loadSplat created or adopted one.
    if (this._sparkRenderer) {
      if (this._sparkRenderer.parent) this._sparkRenderer.parent.remove(this._sparkRenderer);
      if (typeof this._sparkRenderer.dispose === 'function') this._sparkRenderer.dispose();
      this._sparkRenderer = null;
    }
    if (this._backdropTexture) {
      this._backdropTexture.dispose();
      this._backdropTexture = null;
    }
    this.renderer.dispose();
    this.camera.dispose();
  }
}
