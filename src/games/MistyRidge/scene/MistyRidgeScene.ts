import * as THREE from "three";
import {
  DAY_CYCLE_SECONDS,
  DAY_DURATION_SECONDS,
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
import {
  createBarkTexture,
  createForestGroundTexture,
  createSkylineBuildingTextures,
  createWoodLogTexture,
} from "./textures";

interface ChipSpark {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const SPARK_POOL_SIZE = 28;
const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Pure Three.js renderer & world scene for Misty Ridge (zero React state re-renders).
 * - Single shadow-casting DirectionalLight + HemisphereLight (no PointLight shadows)
 * - Dual-layer InstancedMesh Pine Forest (trunks + foliage) ready for Stage 2 `.glb` swap
 * - Distant Hanoi skyline InstancedMesh with glowing night windows (zero collision)
 * - Unified FPS / TPS camera with segment-based terrain & obstacle avoidance
 */
export class MistyRidgeScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fog: THREE.FogExp2;

  private readonly mainDirLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly skyColor = new THREE.Color();
  private readonly skylineMat: THREE.MeshStandardMaterial;

  // Shared geometries & materials for clean disposal
  private readonly pineTrunkGeo: THREE.BufferGeometry;
  private readonly pineFoliageGeo: THREE.BufferGeometry;
  private readonly pineTrunkMat: THREE.MeshStandardMaterial;
  private readonly pineFoliageMat: THREE.MeshStandardMaterial;
  private readonly rockMat: THREE.MeshStandardMaterial;
  private readonly bushLeafMat: THREE.MeshStandardMaterial;
  private readonly berryMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly sparkGeo: THREE.BoxGeometry;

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
  private blueprintCampfire: { root: THREE.Group; material: THREE.MeshBasicMaterial };
  private blueprintFence: { root: THREE.Group; material: THREE.MeshBasicMaterial };
  private readonly sparkPool: ChipSpark[] = [];
  private readonly disposableTextures: THREE.Texture[] = [];

  private elapsed = 0;
  private readonly handleResizeBound: () => void;

  // Scratch vectors & quaternions to avoid per-frame allocations
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpTiltQuat = new THREE.Quaternion();
  private readonly tmpYawQuat = new THREE.Quaternion();
  private readonly tmpAxis = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();

  constructor(container: HTMLElement, initialWorld: WorldState) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight)
    );
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x9a7d66, 0.0135);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x9a7d66);

    this.camera = new THREE.PerspectiveCamera(
      68,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      260
    );
    this.scene.add(this.camera);

    // 1. Lights: strictly ONE shadow-casting DirectionalLight + HemisphereLight
    this.hemiLight = new THREE.HemisphereLight(0xe5b889, 0x2f3b31, 0.95);
    this.scene.add(this.hemiLight);

    this.mainDirLight = new THREE.DirectionalLight(0xffcf94, 2.2);
    this.mainDirLight.position.set(28, 34, -22);
    this.mainDirLight.castShadow = true;
    this.mainDirLight.shadow.mapSize.width = 2048;
    this.mainDirLight.shadow.mapSize.height = 2048;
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

    this.pineTrunkGeo = createPineTrunkGeometry();
    this.pineFoliageGeo = createPineFoliageGeometry();
    this.pineTrunkMat = new THREE.MeshStandardMaterial({
      map: barkTex,
      roughness: 0.92,
    });
    this.pineFoliageMat = new THREE.MeshStandardMaterial({
      color: 0x243f2d,
      roughness: 0.88,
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
      emissiveIntensity: 0.3,
      roughness: 0.82,
    });
    this.sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);

    // 3. Build Terrain, Valley Water, Distant Hanoi Skyline
    this.buildTerrain(groundTex);
    this.buildDistantHanoiSkyline(initialWorld.worldSeed);

    // 4. Unified Player Rig (FPS viewmodel attached to camera + TPS body in scene)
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

    // 6. Pooled Impact / Wood-Chip Sparks
    this.initSparkPool();

    // 7. Populate Initial Seeded World Nodes
    this.rebuildWorldNodes(initialWorld);

    this.handleResizeBound = this.handleResize.bind(this);
    window.addEventListener("resize", this.handleResizeBound);
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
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
        // Rocky cliff border shading
        col.setHex(0x52575e);
      } else if (r < 9) {
        // Warm clearing moss/soil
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

    // Subtle misty lake / valley floor far beneath the cliff rim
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
   * Built with a single InstancedMesh + procedural window texture; zero collision.
   */
  private buildDistantHanoiSkyline(seed: number): void {
    const rng = createSeededRng(seed ^ 0x484e2026);
    const towerCount = 54;
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0); // Pivot at bottom y = 0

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
      // Cluster a taller modern landmark silhouette (inspired by West Lake / Keangnam towers) near center-left
      const nearCluster = Math.abs(spreadX + 12) < 34;
      const width = 5.5 + rng() * 7.5;
      const depth = 5.5 + rng() * 7.5;
      const height = nearCluster
        ? 38 + rng() * 44
        : 22 + rng() * 32;

      dummy.position.set(spreadX, -13.5, depthZ);
      dummy.rotation.set(0, (rng() - 0.5) * 0.22, 0);
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      skylineMesh.setMatrixAt(i, dummy.matrix);
    }

    skylineMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(skylineMesh);
  }

  private initSparkPool(): void {
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc29563,
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparkPool.push({
        mesh,
        mat,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.35,
      });
    }
  }

  /** Rebuilds dual-layer InstancedMesh forest + rocks/bushes cleanly on restart */
  public rebuildWorldNodes(world: WorldState): void {
    // Clear previous instanced forest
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

    // Clear dynamic entity maps cleanly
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

    // 1. Dual-Layer Pine Forest InstancedMeshes (Trunks + Foliage)
    const count = Math.max(1, world.trees.length);
    const trunkMesh = new THREE.InstancedMesh(
      this.pineTrunkGeo,
      this.pineTrunkMat,
      count
    );
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;

    const foliageMesh = new THREE.InstancedMesh(
      this.pineFoliageGeo,
      this.pineFoliageMat,
      count
    );
    foliageMesh.castShadow = true;
    foliageMesh.receiveShadow = true;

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
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    foliageMesh.instanceMatrix.needsUpdate = true;

    this.trunkInstancedMesh = trunkMesh;
    this.foliageInstancedMesh = foliageMesh;
    this.scene.add(trunkMesh, foliageMesh);

    // 2. Rock Clusters
    for (const r of world.rocks) {
      const mesh = createRockClusterMesh(this.rockMat);
      mesh.position.set(r.x, r.y, r.z);
      mesh.rotation.y = r.yaw;
      mesh.scale.setScalar(r.scale);
      mesh.visible = !r.collected;
      this.scene.add(mesh);
      this.rockVisuals.set(r.id, mesh);
    }

    // 3. Berry Bushes
    for (const b of world.berryBushes) {
      const vis = createBerryBushVisual(this.bushLeafMat, this.berryMat);
      vis.root.position.set(b.x, b.y, b.z);
      vis.root.rotation.y = b.yaw;
      vis.root.scale.setScalar(b.scale);
      vis.berriesGroup.visible = b.hasBerries;
      this.scene.add(vis.root);
      this.bushVisuals.set(b.id, vis);
    }
  }

  public spawnEvents(events: SurvivalEvent[]): void {
    for (const ev of events) {
      if (ev.type === "CHOP") {
        this.spawnSparks(ev.x, ev.y, ev.z, 0xc7955c, 7);
      } else if (ev.type === "MONSTER_HIT" || ev.type === "MONSTER_DEAD") {
        this.spawnSparks(
          ev.x,
          ev.y,
          ev.z,
          0xd94848,
          ev.type === "MONSTER_DEAD" ? 12 : 6
        );
      } else if (ev.type === "FENCE_HIT") {
        this.spawnSparks(ev.x, ev.y, ev.z, 0xb58652, 6);
      }
    }
  }

  private spawnSparks(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.sparkPool.length && spawned < count; i++) {
      const s = this.sparkPool[i];
      if (s.active) continue;
      s.active = true;
      s.life = 0;
      s.maxLife = 0.25 + Math.random() * 0.2;
      s.mat.color.setHex(colorHex);
      s.mat.opacity = 1;
      s.mesh.position.set(x, y, z);
      s.mesh.scale.setScalar(1);
      s.mesh.visible = true;
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.0;
      s.vx = Math.cos(a) * spd;
      s.vy = 1.4 + Math.random() * 2.4;
      s.vz = Math.sin(a) * spd;
      spawned++;
    }
  }

  private updateAtmosphere(state: WorldState): void {
    // Compute smooth night blend factor (0 = warm dusk/day, 1 = cool readable moonlit night)
    let nightBlend = 0;
    const t = state.dayTime;
    if (t < 15) {
      // Dawn transition (0..15s): Night -> Morning
      nightBlend = 1 - t / 15;
    } else if (t < DAY_DURATION_SECONDS - 22) {
      // Clear golden mountain afternoon
      nightBlend = 0;
    } else if (t < DAY_DURATION_SECONDS + 8) {
      // Dusk sunset -> Nightfall (78s..108s)
      nightBlend = Math.min(1, (t - (DAY_DURATION_SECONDS - 22)) / 30);
    } else if (t > DAY_CYCLE_SECONDS - 14) {
      // Pre-dawn blue glow (166..180s)
      nightBlend = 0.65 + 0.35 * (1 - (t - (DAY_CYCLE_SECONDS - 14)) / 14);
    } else {
      nightBlend = 1;
    }

    // Sky & Fog colors: Warm misty amber dusk <-> Readable moonlit highland blue (NEVER pitch black!)
    const duskSky = 0x9b7e68;
    const nightSky = 0x1b2c45;
    this.skyColor.setHex(duskSky).lerp(new THREE.Color(nightSky), nightBlend);
    (this.scene.background as THREE.Color).copy(this.skyColor);
    this.fog.color.copy(this.skyColor);
    this.fog.density = 0.0125 + nightBlend * 0.0055;

    // Directional light: golden sun -> bright crisp moonlight (always legible!)
    const sunColor = new THREE.Color(0xffcc8a);
    const moonColor = new THREE.Color(0x8db9f2);
    this.mainDirLight.color.copy(sunColor).lerp(moonColor, nightBlend);
    this.mainDirLight.intensity = 2.25 - nightBlend * 1.1;

    // Track directional shadow frustum smoothly around player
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

    // Hemisphere fill guarantees readable paths, trees & monsters all night
    const hemiSkyDay = new THREE.Color(0xe6ba8c);
    const hemiSkyNight = new THREE.Color(0x5274a8);
    const hemiGndDay = new THREE.Color(0x364234);
    const hemiGndNight = new THREE.Color(0x213042);
    this.hemiLight.color.copy(hemiSkyDay).lerp(hemiSkyNight, nightBlend);
    this.hemiLight.groundColor.copy(hemiGndDay).lerp(hemiGndNight, nightBlend);
    this.hemiLight.intensity = 0.98 - nightBlend * 0.16;

    // Distant Hanoi skyline apartment windows glow warmer at night!
    this.skylineMat.emissiveIntensity = 0.22 + nightBlend * 1.35;
  }

  private syncDynamicEntities(state: WorldState, dt: number): void {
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
    const activeFallingIds = new Set<string>();
    for (const ft of state.fallingTrees) {
      activeFallingIds.add(ft.id);
      let mesh = this.fallingTreeVisuals.get(ft.id);
      if (!mesh) {
        mesh = createFallingPineMesh(
          this.pineTrunkGeo,
          this.pineTrunkMat,
          this.pineFoliageGeo,
          this.pineFoliageMat
        );
        mesh.position.set(ft.x, ft.y, ft.z);
        mesh.scale.setScalar(ft.scale);
        this.scene.add(mesh);
        this.fallingTreeVisuals.set(ft.id, mesh);
      }
      const fp = getFallingTreeFootprint(ft);
      // Right-hand rule: k x (0,1,0) = (-kz, 0, kx) = (fallDirX, 0, fallDirZ) => k = (fallDirZ, 0, -fallDirX)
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
    const activeCampIds = new Set<string>();
    const activeFenceIds = new Set<string>();

    for (const s of state.structures) {
      if (s.kind === "CAMPFIRE") {
        activeCampIds.add(s.id);
        let vis = this.campfireVisuals.get(s.id);
        if (!vis) {
          vis = createCampfireVisual(this.rockMat, this.woodMat);
          vis.root.position.set(s.x, s.y, s.z);
          vis.root.rotation.y = s.yaw;
          this.scene.add(vis.root);
          this.campfireVisuals.set(s.id, vis);
        }
        const fuelRatio = Math.min(1, s.fuel / 45);
        const lit = s.fuel > 0;
        vis.flameGroup.visible = lit;
        if (lit) {
          const flicker =
            0.88 +
            Math.sin(this.elapsed * 14 + s.x) * 0.09 +
            Math.cos(this.elapsed * 23 + s.z) * 0.06;
          vis.flameGroup.scale.set(
            0.7 + fuelRatio * 0.35,
            (0.65 + fuelRatio * 0.45) * flicker,
            0.7 + fuelRatio * 0.35
          );
          vis.light.intensity = (10 + fuelRatio * 9) * flicker;
          // Animate lightweight rising ember particles
          for (let eIdx = 0; eIdx < vis.embers.length; eIdx++) {
            const em = vis.embers[eIdx];
            const cycle = (this.elapsed * 0.9 + eIdx * 0.17) % 1;
            em.position.set(
              Math.sin(this.elapsed * 4 + eIdx * 2) * 0.18,
              0.35 + cycle * 1.4,
              Math.cos(this.elapsed * 3.5 + eIdx * 1.7) * 0.18
            );
            em.scale.setScalar(1 - cycle * 0.75);
          }
        } else {
          vis.light.intensity = 0;
        }
      } else {
        activeFenceIds.add(s.id);
        let mesh = this.fenceVisuals.get(s.id);
        if (!mesh) {
          mesh = createFenceMesh(this.woodMat);
          mesh.position.set(s.x, s.y, s.z);
          mesh.rotation.y = s.yaw;
          this.scene.add(mesh);
          this.fenceVisuals.set(s.id, mesh);
        }
        // Subtle wobble visual cue when damaged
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
    const activeMonsterIds = new Set<string>();
    for (const m of state.monsters) {
      activeMonsterIds.add(m.id);
      let rig = this.monsterVisuals.get(m.id);
      if (!rig) {
        rig = createMonsterRig();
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

    // 8. Pooled Wood-Chip / Hit Sparks
    for (let i = 0; i < this.sparkPool.length; i++) {
      const s = this.sparkPool[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vy -= 11 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      const ratio = 1 - s.life / s.maxLife;
      s.mesh.scale.setScalar(ratio);
      s.mat.opacity = ratio;
    }
  }

  /**
   * Updates unified survivor rig & FPS/TPS camera using the exact shared pose from cameraMath.ts
   * so the rendered screen center crosshair always matches engine raycasting (even on instant V toggle).
   */
  private updatePlayerAndCamera(
    state: WorldState,
    cameraMode: CameraMode,
    tpsCamDist: number
  ): void {
    const p = state.player;
    const isTitle = state.phase === "TITLE";

    if (isTitle) {
      // Atmospheric slow scenic showcase looking across pine glade toward misty Hanoi skyline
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

    // Shared animation parameters
    const walkFreq = p.isSprinting ? 12.5 : 8.5;
    const stride = p.isMoving && p.grounded ? Math.sin(this.elapsed * walkFreq) : 0;
    const swingNorm =
      p.swingTimer > 0 ? 1 - p.swingTimer / p.swingDuration : 0;
    const swingArc = swingNorm > 0 ? Math.sin(swingNorm * Math.PI) : 0;

    // Torch flame flicker
    const torchOn = p.hasTorch && p.torchLit;
    const torchFlicker = 0.88 + Math.sin(this.elapsed * 18) * 0.12;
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

    // Position player world rig (+Z forward rotated to face look horizontal direction)
    this.playerRig.root.position.set(p.x, p.y, p.z);
    this.playerRig.root.rotation.y = Math.atan2(
      Math.sin(p.yaw),
      -Math.cos(p.yaw)
    );

    // Exact shared camera pose from pure engine/cameraMath.ts
    const pose = computeCameraPose(state, cameraMode, tpsCamDist);
    this.camera.position.set(pose.camX, pose.camY, pose.camZ);
    this.camera.lookAt(pose.lookAtX, pose.lookAtY, pose.lookAtZ);

    if (cameraMode === "FPS") {
      // FPS Mode: hide survivor head & torso so camera never clips inside character
      this.playerRig.bodyGroup.visible = false;
      this.playerRig.fpsViewmodel.visible = true;

      // Animate FPS Hatchet chop & Torch sway (keeping camera ray rock-steady)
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

      // Place non-shadow torch light right near left hand
      const leftX = -Math.cos(p.yaw) * 0.45 + Math.sin(p.yaw) * 0.5;
      const leftZ = -Math.sin(p.yaw) * 0.45 - Math.cos(p.yaw) * 0.5;
      this.playerRig.torchLight.position.set(p.x + leftX, pose.camY + 0.15, p.z + leftZ);
    } else {
      // TPS Over-the-Shoulder Mode: reveal complete stylized survivor rig
      this.playerRig.bodyGroup.visible = true;
      this.playerRig.fpsViewmodel.visible = false;

      this.playerRig.leftLeg.rotation.x = stride * 0.55;
      this.playerRig.rightLeg.rotation.x = -stride * 0.55;
      this.playerRig.tpsRightArm.rotation.x =
        swingArc > 0 ? -1.45 * swingArc - 0.25 : -stride * 0.35;
      this.playerRig.tpsLeftArm.rotation.x = torchOn ? -0.95 : stride * 0.35;

      const rightX = Math.cos(p.yaw);
      const rightZ = Math.sin(p.yaw);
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
    this.updateAtmosphere(state);
    this.syncDynamicEntities(state, dt);
    this.updatePlayerAndCamera(state, cameraMode, tpsCamDist);
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose(): void {
    window.removeEventListener("resize", this.handleResizeBound);

    this.sparkPool.length = 0;
    this.rockVisuals.clear();
    this.bushVisuals.clear();
    this.fallingTreeVisuals.clear();
    this.dropVisuals.clear();
    this.campfireVisuals.clear();
    this.fenceVisuals.clear();
    this.monsterVisuals.clear();

    this.pineTrunkGeo.dispose();
    this.pineFoliageGeo.dispose();
    this.sparkGeo.dispose();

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

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
