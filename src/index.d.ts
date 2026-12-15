// Photonic public API types. Hand-written to match src/index.js at runtime.
// Three.js objects that cross the API are typed structurally (Vector3Like and
// friends) or as unknown, because the three package ships no bundled types.

export interface Vector2Like { x: number; y: number; }
export interface Vector3Like { x: number; y: number; z: number; }
export interface QuaternionLike { x: number; y: number; z: number; w: number; }
export interface PoseLike { position: unknown; quaternion: unknown; }
export type ColorValue = number | string;

export interface SceneObjectHandle {
  readonly id: number;
  getMesh(): unknown;
  setPosition(x: number, y: number, z: number): SceneObjectHandle;
  getPosition(): Vector3Like;
  setRotation(x: number, y: number, z: number): SceneObjectHandle;
  getRotation(): Vector3Like;
  setScale(x: number, y: number, z: number): SceneObjectHandle;
  getScale(): Vector3Like;
  setColor(color: ColorValue): SceneObjectHandle;
  setCastShadow(enabled: boolean): SceneObjectHandle;
  setReceiveShadow(enabled: boolean): SceneObjectHandle;
  setVisible(visible: boolean): SceneObjectHandle;
  isVisible(): boolean;
  attach(child: SceneObjectHandle): SceneObjectHandle;
  detach(): SceneObjectHandle;
  getParent(): SceneObjectHandle | null;
  getChildren(): SceneObjectHandle[];
  onClick(handler: ((handle: SceneObjectHandle, event?: unknown) => void) | null): SceneObjectHandle;
  clearClickHandler(): SceneObjectHandle;
  remove(): void;
}

export interface LightHandle {
  setPosition(x: number, y: number, z: number): LightHandle;
  getPosition(): Vector3Like;
  setColor(color: ColorValue): LightHandle;
  setIntensity(intensity: number): LightHandle;
  setCastShadow(enabled: boolean): LightHandle;
  getCastShadow(): boolean;
  remove(): void;
}

export interface SplatHandle {
  setPosition(x: number, y: number, z: number): SplatHandle;
  setRotation(x: number, y: number, z: number): SplatHandle;
  setScale(x: number, y?: number, z?: number): SplatHandle;
  getPosition(): Vector3Like;
  getRotation(): Vector3Like;
  getScale(): Vector3Like;
  getSplatCount(): number;
  getDrawnSplatCount(): number;
  getSplat(index: number): unknown;
  getBoundingBox(centersOnly?: boolean): unknown;
  setVisible(visible: boolean): SplatHandle;
  dispose(): void;
}

export interface CreateShapeOptions {
  color?: ColorValue;
  position?: Partial<Vector3Like>;
  rotation?: Partial<Vector3Like>;
  material?: unknown;
  castShadow?: boolean;
  receiveShadow?: boolean;
  [key: string]: unknown;
}

export interface MaterialOptions {
  type?: 'standard' | 'physical' | 'basic' | 'phong' | 'shader';
  physical?: boolean;
  color?: ColorValue;
  emissive?: ColorValue;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  clearcoatMap?: unknown;
  clearcoatRoughnessMap?: unknown;
  clearcoatNormalMap?: unknown;
  envMapIntensity?: number;
  opacity?: number;
  transparent?: boolean;
  side?: 'front' | 'back' | 'double';
  wireframe?: boolean;
  map?: unknown;
  normalMap?: unknown;
  emissiveMap?: unknown;
  uniforms?: Record<string, unknown>;
  vertexShader?: string;
  fragmentShader?: string;
  [key: string]: unknown;
}

export interface ExternalGeometryOptions {
  positions?: ArrayLike<number>;
  normals?: ArrayLike<number> | null;
  indices?: ArrayLike<number> | null;
  colors?: ArrayLike<number> | null;
  uvs?: ArrayLike<number> | null;
  geometry?: unknown;
  material?: unknown;
  physical?: boolean;
  materialType?: 'standard' | 'physical';
  clearcoat?: number;
  clearcoatRoughness?: number;
  envMapIntensity?: number;
  color?: ColorValue;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  transparent?: boolean;
  doubleSided?: boolean;
  position?: Partial<Vector3Like>;
  rotation?: Partial<Vector3Like>;
  scale?: number | Partial<Vector3Like>;
  castShadow?: boolean;
  receiveShadow?: boolean;
  name?: string;
  disposeOnRemove?: boolean;
  onClick?: ((handle: SceneObjectHandle, event?: unknown) => void) | null;
  [key: string]: unknown;
}

export interface AddMeshOptions {
  mesh?: unknown;
  object?: unknown;
  group?: unknown;
  geometry?: unknown;
  material?: unknown;
  physical?: boolean;
  materialType?: 'standard' | 'physical';
  clearcoat?: number;
  clearcoatRoughness?: number;
  envMapIntensity?: number;
  position?: Partial<Vector3Like>;
  rotation?: Partial<Vector3Like>;
  scale?: number | Partial<Vector3Like>;
  castShadow?: boolean;
  receiveShadow?: boolean;
  name?: string;
  disposeOnRemove?: boolean;
  onClick?: ((handle: SceneObjectHandle, event?: unknown) => void) | null;
  [key: string]: unknown;
}

export type ModelFormat = 'gltf' | 'glb' | 'stl' | 'obj';

export interface LoadModelOptions {
  url?: string;
  data?: ArrayBuffer | string | Blob;
  buffer?: ArrayBuffer | string | Blob;
  format?: ModelFormat | 'auto';
  resourcePath?: string;
  dracoDecoderPath?: string;
  mtlUrl?: string;
  materialsUrl?: string;
  mtlData?: string | ArrayBuffer | Blob;
  loadMaterials?: boolean;
  color?: ColorValue;
  roughness?: number;
  metalness?: number;
  material?: unknown;
  physical?: boolean;
  materialType?: 'standard' | 'physical';
  clearcoat?: number;
  clearcoatRoughness?: number;
  envMapIntensity?: number;
  position?: Partial<Vector3Like>;
  rotation?: Partial<Vector3Like>;
  scale?: number | Partial<Vector3Like>;
  castShadow?: boolean;
  receiveShadow?: boolean;
  name?: string;
  disposeOnRemove?: boolean;
  onClick?: ((handle: SceneObjectHandle, event?: unknown) => void) | null;
  onProgress?: (event: unknown) => void;
  onLoad?: (handle: ModelObjectHandle, info: LoadedModelInfo) => void;
  onError?: (error: unknown) => void;
  [key: string]: unknown;
}

export interface LoadedModelInfo {
  format: ModelFormat;
  url: string | null;
  animations: unknown[];
  cameras: unknown[];
  asset: Record<string, unknown> | null;
  meshCount: number;
  materialLibraries?: string[];
  hasColors?: boolean;
}

export interface ModelObjectHandle extends SceneObjectHandle {
  getModelInfo(): LoadedModelInfo;
  readonly modelInfo: LoadedModelInfo;
}

export interface GLTFLoadResult {
  scene: unknown;
  animations: unknown[];
  cameras: unknown[];
  asset: Record<string, unknown> | null;
}

export interface STLLoadResult {
  scene: unknown;
  geometry: unknown;
  format: 'stl';
  url: string | null;
  meshCount: number;
  hasColors: boolean;
  animations: unknown[];
  cameras: unknown[];
  asset: Record<string, unknown> | null;
}

export interface OBJLoadResult {
  scene: unknown;
  format: 'obj';
  url: string | null;
  meshCount: number;
  materialLibraries: string[];
  animations: unknown[];
  cameras: unknown[];
  asset: Record<string, unknown> | null;
}

export interface LoadSplatOptions {
  url: string;
  format?: 'spz' | 'ply' | 'splat' | 'ksplat' | 'auto';
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  /** Build Spark's LOD tree at load (default true; 'quality' for the slower tree). Without it every splat is drawn every frame. */
  lod?: boolean | 'quality';
  /** Drawn-splat budget for Spark's LOD (its lodSplatCount). Unset leaves Spark's platform default, which does not bite on assets near that size; phone-first hosts should set one explicitly. */
  maxDrawnSplats?: number;
  lodScale?: number;
  lodRenderScale?: number;
  minSortIntervalMs?: number;
  onLoad?: () => void;
  onError?: (error: unknown) => void;
}

export interface FrameState {
  deltaTime: number;
  elapsedTime: number;
  frame: number;
  xrFrame: unknown;
  isXRPresenting: boolean;
}

export interface XRState {
  supported: boolean | null;
  available: boolean;
  entering: boolean;
  active: boolean;
  presenting: boolean;
  error: unknown;
}

export type ToneMappingMode = 'none' | 'linear' | 'reinhard' | 'cineon' | 'aces' | 'agx' | 'neutral' | number;

export interface PostProcessingOptions {
  /** Peak-to-peak full-frame monochrome grain in display RGB. Defaults to 0. */
  grainStrength?: number;
  blendIntensity?: number;
  radius?: number;
  distanceExponent?: number;
  distanceFallOff?: number;
  thickness?: number;
  scale?: number;
  samples?: number;
  denoiseRadius?: number;
  denoiseSamples?: number;
  denoiseRings?: number;
  denoiseRadiusExponent?: number;
}

export interface PostProcessingInfo {
  enabled: boolean;
  active: boolean;
  ao: 'gtao';
  blendCeiling: number;
  aoOptions: PostProcessingOptions;
  toneMapping: ToneMappingMode;
  exposure: number;
  pixelRatio: number;
  pixelRatioCap: number;
}

export interface BakedAOOptions {
  radius?: number;
  samples?: number;
  intensity?: number;
  minVisibility?: number;
  tessellation?: number;
  groundTexture?: boolean;
  groundResolution?: number;
  groundSamples?: number;
  exclude?: SceneObjectHandle[];
}

export interface BakedAOInfo {
  baked: boolean;
  vertices?: number;
  raysCast?: number;
  triangles?: number;
  meshes?: number;
  occluders?: number;
  durationMs?: number;
  meanVisibility?: number;
  minVisibilityObserved?: number;
  options?: Required<Omit<BakedAOOptions, 'exclude'>>;
  ground?: { size: number; resolution: number; texelsShaded: number } | null;
}

export interface EnvironmentOptions {
  intensity?: number;
  background?: boolean;
  sigma?: number;
}

export interface EnvironmentInfo {
  enabled: boolean;
  source: 'studio' | 'custom' | null;
  intensity: number;
}

export interface StudioLookInfo {
  enabled: boolean;
  backdrop?: 'gradient' | 'color';
  keyLight?: { color: number; intensity: number; castShadow: boolean; shadowRadius: number } | null;
  hemisphereIntensity?: number | null;
  fillIntensity?: number | null;
  environment?: EnvironmentInfo;
  exposure?: number;
  toneMapping?: ToneMappingMode;
  postProcessingEnabled?: boolean;
  materialDefaults?: { roughness: number; metalness: number };
  boxBevel?: 'auto';
}

export interface PhotonicSceneOptions {
  exposure?: number;
  toneMapping?: ToneMappingMode;
  pixelRatioCap?: number;
  /** WebGL antialias (default true). Splat-first scenes should pass false: MSAA does not improve Gaussian splatting and costs frame rate on tile-based mobile GPUs. */
  antialias?: boolean;
  postProcessing?: boolean | PostProcessingOptions;
  environment?: boolean | EnvironmentOptions;
  /** The studio look (F15): the engine's default scene configuration — warm gradient backdrop, soft key/fill rig, studio environment fill, contact-darkening chain, matte default materials, beveled boxes. On by default; pass false to restore the pre-F15 defaults. Explicit exposure, postProcessing, and environment options override the look's own values. */
  studioLook?: boolean;
  /** Grid/floor options passed to PhotonicGrid (floorColor, floorOpacity, showFloor, gridColor, gridOpacity), e.g. a dark floor for a dark stage. The scene's studioLook choice wins over a grid-level one. */
  grid?: PhotonicGridOptions;
}

export declare class PhotonicScene {
  constructor(containerElement: HTMLElement, options?: PhotonicSceneOptions);
  readonly container: HTMLElement;
  readonly THREE: unknown;
  scene: unknown;
  renderer: PhotonicRenderer;
  camera: PhotonicCamera;
  grid: PhotonicGrid;
  input: PhotonicInput;
  xrManager: PhotonicXRManager;
  controls: PhotonicControlSystem;
  objects: Map<number, unknown>;
  lights: Map<number, unknown>;
  enableFPSControls(options?: { moveSpeed?: number; onLockChange?: ((locked: boolean) => void) | null; movementTuning?: unknown }): void;
  disableFPSControls(): void;
  isFPSControlsEnabled(): boolean;
  getInputState(): Record<string, unknown>;
  refreshXRSupport(): Promise<boolean>;
  getXRState(): XRState;
  onXRStateChange(callback: (state: XRState) => void): void;
  enterXR(): Promise<unknown>;
  exitXR(): Promise<void>;
  isXRPresenting(): boolean;
  setFrameCallback(callback: ((deltaTime: number, frameState: FrameState) => void) | null): void;
  clearFrameCallback(): void;
  setRenderingEnabled(enabled: boolean): void;
  setDefaultView(view: { position: Vector3Like | [number, number, number]; target?: Vector3Like | [number, number, number] | null }): void;
  getDefaultViewerPose(): PoseLike;
  onDescriptionChange(callback: (description: string) => void): void;
  setDescription(description: string): void;
  getDescription(): string;
  setBackgroundColor(color: ColorValue): void;
  setAmbientLight(options?: { intensity?: number; color?: ColorValue }): void;
  setToneMapping(mode: ToneMappingMode): this;
  getToneMapping(): ToneMappingMode;
  setExposure(exposure: number): this;
  getExposure(): number;
  setPixelRatioCap(cap: number): this;
  getPixelRatioCap(): number;
  enablePostProcessing(options?: PostProcessingOptions): this;
  disablePostProcessing(): this;
  isPostProcessingEnabled(): boolean;
  setPostProcessingOptions(options?: PostProcessingOptions): this;
  getPostProcessingInfo(): PostProcessingInfo;
  bakeAmbientOcclusion(options?: BakedAOOptions): BakedAOInfo;
  clearBakedAmbientOcclusion(): this;
  getBakedAOInfo(): BakedAOInfo;
  setStudioEnvironment(options?: EnvironmentOptions): this;
  setEnvironment(texture: unknown, options?: EnvironmentOptions): this;
  setEnvironmentIntensity(intensity: number): this;
  getEnvironmentIntensity(): number;
  clearEnvironment(): this;
  getEnvironmentInfo(): EnvironmentInfo;
  createPointLight(options?: Record<string, unknown>): LightHandle;
  createSpotLight(options?: Record<string, unknown>): LightHandle;
  createMaterial(options?: MaterialOptions): unknown;
  loadTexture(url: string, options?: Record<string, unknown>): Promise<unknown>;
  createPlane(options?: CreateShapeOptions): SceneObjectHandle;
  createWall(options?: CreateShapeOptions & { rotationY?: number }): SceneObjectHandle;
  createCylinder(options?: CreateShapeOptions & { radiusTop?: number; radiusBottom?: number; height?: number; radialSegments?: number }): SceneObjectHandle;
  createSphere(options?: CreateShapeOptions & { radius?: number; widthSegments?: number; heightSegments?: number }): SceneObjectHandle;
  createBox(options?: CreateShapeOptions & { width?: number; height?: number; depth?: number; bevel?: boolean | number }): SceneObjectHandle;
  getStudioLookInfo(): StudioLookInfo;
  addGeometry(options: ExternalGeometryOptions): SceneObjectHandle;
  addMesh(mesh: unknown, options?: AddMeshOptions): SceneObjectHandle;
  addMesh(options: AddMeshOptions & { mesh: unknown }): SceneObjectHandle;
  loadModel(url: string, options?: LoadModelOptions): Promise<ModelObjectHandle>;
  loadModel(options: LoadModelOptions & { url: string }): Promise<ModelObjectHandle>;
  loadModel(options: LoadModelOptions & { data: ArrayBuffer | string | Blob }): Promise<ModelObjectHandle>;
  loadModel(data: ArrayBuffer | Blob, options?: LoadModelOptions): Promise<ModelObjectHandle>;
  createArrow(options?: { origin?: Partial<Vector3Like>; direction?: Partial<Vector3Like>; length?: number; color?: ColorValue; headLength?: number; headWidth?: number }): SceneObjectHandle;
  setGridVisible(visible: boolean): void;
  setFloorVisible(visible: boolean): void;
  removeObject(handle: SceneObjectHandle): void;
  clearObjects(): void;
  animate(currentTime?: number, xrFrame?: unknown): void;
  getCameraPosition(): Vector3Like;
  getCameraTarget(): Vector3Like | null;
  getPlayerPosition(): Vector3Like | null;
  setCameraPosition(x: number, y: number, z: number): void;
  setCameraTarget(x: number, y: number, z: number): void;
  handleResize(): void;
  loadSplat(options: LoadSplatOptions): Promise<SplatHandle>;
  dispose(): void;
}

export interface SceneModule {
  Load(scene: PhotonicScene): unknown;
  Update?: (scene: PhotonicScene, state: unknown, deltaTime: number, frameState: FrameState & { elapsedTime: number; frame: number }) => void;
  Unload?: (scene: PhotonicScene, state: unknown) => unknown;
  Metadata?: { title?: string; description?: string };
}

export interface PhotonicSceneLoaderOptions {
  moduleBaseUrl?: string;
  moduleUrls?: Record<string, string>;
}

export declare class PhotonicSceneLoader {
  constructor(scene: PhotonicScene, options?: PhotonicSceneLoaderOptions);
  scene: PhotonicScene;
  moduleBaseUrl: string;
  moduleUrls: Record<string, string> | null;
  onDescriptionChange(callback: (description: string, title: string) => void): void;
  loadModule(moduleName: string): Promise<void>;
  unloadModule(): Promise<void>;
  startUpdateLoop(): void;
  stopUpdateLoop(): void;
  getModuleUrl(moduleName: string): string;
  getLastRequestedModuleUrl(): string | null;
  getCurrentModuleName(): string | null;
  getModuleMetadata(): { title?: string; description?: string } | null;
  hasModule(): boolean;
}

export declare class PhotonicCamera {
  constructor(containerElement: HTMLElement, renderer: unknown);
  camera: unknown;
  controls: unknown;
  target: Vector3Like;
  getRig(): unknown;
  update(): void;
  setOrbitEnabled(enabled: boolean): void;
  handleResize(): void;
  setPosition(x: number, y: number, z: number): void;
  lookAt(x: number, y: number, z: number): void;
  getWorldPosition(target?: unknown): unknown;
  getWorldQuaternion(target?: unknown): unknown;
  captureWorldPose(): PoseLike;
  applyRigPose(position: unknown, quaternion: unknown): void;
  bakeWorldPoseToLocal(pose: PoseLike): PoseLike;
  frameTarget(target: unknown, scale?: number): void;
  reset(): void;
  dispose(): void;
}

export interface PhotonicRendererOptions {
  exposure?: number;
  toneMapping?: ToneMappingMode;
  pixelRatioCap?: number;
  antialias?: boolean;
  aoOptions?: PostProcessingOptions;
}

export declare class PhotonicRenderer {
  constructor(containerElement: HTMLElement, options?: PhotonicRendererOptions);
  renderer: unknown;
  pixelRatioCap: number;
  setToneMapping(mode: ToneMappingMode): this;
  getToneMapping(): ToneMappingMode;
  setExposure(exposure: number): this;
  getExposure(): number;
  setPixelRatioCap(cap: number): this;
  getPixelRatioCap(): number;
  getPixelRatio(): number;
  enablePostProcessing(scene?: unknown, camera?: unknown, options?: PostProcessingOptions): this;
  disablePostProcessing(): this;
  isPostProcessingEnabled(): boolean;
  setPostProcessingOptions(options?: PostProcessingOptions): this;
  getPostProcessingInfo(): PostProcessingInfo;
  render(scene: unknown, camera: unknown): void;
  setAnimationLoop(callback: ((time: number, xrFrame?: unknown) => void) | null): void;
  handleResize(): void;
  setXRReferenceSpaceType(referenceSpaceType: string): void;
  setXRSession(session: unknown): Promise<void>;
  getXRReferenceSpace(): unknown;
  isXRPresenting(): boolean;
  dispose(): void;
}

export interface PhotonicGridOptions {
  /** False restores the pre-F15 floor and grid-line values. */
  studioLook?: boolean;
  /** Floor plane colour; unset keeps the studio cream (or legacy gray). */
  floorColor?: ColorValue;
  /** Floor plane opacity; below 1 makes the floor transparent. */
  floorOpacity?: number;
  /** False starts with the floor plane hidden, grid lines only. */
  showFloor?: boolean;
  /** Grid line colour; unset keeps the studio/legacy value. */
  gridColor?: ColorValue;
  /** Grid line opacity; unset keeps the studio/legacy value. */
  gridOpacity?: number;
  /** Colour of the x=0 / z=0 axis lines; unset follows gridColor. */
  axisColor?: ColorValue;
  /** Metres from the fade centre where the radial fade begins (default 9). */
  fadeStart?: number;
  /** Metres from the fade centre where the grid reaches zero alpha (default 20). */
  fadeEnd?: number;
  /** Fixed [x, z] fade centre; unset follows the camera. */
  fadeCenter?: [number, number];
  /** Minor line spacing in metres (default 0.2). */
  minorSpacing?: number;
  /** Major line spacing in metres (default 1). */
  majorSpacing?: number;
  /** Super line spacing in metres (default 10). */
  superSpacing?: number;
}

export declare class PhotonicGrid {
  constructor(options?: PhotonicGridOptions);
  floorPlane: unknown;
  gridHelper: unknown;
  createFloorPlane(): unknown;
  createInfiniteGrid(): unknown;
  setScale(scale: number): void;
  updateCameraPosition(cameraPosition: Vector3Like | unknown): void;
  setFadeRange(fadeStart: number, fadeEnd: number): void;
  setFadeCenter(x: number | null, z?: number): void;
  setDivisions(divisions: number): void;
  setColor(color: ColorValue): void;
  setAxisColor(color: ColorValue): void;
  setOpacity(opacity: number): void;
  setFineLODThreshold(threshold: number): void;
  setCenterLODThreshold(threshold: number): void;
  setVisible(visible: boolean): void;
  setFloorVisible(visible: boolean): void;
  setFloorColor(color: ColorValue): void;
  setFloorOpacity(opacity: number): void;
  dispose(): void;
}

export declare class PhotonicInput {
  constructor(camera: unknown, domElement: HTMLElement);
  enabled: boolean;
  onLockChange: ((locked: boolean) => void) | null;
  enable(): void;
  disable(): void;
  lock(): void;
  unlock(): void;
  setMoveSpeed(speed: number): void;
  setMovementTuning(tuning?: unknown): void;
  setLookSpeed(speed: number): void;
  update(deltaTime: number): void;
  getVelocity(): Vector3Like;
  getInputState(): Record<string, unknown>;
  dispose(): void;
}

export declare class PhotonicXRManager {
  constructor(options: { renderer: PhotonicRenderer; camera: PhotonicCamera; getSpawnPose: () => PoseLike });
  supported: boolean | null;
  session: unknown;
  error: unknown;
  onStateChange(callback: (state: XRState) => void): void;
  getState(): XRState;
  checkSupport(): Promise<boolean>;
  isPresenting(): boolean;
  enter(): Promise<unknown>;
  exit(): Promise<void>;
  beginFrame(xrFrame: unknown): void;
  getViewerWorldPose(): PoseLike | null;
  realignViewerPose(pose: PoseLike, viewerPose?: PoseLike | null): void;
  dispose(): Promise<void>;
}

export declare class PhotonicControlSystem {
  constructor(options: { camera: PhotonicCamera; input: PhotonicInput; xrManager: PhotonicXRManager });
  mode: string;
  enableFPSControls(options?: { moveSpeed?: number; onLockChange?: ((locked: boolean) => void) | null; movementTuning?: unknown }): void;
  disableFPSControls(): void;
  isFPSControlsEnabled(): boolean;
  getInputState(): Record<string, unknown>;
  onXRStateChange(callback: (state: XRState & { mode: string }) => void): void;
  getXRState(): XRState & { mode: string };
  refreshXRSupport(): Promise<boolean>;
  enterXR(): Promise<unknown>;
  exitXR(): Promise<void>;
  beginFrame(xrFrame: unknown): void;
  update(deltaTime: number): void;
  dispose(): Promise<void>;
}

// Overlay (F1)

export declare const COCO17_JOINT_NAMES: string[];
export declare const POSE_CONNECTIONS: Array<[string, string]>;

export interface OverlayStyle {
  boneColor: number;
  boneOpacity: number;
  boneRadius: number;
  outlineColor: number;
  outlineOpacity: number;
  outlineScale: number;
  jointColor: number;
  jointRadius: number;
  glowColor: number;
  glowOpacity: number;
  glowScale: number;
  confidenceThreshold: number;
  deviationWarnAt: number;
  deviationAlertAt: number;
  deviationWarnColor: number;
  deviationAlertColor: number;
  arrowColor: number;
  showArrows: boolean;
  minArrowLength: number;
  showHollowJoints: boolean;
  hollowJointColor: number;
  hollowJointOpacity: number;
  hollowJointScale: number;
  showDepthRings: boolean;
  depthRingOpacity: number;
  depthRingBaseScale: number;
  depthRingGain: number;
  depthRingMinFraction: number;
}

export declare const DEFAULT_OVERLAY_STYLE: OverlayStyle;

export type JointInput =
  | [number, number, number?, number?]
  | { x: number; y: number; z?: number; confidence?: number; score?: number; visibility?: number; seen?: boolean; visible?: boolean; deviation?: number; offset?: Vector3Like | [number, number, number]; position?: Vector3Like; point?: Vector3Like; name?: string };

export type PoseInput =
  | Record<string, JointInput>
  | JointInput[]
  | { joints: Record<string, JointInput> | JointInput[]; keypoints?: never }
  | { keypoints: JointInput[]; joints?: never }
  | null
  | undefined;

export interface NormalizedJoint {
  name: string;
  x: number;
  y: number;
  z: number;
  confidence?: number;
  deviation?: number;
  offset: Vector3Like | null;
}

export declare function normalizePose(pose: PoseInput): Map<string, NormalizedJoint>;
export declare function deviationColorHex(magnitude: number | null | undefined, style?: Partial<OverlayStyle>): number;

export interface PhotonicOverlayOptions {
  style?: Partial<OverlayStyle>;
  connections?: Array<[string, string]>;
  smoothing?: number;
  aspect?: number;
  video?: HTMLVideoElement;
  showArrows?: boolean;
  showHollowJoints?: boolean;
  showDepthRings?: boolean;
  colorByDeviation?: boolean;
}

export interface SetPoseOptions {
  targetPose?: PoseInput;
  showArrows?: boolean;
  showHollowJoints?: boolean;
  showDepthRings?: boolean;
  colorByDeviation?: boolean;
}

export interface DepthRingInfo {
  radius: number;
  depth: number;
  direction: 'toward' | 'away';
  fraction: number;
}

export declare class PhotonicOverlay {
  constructor(container: HTMLElement, options?: PhotonicOverlayOptions);
  container: HTMLElement;
  style: OverlayStyle;
  connections: Array<[string, string]>;
  smoothing: number;
  video: HTMLVideoElement | null;
  scene: unknown;
  camera: unknown;
  renderer: unknown;
  attachToVideo(video: HTMLVideoElement | null): this;
  setStyle(partial?: Partial<OverlayStyle>): this;
  getStyle(): OverlayStyle;
  setShowArrows(show: boolean): this;
  setShowHollowJoints(show: boolean): this;
  setShowDepthRings(show: boolean): this;
  setColorByDeviation(on: boolean): this;
  setTargetPose(pose: PoseInput): this;
  setPose(pose: PoseInput, options?: SetPoseOptions): this;
  clear(): this;
  getJointWorldPosition(name: string): Vector3Like | null;
  getJointState(name: string): 'seen' | 'hollow' | null;
  getDepthRing(name: string): DepthRingInfo | null;
  getDeviation(name: string): number | null;
  getArrow(name: string): { direction: Vector3Like; length: number } | null;
  getCounts(): { joints: number; bones: number; arrows: number; hollowJoints: number; depthRings: number };
  resize(): this;
  render(): this;
  start(): this;
  stop(): this;
  dispose(): void;
}

export declare function createPoseOverlay(container: HTMLElement, options?: PhotonicOverlayOptions): PhotonicOverlay;

// 3D skeleton (F3, with the F4 hollow marker in 3D)

export interface SkeletonStyle {
  boneColor: number;
  boneOpacity: number;
  boneRadius: number;
  /** 0 (default) = uniform bone cylinders. Above 0 each bone narrows toward its distal end (the connection's second joint) to boneRadius * (1 - boneTaper); clamped to 0..0.95. The outline shell follows the taper. */
  boneTaper: number;
  outlineColor: number;
  outlineOpacity: number;
  outlineScale: number;
  jointColor: number;
  jointRadius: number;
  glowColor: number;
  glowOpacity: number;
  glowScale: number;
  confidenceThreshold: number;
  notSeenBoneColor: number;
  notSeenBoneOpacity: number;
  notSeenDashSize: number;
  notSeenGapSize: number;
  hollowJointColor: number;
  hollowJointOpacity: number;
  hollowJointScale: number;
  showHollowJoints: boolean;
  showNotSeenBones: boolean;
}

export declare const DEFAULT_SKELETON_STYLE: SkeletonStyle;

export type SkeletonJointInput =
  | [number, number, number?, number?]
  | { x: number; y: number; z?: number; confidence?: number; score?: number; visibility?: number; seen?: boolean; visible?: boolean; position?: Vector3Like; point?: Vector3Like; name?: string };

export type SkeletonPoseInput =
  | Record<string, SkeletonJointInput>
  | SkeletonJointInput[]
  | Map<string, SkeletonJointInput>
  | { joints: Record<string, SkeletonJointInput> | SkeletonJointInput[]; keypoints?: never }
  | { keypoints: SkeletonJointInput[]; joints?: never }
  | null
  | undefined;

export interface SkeletonNormalizedJoint {
  name: string;
  x: number;
  y: number;
  z: number;
  confidence?: number;
}

export declare function normalizeSkeletonPose(pose: SkeletonPoseInput, jointNames?: string[]): Map<string, SkeletonNormalizedJoint>;

export interface PhotonicSkeletonOptions {
  style?: Partial<SkeletonStyle>;
  connections?: Array<[string, string]>;
  jointNames?: string[];
  showHollowJoints?: boolean;
  showNotSeenBones?: boolean;
  /** Per-bone radius scale, relative to style.boneRadius. Called with the connection in authored (proximal, distal) order; return a finite non-negative scale, or anything else to decline (scale 1). Lives in options, not style, so style stays serializable. */
  boneRadiusFor?: (a: string, b: string) => number | null | undefined;
  /** Per-joint radius scale, relative to style.jointRadius; scales core, glow, and hollow marker together. Return a finite non-negative scale, or anything else to decline (scale 1). */
  jointRadiusFor?: (name: string) => number | null | undefined;
}

export interface SetSkeletonPoseOptions {
  showHollowJoints?: boolean;
  showNotSeenBones?: boolean;
}

export declare class PhotonicSkeleton {
  constructor(parent: PhotonicScene | unknown, options?: PhotonicSkeletonOptions);
  style: SkeletonStyle;
  connections: Array<[string, string]>;
  jointNames: string[];
  group: unknown;
  setStyle(partial?: Partial<SkeletonStyle>): this;
  getStyle(): SkeletonStyle;
  setShowHollowJoints(show: boolean): this;
  setShowNotSeenBones(show: boolean): this;
  setPose(pose: SkeletonPoseInput, options?: SetSkeletonPoseOptions): this;
  clear(): this;
  getJointState(name: string): 'seen' | 'hollow' | null;
  getBoneState(a: string, b: string): 'seen' | 'dashed' | null;
  getCounts(): { joints: number; hollowJoints: number; bones: number; dashedBones: number };
  dispose(): void;
}

export declare function createSkeleton(parent: PhotonicScene | unknown, options?: PhotonicSkeletonOptions): PhotonicSkeleton;

// Virtual camera (F2)

export declare const VIRTUAL_CAMERA_KIND: 'browser-captured-stream';

export interface VirtualCameraOptions {
  scene?: PhotonicScene;
  canvas?: HTMLCanvasElement;
  renderer?: PhotonicRenderer | PhotonicScene | { renderer?: unknown };
  overlay?: PhotonicOverlay;
  video?: HTMLVideoElement;
  layers?: Array<HTMLCanvasElement | HTMLVideoElement>;
  frameRate?: number;
  fps?: number;
  label?: string;
  width?: number;
  height?: number;
  background?: string | null;
}

export interface VirtualCameraInfo {
  kind: typeof VIRTUAL_CAMERA_KIND;
  isBrowserStream: true;
  isOSVirtualCameraDevice: false;
  label: string;
  frameRate: number;
  width: number;
  height: number;
  composited: boolean;
  limits: string;
}

export declare class PhotonicVirtualCamera {
  constructor(options?: VirtualCameraOptions);
  frameRate: number;
  label: string;
  static fromScene(scene: PhotonicScene, options?: VirtualCameraOptions): PhotonicVirtualCamera;
  static fromCanvas(canvas: HTMLCanvasElement, options?: VirtualCameraOptions): PhotonicVirtualCamera;
  static fromOverlay(overlay: PhotonicOverlay, options?: VirtualCameraOptions): PhotonicVirtualCamera;
  static fromLayers(layers: Array<HTMLCanvasElement | HTMLVideoElement>, options?: VirtualCameraOptions): PhotonicVirtualCamera;
  getInfo(): VirtualCameraInfo;
  getCanvas(): HTMLCanvasElement;
  getStream(): MediaStream;
  captureStream(): MediaStream;
  startRecording(options?: { mimeType?: string; timeslice?: number }): this;
  stopRecording(): Promise<Blob>;
  isRecording(): boolean;
  stop(): this;
  dispose(): void;
}

export declare function createVirtualCamera(options?: VirtualCameraOptions): PhotonicVirtualCamera;
export declare function captureSceneStream(scene: PhotonicScene, options?: VirtualCameraOptions): MediaStream;
export declare function captureOverlayStream(overlay: PhotonicOverlay, options?: VirtualCameraOptions): MediaStream;

// Studio environment (F12)

export declare function createStudioEnvironment(renderer: unknown, options?: { sigma?: number }): { texture: unknown; dispose(): void };

// Model loading (F13, STL/OBJ added by F14)

export declare function loadGLTFModel(source: string | LoadModelOptions | ArrayBuffer | Blob, options?: LoadModelOptions): Promise<GLTFLoadResult>;
export declare function loadSTLModel(source: string | LoadModelOptions | ArrayBuffer | Blob, options?: LoadModelOptions): Promise<STLLoadResult>;
export declare function loadOBJModel(source: string | LoadModelOptions | ArrayBuffer | Blob, options?: LoadModelOptions): Promise<OBJLoadResult>;

// Shared splat viewer (factored from the private Splat Viewer Space, 2026-12-03)

export interface SplatBox {
  min: Vector3Like;
  max: Vector3Like;
}

export interface SplatStartView {
  position: Vector3Like;
  target: Vector3Like;
  distance: number;
}

export interface SplatViewerTelemetryEvent {
  type: string;
  data: Record<string, unknown>;
}

export interface SplatViewerOptions {
  url?: string;
  bytes?: Uint8Array;
  fileName?: string;
  rotation?: [number, number, number];
  position?: [number, number, number];
  scale?: number | [number, number, number];
  lod?: boolean | 'quality';
  maxDrawnSplats?: number;
  pixelRatioCap?: number;
  antialias?: boolean;
  exposure?: number;
  backgroundColor?: number | string;
  fallbackStartView?: { position: Vector3Like; target: Vector3Like } | null;
  fitMargin?: number;
  startDirection?: [number, number, number];
  telemetrySampleDelaysMs?: number[];
  onTelemetry?: (event: SplatViewerTelemetryEvent) => void;
  onReady?: () => void;
  onError?: (error: Error) => void;
  sceneFactory?: (container: unknown, opts: { antialias: boolean }) => unknown;
}

export declare const SPLAT_VIEWER_DEFAULTS: {
  lod: boolean;
  maxDrawnSplats: number;
  pixelRatioCap: number;
  antialias: boolean;
  fitMargin: number;
  telemetrySampleDelaysMs: number[];
};

export declare class PhotonicSplatViewer {
  constructor(container: unknown, options?: SplatViewerOptions);
  readonly options: Required<Pick<SplatViewerOptions, 'lod' | 'maxDrawnSplats' | 'pixelRatioCap' | 'fitMargin'>> & SplatViewerOptions;
  scene: PhotonicScene | null;
  handle: unknown;
  startView: { position: Vector3Like; target: Vector3Like } | null;
  resetView(): void;
  dispose(): void;
}

export declare function isFiniteSplatBox(box: SplatBox | null | undefined): boolean;
export declare function transformSplatBox(box: SplatBox, opts?: { rotation?: [number, number, number]; position?: [number, number, number]; scale?: number | [number, number, number] }): SplatBox | null;
export declare function computeSplatStartView(worldBox: SplatBox, opts?: { fovDeg?: number; aspect?: number; fitMargin?: number; direction?: [number, number, number] }): SplatStartView | null;

// Splat heuristics and XR pose math

export interface SplatSource {
  getSplatCount: () => number;
  getSplat: (index: number) => { center?: number[]; scales?: number[]; quaternion?: number[] } | null | undefined;
  transform?: Record<string, unknown>;
}

export interface SplatCameraEstimate {
  target: Vector3Like;
  camera: unknown;
  diagnostics: Record<string, unknown>;
}

export declare function estimateSplatCamera(source: SplatSource, overrideOptions?: Record<string, unknown>): SplatCameraEstimate | null;

export declare function solveOriginPoseForViewerPose(args: { viewerLocalPosition: unknown; viewerLocalQuaternion: unknown; desiredWorldPosition: unknown; desiredWorldQuaternion: unknown }): PoseLike;
export declare function composeViewerWorldPose(args: { originPosition: unknown; originQuaternion: unknown; viewerLocalPosition: unknown; viewerLocalQuaternion: unknown }): PoseLike;
export declare function createPose(position?: unknown, quaternion?: unknown): PoseLike;

export type ProceduralSurface = 'painted-wall' | 'door' | 'carpet' | 'hardwood' | 'tile' | 'smoked-furniture' | 'scratched-metal' | 'printed-plastic';
export interface ProceduralMaterialOptions {
  surface?: ProceduralSurface;
  seed?: number | string;
  size?: number;
  baseColor?: ColorValue;
  wear?: number;
  grime?: number;
  scratch?: number;
  stain?: number;
  roughness?: [number, number];
  metalness?: number;
  repeat?: [number, number];
}
export interface ProceduralMaps {
  size: number;
  color: Uint8Array;
  roughness: Uint8Array;
  floor: string | null;
  surface: ProceduralSurface;
}
export declare const PROCEDURAL_SURFACES: readonly ProceduralSurface[];
export declare function generateProceduralMaps(options?: ProceduralMaterialOptions): ProceduralMaps;
/** Configure a color or data surface texture for trilinear mipmapping and anisotropy. */
export declare function applySurfaceTextureFiltering(texture: object): void;
export declare function createProceduralMaterial(options?: ProceduralMaterialOptions): unknown;
