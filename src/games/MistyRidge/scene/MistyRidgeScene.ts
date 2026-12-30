import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GRAPHICS_PRESETS, TREE_ARCHETYPES, TREE_KIND_ORDER } from "../constants";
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
  TreeKind,
  WorldState,
} from "../types";
import {
  type BerryBushVisual,
  type CampfireVisual,
  type MonsterRig,
  type PlayerRig,
  createBerryBushCardGeometry,
  createBerryBushVisual,
  createBlueprintGhost,
  createCampfireVisual,
  createDropMesh,
  createFenceMesh,
  createMonsterRig,
  createPlayerRig,
} from "./assetFactory";
import type { LoadedAssetPack } from "./assetLoader";
import { type BoulderAssetPack, createPainterlyBoulders } from "./boulderBuilder";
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
import { createSkylineBuildingTextures } from "./textures";

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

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
  private readonly sky: PainterlySkySystem;
  private readonly groundAndGrass: GroundAndGrassSystem;
  private readonly boulders: BoulderAssetPack;
  private readonly gpuParticles: MistyRidgeGpuParticles;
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

  // Shared painterly entity materials & rosette berry-bush geometry
  private readonly bushCardsGeo: THREE.BufferGeometry;
  private readonly bushCardsMat: THREE.ShaderMaterial;
  private readonly berryMat: THREE.ShaderMaterial;
  private readonly berryDarkMat: THREE.ShaderMaterial;
  private readonly woodMat: THREE.ShaderMaterial;
  private readonly dropStoneMat: THREE.ShaderMaterial;

  // 5-Archetype InstancedMesh Forest grouped by TreeKind (Trunks + Dense 2-Layer Rosette Leaf Cards — NO solid cores!)
  private readonly treeBatches = new Map<
    TreeKind,
    {
      trunkMesh: THREE.InstancedMesh;
      cardsMesh: THREE.InstancedMesh;
    }
  >();
  private treeSlotLookup: Array<{ kind: TreeKind; slot: number }> = [];
  private treeAliveCache: boolean[] = [];

  private readonly rockVisuals = new Map<string, THREE.Object3D>();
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

  // Scratch math objects (0 per-frame allocations)
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpTiltQuat = new THREE.Quaternion();
  private readonly tmpYawQuat = new THREE.Quaternion();
  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpColor = new THREE.Color();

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

    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.12, 420);
    this.scene.add(this.camera);

    // Shared Painterly Uniform Bus
    this.env = createPainterlyEnvUniforms();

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
    this.hemiLight = new THREE.HemisphereLight(0xa9d2e0, 0x5b7c8a, 1.05);
    this.scene.add(this.hemiLight);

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

    // 2. Sky Dome & Distant Misty Mountain Ridge
    this.sky = createPainterlySky(this.env);
    this.scene.add(this.sky.dome, this.sky.mountainRing);

    // 3. Painterly Lawn, 3D Phyllotaxis Grass, Ferns, Wildflowers & Night Mushrooms
    this.groundAndGrass = createGroundAndGrassSystem(
      this.env,
      initialWorld,
      initialQuality
    );
    this.scene.add(this.groundAndGrass.group);

    // 4. Multi-Frequency Voronoi Triplanar Mossy Boulders
    this.boulders = createPainterlyBoulders(this.env);

    // 5. 5-Archetype Painterly Forest Prototypes (Curved Trunks + Branches + Dense 2-Layer Rosette Leaf Cards)
    this.forestAssets = createPainterlyForestAssets(this.env, initialQuality);

    // 6. Shared Painterly Entity Materials & Rosette Berry-Bush Cards
    this.bushCardsGeo = createBerryBushCardGeometry();
    this.bushCardsMat = createRosetteFoliageMaterial(
      this.env,
      this.forestAssets.atlasTex,
      {
        windScale: 0.52,
        fallbackTintHex: 0x8fd189,
      }
    );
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
    this.dropStoneMat = createPainterlyEntityMaterial(this.env, {
      colorHex: 0x767874,
      rimColorHex: 0xdce6ed,
      rimStrength: 0.28,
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

    // 8. Unified Stylized Painterly Survivor Rig (with Fresnel Rim + Torch Bounce)
    this.playerRig = createPlayerRig(this.env);
    this.scene.add(this.playerRig.root);
    this.camera.add(this.playerRig.fpsViewmodel);
    this.scene.add(this.playerRig.torchLight);

    // 9. Blueprint Preview Ghosts
    this.blueprintCampfire = createBlueprintGhost("CAMPFIRE");
    this.blueprintCampfire.root.visible = false;
    this.scene.add(this.blueprintCampfire.root);

    this.blueprintFence = createBlueprintGhost("FENCE");
    this.blueprintFence.root.visible = false;
    this.scene.add(this.blueprintFence.root);

    // 10. GPU Drag/Gravity Particles, Skirt Bursts, Pollen/Fireflies & Camera Shake
    this.gpuParticles = new MistyRidgeGpuParticles(
      this.scene,
      this.env,
      initialQuality,
      cameraShakeEnabled
    );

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
    crownMesh.castShadow = false;
    crownMesh.receiveShadow = false;
    spireMesh.castShadow = false;
    spireMesh.receiveShadow = false;

    const dummy = new THREE.Object3D();

    for (let i = 0; i < towerCount; i++) {
      const spreadX = (i / (towerCount - 1) - 0.5) * 300 + (rng() - 0.5) * 14;
      const depthZ = -175 - rng() * 58;
      const nearLandmark = Math.abs(spreadX + 12) < 44;
      const width = 5.0 + rng() * 6.5;
      const depth = 5.0 + rng() * 6.5;
      const height = nearLandmark ? 34 + rng() * 34 : 18 + rng() * 26;
      const rotY = (rng() - 0.5) * 0.22;
      const baseY = -15.5;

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
    this.scene.add(shaftMesh, crownMesh, spireMesh);
  }

  /** Rebuilds 5-Archetype InstancedMesh Forest + Granite Boulders + Rosette Berry Bushes */
  public rebuildWorldNodes(world: WorldState): void {
    this.lastKnownWorld = world;

    for (const batch of this.treeBatches.values()) {
      this.scene.remove(batch.trunkMesh, batch.cardsMesh);
      batch.trunkMesh.dispose();
      batch.cardsMesh.dispose();
    }
    this.treeBatches.clear();

    for (const obj of this.rockVisuals.values()) this.scene.remove(obj);
    this.rockVisuals.clear();
    for (const b of this.bushVisuals.values()) this.scene.remove(b.root);
    this.bushVisuals.clear();
    for (const ft of this.fallingTreeVisuals.values()) {
      this.scene.remove(ft);
      disposeFallingTreeGroup(ft);
    }
    this.fallingTreeVisuals.clear();
    for (const d of this.dropVisuals.values()) this.scene.remove(d);
    this.dropVisuals.clear();
    for (const c of this.campfireVisuals.values()) this.scene.remove(c.root);
    this.campfireVisuals.clear();
    for (const f of this.fenceVisuals.values()) this.scene.remove(f);
    this.fenceVisuals.clear();
    for (const m of this.monsterVisuals.values()) this.scene.remove(m.root);
    this.monsterVisuals.clear();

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

      const cardsMesh = new THREE.InstancedMesh(
        proto.cardsGeo,
        this.forestAssets.cardsMat,
        indices.length
      );
      cardsMesh.castShadow = true;
      cardsMesh.receiveShadow = true;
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
          this.tmpColor
        );
        cardsMesh.setColorAt(slot, this.tmpColor);
      }

      trunkMesh.instanceMatrix.needsUpdate = true;
      cardsMesh.instanceMatrix.needsUpdate = true;
      if (cardsMesh.instanceColor) cardsMesh.instanceColor.needsUpdate = true;

      this.treeBatches.set(kind, { trunkMesh, cardsMesh });
      this.scene.add(trunkMesh, cardsMesh);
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
      this.scene.add(obj);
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
      this.scene.add(vis.root);
      this.bushVisuals.set(b.id, vis);
    }

    // 4. Sync grass suppression & flora around new world seed
    this.groundAndGrass.rebuildFlora(world);
  }

  public spawnEvents(events: SurvivalEvent[]): void {
    this.gpuParticles.handleEvents(events);
  }

  private updateAtmosphereAndFireUniforms(state: WorldState): void {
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

  private syncDynamicEntities(state: WorldState): void {
    // 1. Hide felled trees across their exact TreeKind InstancedMesh batch
    if (this.treeBatches.size > 0) {
      const dirtyKinds = new Set<TreeKind>();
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
              dirtyKinds.add(slotInfo.kind);
            }
          }
        }
      }
      for (const kind of dirtyKinds) {
        const batch = this.treeBatches.get(kind);
        if (batch) {
          batch.trunkMesh.instanceMatrix.needsUpdate = true;
          batch.cardsMesh.instanceMatrix.needsUpdate = true;
        }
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

    // 3. Standalone Painterly Falling Trees (exact archetype, height, girth, lean & tint!)
    const activeFallingIds = new Set<string>();
    for (const ft of state.fallingTrees) {
      activeFallingIds.add(ft.id);
      let mesh = this.fallingTreeVisuals.get(ft.id);
      if (!mesh) {
        const srcTree = state.trees.find((t) => t.id === ft.id);
        const seedOffset = srcTree?.seedOffset ?? 0;
        computeTreeInstanceColor(
          ft.kind,
          seedOffset,
          state.worldSeed,
          this.tmpColor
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
        this.scene.add(mesh);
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
      if (!activeFallingIds.has(id)) {
        this.scene.remove(mesh);
        disposeFallingTreeGroup(mesh);
        this.fallingTreeVisuals.delete(id);
      }
    }

    // 4. Loose Resource Drops on Ground
    const activeDropIds = new Set<string>();
    for (const d of state.drops) {
      activeDropIds.add(d.id);
      let mesh = this.dropVisuals.get(d.id);
      if (!mesh) {
        mesh = createDropMesh(
          d.kind,
          this.woodMat,
          this.dropStoneMat,
          this.berryMat
        );
        this.scene.add(mesh);
        this.dropVisuals.set(d.id, mesh);
      }
      mesh.position.set(
        d.x,
        d.y + Math.sin(this.elapsed * 3.5 + d.x) * 0.04,
        d.z
      );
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
          vis = createCampfireVisual(this.dropStoneMat, this.woodMat, campTpl);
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
            0.72 + fuelRatio * 0.35,
            (0.68 + fuelRatio * 0.45) * flicker,
            0.72 + fuelRatio * 0.35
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
        rig = createMonsterRig(this.env, stalkerTpl);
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

      rig.setHitFlash(m.hitFlashTimer > 0);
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
      this.playerRig.torchLight.intensity = 0;
      this.env.uTorchInt.value = 0;

      const orbit = Math.sin(this.elapsed * 0.14) * 0.34;
      const camX = 1.6 + Math.sin(orbit) * 4.2;
      const camZ = 4.6 + Math.cos(orbit) * 0.8;
      const camY = getGroundHeight(camX, camZ) + 2.85;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(0, spawnY + 1.55, -28);
      this.sky.updateCameraPosition(this.camera.position);
      return;
    }

    const walkFreq = p.isSprinting ? 12.5 : 8.5;
    const stride = p.isMoving && p.grounded ? Math.sin(this.elapsed * walkFreq) : 0;
    const swingNorm =
      p.swingTimer > 0 ? 1 - p.swingTimer / p.swingDuration : 0;
    const swingArc = swingNorm > 0 ? Math.sin(swingNorm * Math.PI) : 0;

    // Warm torch flicker (non-shadow PointLight + painterly shader uniform bounce)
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
      this.env.uTorchInt.value = 1.15 * torchFlicker;
    } else {
      this.playerRig.torchLight.intensity = 0;
      this.env.uTorchInt.value = 0;
    }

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

    this.env.uTorchPos.value.copy(this.playerRig.torchLight.position);
  }

  public renderFrame(
    state: WorldState,
    cameraMode: CameraMode,
    tpsCamDist: number,
    dt: number
  ): void {
    this.elapsed += dt;
    this.lastKnownWorld = state;

    this.updateAtmosphereAndFireUniforms(state);
    this.syncDynamicEntities(state);
    this.groundAndGrass.update(state);
    this.updatePlayerAndCamera(state, cameraMode, tpsCamDist, dt);

    const torchLit =
      state.phase === "PLAYING" && state.player.hasTorch && state.player.torchLit;
    this.gpuParticles.update(
      state,
      this.playerRig.torchLight.position,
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
  }

  public dispose(): void {
    window.removeEventListener("resize", this.handleResizeBound);

    this.scene.remove(this.sky.dome, this.sky.mountainRing);
    this.scene.remove(this.groundAndGrass.group);
    for (const batch of this.treeBatches.values()) {
      this.scene.remove(batch.trunkMesh, batch.cardsMesh);
      batch.trunkMesh.dispose();
      batch.cardsMesh.dispose();
    }
    this.treeBatches.clear();

    this.gpuParticles.dispose();
    this.groundAndGrass.dispose();
    this.sky.dispose();
    this.boulders.dispose();
    this.forestAssets.dispose();
    this.skylineMat.dispose();
    this.bushCardsGeo.dispose();
    this.bushCardsMat.dispose();
    this.berryMat.dispose();
    this.berryDarkMat.dispose();
    this.woodMat.dispose();
    this.dropStoneMat.dispose();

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
    this.fenceVisuals.clear();
    this.monsterVisuals.clear();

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
