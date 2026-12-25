import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  DAY_CYCLE_SECONDS,
  DAY_DURATION_SECONDS,
  GRAPHICS_PRESETS,
  TERRAIN_SIZE,
  WORLD_RADIUS,
} from "../constants";
import {
  computeCameraPose,
  getFallingTreeFootprint,
} from "../engine/cameraMath";
import { createSeededRng, getGroundHeight } from "../engine/worldGen";
import type {
  CameraMode,
  GraphicsQuality,
  PlacementKind,
  SurvivalEvent,
  WorldState,
} from "../types";
import {
  type BerryBushVisual,
  type CampfireVisual,
  type MonsterRig,
  type PlayerRig,
  createBerryBushVisual,
  createBlueprintGhost,
  createCampfireVisual,
  createDropMesh,
  createFallingPineMesh,
  createFenceMesh,
  createMonsterRig,
  createPineFoliageGeometry,
  createPineTrunkGeometry,
  createPlayerRig,
  createRockClusterMesh,
} from "./assetFactory";
import type { LoadedAssetPack } from "./assetLoader";
import { MistyRidgeEffects, computeFireFlicker } from "./effects";
import {
  createBarkTexture,
  createForestGroundTexture,
  createSkylineBuildingTextures,
  createWoodLogTexture,
} from "./textures";

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Pure Three.js renderer & world scene for Misty Ridge (zero React state re-renders).
 * - Single shadow-casting DirectionalLight + HemisphereLight (no PointLight shadows)
 * - Dual-layer InstancedMesh Pine Forest with per-instance color variation & `.glb` swap seam
 * - Optional HDRI IBL environment + selective HDR UnrealBloomPass + OutputPass
 * - Delegated VFX (wood chips, embers, drifting mist motes, camera shake) via `effects.ts`
 * - Unified FPS / TPS camera driven by exact shared pose from `engine/cameraMath.ts`
 */
export class MistyRidgeScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fog: THREE.FogExp2;

  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass: OutputPass;

  private readonly effects: MistyRidgeEffects;
  private graphicsQuality: GraphicsQuality;
  private loadedAssets: LoadedAssetPack | null = null;
  private hasExternalHdri = false;

  private readonly mainDirLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly skyColor = new THREE.Color();
  private readonly skylineMat: THREE.MeshStandardMaterial;

  // Shared procedural geometries & materials for clean disposal
  private readonly proceduralTrunkGeo: THREE.BufferGeometry;
  private readonly proceduralFoliageGeo: THREE.BufferGeometry;
  private readonly proceduralTrunkMat: THREE.MeshStandardMaterial;
  private readonly proceduralFoliageMat: THREE.MeshStandardMaterial;
  private readonly rockMat: THREE.MeshStandardMaterial;
  private readonly bushLeafMat: THREE.MeshStandardMaterial;
  private readonly berryMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;

  private trunkInstancedMesh: THREE.InstancedMesh | null = null;
  private foliageInstancedMesh: THREE.InstancedMesh | null = null;
  private treeAliveCache: boolean[] = [];

  private readonly rockVisuals = new Map<string, THREE.Group>();
  private readonly bushVisuals = new Map<string, BerryBushVisual>();
  private readonly fallingTreeVisuals = new Map<string, THREE.Group>();
  private readonly dropVisuals = new Map<string, THREE.Group>();
  private readonly campfireVisuals = new Map<string, CampfireVisual>();
  private readonly fenceVisuals = new Map<string, THREE.Group>();
  private readonly monsterVisuals = new Map<string, MonsterRig>();

  private readonly playerRig: PlayerRig;
  private readonly blueprintCampfire: {
    root: THREE.Group;
    material: THREE.MeshBasicMaterial;
  };
  private readonly blueprintFence: {
    root: THREE.Group;
    material: THREE.MeshBasicMaterial;
  };
  private readonly disposableTextures: THREE.Texture[] = [];

  private elapsed = 0;
  private readonly handleResizeBound: () => void;

  // Scratch math objects to avoid per-frame allocations
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpTiltQuat = new THREE.Quaternion();
  private readonly tmpYawQuat = new THREE.Quaternion();
  private readonly tmpAxis = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpColor = new THREE.Color();
  private readonly duskSkyColor = new THREE.Color(0x9b7e68);
  private readonly nightSkyColor = new THREE.Color(0x1b2c45);
  private readonly sunLightColor = new THREE.Color(0xffcc8a);
  private readonly moonLightColor = new THREE.Color(0x8db9f2);
  private readonly hemiSkyDayColor = new THREE.Color(0xe6ba8c);
  private readonly hemiSkyNightColor = new THREE.Color(0x5274a8);
  private readonly hemiGndDayColor = new THREE.Color(0x364234);
  private readonly hemiGndNightColor = new THREE.Color(0x213042);

  constructor(
    container: HTMLElement,
    initialWorld: WorldState,
    initialQuality: GraphicsQuality = "medium",
    cameraShakeEnabled = true
  ) {
    this.container = container;
    this.graphicsQuality = initialQuality;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const preset = GRAPHICS_PRESETS[initialQuality];

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x9a7d66, 0.0135);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x9a7d66);

    this.camera = new THREE.PerspectiveCamera(68, width / height, 0.1, 260);
    this.scene.add(this.camera);

    // Post-processing: Linear HDR HalfFloat EffectComposer -> selective UnrealBloomPass -> OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      preset.bloomStrength,
      preset.bloomRadius,
      preset.bloomThreshold
    );
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // 1. Lights: strictly ONE shadow-casting DirectionalLight + HemisphereLight
    this.hemiLight = new THREE.HemisphereLight(0xe5b889, 0x2f3b31, 0.95);
    this.scene.add(this.hemiLight);

    this.mainDirLight = new THREE.DirectionalLight(0xffcf94, 2.2);
    this.mainDirLight.position.set(28, 34, -22);
    this.mainDirLight.castShadow = preset.shadowsEnabled;
    this.mainDirLight.shadow.mapSize.set(
      preset.shadowMapSize,
      preset.shadowMapSize
    );
    this.mainDirLight.shadow.camera.near = 2;
    this.mainDirLight.shadow.camera.far = 110;
    const shadowBound = 32;
    this.mainDirLight.shadow.camera.left = -shadowBound;
    this.mainDirLight.shadow.camera.right = shadowBound;
    this.mainDirLight.shadow.camera.top = shadowBound;
    this.mainDirLight.shadow.camera.bottom = -shadowBound;
    this.mainDirLight.shadow.bias = -0.0005;
    this.scene.add(this.mainDirLight);
    this.scene.add(this.mainDirLight.target);

    // 2. Shared Procedural Textures & Materials
    const groundTex = this.trackTex(createForestGroundTexture());
    const barkTex = this.trackTex(createBarkTexture());
    const woodTex = this.trackTex(createWoodLogTexture());
    const skylineTex = createSkylineBuildingTextures();
    this.trackTex(skylineTex.map);
    this.trackTex(skylineTex.emissiveMap);

    this.proceduralTrunkGeo = createPineTrunkGeometry();
    this.proceduralFoliageGeo = createPineFoliageGeometry();
    this.proceduralTrunkMat = new THREE.MeshStandardMaterial({
      map: barkTex,
      roughness: 0.92,
    });
    this.proceduralFoliageMat = new THREE.MeshStandardMaterial({
      color: 0x2b4b35,
      roughness: 0.88,
      flatShading: true,
    });
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0x676d75,
      roughness: 0.88,
      flatShading: true,
    });
    this.bushLeafMat = new THREE.MeshStandardMaterial({
      color: 0x2f5434,
      roughness: 0.86,
      flatShading: true,
    });
    this.berryMat = new THREE.MeshStandardMaterial({
      color: 0xc93545,
      roughness: 0.45,
      emissive: 0x3b0b12,
      emissiveIntensity: 0.35,
    });
    this.woodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.86,
    });
    this.skylineMat = new THREE.MeshStandardMaterial({
      map: skylineTex.map,
      emissive: new THREE.Color(0xffe0a6),
      emissiveMap: skylineTex.emissiveMap,
      emissiveIntensity: 0.25,
      roughness: 0.82,
    });

    // 3. Build Terrain, Valley Water, Distant Hanoi Skyline
    this.buildTerrain(groundTex);
    this.buildDistantHanoiSkyline(initialWorld.worldSeed);

    // 4. Unified Stylized Low-Poly Survivor Rig (FPS viewmodel + TPS body)
    this.playerRig = createPlayerRig();
    this.scene.add(this.playerRig.root);
    this.camera.add(this.playerRig.fpsViewmodel);
    this.scene.add(this.playerRig.torchLight);

    // 5. Blueprint Preview Ghosts
    this.blueprintCampfire = createBlueprintGhost("CAMPFIRE");
    this.blueprintCampfire.root.visible = false;
    this.scene.add(this.blueprintCampfire.root);

    this.blueprintFence = createBlueprintGhost("FENCE");
    this.blueprintFence.root.visible = false;
    this.scene.add(this.blueprintFence.root);

    // 6. Delegated Spatial VFX & Camera Feel Manager
    this.effects = new MistyRidgeEffects(
      this.scene,
      initialQuality,
      cameraShakeEnabled
    );

    // 7. Populate Initial Seeded World Nodes
    this.rebuildWorldNodes(initialWorld);

    this.handleResizeBound = this.handleResize.bind(this);
    window.addEventListener("resize", this.handleResizeBound);
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public getRenderer(): THREE.WebGLRenderer {
    return this.renderer;
  }

  public applyGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const preset = GRAPHICS_PRESETS[quality];
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio);

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;

    this.mainDirLight.castShadow = preset.shadowsEnabled;
    if (
      this.mainDirLight.shadow.mapSize.width !== preset.shadowMapSize ||
      this.mainDirLight.shadow.mapSize.height !== preset.shadowMapSize
    ) {
      if (this.mainDirLight.shadow.map) {
        this.mainDirLight.shadow.map.dispose();
        this.mainDirLight.shadow.map = null;
      }
      this.mainDirLight.shadow.mapSize.set(
        preset.shadowMapSize,
        preset.shadowMapSize
      );
    }
    this.renderer.shadowMap.needsUpdate = true;

    this.bloomPass.strength = preset.bloomStrength;
    this.bloomPass.radius = preset.bloomRadius;
    this.bloomPass.threshold = preset.bloomThreshold;
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    this.effects.setQuality(quality);
  }

  public setCameraShakeEnabled(enabled: boolean): void {
    this.effects.setCameraShakeEnabled(enabled);
  }

  /**
   * Swaps in any loaded Stage 2B `.glb` models & `.hdr` environment map seamlessly.
   * Safe when `pack.usedExternalCount === 0` (leaves procedural visuals untouched).
   */
  public applyLoadedAssets(pack: LoadedAssetPack, world: WorldState): void {
    if (this.loadedAssets && this.loadedAssets !== pack) {
      this.loadedAssets.dispose();
    }
    this.loadedAssets = pack;

    if (pack.envMap) {
      this.scene.environment = pack.envMap;
      this.hasExternalHdri = true;
    }

    if (pack.survivorTemplate) {
      this.playerRig.externalBodySlot.clear();
      this.playerRig.externalBodySlot.add(pack.survivorTemplate.clone(true));
      this.playerRig.externalBodySlot.visible = true;
      this.playerRig.proceduralBody.visible = false;
    }

    if (
      pack.pineLayers ||
      pack.rockTemplate ||
      pack.berryBushTemplate ||
      pack.campfireTemplate ||
      pack.fenceTemplate ||
      pack.stalkerTemplate
    ) {
      this.rebuildWorldNodes(world);
    }
  }

  private getActivePineResources(): {
    trunkGeo: THREE.BufferGeometry;
    trunkMat: THREE.Material;
    foliageGeo: THREE.BufferGeometry;
    foliageMat: THREE.Material;
  } {
    if (this.loadedAssets?.pineLayers) {
      return this.loadedAssets.pineLayers;
    }
    return {
      trunkGeo: this.proceduralTrunkGeo,
      trunkMat: this.proceduralTrunkMat,
      foliageGeo: this.proceduralFoliageGeo,
      foliageMat: this.proceduralFoliageMat,
    };
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.disposableTextures.push(tex);
    return tex;
  }

  private buildTerrain(groundTex: THREE.Texture): void {
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 92, 92);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.getAttribute("position");
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const vy = getGroundHeight(vx, vz);
      pos.setY(i, vy);

      const r = Math.hypot(vx, vz);
      if (r > WORLD_RADIUS - 2) {
        col.setHex(0x52575e);
      } else if (r < 9) {
        col.setHex(0xa8a596);
      } else {
        col.setHex(0x8e9a87);
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    // Subtle misty valley water floor far beneath cliff rim
    const valleyFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 460),
      new THREE.MeshStandardMaterial({
        color: 0x1a2634,
        roughness: 0.45,
        metalness: 0.25,
      })
    );
    valleyFloor.rotation.x = -Math.PI / 2;
    valleyFloor.position.y = -11.5;
    this.scene.add(valleyFloor);
  }

  /**
   * Distant Hanoi-inspired high-rise skyline silhouettes across the northern `-Z` valley.
   * Built with a single InstancedMesh + Canvas 2D emissive night window texture; zero collision.
   */
  private buildDistantHanoiSkyline(seed: number): void {
    const rng = createSeededRng(seed ^ 0x484e2026);
    const towerCount = 54;
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0);

    const skylineMesh = new THREE.InstancedMesh(
      boxGeo,
      this.skylineMat,
      towerCount
    );
    skylineMesh.castShadow = false;
    skylineMesh.receiveShadow = false;

    const dummy = new THREE.Object3D();

    for (let i = 0; i < towerCount; i++) {
      const spreadX = (i / (towerCount - 1) - 0.5) * 235 + (rng() - 0.5) * 14;
      const depthZ = -112 - rng() * 58;
      const nearCluster = Math.abs(spreadX + 12) < 34;
      const width = 5.5 + rng() * 7.5;
      const depth = 5.5 + rng() * 7.5;
      const height = nearCluster ? 38 + rng() * 44 : 22 + rng() * 32;

      dummy.position.set(spreadX, -13.5, depthZ);
      dummy.rotation.set(0, (rng() - 0.5) * 0.22, 0);
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      skylineMesh.setMatrixAt(i, dummy.matrix);
    }

    skylineMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(skylineMesh);
  }

  /** Rebuilds dual-layer InstancedMesh forest + rocks/bushes cleanly on restart or asset swap */
  public rebuildWorldNodes(world: WorldState): void {
    if (this.trunkInstancedMesh) {
      this.scene.remove(this.trunkInstancedMesh);
      this.trunkInstancedMesh.dispose();
      this.trunkInstancedMesh = null;
    }
    if (this.foliageInstancedMesh) {
      this.scene.remove(this.foliageInstancedMesh);
      this.foliageInstancedMesh.dispose();
      this.foliageInstancedMesh = null;
    }

    const clearMap = (map: Map<string, THREE.Object3D>) => {
      for (const obj of map.values()) {
        this.scene.remove(obj);
      }
      map.clear();
    };
    clearMap(this.rockVisuals);
    for (const b of this.bushVisuals.values()) this.scene.remove(b.root);
    this.bushVisuals.clear();
    clearMap(this.fallingTreeVisuals);
    clearMap(this.dropVisuals);
    for (const c of this.campfireVisuals.values()) this.scene.remove(c.root);
    this.campfireVisuals.clear();
    clearMap(this.fenceVisuals);
    for (const m of this.monsterVisuals.values()) this.scene.remove(m.root);
    this.monsterVisuals.clear();

    // 1. Dual-Layer Pine Forest InstancedMeshes with deterministic subtle foliage color variation
    const pine = this.getActivePineResources();
    const count = Math.max(1, world.trees.length);
    const trunkMesh = new THREE.InstancedMesh(pine.trunkGeo, pine.trunkMat, count);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;

    const foliageMesh = new THREE.InstancedMesh(
      pine.foliageGeo,
      pine.foliageMat,
      count
    );
    foliageMesh.castShadow = true;
    foliageMesh.receiveShadow = true;

    const tintRng = createSeededRng(world.worldSeed ^ 0x50494e45);
    this.treeAliveCache = new Array<boolean>(world.trees.length);

    for (let i = 0; i < world.trees.length; i++) {
      const t = world.trees[i];
      this.treeAliveCache[i] = t.alive;
      if (t.alive) {
        this.tmpPos.set(t.x, t.y, t.z);
        this.tmpEuler.set(0, t.yaw, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.setScalar(t.scale);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        trunkMesh.setMatrixAt(i, this.tmpMat);
        foliageMesh.setMatrixAt(i, this.tmpMat);
      } else {
        trunkMesh.setMatrixAt(i, ZERO_MATRIX);
        foliageMesh.setMatrixAt(i, ZERO_MATRIX);
      }

      // Subtle near-white multiplicative modulation so forest pines vary naturally in moss/spruce hue
      const shade = 0.86 + tintRng() * 0.28;
      const warmShift = (tintRng() - 0.5) * 0.14;
      this.tmpColor.setRGB(
        Math.min(1.2, shade + warmShift * 0.7),
        Math.min(1.22, shade + 0.03),
        Math.min(1.16, shade - warmShift * 0.6)
      );
      foliageMesh.setColorAt(i, this.tmpColor);
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    foliageMesh.instanceMatrix.needsUpdate = true;
    if (foliageMesh.instanceColor) {
      foliageMesh.instanceColor.needsUpdate = true;
    }

    this.trunkInstancedMesh = trunkMesh;
    this.foliageInstancedMesh = foliageMesh;
    this.scene.add(trunkMesh, foliageMesh);

    // 2. Rock Clusters
    const rockTpl = this.loadedAssets?.rockTemplate ?? null;
    for (const r of world.rocks) {
      const mesh = createRockClusterMesh(this.rockMat, rockTpl);
      mesh.position.set(r.x, r.y, r.z);
      mesh.rotation.y = r.yaw;
      mesh.scale.setScalar(r.scale);
      mesh.visible = !r.collected;
      this.scene.add(mesh);
      this.rockVisuals.set(r.id, mesh);
    }

    // 3. Berry Bushes
    const bushTpl = this.loadedAssets?.berryBushTemplate ?? null;
    for (const b of world.berryBushes) {
      const vis = createBerryBushVisual(this.bushLeafMat, this.berryMat, bushTpl);
      vis.root.position.set(b.x, b.y, b.z);
      vis.root.rotation.y = b.yaw;
      vis.root.scale.setScalar(b.scale);
      vis.berriesGroup.visible = b.hasBerries;
      this.scene.add(vis.root);
      this.bushVisuals.set(b.id, vis);
    }
  }

  public spawnEvents(events: SurvivalEvent[]): void {
    this.effects.handleEvents(events);
  }

  private updateAtmosphere(state: WorldState): number {
    let nightBlend = 0;
    const t = state.dayTime;
    if (t < 15) {
      nightBlend = 1 - t / 15;
    } else if (t < DAY_DURATION_SECONDS - 22) {
      nightBlend = 0;
    } else if (t < DAY_DURATION_SECONDS + 8) {
      nightBlend = Math.min(1, (t - (DAY_DURATION_SECONDS - 22)) / 30);
    } else if (t > DAY_CYCLE_SECONDS - 14) {
      nightBlend = 0.65 + 0.35 * (1 - (t - (DAY_CYCLE_SECONDS - 14)) / 14);
    } else {
      nightBlend = 1;
    }

    // Sky & Fog: warm misty dusk <-> readable moonlit blue night (never pitch black!)
    this.skyColor.copy(this.duskSkyColor).lerp(this.nightSkyColor, nightBlend);
    (this.scene.background as THREE.Color).copy(this.skyColor);
    this.fog.color.copy(this.skyColor);
    this.fog.density = 0.0125 + nightBlend * 0.0055;

    // Directional light: golden sun -> crisp moonlight
    this.mainDirLight.color
      .copy(this.sunLightColor)
      .lerp(this.moonLightColor, nightBlend);
    this.mainDirLight.intensity = 2.2 - nightBlend * 1.05;

    const orbitAngle = (t / DAY_CYCLE_SECONDS) * Math.PI * 2;
    this.mainDirLight.position.set(
      state.player.x + Math.cos(orbitAngle) * 28,
      26 + Math.abs(Math.sin(orbitAngle)) * 16,
      state.player.z - 22
    );
    this.mainDirLight.target.position.set(
      state.player.x,
      state.player.y,
      state.player.z
    );

    // Hemisphere light (softened slightly if external HDRI environment is loaded)
    const hdriScale = this.hasExternalHdri ? 0.62 : 1.0;
    this.hemiLight.color
      .copy(this.hemiSkyDayColor)
      .lerp(this.hemiSkyNightColor, nightBlend);
    this.hemiLight.groundColor
      .copy(this.hemiGndDayColor)
      .lerp(this.hemiGndNightColor, nightBlend);
    this.hemiLight.intensity = (0.98 - nightBlend * 0.16) * hdriScale;

    if (this.hasExternalHdri) {
      this.scene.environmentIntensity = 0.88 - nightBlend * 0.42;
    }

    // Hanoi skyline windows stay below bloom threshold at dusk and glow gently (> 1.1) at night
    this.skylineMat.emissiveIntensity = 0.22 + nightBlend * 1.95;

    return nightBlend;
  }

  private syncDynamicEntities(state: WorldState): void {
    // 1. Update felled pine trees inside dual InstancedMesh
    if (this.trunkInstancedMesh && this.foliageInstancedMesh) {
      let dirty = false;
      for (let i = 0; i < state.trees.length; i++) {
        const alive = state.trees[i].alive;
        if (this.treeAliveCache[i] !== alive) {
          this.treeAliveCache[i] = alive;
          if (!alive) {
            this.trunkInstancedMesh.setMatrixAt(i, ZERO_MATRIX);
            this.foliageInstancedMesh.setMatrixAt(i, ZERO_MATRIX);
            dirty = true;
          }
        }
      }
      if (dirty) {
        this.trunkInstancedMesh.instanceMatrix.needsUpdate = true;
        this.foliageInstancedMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 2. Sync Rock & Berry Bush visibility
    for (const r of state.rocks) {
      const m = this.rockVisuals.get(r.id);
      if (m) m.visible = !r.collected;
    }
    for (const b of state.berryBushes) {
      const vis = this.bushVisuals.get(b.id);
      if (vis) vis.berriesGroup.visible = b.hasBerries;
    }

    // 3. Standalone Falling Trees 3D Tilt Animation
    const pine = this.getActivePineResources();
    const activeFallingIds = new Set<string>();
    for (const ft of state.fallingTrees) {
      activeFallingIds.add(ft.id);
      let mesh = this.fallingTreeVisuals.get(ft.id);
      if (!mesh) {
        mesh = createFallingPineMesh(
          pine.trunkGeo,
          pine.trunkMat,
          pine.foliageGeo,
          pine.foliageMat
        );
        mesh.position.set(ft.x, ft.y, ft.z);
        mesh.scale.setScalar(ft.scale);
        this.scene.add(mesh);
        this.fallingTreeVisuals.set(ft.id, mesh);
      }
      const fp = getFallingTreeFootprint(ft);
      this.tmpAxis.set(ft.fallDirZ, 0, -ft.fallDirX).normalize();
      this.tmpTiltQuat.setFromAxisAngle(this.tmpAxis, fp.tiltAngle);
      this.tmpYawQuat.setFromAxisAngle(this.upAxis, ft.yaw);
      mesh.quaternion.copy(this.tmpTiltQuat).multiply(this.tmpYawQuat);
    }
    for (const [id, mesh] of this.fallingTreeVisuals.entries()) {
      if (!activeFallingIds.has(id)) {
        this.scene.remove(mesh);
        this.fallingTreeVisuals.delete(id);
      }
    }

    // 4. Loose Resource Drops on Ground
    const activeDropIds = new Set<string>();
    for (const d of state.drops) {
      activeDropIds.add(d.id);
      let mesh = this.dropVisuals.get(d.id);
      if (!mesh) {
        mesh = createDropMesh(d.kind, this.woodMat, this.rockMat, this.berryMat);
        this.scene.add(mesh);
        this.dropVisuals.set(d.id, mesh);
      }
      mesh.position.set(d.x, d.y + Math.sin(this.elapsed * 3.5 + d.x) * 0.04, d.z);
      mesh.rotation.y = this.elapsed * 0.9 + d.z;
    }
    for (const [id, mesh] of this.dropVisuals.entries()) {
      if (!activeDropIds.has(id)) {
        this.scene.remove(mesh);
        this.dropVisuals.delete(id);
      }
    }

    // 5. Built Structures (Campfires + Wooden Palisade Fences)
    const campTpl = this.loadedAssets?.campfireTemplate ?? null;
    const fenceTpl = this.loadedAssets?.fenceTemplate ?? null;
    const activeCampIds = new Set<string>();
    const activeFenceIds = new Set<string>();

    for (const s of state.structures) {
      if (s.kind === "CAMPFIRE") {
        activeCampIds.add(s.id);
        let vis = this.campfireVisuals.get(s.id);
        if (!vis) {
          vis = createCampfireVisual(this.rockMat, this.woodMat, campTpl);
          vis.root.position.set(s.x, s.y, s.z);
          vis.root.rotation.y = s.yaw;
          this.scene.add(vis.root);
          this.campfireVisuals.set(s.id, vis);
        }
        const fuelRatio = Math.min(1, s.fuel / 45);
        const lit = s.fuel > 0;
        vis.flameGroup.visible = lit;
        if (lit) {
          const flicker = computeFireFlicker(this.elapsed, s.x + s.z);
          vis.flameGroup.scale.set(
            0.7 + fuelRatio * 0.35,
            (0.65 + fuelRatio * 0.45) * flicker,
            0.7 + fuelRatio * 0.35
          );
          vis.light.intensity = (10 + fuelRatio * 9) * flicker;
        } else {
          vis.light.intensity = 0;
        }
      } else {
        activeFenceIds.add(s.id);
        let mesh = this.fenceVisuals.get(s.id);
        if (!mesh) {
          mesh = createFenceMesh(this.woodMat, fenceTpl);
          mesh.position.set(s.x, s.y, s.z);
          mesh.rotation.y = s.yaw;
          this.scene.add(mesh);
          this.fenceVisuals.set(s.id, mesh);
        }
        const hpRatio = s.hp / s.maxHp;
        mesh.rotation.z = hpRatio < 0.5 ? (1 - hpRatio) * 0.14 : 0;
      }
    }

    for (const [id, vis] of this.campfireVisuals.entries()) {
      if (!activeCampIds.has(id)) {
        this.scene.remove(vis.root);
        this.campfireVisuals.delete(id);
      }
    }
    for (const [id, mesh] of this.fenceVisuals.entries()) {
      if (!activeFenceIds.has(id)) {
        this.scene.remove(mesh);
        this.fenceVisuals.delete(id);
      }
    }

    // 6. Night Forest Stalker Monsters
    const stalkerTpl = this.loadedAssets?.stalkerTemplate ?? null;
    const activeMonsterIds = new Set<string>();
    for (const m of state.monsters) {
      activeMonsterIds.add(m.id);
      let rig = this.monsterVisuals.get(m.id);
      if (!rig) {
        rig = createMonsterRig(stalkerTpl);
        this.scene.add(rig.root);
        this.monsterVisuals.set(m.id, rig);
      }
      rig.root.position.set(m.x, m.y, m.z);
      rig.root.rotation.y = m.yaw;

      const stride = Math.sin(this.elapsed * 9.5 + m.x) * 0.6;
      rig.leftLeg.rotation.x = stride;
      rig.rightLeg.rotation.x = -stride;

      if (m.attackAnimTimer > 0) {
        const swipe = Math.sin((m.attackAnimTimer / 0.34) * Math.PI);
        rig.leftArm.rotation.x = -1.6 * swipe - 0.3;
        rig.rightArm.rotation.x = -1.8 * swipe - 0.3;
      } else if (m.aiState === "FLEE_LIGHT") {
        rig.leftArm.rotation.x = -0.9;
        rig.rightArm.rotation.x = -0.9;
      } else {
        rig.leftArm.rotation.x = -0.35 - stride * 0.4;
        rig.rightArm.rotation.x = -0.35 + stride * 0.4;
      }

      if (m.hitFlashTimer > 0) {
        rig.bodyMat.emissive.setHex(0xffffff);
        rig.bodyMat.emissiveIntensity = 0.7;
      } else {
        rig.bodyMat.emissive.setHex(0x000000);
        rig.bodyMat.emissiveIntensity = 0;
      }
    }
    for (const [id, rig] of this.monsterVisuals.entries()) {
      if (!activeMonsterIds.has(id)) {
        this.scene.remove(rig.root);
        this.monsterVisuals.delete(id);
      }
    }

    // 7. Blueprint Placement Ghost
    const bp = state.blueprintPreview;
    const syncGhost = (
      kind: PlacementKind,
      ghost: { root: THREE.Group; material: THREE.MeshBasicMaterial }
    ) => {
      if (bp && bp.kind === kind) {
        ghost.root.visible = true;
        ghost.root.position.set(bp.x, bp.y, bp.z);
        ghost.root.rotation.y = bp.yaw;
        ghost.material.color.setHex(bp.valid ? 0x34d399 : 0xef4444);
      } else {
        ghost.root.visible = false;
      }
    };
    syncGhost("CAMPFIRE", this.blueprintCampfire);
    syncGhost("FENCE", this.blueprintFence);
  }

  /**
   * Updates unified stylized survivor rig & FPS/TPS camera using the exact shared pose
   * from `engine/cameraMath.ts`, plus short bounded visual camera shake when enabled.
   */
  private updatePlayerAndCamera(
    state: WorldState,
    cameraMode: CameraMode,
    tpsCamDist: number,
    dt: number
  ): void {
    const p = state.player;
    const isTitle = state.phase === "TITLE";

    if (isTitle) {
      this.playerRig.bodyGroup.visible = true;
      this.playerRig.fpsViewmodel.visible = false;
      this.playerRig.root.position.set(0, getGroundHeight(0, 0), 0);
      this.playerRig.root.rotation.y = Math.PI;
      this.playerRig.torchLight.intensity = 0;

      const orbit = Math.sin(this.elapsed * 0.16) * 0.45;
      this.camera.position.set(
        Math.sin(orbit) * 7.5,
        getGroundHeight(0, 5) + 4.4,
        6.8
      );
      this.camera.lookAt(0, 2.2, -35);
      return;
    }

    const walkFreq = p.isSprinting ? 12.5 : 8.5;
    const stride = p.isMoving && p.grounded ? Math.sin(this.elapsed * walkFreq) : 0;
    const swingNorm =
      p.swingTimer > 0 ? 1 - p.swingTimer / p.swingDuration : 0;
    const swingArc = swingNorm > 0 ? Math.sin(swingNorm * Math.PI) : 0;

    // Warm torch flicker (non-shadow PointLight)
    const torchOn = p.hasTorch && p.torchLit;
    const torchFlicker = computeFireFlicker(this.elapsed, 3.1);
    this.playerRig.fpsTorchGroup.visible = p.hasTorch;
    this.playerRig.tpsTorchGroup.visible = p.hasTorch;
    this.playerRig.fpsTorchFlame.visible = torchOn;
    this.playerRig.tpsTorchFlame.visible = torchOn;
    if (torchOn) {
      this.playerRig.fpsTorchFlame.scale.setScalar(torchFlicker);
      this.playerRig.tpsTorchFlame.scale.setScalar(torchFlicker);
      this.playerRig.torchLight.intensity = 10.5 * torchFlicker;
    } else {
      this.playerRig.torchLight.intensity = 0;
    }

    this.playerRig.root.position.set(p.x, p.y, p.z);
    this.playerRig.root.rotation.y = Math.atan2(
      Math.sin(p.yaw),
      -Math.cos(p.yaw)
    );

    const pose = computeCameraPose(state, cameraMode, tpsCamDist);
    const shake = this.effects.sampleCameraShake(dt);
    const rightX = Math.cos(p.yaw);
    const rightZ = Math.sin(p.yaw);

    this.camera.position.set(
      pose.camX + rightX * shake.x,
      pose.camY + shake.y,
      pose.camZ + rightZ * shake.x
    );
    this.camera.lookAt(pose.lookAtX, pose.lookAtY, pose.lookAtZ);
    if (shake.roll !== 0) {
      this.camera.rotateZ(shake.roll);
    }

    if (cameraMode === "FPS") {
      this.playerRig.bodyGroup.visible = false;
      this.playerRig.fpsViewmodel.visible = true;

      this.playerRig.fpsAxePivot.position.set(
        0.36 - swingArc * 0.12,
        -0.34 - Math.abs(stride) * 0.025 + swingArc * 0.06,
        -0.58 - swingArc * 0.14
      );
      this.playerRig.fpsAxePivot.rotation.set(
        -swingArc * 1.15,
        swingArc * 0.35,
        swingArc * 0.3
      );
      this.playerRig.fpsTorchGroup.position.y = -0.36 + stride * 0.024;

      const leftX = -Math.cos(p.yaw) * 0.45 + Math.sin(p.yaw) * 0.5;
      const leftZ = -Math.sin(p.yaw) * 0.45 - Math.cos(p.yaw) * 0.5;
      this.playerRig.torchLight.position.set(
        p.x + leftX,
        pose.camY + 0.15,
        p.z + leftZ
      );
    } else {
      this.playerRig.bodyGroup.visible = true;
      this.playerRig.fpsViewmodel.visible = false;

      this.playerRig.leftLeg.rotation.x = stride * 0.55;
      this.playerRig.rightLeg.rotation.x = -stride * 0.55;
      this.playerRig.tpsRightArm.rotation.x =
        swingArc > 0 ? -1.45 * swingArc - 0.25 : -stride * 0.35;
      this.playerRig.tpsLeftArm.rotation.x = torchOn ? -0.95 : stride * 0.35;

      this.playerRig.torchLight.position.set(
        p.x - rightX * 0.4,
        p.y + 1.55,
        p.z - rightZ * 0.4
      );
    }
  }

  public renderFrame(
    state: WorldState,
    cameraMode: CameraMode,
    tpsCamDist: number,
    dt: number
  ): void {
    this.elapsed += dt;
    const nightBlend = this.updateAtmosphere(state);
    this.syncDynamicEntities(state);
    this.updatePlayerAndCamera(state, cameraMode, tpsCamDist, dt);

    const torchLit =
      state.phase === "PLAYING" && state.player.hasTorch && state.player.torchLit;
    this.effects.update(
      state,
      this.playerRig.torchLight.position,
      torchLit,
      nightBlend,
      this.elapsed,
      dt
    );

    if (GRAPHICS_PRESETS[this.graphicsQuality].bloomEnabled) {
      this.composer.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const preset = GRAPHICS_PRESETS[this.graphicsQuality];
    const dpr = Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
  }

  public dispose(): void {
    window.removeEventListener("resize", this.handleResizeBound);

    this.effects.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.renderPass.dispose();
    this.composer.dispose();

    if (this.loadedAssets) {
      this.loadedAssets.dispose();
      this.loadedAssets = null;
    }
    this.scene.environment = null;

    this.rockVisuals.clear();
    this.bushVisuals.clear();
    this.fallingTreeVisuals.clear();
    this.dropVisuals.clear();
    this.campfireVisuals.clear();
    this.fenceVisuals.clear();
    this.monsterVisuals.clear();

    this.proceduralTrunkGeo.dispose();
    this.proceduralFoliageGeo.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    for (const tex of this.disposableTextures) {
      tex.dispose();
    }
    this.disposableTextures.length = 0;

    if (this.mainDirLight.shadow.map) {
      this.mainDirLight.shadow.map.dispose();
      this.mainDirLight.shadow.map = null;
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
