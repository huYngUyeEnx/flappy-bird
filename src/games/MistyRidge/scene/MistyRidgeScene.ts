import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  GRAPHICS_PRESETS,
  HEAVY_CHARGE_THRESHOLD,
  MAX_DYNAMIC_POINT_LIGHTS,
  MAX_STRUCTURES,
  PROP_SHADOW_CULL_DIST,
  TREE_ARCHETYPES,
  TREE_KIND_ORDER,
} from "../constants";
import {
  computeCameraPose,
  getFallingTreeFootprint,
} from "../engine/cameraMath";
import { createSeededRng, getGroundHeight } from "../engine/worldGen";
import type {
  CameraMode,
  GraphicsQuality,
  MonsterKind,
  PlacementKind,
  SurvivalEvent,
  TreeKind,
  WorldState,
  ZoneId,
} from "../types";
import {
  type BerryBushVisual,
  type CampfireVisual,
  type MonsterRig,
  type MonsterVisualMode,
  type PlayerRig,
  createBerryBushCardGeometry,
  createBerryBushVisual,
  createBlueprintGhost,
  createCampfireVisual,
  createDropMesh,
  createFenceMesh,
  createMonsterRig,
  createPlayerRig,
  syncPlayerRigGear,
} from "./assetFactory";
import type { LoadedAssetPack } from "./assetLoader";
import { type BoulderAssetPack, createPainterlyBoulders } from "./boulderBuilder";
import {
  type BossSweepTelegraphVisual,
  createAlphaStalkerRig,
  createBossSweepTelegraph,
  createStoneAltarVisual,
} from "./bossVisuals";
import {
  type CaveSceneSystem,
  createCaveBruteRig,
  createCaveSceneSystem,
  createCoalVeinGeometry,
  createCoalVeinMaterial,
  createSurfaceCaveMouth,
} from "./caveBuilder";
import {
  type PainterlyForestAssets,
  computeTreeInstanceColor,
  createPainterlyFallingTree,
  createPainterlyForestAssets,
  createRosetteFoliageMaterial,
  disposeFallingTreeGroup,
} from "./foliageBuilder";
import {
  MistyRidgeGpuParticles,
  computeFireFlicker,
} from "./gpuParticles";
import {
  type GroundAndGrassSystem,
  createGroundAndGrassSystem,
} from "./groundAndGrass";
import {
  GLSL_PAINTERLY_LIGHTING,
  GLSL_PAINTERLY_UNIFORMS,
  type PainterlyEnvUniforms,
  bindPainterlyUniforms,
  createPainterlyEntityMaterial,
  createPainterlyEnvUniforms,
  evaluatePainterlyAtmosphere,
} from "./shaders/painterly";
import { type PainterlySkySystem, createPainterlySky } from "./skyDome";
import {
  type SnowfallSystem,
  type SummitBeaconVisual,
  createFrostCrystalGeometry,
  createFrostCrystalMaterial,
  createFrostWolfRig,
  createSnowfallSystem,
  createSummitBeaconVisual,
} from "./snowPeakVisuals";
import { createSkylineBuildingTextures } from "./textures";
import {
  createFenceMergedGeometry,
  createFiberClumpGeometry,
  createFurnaceMesh,
  createIronVeinGeometry,
  createShelterMesh,
  createSpikeTrapMergedGeometry,
  createStoneWallMergedGeometry,
  createWorkbenchMesh,
} from "./toolBuilders";

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

interface DynamicLightCandidate {
  x: number;
  y: number;
  z: number;
  colorHex: number;
  intensity: number;
  distance: number;
  distSq: number;
}

const ALL_PLACEMENT_KINDS: readonly PlacementKind[] = [
  "CAMPFIRE",
  "FENCE",
  "WORKBENCH",
  "FURNACE",
  "SPIKE_TRAP",
  "SHELTER",
  "STONE_WALL",
];

/**
 * Painterly Stylized Three.js Scene for Misty Ridge (100% TypeScript + GLSL):
 * - Procedural Sky Dome with hand-painted fBM clouds, sun/moon & twinkling night stars
 * - 2-layer Painterly Pine Forest (curved fibrous trunks + branches + dense 2-layer rosette leaf cards, zero solid cores)
 * - Warm-cool Granite Boulders with multi-octave feathered moss & subtle Voronoi fractures
 * - Segmented Painterly Lawn + Dense 3D Phyllotaxis Meadow Grass + Ferns, Wildflowers & Night Mushrooms
 * - Distant Misty Hanoi Urban Skyline + Selective HDR Bloom + GPU Drag/Gravity Particles
 * - Strictly ONE shadow-casting DirectionalLight (0 PointLight shadows)
 */
export class MistyRidgeScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private readonly env: PainterlyEnvUniforms;
  private readonly surfaceGroup: THREE.Group;
  private readonly sky: PainterlySkySystem;
  private readonly groundAndGrass: GroundAndGrassSystem;
  private readonly boulders: BoulderAssetPack;
  private readonly gpuParticles: MistyRidgeGpuParticles;
  private readonly summitBeacon: SummitBeaconVisual;
  private readonly snowfall: SnowfallSystem;
  private readonly surfaceCaveMouth: THREE.Group;
  private readonly stoneAltar: {
    root: THREE.Group;
    runeRing: THREE.Mesh;
    dispose: () => void;
  };
  private readonly bossSweepTelegraph: BossSweepTelegraphVisual;
  private caveSystem: CaveSceneSystem;
  private caveShadersWarmedUp = false;
  private forestAssets: PainterlyForestAssets;

  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass: OutputPass;

  private graphicsQuality: GraphicsQuality;
  private loadedAssets: LoadedAssetPack | null = null;
  private hasExternalHdri = false;
  private lastKnownWorld: WorldState;

  private readonly mainDirLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly skylineMat: THREE.ShaderMaterial;

  // Strict Pool of max 4 Dynamic Non-Shadow PointLights (0 castShadow ever!)
  private readonly lightPool: THREE.PointLight[] = [];
  private readonly lightCandidates: DynamicLightCandidate[] = [];

  // Shared painterly entity materials & Phase 3A resource meshes
  private readonly bushCardsGeo: THREE.BufferGeometry;
  private readonly bushCardsMat: THREE.ShaderMaterial;
  private readonly fiberGeo: THREE.BufferGeometry;
  private readonly fiberMat: THREE.ShaderMaterial;
  private readonly ironVeinGeo: THREE.BufferGeometry;
  private readonly ironVeinMat: THREE.ShaderMaterial;
  private readonly coalVeinGeo: THREE.BufferGeometry;
  private readonly coalVeinMat: THREE.ShaderMaterial;
  private readonly frostCrystalGeo: THREE.BufferGeometry;
  private readonly frostCrystalMat: THREE.ShaderMaterial;
  private readonly berryMat: THREE.ShaderMaterial;
  private readonly berryDarkMat: THREE.ShaderMaterial;
  private readonly woodMat: THREE.ShaderMaterial;
  private readonly darkWoodMat: THREE.ShaderMaterial;
  private readonly dropStoneMat: THREE.ShaderMaterial;
  private readonly darkStoneMat: THREE.ShaderMaterial;
  private readonly hideMat: THREE.ShaderMaterial;
  private readonly meatMat: THREE.ShaderMaterial;

  // 5-Archetype InstancedMesh Forest + Fiber & Iron Vein InstancedMeshes
  private readonly treeBatches = new Map<
    TreeKind,
    {
      trunkMesh: THREE.InstancedMesh;
      cardsMesh: THREE.InstancedMesh;
    }
  >();
  private treeSlotLookup: Array<{ kind: TreeKind; slot: number }> = [];
  private treeAliveCache: boolean[] = [];
  private fiberInstancedMesh: THREE.InstancedMesh | null = null;
  private fiberVisibleCache: boolean[] = [];
  private ironVeinInstancedMesh: THREE.InstancedMesh | null = null;
  private ironVisibleCache: boolean[] = [];
  private coalVeinInstancedMesh: THREE.InstancedMesh | null = null;
  private coalVisibleCache: boolean[] = [];
  private frostCrystalInstancedMesh: THREE.InstancedMesh | null = null;
  private frostCrystalVisibleCache: boolean[] = [];

  private readonly rockVisuals = new Map<string, THREE.Object3D>();
  private readonly bushVisuals = new Map<string, BerryBushVisual>();
  private readonly fallingTreeVisuals = new Map<string, THREE.Group>();
  private readonly dropVisuals = new Map<
    string,
    { zone: ZoneId; mesh: THREE.Group }
  >();
  private readonly campfireVisuals = new Map<string, CampfireVisual>();
  private readonly structureVisuals = new Map<string, THREE.Group>();
  // InstancedMesh Base Walls & Spike Traps (3 draw calls total for up to 96 built defenses!)
  private readonly fenceMergedGeo: THREE.BufferGeometry;
  private readonly stoneWallMergedGeo: THREE.BufferGeometry;
  private readonly spikeTrapMergedGeo: THREE.BufferGeometry;
  private readonly fenceInstancedMesh: THREE.InstancedMesh;
  private readonly stoneWallInstancedMesh: THREE.InstancedMesh;
  private readonly spikeTrapInstancedMesh: THREE.InstancedMesh;
  private instancedStructCount = -1;
  private instancedStructHash = 0;
  private readonly monsterVisuals = new Map<
    string,
    { zone: ZoneId; kind: MonsterKind; rig: MonsterRig }
  >();

  private readonly playerRig: PlayerRig;
  private readonly blueprintGhosts = new Map<
    PlacementKind,
    { root: THREE.Group; material: THREE.MeshBasicMaterial }
  >();
  private readonly disposableTextures: THREE.Texture[] = [];

  private elapsed = 0;
  private shadowCullAccum = 0;
  private readonly handleResizeBound: () => void;

  // Zero-allocation scratch containers & math objects (0 per-frame GC!)
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpTiltQuat = new THREE.Quaternion();
  private readonly tmpYawQuat = new THREE.Quaternion();
  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpTorchPos = new THREE.Vector3();
  private readonly scratchDirtyKinds = new Set<TreeKind>();
  private readonly scratchFallingIds = new Set<string>();
  private readonly scratchDropIds = new Set<string>();
  private readonly scratchCampIds = new Set<string>();
  private readonly scratchStructIds = new Set<string>();
  private readonly scratchMonsterIds = new Set<string>();

  constructor(
    container: HTMLElement,
    initialWorld: WorldState,
    initialQuality: GraphicsQuality = "medium",
    cameraShakeEnabled = true
  ) {
    this.container = container;
    this.graphicsQuality = initialQuality;
    this.lastKnownWorld = initialWorld;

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
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xa9d2e0);

    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.12, 560);
    this.scene.add(this.camera);

    // Shared Painterly Uniform Bus + Zero-Overlap Surface Group
    this.env = createPainterlyEnvUniforms();
    this.surfaceGroup = new THREE.Group();
    this.scene.add(this.surfaceGroup);

    // Post-processing: Linear HDR EffectComposer -> Half-Res UnrealBloomPass -> OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.renderPass = new RenderPass(this.scene, this.camera);
    const halfW = Math.max(1, Math.floor(width / 2));
    const halfH = Math.max(1, Math.floor(height / 2));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(halfW, halfH),
      preset.bloomStrength,
      preset.bloomRadius,
      preset.bloomThreshold
    );
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // 1. Lights: strictly ONE shadow-casting DirectionalLight + HemisphereLight + 4 Pooled Non-Shadow PointLights
    this.hemiLight = new THREE.HemisphereLight(0xa9d2e0, 0x5b7c8a, 1.05);
    this.scene.add(this.hemiLight);

    for (let i = 0; i < MAX_DYNAMIC_POINT_LIGHTS; i++) {
      const pl = new THREE.PointLight(0xff8a30, 0, 16, 1.55);
      pl.castShadow = false;
      this.scene.add(pl);
      this.lightPool.push(pl);
    }
    for (let i = 0; i < 24; i++) {
      this.lightCandidates.push({
        x: 0,
        y: 0,
        z: 0,
        colorHex: 0xff8a30,
        intensity: 0,
        distance: 16,
        distSq: Number.POSITIVE_INFINITY,
      });
    }

    this.mainDirLight = new THREE.DirectionalLight(0xfff1cc, 2.05);
    this.mainDirLight.position.set(28, 34, -22);
    this.mainDirLight.castShadow = preset.shadowsEnabled;
    this.mainDirLight.shadow.mapSize.set(
      preset.shadowMapSize,
      preset.shadowMapSize
    );
    this.mainDirLight.shadow.camera.near = 2;
    this.mainDirLight.shadow.camera.far = 115;
    const shadowBound = 34;
    this.mainDirLight.shadow.camera.left = -shadowBound;
    this.mainDirLight.shadow.camera.right = shadowBound;
    this.mainDirLight.shadow.camera.top = shadowBound;
    this.mainDirLight.shadow.camera.bottom = -shadowBound;
    this.mainDirLight.shadow.bias = -0.0005;
    this.mainDirLight.shadow.normalBias = 0.035;
    this.scene.add(this.mainDirLight);
    this.scene.add(this.mainDirLight.target);

    // 2. Sky Dome & Distant Misty Mountain Ridge (Surface-only group!)
    this.sky = createPainterlySky(this.env);
    this.surfaceGroup.add(this.sky.dome, this.sky.mountainRing);

    // 3. Painterly Lawn, 3D Phyllotaxis Grass, Ferns, Wildflowers & Night Mushrooms
    this.groundAndGrass = createGroundAndGrassSystem(
      this.env,
      initialWorld,
      initialQuality
    );
    this.surfaceGroup.add(this.groundAndGrass.group);

    // 4. Multi-Frequency Voronoi Triplanar Mossy Boulders
    this.boulders = createPainterlyBoulders(this.env);

    // 5. 5-Archetype Painterly Forest Prototypes (Curved Trunks + Branches + Dense 2-Layer Rosette Leaf Cards)
    this.forestAssets = createPainterlyForestAssets(this.env, initialQuality);

    // 6. Shared Painterly Entity Materials, Rosette Berry-Bush, Fiber & Iron Vein Assets
    this.bushCardsGeo = createBerryBushCardGeometry();
    this.bushCardsMat = createRosetteFoliageMaterial(
      this.env,
      this.forestAssets.atlasTex,
      {
        windScale: 0.52,
        fallbackTintHex: 0x8fd189,
      }
    );
    this.fiberGeo = createFiberClumpGeometry();
    this.fiberMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0xdcc05c, // Bright sunlit golden-wheat highland flax reeds (easy to spot vs green grass!)
      rimColorHex: 0xfff8cc,
      rimStrength: 0.56,
      rimPower: 2.1,
      emissiveHex: 0x3d2e08,
      emissiveIntensity: 0.24,
    });
    this.ironVeinGeo = createIronVeinGeometry();
    this.ironVeinMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0x454e59, // Dark magnetite rock with crisp steel-blue specular glint
      rimColorHex: 0xcbe4ff,
      rimStrength: 0.52,
      rimPower: 2.2,
    });
    this.coalVeinGeo = createCoalVeinGeometry();
    this.coalVeinMat = createCoalVeinMaterial(this.env);
    this.frostCrystalGeo = createFrostCrystalGeometry();
    this.frostCrystalMat = createFrostCrystalMaterial(this.env);
    this.berryMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0xd9384a,
      rimColorHex: 0xffb3bc,
      rimStrength: 0.38,
      emissiveHex: 0x450b16,
      emissiveIntensity: 0.3,
    });
    this.berryDarkMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0x9e1b32,
      rimColorHex: 0xf48da0,
      rimStrength: 0.34,
      emissiveHex: 0x2e0610,
      emissiveIntensity: 0.22,
    });
    this.woodMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0x8f6b47,
      rimColorHex: 0xffe8c2,
      rimStrength: 0.26,
    });
    this.darkWoodMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0x5c422c,
      rimColorHex: 0xf0d6b4,
      rimStrength: 0.22,
    });
    this.dropStoneMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0x767874,
      rimColorHex: 0xdce6ed,
      rimStrength: 0.28,
    });
    this.darkStoneMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0x575d63,
      rimColorHex: 0xd0dde8,
      rimStrength: 0.3,
    });
    this.hideMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0x8f684e,
      rimColorHex: 0xf7dfc8,
      rimStrength: 0.28,
    });
    this.meatMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0xb83b44,
      rimColorHex: 0xffb8bd,
      rimStrength: 0.34,
    });

    // 7. Upgraded Multi-Tier Reflective Hanoi Urban Skyline
    const skylineTex = createSkylineBuildingTextures();
    this.trackTex(skylineTex.map);
    this.trackTex(skylineTex.emissiveMap);
    this.skylineMat = this.createHanoiSkylineMaterial(
      skylineTex.map,
      skylineTex.emissiveMap
    );
    this.buildDistantHanoiSkyline(initialWorld.worldSeed);

    // 8. Unified Stylized Painterly Survivor Rig (All Weapons, Shields & Lantern)
    this.playerRig = createPlayerRig(this.env);
    this.scene.add(this.playerRig.root);
    this.camera.add(this.playerRig.fpsViewmodel);

    // 9. Blueprint Preview Ghosts (all 7 PlacementKinds, surface-only)
    for (const kind of ALL_PLACEMENT_KINDS) {
      const ghost = createBlueprintGhost(kind);
      ghost.root.visible = false;
      this.surfaceGroup.add(ghost.root);
      this.blueprintGhosts.set(kind, ghost);
    }

    // 10. GPU Drag/Gravity Particles, Summit Beacon Finale, Snowfall & Surface Cave Mouth
    this.gpuParticles = new MistyRidgeGpuParticles(
      this.scene,
      this.env,
      initialQuality,
      cameraShakeEnabled
    );
    this.summitBeacon = createSummitBeaconVisual(this.env);
    this.surfaceGroup.add(this.summitBeacon.root);
    this.snowfall = createSnowfallSystem(this.env);
    this.surfaceGroup.add(this.snowfall.points);
    this.surfaceCaveMouth = createSurfaceCaveMouth(
      this.env,
      this.boulders.material,
      this.darkWoodMat
    );
    this.surfaceGroup.add(this.surfaceCaveMouth);
    this.stoneAltar = createStoneAltarVisual(this.env, this.boulders.material);
    this.surfaceGroup.add(this.stoneAltar.root);
    this.bossSweepTelegraph = createBossSweepTelegraph();
    this.scene.add(this.bossSweepTelegraph.group);

    // 10a. InstancedMesh Pools for Built Base Defenses (Fence / Stone Wall / Spike Trap = 3 DC total!)
    this.fenceMergedGeo = createFenceMergedGeometry();
    this.stoneWallMergedGeo = createStoneWallMergedGeometry();
    this.spikeTrapMergedGeo = createSpikeTrapMergedGeometry();

    this.fenceInstancedMesh = new THREE.InstancedMesh(
      this.fenceMergedGeo,
      this.woodMat,
      MAX_STRUCTURES
    );
    this.fenceInstancedMesh.castShadow = true;
    this.fenceInstancedMesh.receiveShadow = true;
    this.fenceInstancedMesh.frustumCulled = false;
    this.fenceInstancedMesh.count = 0;

    this.stoneWallInstancedMesh = new THREE.InstancedMesh(
      this.stoneWallMergedGeo,
      this.darkStoneMat,
      MAX_STRUCTURES
    );
    this.stoneWallInstancedMesh.castShadow = true;
    this.stoneWallInstancedMesh.receiveShadow = true;
    this.stoneWallInstancedMesh.frustumCulled = false;
    this.stoneWallInstancedMesh.count = 0;

    this.spikeTrapInstancedMesh = new THREE.InstancedMesh(
      this.spikeTrapMergedGeo,
      this.darkWoodMat,
      MAX_STRUCTURES
    );
    this.spikeTrapInstancedMesh.castShadow = false;
    this.spikeTrapInstancedMesh.receiveShadow = true;
    this.spikeTrapInstancedMesh.frustumCulled = false;
    this.spikeTrapInstancedMesh.count = 0;

    this.surfaceGroup.add(
      this.fenceInstancedMesh,
      this.stoneWallInstancedMesh,
      this.spikeTrapInstancedMesh
    );

    // 10b. Deep Mine Cave Group (Swapped Zero-Overlap Space, hidden until player enters!)
    this.caveSystem = createCaveSceneSystem(
      this.env,
      initialWorld,
      this.ironVeinGeo,
      this.ironVeinMat,
      this.coalVeinGeo,
      this.coalVeinMat,
      this.darkWoodMat
    );
    this.scene.add(this.caveSystem.caveGroup);

    // 11. Populate Initial Seeded Forest, Boulders & Berry Bushes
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

  public getRenderMetrics(): { drawCalls: number; triangles: number } {
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  public getGpuMemoryStats(): {
    geometries: number;
    textures: number;
    programs: number;
    drawCalls: number;
    triangles: number;
  } {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs?.length ?? 0,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  /**
   * Zero-Overlap Zone Swap called under the 0.35s black fade overlay:
   * toggles `surfaceGroup.visible` vs `caveGroup.visible` and pre-compiles cave shaders once!
   */
  public onZoneSwitched(
    world: WorldState,
    cameraMode: CameraMode,
    tpsCamDist: number
  ): void {
    const inCave = world.activeZone === "CAVE";
    this.surfaceGroup.visible = !inCave;
    this.caveSystem.caveGroup.visible = inCave;

    if (inCave) {
      this.mainDirLight.castShadow = false;
      this.caveSystem.syncVeins(world);
    } else {
      this.mainDirLight.castShadow =
        GRAPHICS_PRESETS[this.graphicsQuality].shadowsEnabled;
    }

    this.updateAtmosphereAndFireUniforms(world);
    this.syncDynamicEntities(world);
    this.updatePlayerAndCamera(world, cameraMode, tpsCamDist, 0.016);

    // Pre-compile cave shaders while the black fade screen is solid opaque (zero stutter!)
    if (inCave && !this.caveShadersWarmedUp) {
      this.renderer.compile(this.scene, this.camera);
      this.caveShadersWarmedUp = true;
    }
  }

  public applyGraphicsQuality(quality: GraphicsQuality): void {
    const prevQuality = this.graphicsQuality;
    this.graphicsQuality = quality;
    const preset = GRAPHICS_PRESETS[quality];
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio);

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;

    this.mainDirLight.castShadow =
      this.lastKnownWorld.activeZone === "CAVE" ? false : preset.shadowsEnabled;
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
    this.bloomPass.setSize(
      Math.max(1, Math.floor(width / 2)),
      Math.max(1, Math.floor(height / 2))
    );

    this.gpuParticles.setQuality(quality);
    this.groundAndGrass.setQuality(quality, this.lastKnownWorld);

    // Rebuild 5-archetype rosette foliage card counts when graphics quality tier changes
    if (prevQuality !== quality) {
      this.forestAssets.dispose();
      this.forestAssets = createPainterlyForestAssets(this.env, quality);
      this.bushCardsMat.uniforms.uAtlas.value = this.forestAssets.atlasTex;
      this.rebuildWorldNodes(this.lastKnownWorld);
    }
  }

  public setCameraShakeEnabled(enabled: boolean): void {
    this.gpuParticles.setCameraShakeEnabled(enabled);
  }

  /**
   * Optional Stage 2B external asset hook (stays dormant while ENABLE_EXTERNAL_ASSETS = false).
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

    if (pack.usedExternalCount > 0) {
      this.rebuildWorldNodes(world);
    }
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.disposableTextures.push(tex);
    return tex;
  }

  /**
   * Reflective Painterly Glass Shader for Distant Hanoi Skyline Towers:
   * - Day: sky-blue reflective glass curtain walls + solar glint + clean atmospheric perspective
   * - Night: deep architectural silhouettes with warm HDR golden/white lit apartment grids (Bloom!)
   */
  private createHanoiSkylineMaterial(
    facadeMap: THREE.Texture,
    windowEmissiveMap: THREE.Texture
  ): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: bindPainterlyUniforms(
        this.env,
        {
          uFacadeMap: { value: facadeMap },
          uWindowEmit: { value: windowEmissiveMap },
        },
        false
      ),
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        void main() {
          mat4 worldMat = modelMatrix;
          #ifdef USE_INSTANCING
            worldMat = modelMatrix * instanceMatrix;
          #endif
          vec4 wp = worldMat * vec4(position, 1.0);
          vUv = uv;
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(worldMat) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_PAINTERLY_UNIFORMS}
        ${GLSL_PAINTERLY_LIGHTING}

        uniform sampler2D uFacadeMap;
        uniform sampler2D uWindowEmit;

        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        void main() {
          vec3 n = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec2 winUv = vUv * vec2(1.0, 1.35);
          vec3 facadeTex = texture2D(uFacadeMap, winUv).rgb;
          vec3 emitTex = texture2D(uWindowEmit, winUv).rgb;

          // Distant reflective cool sky-glass tint by day, softened into valley air
          float ndl = smoothstep(-0.1, 0.7, dot(n, uSunDir));
          vec3 glassDay = mix(vec3(0.32, 0.47, 0.60), uSkyHorizon * 0.96, 0.56);
          vec3 glassNight = vec3(0.08, 0.14, 0.24);
          vec3 baseGlass = mix(glassDay, glassNight, uNightBlend);

          vec3 paint = mix(baseGlass, facadeTex * vec3(0.84, 0.93, 1.04), 0.34);
          vec3 col = sunlit(paint, ndl * 0.78 + 0.22);

          // Subtle sunlit glass glint along sun-facing tower edges
          vec3 halfVec = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(n, halfVec), 0.0), 26.0) * (1.0 - uNightBlend * 0.85);
          col += uSunTint * spec * 0.32;

          // Cool blue atmospheric perspective wraps distant towers smoothly into the valley horizon
          vec3 coolHorizonMist = mix(vec3(0.64, 0.79, 0.89), uFogColor, 0.55);
          float distMist = clamp(1.0 - exp(-length(vWorldPos - cameraPosition) * (uFogDensity * 0.85)), 0.0, 0.86);
          float baseHaze = smoothstep(28.0, -14.0, vWorldPos.y) * 0.62;
          float hazeBlend = clamp(0.34 + distMist * 0.56 + baseHaze * 0.45, 0.0, 0.88);
          col = mix(col, coolHorizonMist, hazeBlend);

          // Fine apartment window lights stay off in daylight and glow delicately after twilight
          float nightLights = smoothstep(0.32, 0.94, uNightBlend) * 1.75 + uSunsetBlend * 0.16;
          col += emitTex * nightLights * (1.0 - baseHaze * 0.45);

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }

  /**
   * Distant multi-tier Hanoi skyline across northern `-Z` valley:
   * main tower shafts + stepped upper penthouses/crowns + slender spires/antennas (0 collision).
   */
  private buildDistantHanoiSkyline(seed: number): void {
    const rng = createSeededRng(seed ^ 0x484e2026);
    const towerCount = 56;

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0);

    const slopeGeo = new THREE.CylinderGeometry(0.32, 0.72, 1, 4);
    slopeGeo.rotateY(Math.PI / 4);
    slopeGeo.translate(0, 0.5, 0);

    const spireGeo = new THREE.CylinderGeometry(0.08, 0.22, 1, 5);
    spireGeo.translate(0, 0.5, 0);

    const shaftMesh = new THREE.InstancedMesh(boxGeo, this.skylineMat, towerCount);
    const crownMesh = new THREE.InstancedMesh(slopeGeo, this.skylineMat, towerCount);
    const spireMesh = new THREE.InstancedMesh(spireGeo, this.skylineMat, towerCount);
    shaftMesh.castShadow = false;
    shaftMesh.receiveShadow = false;
    shaftMesh.frustumCulled = false;
    crownMesh.castShadow = false;
    crownMesh.receiveShadow = false;
    crownMesh.frustumCulled = false;
    spireMesh.castShadow = false;
    spireMesh.receiveShadow = false;
    spireMesh.frustumCulled = false;

    const dummy = new THREE.Object3D();

    for (let i = 0; i < towerCount; i++) {
      const spreadX = (i / (towerCount - 1) - 0.5) * 420 + (rng() - 0.5) * 16;
      const depthZ = -235 - rng() * 68;
      const nearLandmark = Math.abs(spreadX - 18) < 58;
      const width = 5.8 + rng() * 7.2;
      const depth = 5.8 + rng() * 7.2;
      const height = nearLandmark ? 44 + rng() * 44 : 24 + rng() * 32;
      const rotY = (rng() - 0.5) * 0.22;
      const baseY = -18.5;

      // 1. Main architectural shaft
      dummy.position.set(spreadX, baseY, depthZ);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      shaftMesh.setMatrixAt(i, dummy.matrix);

      // 2. Stepped crown / sloped penthouse on ~62% of towers
      if (rng() < 0.62) {
        const crownH = 5 + rng() * 11;
        dummy.position.set(spreadX, baseY + height - 0.4, depthZ);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(width * 0.72, crownH, depth * 0.72);
        dummy.updateMatrix();
        crownMesh.setMatrixAt(i, dummy.matrix);

        // 3. Landmark rooftop antenna / spire
        if (nearLandmark || rng() < 0.35) {
          const spireH = 6 + rng() * 12;
          dummy.position.set(spreadX, baseY + height + crownH - 0.8, depthZ);
          dummy.scale.set(0.65, spireH, 0.65);
          dummy.updateMatrix();
          spireMesh.setMatrixAt(i, dummy.matrix);
        } else {
          spireMesh.setMatrixAt(i, ZERO_MATRIX);
        }
      } else {
        crownMesh.setMatrixAt(i, ZERO_MATRIX);
        spireMesh.setMatrixAt(i, ZERO_MATRIX);
      }
    }

    shaftMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceMatrix.needsUpdate = true;
    spireMesh.instanceMatrix.needsUpdate = true;
    this.surfaceGroup.add(shaftMesh, crownMesh, spireMesh);
  }

  /** Rebuilds 5-Archetype InstancedMesh Forest + Granite Boulders + Rosette Berry Bushes */
  public rebuildWorldNodes(world: WorldState): void {
    this.lastKnownWorld = world;
    this.surfaceGroup.visible = world.activeZone === "SURFACE";
    this.caveSystem.caveGroup.visible = world.activeZone === "CAVE";

    for (const batch of this.treeBatches.values()) {
      this.surfaceGroup.remove(batch.trunkMesh, batch.cardsMesh);
      batch.trunkMesh.dispose();
      batch.cardsMesh.dispose();
    }
    this.treeBatches.clear();

    if (this.fiberInstancedMesh) {
      this.surfaceGroup.remove(this.fiberInstancedMesh);
      this.fiberInstancedMesh.dispose();
      this.fiberInstancedMesh = null;
    }
    if (this.ironVeinInstancedMesh) {
      this.surfaceGroup.remove(this.ironVeinInstancedMesh);
      this.ironVeinInstancedMesh.dispose();
      this.ironVeinInstancedMesh = null;
    }
    if (this.coalVeinInstancedMesh) {
      this.surfaceGroup.remove(this.coalVeinInstancedMesh);
      this.coalVeinInstancedMesh.dispose();
      this.coalVeinInstancedMesh = null;
    }
    if (this.frostCrystalInstancedMesh) {
      this.surfaceGroup.remove(this.frostCrystalInstancedMesh);
      this.frostCrystalInstancedMesh.dispose();
      this.frostCrystalInstancedMesh = null;
    }

    for (const obj of this.rockVisuals.values()) this.surfaceGroup.remove(obj);
    this.rockVisuals.clear();
    for (const b of this.bushVisuals.values()) this.surfaceGroup.remove(b.root);
    this.bushVisuals.clear();
    for (const ft of this.fallingTreeVisuals.values()) {
      this.surfaceGroup.remove(ft);
      disposeFallingTreeGroup(ft);
    }
    this.fallingTreeVisuals.clear();
    for (const d of this.dropVisuals.values()) {
      d.mesh.parent?.remove(d.mesh);
    }
    this.dropVisuals.clear();
    for (const c of this.campfireVisuals.values()) this.surfaceGroup.remove(c.root);
    this.campfireVisuals.clear();
    for (const f of this.structureVisuals.values()) this.surfaceGroup.remove(f);
    this.structureVisuals.clear();
    this.fenceInstancedMesh.count = 0;
    this.stoneWallInstancedMesh.count = 0;
    this.spikeTrapInstancedMesh.count = 0;
    this.instancedStructCount = -1;
    this.instancedStructHash = 0;
    for (const m of this.monsterVisuals.values()) {
      m.rig.root.parent?.remove(m.rig.root);
    }
    this.monsterVisuals.clear();

    // Refresh cave vein visibility cleanly without recreating cave geometry
    this.caveSystem.syncVeins(world);

    // 1. 5-Archetype Painterly Forest InstancedMeshes grouped by TreeKind (0 solid cores!)
    const groupedIndices: Record<TreeKind, number[]> = {
      sapling_short: [],
      pine_tall: [],
      broadleaf_round: [],
      oak_wide: [],
      ancient_giant: [],
    };
    this.treeSlotLookup = new Array<{ kind: TreeKind; slot: number }>(
      world.trees.length
    );
    this.treeAliveCache = new Array<boolean>(world.trees.length);

    for (let i = 0; i < world.trees.length; i++) {
      const t = world.trees[i];
      const bucket = groupedIndices[t.kind];
      this.treeSlotLookup[i] = { kind: t.kind, slot: bucket.length };
      this.treeAliveCache[i] = t.alive;
      bucket.push(i);
    }

    for (const kind of TREE_KIND_ORDER) {
      const indices = groupedIndices[kind];
      if (indices.length === 0) continue;

      const proto = this.forestAssets.prototypes[kind];
      const spec = TREE_ARCHETYPES[kind];

      const trunkMesh = new THREE.InstancedMesh(
        proto.trunkGeo,
        this.forestAssets.barkMat,
        indices.length
      );
      trunkMesh.castShadow = true;
      trunkMesh.receiveShadow = true;
      trunkMesh.frustumCulled = false;

      const cardsMesh = new THREE.InstancedMesh(
        proto.cardsGeo,
        this.forestAssets.cardsMat,
        indices.length
      );
      cardsMesh.castShadow = true;
      cardsMesh.receiveShadow = true;
      cardsMesh.frustumCulled = false;
      cardsMesh.customDepthMaterial = this.forestAssets.cardsDepthMat;

      for (let slot = 0; slot < indices.length; slot++) {
        const t = world.trees[indices[slot]];
        if (t.alive) {
          const scaleXZ = t.trunkRadius / spec.baseTrunkRadius;
          const scaleY = t.height / spec.baseHeight;
          this.tmpPos.set(t.x, t.y, t.z);
          this.tmpEuler.set(t.leanX, t.yaw, t.leanZ, "YXZ");
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(scaleXZ, scaleY, scaleXZ);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          trunkMesh.setMatrixAt(slot, this.tmpMat);
          cardsMesh.setMatrixAt(slot, this.tmpMat);
        } else {
          trunkMesh.setMatrixAt(slot, ZERO_MATRIX);
          cardsMesh.setMatrixAt(slot, ZERO_MATRIX);
        }

        computeTreeInstanceColor(
          kind,
          t.seedOffset,
          world.worldSeed,
          this.tmpColor,
          t.y
        );
        cardsMesh.setColorAt(slot, this.tmpColor);
      }

      trunkMesh.instanceMatrix.needsUpdate = true;
      cardsMesh.instanceMatrix.needsUpdate = true;
      if (cardsMesh.instanceColor) cardsMesh.instanceColor.needsUpdate = true;

      this.treeBatches.set(kind, { trunkMesh, cardsMesh });
      this.surfaceGroup.add(trunkMesh, cardsMesh);
    }

    // 2. Sculpted Warm-Cool Granite Mossy Boulders (3 variants)
    const rockTpl = this.loadedAssets?.rockTemplate ?? null;
    for (let i = 0; i < world.rocks.length; i++) {
      const r = world.rocks[i];
      const obj: THREE.Object3D = rockTpl
        ? rockTpl.clone(true)
        : new THREE.Mesh(
            this.boulders.variants[i % this.boulders.variants.length],
            this.boulders.material
          );
      obj.position.set(r.x, r.y, r.z);
      obj.rotation.y = r.yaw;
      obj.scale.setScalar(r.scale);
      obj.visible = !r.collected;
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
      this.surfaceGroup.add(obj);
      this.rockVisuals.set(r.id, obj);
    }

    // 3. Painterly Rosette Leaf-Card Berry Bushes
    const bushTpl = this.loadedAssets?.berryBushTemplate ?? null;
    for (const b of world.berryBushes) {
      const vis = createBerryBushVisual(
        this.bushCardsGeo,
        this.bushCardsMat,
        this.forestAssets.cardsDepthMat,
        this.woodMat,
        this.berryMat,
        this.berryDarkMat,
        bushTpl
      );
      vis.root.position.set(b.x, b.y, b.z);
      vis.root.rotation.y = b.yaw;
      vis.root.scale.setScalar(b.scale);
      vis.berriesGroup.visible = b.hasBerries;
      this.surfaceGroup.add(vis.root);
      this.bushVisuals.set(b.id, vis);
    }

    // 4. InstancedMesh Wild Fiber Clumps (1 draw call for all reeds!)
    if (world.fibers.length > 0) {
      const fMesh = new THREE.InstancedMesh(
        this.fiberGeo,
        this.fiberMat,
        world.fibers.length
      );
      fMesh.castShadow = false;
      fMesh.receiveShadow = true;
      fMesh.frustumCulled = false;
      this.fiberVisibleCache = new Array<boolean>(world.fibers.length);
      for (let i = 0; i < world.fibers.length; i++) {
        const f = world.fibers[i];
        const vis = !f.harvested;
        this.fiberVisibleCache[i] = vis;
        if (vis) {
          this.tmpPos.set(f.x, f.y, f.z);
          this.tmpEuler.set(0, f.yaw, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.setScalar(f.scale);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          fMesh.setMatrixAt(i, this.tmpMat);
        } else {
          fMesh.setMatrixAt(i, ZERO_MATRIX);
        }
      }
      fMesh.instanceMatrix.needsUpdate = true;
      this.fiberInstancedMesh = fMesh;
      this.surfaceGroup.add(fMesh);
    }

    // 5. InstancedMesh Rare Iron Ore Veins (1 draw call for all surface veins!)
    if (world.ironVeins.length > 0) {
      const ivMesh = new THREE.InstancedMesh(
        this.ironVeinGeo,
        this.ironVeinMat,
        world.ironVeins.length
      );
      ivMesh.castShadow = true;
      ivMesh.receiveShadow = true;
      ivMesh.frustumCulled = false;
      this.ironVisibleCache = new Array<boolean>(world.ironVeins.length);
      for (let i = 0; i < world.ironVeins.length; i++) {
        const iv = world.ironVeins[i];
        const vis = !iv.depleted;
        this.ironVisibleCache[i] = vis;
        if (vis) {
          this.tmpPos.set(iv.x, iv.y, iv.z);
          this.tmpEuler.set(0, iv.yaw, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.setScalar(iv.scale);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          ivMesh.setMatrixAt(i, this.tmpMat);
        } else {
          ivMesh.setMatrixAt(i, ZERO_MATRIX);
        }
      }
      ivMesh.instanceMatrix.needsUpdate = true;
      this.ironVeinInstancedMesh = ivMesh;
      this.surfaceGroup.add(ivMesh);
    }

    // 5a. InstancedMesh Surface Coal Veins (1 draw call!)
    if (world.coalVeins.length > 0) {
      const cvMesh = new THREE.InstancedMesh(
        this.coalVeinGeo,
        this.coalVeinMat,
        world.coalVeins.length
      );
      cvMesh.castShadow = true;
      cvMesh.receiveShadow = true;
      cvMesh.frustumCulled = false;
      this.coalVisibleCache = new Array<boolean>(world.coalVeins.length);
      for (let i = 0; i < world.coalVeins.length; i++) {
        const cv = world.coalVeins[i];
        const vis = !cv.depleted;
        this.coalVisibleCache[i] = vis;
        if (vis) {
          this.tmpPos.set(cv.x, cv.y, cv.z);
          this.tmpEuler.set(0, cv.yaw, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.setScalar(cv.scale);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          cvMesh.setMatrixAt(i, this.tmpMat);
        } else {
          cvMesh.setMatrixAt(i, ZERO_MATRIX);
        }
      }
      cvMesh.instanceMatrix.needsUpdate = true;
      this.coalVeinInstancedMesh = cvMesh;
      this.surfaceGroup.add(cvMesh);
    }

    // 5b. InstancedMesh Snow Peak Frost Crystals (1 draw call for all 10 crystal nodes!)
    if (world.frostCrystals.length > 0) {
      const fcMesh = new THREE.InstancedMesh(
        this.frostCrystalGeo,
        this.frostCrystalMat,
        world.frostCrystals.length
      );
      fcMesh.castShadow = false;
      fcMesh.receiveShadow = true;
      fcMesh.frustumCulled = false;
      this.frostCrystalVisibleCache = new Array<boolean>(
        world.frostCrystals.length
      );
      for (let i = 0; i < world.frostCrystals.length; i++) {
        const fc = world.frostCrystals[i];
        const vis = !fc.harvested;
        this.frostCrystalVisibleCache[i] = vis;
        if (vis) {
          this.tmpPos.set(fc.x, fc.y, fc.z);
          this.tmpEuler.set(0, fc.yaw, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.setScalar(fc.scale);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          fcMesh.setMatrixAt(i, this.tmpMat);
        } else {
          fcMesh.setMatrixAt(i, ZERO_MATRIX);
        }
      }
      fcMesh.instanceMatrix.needsUpdate = true;
      this.frostCrystalInstancedMesh = fcMesh;
      this.surfaceGroup.add(fcMesh);
    }

    // 6. Sync grass suppression & flora around new world seed
    this.groundAndGrass.rebuildFlora(world);
    this.shadowCullAccum = 99;
  }

  public spawnEvents(events: SurvivalEvent[]): void {
    this.gpuParticles.handleEvents(events);
  }

  private updateAtmosphereAndFireUniforms(state: WorldState): void {
    if (state.activeZone === "CAVE") {
      // Subterranean Deep Blue Cave Atmosphere (forces reliance on Torch / Iron Lantern!)
      this.env.uTime.value = this.elapsed;
      this.env.uNightBlend.value = 1.0;
      this.env.uSunsetBlend.value = 0.0;
      this.env.uSunDir.value.set(0.15, 0.96, 0.2).normalize();
      this.env.uSunTint.value.setHex(0x284d78);
      this.env.uShade.value.setHex(0x091324);
      this.env.uSkyZenith.value.setHex(0x050a14);
      this.env.uSkyHorizon.value.setHex(0x0c1c30);
      this.env.uFogColor.value.setHex(0x071120);
      this.env.uFogDensity.value = 0.028;
      this.env.uCampfireInt0.value = 0;
      this.env.uCampfireInt1.value = 0;

      (this.scene.background as THREE.Color).setHex(0x050a14);
      this.mainDirLight.color.setHex(0x3a6a9c);
      this.mainDirLight.intensity = 0.14;
      this.mainDirLight.castShadow = false;
      this.hemiLight.color.setHex(0x132b4a);
      this.hemiLight.groundColor.setHex(0x060c17);
      this.hemiLight.intensity = 0.28;
      return;
    }

    const snap = evaluatePainterlyAtmosphere(
      this.env,
      state.dayTime,
      this.elapsed,
      this.hasExternalHdri
    );

    (this.scene.background as THREE.Color).copy(this.env.uSkyHorizon.value);

    // Sync Three.js directional shadow caster + hemisphere light with shared painterly bus
    this.mainDirLight.color.copy(snap.dirLightColor);
    this.mainDirLight.intensity = snap.dirLightIntensity;
    this.mainDirLight.position.set(
      state.player.x + this.env.uSunDir.value.x * 46,
      state.player.y + Math.max(12, this.env.uSunDir.value.y * 48),
      state.player.z + this.env.uSunDir.value.z * 46
    );
    this.mainDirLight.target.position.set(
      state.player.x,
      state.player.y,
      state.player.z
    );

    this.hemiLight.color.copy(snap.hemiSkyColor);
    this.hemiLight.groundColor.copy(snap.hemiGroundColor);
    this.hemiLight.intensity = snap.hemiIntensity;

    if (this.hasExternalHdri) {
      this.scene.environmentIntensity = 0.85 - snap.nightBlend * 0.42;
    }

    // Feed up to 2 closest lit campfires into painterly shader bus (0 PointLight shadows!)
    let bestD0 = Number.POSITIVE_INFINITY;
    let bestD1 = Number.POSITIVE_INFINITY;
    this.env.uCampfireInt0.value = 0;
    this.env.uCampfireInt1.value = 0;

    for (let i = 0; i < state.structures.length; i++) {
      const s = state.structures[i];
      if (s.kind !== "CAMPFIRE" || s.fuel <= 0) continue;
      const d = Math.hypot(state.player.x - s.x, state.player.z - s.z);
      const fuelRatio = Math.min(1, s.fuel / 45);
      const intensity =
        (0.75 + fuelRatio * 0.7) * computeFireFlicker(this.elapsed, s.x + s.z);
      if (d < bestD0) {
        bestD1 = bestD0;
        this.env.uCampfirePos1.value.copy(this.env.uCampfirePos0.value);
        this.env.uCampfireInt1.value = this.env.uCampfireInt0.value;

        bestD0 = d;
        this.env.uCampfirePos0.value.set(s.x, s.y + 0.9, s.z);
        this.env.uCampfireInt0.value = intensity;
      } else if (d < bestD1) {
        bestD1 = d;
        this.env.uCampfirePos1.value.set(s.x, s.y + 0.9, s.z);
        this.env.uCampfireInt1.value = intensity;
      }
    }
  }

  /**
   * Strict 4-PointLight Pool (0 castShadow ever!):
   * Picks up to 4 closest dynamic firelights (lit Campfires, Furnaces, Player Torch/Lantern)
   * relative to camera with ZERO per-frame allocations!
   */
  private updateDynamicLightPool(
    state: WorldState,
    torchWorldPos: THREE.Vector3,
    torchOn: boolean
  ): void {
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;
    let count = 0;
    const cap = this.lightCandidates.length;

    if (torchOn && count < cap) {
      const isLantern = state.player.lightGear === "lantern";
      const flick = isLantern
        ? 0.96 + Math.sin(this.elapsed * 9) * 0.04
        : computeFireFlicker(this.elapsed, 3.1);
      const c = this.lightCandidates[count++];
      c.x = torchWorldPos.x;
      c.y = torchWorldPos.y;
      c.z = torchWorldPos.z;
      c.colorHex = isLantern ? 0xffd27d : 0xff9b42;
      c.intensity = (isLantern ? 13.5 : 10.5) * flick;
      c.distance = isLantern ? 18 : 14;
      c.distSq = 0; // Player hand light always prioritized
    }

    if (state.activeZone === "CAVE") {
      // Feed closest glowing subterranean crystals into the strict 4-PointLight pool (0 castShadow!)
      const guides = this.caveSystem.guideLights;
      for (let i = 0; i < guides.length && count < cap; i++) {
        const g = guides[i];
        const dx = g.x - cx;
        const dy = g.y - cy;
        const dz = g.z - cz;
        const c = this.lightCandidates[count++];
        c.x = g.x;
        c.y = g.y;
        c.z = g.z;
        c.colorHex = 0x22e3d8;
        c.intensity = 6.2;
        c.distance = 15;
        c.distSq = dx * dx + dy * dy + dz * dz;
      }
    } else {
      for (let i = 0; i < state.structures.length && count < cap; i++) {
        const s = state.structures[i];
        if (s.kind === "CAMPFIRE" && s.fuel > 0) {
          const fuelRatio = Math.min(1, s.fuel / 45);
          const flick = computeFireFlicker(this.elapsed, s.x + s.z);
          const dx = s.x - cx;
          const dy = s.y + 1.15 - cy;
          const dz = s.z - cz;
          const c = this.lightCandidates[count++];
          c.x = s.x;
          c.y = s.y + 1.15;
          c.z = s.z;
          c.colorHex = 0xff8a30;
          c.intensity = (10 + fuelRatio * 9) * flick;
          c.distance = 18;
          c.distSq = dx * dx + dy * dy + dz * dz;
        } else if (s.kind === "FURNACE") {
          const flick = computeFireFlicker(this.elapsed, s.x * 1.3 + s.z);
          const dx = s.x - cx;
          const dy = s.y + 0.65 - cy;
          const dz = s.z - cz;
          const c = this.lightCandidates[count++];
          c.x = s.x;
          c.y = s.y + 0.65;
          c.z = s.z;
          c.colorHex = 0xff6b26;
          c.intensity = 7.5 * flick;
          c.distance = 12;
          c.distSq = dx * dx + dy * dy + dz * dz;
        }
      }

      // Feed glowing Summit Beacon into strict 4-PointLight pool when DEFENDING or LIT!
      if (state.beacon.status !== "UNLIT" && count < cap) {
        const b = state.beacon;
        const dx = b.x - cx;
        const dy = b.y + 4.5 - cy;
        const dz = b.z - cz;
        const c = this.lightCandidates[count++];
        c.x = b.x;
        c.y = b.y + 4.5;
        c.z = b.z;
        c.colorHex = b.status === "LIT" ? 0xcffafe : 0x38bdf8;
        c.intensity = b.status === "LIT" ? 26 : 20;
        c.distance = 26;
        c.distSq = dx * dx + dy * dy + dz * dz;
      }
    }

    // Partial selection sort for closest MAX_DYNAMIC_POINT_LIGHTS (zero allocations!)
    const activeLights = Math.min(MAX_DYNAMIC_POINT_LIGHTS, count);
    for (let slot = 0; slot < activeLights; slot++) {
      let bestIdx = slot;
      for (let j = slot + 1; j < count; j++) {
        if (this.lightCandidates[j].distSq < this.lightCandidates[bestIdx].distSq) {
          bestIdx = j;
        }
      }
      if (bestIdx !== slot) {
        const tmp = this.lightCandidates[slot];
        this.lightCandidates[slot] = this.lightCandidates[bestIdx];
        this.lightCandidates[bestIdx] = tmp;
      }
      const chosen = this.lightCandidates[slot];
      const pl = this.lightPool[slot];
      pl.position.set(chosen.x, chosen.y, chosen.z);
      pl.color.setHex(chosen.colorHex);
      pl.intensity = chosen.intensity;
      pl.distance = chosen.distance;
    }

    for (let slot = activeLights; slot < MAX_DYNAMIC_POINT_LIGHTS; slot++) {
      this.lightPool[slot].intensity = 0;
    }
  }

  private syncDynamicEntities(state: WorldState): void {
    const inCave = state.activeZone === "CAVE";

    if (inCave) {
      // Strictly ONLY sync Cave veins while inside Cave (zero surface CPU work!)
      this.caveSystem.syncVeins(state);
    } else {
      // 1. Hide felled trees across their exact TreeKind InstancedMesh batch (0 alloc!)
      if (this.treeBatches.size > 0) {
        this.scratchDirtyKinds.clear();
        for (let i = 0; i < state.trees.length; i++) {
          const alive = state.trees[i].alive;
          if (this.treeAliveCache[i] !== alive) {
            this.treeAliveCache[i] = alive;
            if (!alive) {
              const slotInfo = this.treeSlotLookup[i];
              const batch = slotInfo ? this.treeBatches.get(slotInfo.kind) : undefined;
              if (batch && slotInfo) {
                batch.trunkMesh.setMatrixAt(slotInfo.slot, ZERO_MATRIX);
                batch.cardsMesh.setMatrixAt(slotInfo.slot, ZERO_MATRIX);
                this.scratchDirtyKinds.add(slotInfo.kind);
              }
            }
          }
        }
        for (const kind of this.scratchDirtyKinds) {
          const batch = this.treeBatches.get(kind);
          if (batch) {
            batch.trunkMesh.instanceMatrix.needsUpdate = true;
            batch.cardsMesh.instanceMatrix.needsUpdate = true;
          }
        }
      }

      // 1b. Sync Surface Fiber, Iron Ore, Coal & Frost Crystal InstancedMeshes
      if (this.fiberInstancedMesh) {
        let dirtyFiber = false;
        for (let i = 0; i < state.fibers.length; i++) {
          const f = state.fibers[i];
          const vis = !f.harvested;
          if (this.fiberVisibleCache[i] !== vis) {
            this.fiberVisibleCache[i] = vis;
            if (vis) {
              this.tmpPos.set(f.x, f.y, f.z);
              this.tmpEuler.set(0, f.yaw, 0);
              this.tmpQuat.setFromEuler(this.tmpEuler);
              this.tmpScale.setScalar(f.scale);
              this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
              this.fiberInstancedMesh.setMatrixAt(i, this.tmpMat);
            } else {
              this.fiberInstancedMesh.setMatrixAt(i, ZERO_MATRIX);
            }
            dirtyFiber = true;
          }
        }
        if (dirtyFiber) this.fiberInstancedMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.ironVeinInstancedMesh) {
        let dirtyIron = false;
        for (let i = 0; i < state.ironVeins.length; i++) {
          const iv = state.ironVeins[i];
          const vis = !iv.depleted;
          if (this.ironVisibleCache[i] !== vis) {
            this.ironVisibleCache[i] = vis;
            if (vis) {
              this.tmpPos.set(iv.x, iv.y, iv.z);
              this.tmpEuler.set(0, iv.yaw, 0);
              this.tmpQuat.setFromEuler(this.tmpEuler);
              this.tmpScale.setScalar(iv.scale);
              this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
              this.ironVeinInstancedMesh.setMatrixAt(i, this.tmpMat);
            } else {
              this.ironVeinInstancedMesh.setMatrixAt(i, ZERO_MATRIX);
            }
            dirtyIron = true;
          }
        }
        if (dirtyIron) this.ironVeinInstancedMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.coalVeinInstancedMesh) {
        let dirtyCoal = false;
        for (let i = 0; i < state.coalVeins.length; i++) {
          const cv = state.coalVeins[i];
          const vis = !cv.depleted;
          if (this.coalVisibleCache[i] !== vis) {
            this.coalVisibleCache[i] = vis;
            if (vis) {
              this.tmpPos.set(cv.x, cv.y, cv.z);
              this.tmpEuler.set(0, cv.yaw, 0);
              this.tmpQuat.setFromEuler(this.tmpEuler);
              this.tmpScale.setScalar(cv.scale);
              this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
              this.coalVeinInstancedMesh.setMatrixAt(i, this.tmpMat);
            } else {
              this.coalVeinInstancedMesh.setMatrixAt(i, ZERO_MATRIX);
            }
            dirtyCoal = true;
          }
        }
        if (dirtyCoal) this.coalVeinInstancedMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.frostCrystalInstancedMesh) {
        let dirtyCrystal = false;
        for (let i = 0; i < state.frostCrystals.length; i++) {
          const fc = state.frostCrystals[i];
          const vis = !fc.harvested;
          if (this.frostCrystalVisibleCache[i] !== vis) {
            this.frostCrystalVisibleCache[i] = vis;
            if (vis) {
              this.tmpPos.set(fc.x, fc.y, fc.z);
              this.tmpEuler.set(0, fc.yaw, 0);
              this.tmpQuat.setFromEuler(this.tmpEuler);
              this.tmpScale.setScalar(fc.scale);
              this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
              this.frostCrystalInstancedMesh.setMatrixAt(i, this.tmpMat);
            } else {
              this.frostCrystalInstancedMesh.setMatrixAt(i, ZERO_MATRIX);
            }
            dirtyCrystal = true;
          }
        }
        if (dirtyCrystal) {
          this.frostCrystalInstancedMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // 2. Sync Boulder & Berry Bush visibility
      for (const r of state.rocks) {
        const m = this.rockVisuals.get(r.id);
        if (m) m.visible = !r.collected;
      }
      for (const b of state.berryBushes) {
        const vis = this.bushVisuals.get(b.id);
        if (vis) vis.berriesGroup.visible = b.hasBerries;
      }

      // 3. Standalone Painterly Falling Trees (0 per-frame Set alloc!)
      this.scratchFallingIds.clear();
      for (const ft of state.fallingTrees) {
        this.scratchFallingIds.add(ft.id);
        let mesh = this.fallingTreeVisuals.get(ft.id);
        if (!mesh) {
          const srcTree = state.trees.find((t) => t.id === ft.id);
          const seedOffset = srcTree?.seedOffset ?? 0;
          computeTreeInstanceColor(
            ft.kind,
            seedOffset,
            state.worldSeed,
            this.tmpColor,
            ft.y
          );
          mesh = createPainterlyFallingTree(
            this.forestAssets,
            this.env,
            ft.kind,
            this.tmpColor
          );
          const spec = TREE_ARCHETYPES[ft.kind];
          const scaleXZ = ft.trunkRadius / spec.baseTrunkRadius;
          const scaleY = ft.height / spec.baseHeight;
          mesh.position.set(ft.x, ft.y, ft.z);
          mesh.scale.set(scaleXZ, scaleY, scaleXZ);
          this.surfaceGroup.add(mesh);
          this.fallingTreeVisuals.set(ft.id, mesh);
        }
        const fp = getFallingTreeFootprint(ft);
        this.tmpAxis.set(ft.fallDirZ, 0, -ft.fallDirX).normalize();
        this.tmpTiltQuat.setFromAxisAngle(this.tmpAxis, fp.tiltAngle);
        this.tmpEuler.set(ft.leanX, ft.yaw, ft.leanZ, "YXZ");
        this.tmpYawQuat.setFromEuler(this.tmpEuler);
        mesh.quaternion.copy(this.tmpTiltQuat).multiply(this.tmpYawQuat);
      }
      for (const [id, mesh] of this.fallingTreeVisuals.entries()) {
        if (!this.scratchFallingIds.has(id)) {
          this.surfaceGroup.remove(mesh);
          disposeFallingTreeGroup(mesh);
          this.fallingTreeVisuals.delete(id);
        }
      }
    }

    // 4. Loose Resource Drops (parented to surfaceGroup or caveGroup -> ZERO recreation on zone swap!)
    this.scratchDropIds.clear();
    for (const d of state.drops) {
      this.scratchDropIds.add(d.id);
      if (d.zone !== state.activeZone) continue;
      let entry = this.dropVisuals.get(d.id);
      if (!entry) {
        const mesh = createDropMesh(
          d.kind,
          this.woodMat,
          d.kind === "COAL" ? this.coalVeinMat : this.dropStoneMat,
          this.berryMat,
          this.fiberMat,
          this.ironVeinMat,
          this.hideMat,
          this.meatMat,
          this.frostCrystalMat
        );
        const targetGroup =
          d.zone === "CAVE" ? this.caveSystem.caveGroup : this.surfaceGroup;
        targetGroup.add(mesh);
        entry = { zone: d.zone, mesh };
        this.dropVisuals.set(d.id, entry);
      }
      entry.mesh.position.set(
        d.x,
        d.y + Math.sin(this.elapsed * 3.5 + d.x) * 0.04,
        d.z
      );
      entry.mesh.rotation.y = this.elapsed * 0.9 + d.z;
    }
    for (const [id, entry] of this.dropVisuals.entries()) {
      if (!this.scratchDropIds.has(id)) {
        entry.mesh.parent?.remove(entry.mesh);
        this.dropVisuals.delete(id);
      }
    }

    // 5. Built Structures (Fences, Stone Walls & Spike Traps batched via 3 InstancedMeshes!)
    if (!inCave) {
      const campTpl = this.loadedAssets?.campfireTemplate ?? null;
      this.scratchCampIds.clear();
      this.scratchStructIds.clear();

      let fenceCount = 0;
      let stoneWallCount = 0;
      let trapCount = 0;
      let sigHash = state.structures.length * 31;

      for (let i = 0; i < state.structures.length; i++) {
        const s = state.structures[i];
        if (
          s.kind === "FENCE" ||
          s.kind === "STONE_WALL" ||
          s.kind === "SPIKE_TRAP"
        ) {
          const kindTag =
            s.kind === "FENCE" ? 1 : s.kind === "STONE_WALL" ? 2 : 3;
          sigHash =
            (sigHash * 33 +
              kindTag * 131 +
              Math.round(s.x * 10) +
              Math.round(s.z * 10) +
              Math.round(s.yaw * 100) +
              Math.round(s.hp)) |
            0;
        }
      }
      const rebuildBatchedDefenses =
        state.structures.length !== this.instancedStructCount ||
        sigHash !== this.instancedStructHash;

      for (const s of state.structures) {
        if (s.kind === "CAMPFIRE") {
          this.scratchCampIds.add(s.id);
          let vis = this.campfireVisuals.get(s.id);
          if (!vis) {
            vis = createCampfireVisual(this.dropStoneMat, this.woodMat, campTpl);
            vis.root.position.set(s.x, s.y, s.z);
            vis.root.rotation.y = s.yaw;
            this.surfaceGroup.add(vis.root);
            this.campfireVisuals.set(s.id, vis);
          }
          const fuelRatio = Math.min(1, s.fuel / 45);
          const lit = s.fuel > 0;
          vis.flameGroup.visible = lit;
          if (lit) {
            const flicker = computeFireFlicker(this.elapsed, s.x + s.z);
            vis.flameGroup.scale.set(
              0.72 + fuelRatio * 0.35,
              (0.68 + fuelRatio * 0.45) * flicker,
              0.72 + fuelRatio * 0.35
            );
          }
        } else if (
          s.kind === "FENCE" ||
          s.kind === "STONE_WALL" ||
          s.kind === "SPIKE_TRAP"
        ) {
          if (rebuildBatchedDefenses) {
            const hpRatio = s.hp / Math.max(1, s.maxHp);
            const damageLean =
              s.kind !== "SPIKE_TRAP" && hpRatio < 0.55
                ? (1 - hpRatio) * 0.14
                : 0;
            this.tmpPos.set(s.x, s.y, s.z);
            this.tmpEuler.set(0, s.yaw, damageLean, "YXZ");
            this.tmpQuat.setFromEuler(this.tmpEuler);
            this.tmpScale.set(1, 1, 1);
            this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
            if (s.kind === "FENCE" && fenceCount < MAX_STRUCTURES) {
              this.fenceInstancedMesh.setMatrixAt(fenceCount++, this.tmpMat);
            } else if (s.kind === "STONE_WALL" && stoneWallCount < MAX_STRUCTURES) {
              this.stoneWallInstancedMesh.setMatrixAt(
                stoneWallCount++,
                this.tmpMat
              );
            } else if (s.kind === "SPIKE_TRAP" && trapCount < MAX_STRUCTURES) {
              this.spikeTrapInstancedMesh.setMatrixAt(trapCount++, this.tmpMat);
            }
          }
        } else {
          this.scratchStructIds.add(s.id);
          let mesh = this.structureVisuals.get(s.id);
          if (!mesh) {
            if (s.kind === "WORKBENCH") {
              mesh = createWorkbenchMesh(
                this.woodMat,
                this.darkWoodMat,
                this.ironVeinMat
              );
            } else if (s.kind === "FURNACE") {
              mesh = createFurnaceMesh(this.darkStoneMat).root;
            } else if (s.kind === "SHELTER") {
              mesh = createShelterMesh(this.woodMat, this.hideMat);
            } else {
              mesh = createFenceMesh(this.woodMat, null);
            }
            mesh.position.set(s.x, s.y, s.z);
            mesh.rotation.y = s.yaw;
            this.surfaceGroup.add(mesh);
            this.structureVisuals.set(s.id, mesh);
          }
        }
      }

      if (rebuildBatchedDefenses) {
        this.instancedStructCount = state.structures.length;
        this.instancedStructHash = sigHash;
        this.fenceInstancedMesh.count = fenceCount;
        this.fenceInstancedMesh.instanceMatrix.needsUpdate = true;
        this.stoneWallInstancedMesh.count = stoneWallCount;
        this.stoneWallInstancedMesh.instanceMatrix.needsUpdate = true;
        this.spikeTrapInstancedMesh.count = trapCount;
        this.spikeTrapInstancedMesh.instanceMatrix.needsUpdate = true;
      }

      for (const [id, vis] of this.campfireVisuals.entries()) {
        if (!this.scratchCampIds.has(id)) {
          this.surfaceGroup.remove(vis.root);
          this.campfireVisuals.delete(id);
        }
      }
      for (const [id, mesh] of this.structureVisuals.entries()) {
        if (!this.scratchStructIds.has(id)) {
          this.surfaceGroup.remove(mesh);
          this.structureVisuals.delete(id);
        }
      }
    }

    // 6. Monsters (Surface Stalker/FrostWolf in surfaceGroup; Cave Brute in caveGroup -> ZERO leak on zone swap!)
    const stalkerTpl = this.loadedAssets?.stalkerTemplate ?? null;
    this.scratchMonsterIds.clear();
    for (const m of state.monsters) {
      this.scratchMonsterIds.add(m.id);
      if (m.zone !== state.activeZone) continue;

      let entry = this.monsterVisuals.get(m.id);
      if (!entry || entry.kind !== m.kind) {
        if (entry) entry.rig.root.parent?.remove(entry.rig.root);
        const rig =
          m.kind === "ALPHA_STALKER"
            ? createAlphaStalkerRig(this.env)
            : m.kind === "CAVE_BRUTE"
              ? createCaveBruteRig(this.env)
              : m.kind === "FROST_WOLF"
                ? createFrostWolfRig(this.env)
                : createMonsterRig(this.env, stalkerTpl);
        const targetGroup =
          m.zone === "CAVE" ? this.caveSystem.caveGroup : this.surfaceGroup;
        targetGroup.add(rig.root);
        entry = { zone: m.zone, kind: m.kind, rig };
        this.monsterVisuals.set(m.id, entry);
      }
      const rig = entry.rig;
      const isWolf = m.kind === "FROST_WOLF";
      const isBrute = m.kind === "CAVE_BRUTE";
      const isSweepWindup =
        m.attackPhase === "WINDUP" && m.attackPattern === "SWEEP";
      rig.root.position.set(m.x, m.y, m.z);
      rig.root.rotation.y =
        m.attackPhase === "STRIKE" && m.attackPattern === "SWEEP"
          ? m.yaw + (1 - m.attackPhaseTimer / 0.16) * Math.PI * 2
          : m.yaw;

      const stride =
        Math.sin(this.elapsed * (isWolf ? 12.5 : isBrute ? 6.5 : 9.5) + m.x) *
        (isBrute ? 0.42 : 0.65);
      if (m.staggerTimer > 0) {
        rig.leftLeg.rotation.x = 0.18;
        rig.rightLeg.rotation.x = -0.18;
        rig.torso.rotation.x = -0.34;
        rig.torso.rotation.z = Math.sin(this.elapsed * 16) * 0.16;
        rig.leftArm.rotation.x = -0.65;
        rig.rightArm.rotation.x = -0.55;
        rig.leftArm.rotation.z = 0;
        rig.rightArm.rotation.z = 0;
      } else if (isSweepWindup) {
        // Wide outstretched arms coiling for 360 ground sweep!
        rig.leftLeg.rotation.x = 0.2;
        rig.rightLeg.rotation.x = -0.2;
        rig.torso.rotation.x = 0.14;
        rig.torso.rotation.z = 0;
        rig.leftArm.rotation.x = -0.3;
        rig.rightArm.rotation.x = -0.3;
        rig.leftArm.rotation.z = 1.35;
        rig.rightArm.rotation.z = -1.35;
      } else if (m.attackPhase === "WINDUP") {
        // Unmistakable overhead telegraph for crisp Timed Parry!
        rig.leftLeg.rotation.x = 0.25;
        rig.rightLeg.rotation.x = -0.25;
        rig.torso.rotation.x = isWolf ? -0.45 : m.isBoss ? -0.32 : -0.22;
        rig.torso.rotation.z = 0;
        rig.leftArm.rotation.x = isWolf ? -1.45 : m.isBoss ? -2.85 : -2.55;
        rig.rightArm.rotation.x = isWolf ? -1.55 : m.isBoss ? -2.85 : -2.65;
        rig.leftArm.rotation.z = 0;
        rig.rightArm.rotation.z = 0;
      } else if (m.attackPhase === "STRIKE" || m.attackAnimTimer > 0) {
        const swipe = Math.sin(
          (Math.max(0.01, m.attackAnimTimer) / 0.34) * Math.PI
        );
        rig.torso.rotation.x = (isWolf || m.isBoss ? 0.42 : 0.32) * swipe;
        rig.torso.rotation.z = 0;
        rig.leftArm.rotation.x = -1.5 * swipe - 0.25;
        rig.rightArm.rotation.x = -1.65 * swipe - 0.25;
        rig.leftArm.rotation.z = 0;
        rig.rightArm.rotation.z = 0;
      } else if (m.aiState === "FLEE_LIGHT") {
        rig.torso.rotation.x = 0;
        rig.torso.rotation.z = 0;
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
        rig.leftArm.rotation.x = isWolf ? -stride : -0.9;
        rig.rightArm.rotation.x = isWolf ? stride : -0.9;
        rig.leftArm.rotation.z = 0;
        rig.rightArm.rotation.z = 0;
      } else {
        rig.torso.rotation.x = 0;
        rig.torso.rotation.z = 0;
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
        rig.leftArm.rotation.x = isWolf ? -stride * 0.9 : -0.35 - stride * 0.4;
        rig.rightArm.rotation.x = isWolf ? stride * 0.9 : -0.35 + stride * 0.4;
        rig.leftArm.rotation.z = 0;
        rig.rightArm.rotation.z = 0;
      }

      let mode: MonsterVisualMode = "NONE";
      if (m.hitFlashTimer > 0) mode = "HIT";
      else if (m.attackPhase === "WINDUP") mode = "WINDUP";
      else if (m.staggerTimer > 0) mode = "STAGGERED";
      else if (m.armorBrokenTimer > 0) mode = "ARMOR_BROKEN";
      rig.setVisualMode(mode);
    }
    for (const [id, entry] of this.monsterVisuals.entries()) {
      if (!this.scratchMonsterIds.has(id)) {
        entry.rig.root.parent?.remove(entry.rig.root);
        this.monsterVisuals.delete(id);
      }
    }

    // 7. Blueprint Placement Ghost (all 7 PlacementKinds)
    const bp = state.blueprintPreview;
    for (const [kind, ghost] of this.blueprintGhosts.entries()) {
      if (bp && bp.kind === kind) {
        ghost.root.visible = true;
        ghost.root.position.set(bp.x, bp.y, bp.z);
        ghost.root.rotation.y = bp.yaw;
        ghost.material.color.setHex(bp.valid ? 0x34d399 : 0xef4444);
      } else {
        ghost.root.visible = false;
      }
    }
  }

  private updatePlayerAndCamera(
    state: WorldState,
    cameraMode: CameraMode,
    tpsCamDist: number,
    dt: number
  ): void {
    const p = state.player;
    const isTitle = state.phase === "TITLE";

    if (isTitle) {
      // Clean scenic establishing shot looking past the sunlit survivor & pines to the misty Hanoi skyline
      this.playerRig.bodyGroup.visible = true;
      this.playerRig.fpsViewmodel.visible = false;
      const spawnY = getGroundHeight(0, 0);
      this.playerRig.root.position.set(0, spawnY, 0);
      this.playerRig.root.rotation.y = Math.PI + 0.15;
      this.playerRig.leftLeg.rotation.x = 0;
      this.playerRig.rightLeg.rotation.x = 0;
      this.playerRig.tpsRightArm.rotation.x = -0.15;
      this.playerRig.tpsLeftArm.rotation.x = 0.08;
      this.env.uTorchInt.value = 0;

      const orbit = Math.sin(this.elapsed * 0.14) * 0.34;
      const camX = 1.6 + Math.sin(orbit) * 4.2;
      const camZ = 4.6 + Math.cos(orbit) * 0.8;
      const camY = getGroundHeight(camX, camZ) + 2.85;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(0, spawnY + 1.55, -28);
      this.sky.updateCameraPosition(this.camera.position);
      this.updateDynamicLightPool(state, this.tmpTorchPos, false);
      return;
    }

    const walkFreq = p.isSprinting ? 12.5 : p.isBlocking ? 5.5 : 8.5;
    const stride = p.isMoving && p.grounded ? Math.sin(this.elapsed * walkFreq) : 0;
    const swingNorm =
      p.swingTimer > 0 ? 1 - p.swingTimer / p.swingDuration : 0;
    const swingArc = swingNorm > 0 ? Math.sin(swingNorm * Math.PI) : 0;
    const chargeNorm = Math.min(1, p.chargeTime / HEAVY_CHARGE_THRESHOLD);
    const isSpear = p.activeSlot === 3 && p.spearTier !== "none";
    const hasShield = p.shieldTier !== "none";

    // Sync active weapon, shield & handheld light gear + shader bounce
    const torchOn = p.hasTorch && p.torchLit;
    const torchFlicker = computeFireFlicker(this.elapsed, 3.1);
    syncPlayerRigGear(this.playerRig, p, torchFlicker);
    this.env.uTorchInt.value = torchOn
      ? (p.lightGear === "lantern" ? 1.45 : 1.15) * torchFlicker
      : 0;

    this.playerRig.root.position.set(p.x, p.y, p.z);
    this.playerRig.root.rotation.y = Math.atan2(
      Math.sin(p.yaw),
      -Math.cos(p.yaw)
    );

    const pose = computeCameraPose(state, cameraMode, tpsCamDist);
    const shake = this.gpuParticles.sampleCameraShake(dt);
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
    this.sky.updateCameraPosition(this.camera.position);

    if (cameraMode === "FPS") {
      this.playerRig.bodyGroup.visible = false;
      this.playerRig.fpsViewmodel.visible = true;

      if (p.isBlocking) {
        if (hasShield) {
          // Raise shield squarely into left-center defensive guard!
          this.playerRig.fpsOffhandPivot.position.set(-0.15, -0.18, -0.44);
          this.playerRig.fpsOffhandPivot.rotation.set(0.08, 0.35, -0.06);
          this.playerRig.fpsAxePivot.position.set(0.4, -0.4, -0.58);
          this.playerRig.fpsAxePivot.rotation.set(0.12, 0.1, -0.2);
        } else {
          // Cross-guard weapon horizontally across center view when blocking without shield
          this.playerRig.fpsAxePivot.position.set(0.08, -0.2, -0.46);
          this.playerRig.fpsAxePivot.rotation.set(-0.22, 0.45, 1.05);
          this.playerRig.fpsOffhandPivot.position.set(-0.38, -0.4, -0.58);
          this.playerRig.fpsOffhandPivot.rotation.set(0, 0, 0);
        }
      } else {
        // Normal idle / Heavy Attack pull-back charge / Swing or Spear Thrust
        const heavyBoost = p.swingIsHeavy ? 1.25 : 1.0;
        if (isSpear) {
          this.playerRig.fpsAxePivot.position.set(
            0.34 - swingArc * 0.08,
            -0.32 - Math.abs(stride) * 0.02 + chargeNorm * 0.04,
            -0.54 + chargeNorm * 0.16 - swingArc * 0.38 * heavyBoost
          );
          this.playerRig.fpsAxePivot.rotation.set(
            -swingArc * 0.15,
            0,
            0.06
          );
        } else {
          this.playerRig.fpsAxePivot.position.set(
            0.36 - swingArc * 0.14 + chargeNorm * 0.08,
            -0.34 - Math.abs(stride) * 0.025 + swingArc * 0.06 + chargeNorm * 0.12,
            -0.58 - swingArc * 0.16 * heavyBoost + chargeNorm * 0.08
          );
          this.playerRig.fpsAxePivot.rotation.set(
            -swingArc * 1.22 * heavyBoost + chargeNorm * 0.58,
            swingArc * 0.35,
            swingArc * 0.32 - chargeNorm * 0.25
          );
        }
        this.playerRig.fpsOffhandPivot.position.set(
          -0.36,
          -0.36 + stride * 0.024,
          -0.56
        );
        this.playerRig.fpsOffhandPivot.rotation.set(0, 0, 0);
      }

      const leftX = -Math.cos(p.yaw) * 0.45 + Math.sin(p.yaw) * 0.5;
      const leftZ = -Math.sin(p.yaw) * 0.45 - Math.cos(p.yaw) * 0.5;
      this.tmpTorchPos.set(p.x + leftX, pose.camY + 0.15, p.z + leftZ);
    } else {
      this.playerRig.bodyGroup.visible = true;
      this.playerRig.fpsViewmodel.visible = false;

      this.playerRig.leftLeg.rotation.x = stride * 0.55;
      this.playerRig.rightLeg.rotation.x = -stride * 0.55;

      if (p.isBlocking) {
        // Clear TPS guard pose: Shield arm raised forward OR Weapon arm braced high!
        this.playerRig.tpsLeftArm.rotation.x = hasShield ? -1.35 : -0.75;
        this.playerRig.tpsRightArm.rotation.x = hasShield ? -0.45 : -1.25;
      } else {
        this.playerRig.tpsRightArm.rotation.x =
          swingArc > 0
            ? -1.52 * swingArc - 0.25
            : chargeNorm > 0
              ? -1.75 * chargeNorm - 0.2
              : -stride * 0.35;
        this.playerRig.tpsLeftArm.rotation.x = torchOn ? -0.95 : stride * 0.35;
      }

      this.tmpTorchPos.set(
        p.x - rightX * 0.4,
        p.y + 1.55,
        p.z - rightZ * 0.4
      );
    }

    this.env.uTorchPos.value.copy(this.tmpTorchPos);
    this.updateDynamicLightPool(state, this.tmpTorchPos, torchOn);
  }

  /**
   * Throttled Distant Prop Shadow Culling (> 45m, 0 allocations):
   * Cuts distant rock/bush/structure shadow-map draw overhead on expanded 108m map.
   */
  private updatePropShadowCulling(state: WorldState, dt: number): void {
    this.shadowCullAccum += dt;
    if (this.shadowCullAccum < 0.65) return;
    this.shadowCullAccum = 0;

    const shadowsOn = GRAPHICS_PRESETS[this.graphicsQuality].shadowsEnabled;
    const maxDistSq = PROP_SHADOW_CULL_DIST * PROP_SHADOW_CULL_DIST;
    const px = state.player.x;
    const pz = state.player.z;

    for (const obj of this.rockVisuals.values()) {
      if (!obj.visible) continue;
      const dx = obj.position.x - px;
      const dz = obj.position.z - pz;
      const near = shadowsOn && dx * dx + dz * dz <= maxDistSq;
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = near;
      }
    }

    for (const vis of this.bushVisuals.values()) {
      const dx = vis.root.position.x - px;
      const dz = vis.root.position.z - pz;
      const near = shadowsOn && dx * dx + dz * dz <= maxDistSq;
      const ch = vis.root.children;
      for (let i = 0; i < ch.length; i++) {
        if (ch[i] instanceof THREE.Mesh) {
          ch[i].castShadow = near;
        }
      }
    }

    for (const mesh of this.structureVisuals.values()) {
      const dx = mesh.position.x - px;
      const dz = mesh.position.z - pz;
      const near = shadowsOn && dx * dx + dz * dz <= maxDistSq;
      const ch = mesh.children;
      for (let i = 0; i < ch.length; i++) {
        if (ch[i] instanceof THREE.Mesh) {
          ch[i].castShadow = near;
        }
      }
    }
  }

  public renderFrame(
    state: WorldState,
    cameraMode: CameraMode,
    tpsCamDist: number,
    dt: number
  ): void {
    this.elapsed += dt;
    this.lastKnownWorld = state;

    // Enforce strict zero-overlap visibility & skip all updates for the hidden zone!
    const inCave = state.activeZone === "CAVE";
    this.surfaceGroup.visible = !inCave;
    this.caveSystem.caveGroup.visible = inCave;

    this.updateAtmosphereAndFireUniforms(state);
    this.syncDynamicEntities(state);

    if (inCave) {
      this.caveSystem.updateVisuals(this.elapsed);
    } else {
      this.stoneAltar.runeRing.rotation.z = this.elapsed * 0.45;
      this.summitBeacon.update(state.beacon, this.elapsed);
      this.snowfall.update(
        state.player.x,
        state.player.y,
        state.player.z,
        state.player.nearShelter,
        this.graphicsQuality
      );
      this.updatePropShadowCulling(state, dt);
      this.groundAndGrass.update(state);
    }
    this.bossSweepTelegraph.update(state, this.elapsed);

    this.updatePlayerAndCamera(state, cameraMode, tpsCamDist, dt);

    const torchLit =
      state.phase === "PLAYING" && state.player.hasTorch && state.player.torchLit;
    this.gpuParticles.update(
      state,
      this.tmpTorchPos,
      torchLit,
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
    this.bloomPass.setSize(
      Math.max(1, Math.floor(w / 2)),
      Math.max(1, Math.floor(h / 2))
    );
  }

  public dispose(): void {
    window.removeEventListener("resize", this.handleResizeBound);

    this.surfaceGroup.remove(this.sky.dome, this.sky.mountainRing);
    this.surfaceGroup.remove(this.groundAndGrass.group);
    for (const batch of this.treeBatches.values()) {
      this.surfaceGroup.remove(batch.trunkMesh, batch.cardsMesh);
      batch.trunkMesh.dispose();
      batch.cardsMesh.dispose();
    }
    this.treeBatches.clear();

    if (this.fiberInstancedMesh) {
      this.surfaceGroup.remove(this.fiberInstancedMesh);
      this.fiberInstancedMesh.dispose();
      this.fiberInstancedMesh = null;
    }
    if (this.ironVeinInstancedMesh) {
      this.surfaceGroup.remove(this.ironVeinInstancedMesh);
      this.ironVeinInstancedMesh.dispose();
      this.ironVeinInstancedMesh = null;
    }
    if (this.coalVeinInstancedMesh) {
      this.surfaceGroup.remove(this.coalVeinInstancedMesh);
      this.coalVeinInstancedMesh.dispose();
      this.coalVeinInstancedMesh = null;
    }
    if (this.frostCrystalInstancedMesh) {
      this.surfaceGroup.remove(this.frostCrystalInstancedMesh);
      this.frostCrystalInstancedMesh.dispose();
      this.frostCrystalInstancedMesh = null;
    }

    for (const pl of this.lightPool) {
      this.scene.remove(pl);
    }
    this.lightPool.length = 0;

    this.surfaceGroup.remove(
      this.summitBeacon.root,
      this.snowfall.points,
      this.surfaceCaveMouth,
      this.stoneAltar.root,
      this.fenceInstancedMesh,
      this.stoneWallInstancedMesh,
      this.spikeTrapInstancedMesh
    );
    this.scene.remove(
      this.surfaceGroup,
      this.caveSystem.caveGroup,
      this.bossSweepTelegraph.group
    );
    this.stoneAltar.dispose();
    this.bossSweepTelegraph.dispose();
    this.fenceInstancedMesh.dispose();
    this.stoneWallInstancedMesh.dispose();
    this.spikeTrapInstancedMesh.dispose();
    this.fenceMergedGeo.dispose();
    this.stoneWallMergedGeo.dispose();
    this.spikeTrapMergedGeo.dispose();
    this.caveSystem.dispose();
    this.summitBeacon.dispose();
    this.snowfall.dispose();
    this.gpuParticles.dispose();
    this.groundAndGrass.dispose();
    this.sky.dispose();
    this.boulders.dispose();
    this.forestAssets.dispose();
    this.skylineMat.dispose();
    this.bushCardsGeo.dispose();
    this.bushCardsMat.dispose();
    this.fiberGeo.dispose();
    this.fiberMat.dispose();
    this.ironVeinGeo.dispose();
    this.ironVeinMat.dispose();
    this.coalVeinGeo.dispose();
    this.coalVeinMat.dispose();
    this.frostCrystalGeo.dispose();
    this.frostCrystalMat.dispose();
    this.berryMat.dispose();
    this.berryDarkMat.dispose();
    this.woodMat.dispose();
    this.darkWoodMat.dispose();
    this.dropStoneMat.dispose();
    this.darkStoneMat.dispose();
    this.hideMat.dispose();
    this.meatMat.dispose();

    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.renderPass.dispose();
    this.composer.dispose();

    if (this.loadedAssets) {
      this.loadedAssets.dispose();
      this.loadedAssets = null;
    }
    this.scene.environment = null;

    for (const ft of this.fallingTreeVisuals.values()) {
      disposeFallingTreeGroup(ft);
    }
    this.fallingTreeVisuals.clear();
    this.rockVisuals.clear();
    this.bushVisuals.clear();
    this.dropVisuals.clear();
    this.campfireVisuals.clear();
    this.structureVisuals.clear();
    this.monsterVisuals.clear();
    this.blueprintGhosts.clear();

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
