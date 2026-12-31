/**
 * Misty Ridge — 3D Asset Factory (Painterly Stylized Edition + Stage 2B `.glb` Seam)
 *
 * STRICT 3D ASSET CONVENTIONS:
 *   - Scale:   1 unit = 1 meter
 *   - Pivot:   Bottom-center grounded at y = 0
 *   - Forward: +Z faces forward (glTF 2.0 convention)
 *   - Lighting: All entity meshes use `createPainterlyEntityMaterial` (`sunlit()` + Fresnel rim +
 *     warm campfire/torch bounce) so survivor, berries, campfires, fences & stalkers stay bright,
 *     readable, and cohesive with the Ghibli/Genshin painterly forest.
 */
import * as THREE from "three";
import { createSeededRng } from "../engine/worldGen";
import type { DropKind, PlacementKind, PlayerState } from "../types";
import {
  type PainterlyEnvUniforms,
  createPainterlyEntityMaterial,
} from "./shaders/painterly";
import {
  createDetailedAxeModel,
  createExtendedBlueprintGhost,
  createIronLanternModel,
  createPickaxeModel,
  createShieldModel,
  createSpearModel,
} from "./toolBuilders";

export interface AssetManifestEntry {
  key: string;
  path: string;
  kind: "glb" | "hdr";
  fallbackProcedural: boolean;
}

export const ASSET_MANIFEST: Readonly<Record<string, AssetManifestEntry>> = {
  pineTree: {
    key: "pineTree",
    path: "/assets/misty-ridge/pine_tree.glb",
    kind: "glb",
    fallbackProcedural: true,
  },
  rock: {
    key: "rock",
    path: "/assets/misty-ridge/rock_cluster.glb",
    kind: "glb",
    fallbackProcedural: true,
  },
  berryBush: {
    key: "berryBush",
    path: "/assets/misty-ridge/berry_bush.glb",
    kind: "glb",
    fallbackProcedural: true,
  },
  campfire: {
    key: "campfire",
    path: "/assets/misty-ridge/campfire.glb",
    kind: "glb",
    fallbackProcedural: true,
  },
  fence: {
    key: "fence",
    path: "/assets/misty-ridge/wood_fence.glb",
    kind: "glb",
    fallbackProcedural: true,
  },
  survivor: {
    key: "survivor",
    path: "/assets/misty-ridge/survivor_rig.glb",
    kind: "glb",
    fallbackProcedural: true,
  },
  stalker: {
    key: "stalker",
    path: "/assets/misty-ridge/forest_stalker.glb",
    kind: "glb",
    fallbackProcedural: true,
  },
  hdriDusk: {
    key: "hdriDusk",
    path: "/assets/misty-ridge/dusk_sky.hdr",
    kind: "hdr",
    fallbackProcedural: true,
  },
};

// ============================================================================
// 1. Gatherable Berry Bushes & Loose Resource Drops
// ============================================================================

export interface BerryBushVisual {
  root: THREE.Group;
  berriesGroup: THREE.Group;
}

/**
 * Shared 18-card alpha-cutout Painterly Rosette Foliage Geometry for Berry Bushes:
 * - Zero bulbous spheres! Built purely from 6 darker inner depth cards + 12 outer leafy cards
 *   with smooth radial canopy normals (`aCanopyNormal`) and breeze flutter (`aFlutter`).
 */
export function createBerryBushCardGeometry(): THREE.BufferGeometry {
  const rng = createSeededRng(41173);
  const cardCount = 18;
  const innerCount = 6;
  const center = new THREE.Vector3(0, 0.44, 0);

  const positions: number[] = [];
  const uvs: number[] = [];
  const canopyNormals: number[] = [];
  const flutters: number[] = [];
  const cardShades: number[] = [];
  const indices: number[] = [];

  const vPos = new THREE.Vector3();
  const cNorm = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const upVec = new THREE.Vector3();
  const tangentRef = new THREE.Vector3();
  const corner = new THREE.Vector3();

  let vertBase = 0;

  for (let i = 0; i < cardCount; i++) {
    const isInner = i < innerCount;
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const cosPhi = isInner
      ? -0.25 + v * 1.15
      : -0.35 + v * 1.32;
    const sinPhi = Math.sqrt(Math.max(0.02, 1 - cosPhi * cosPhi));

    const rScale = isInner ? 0.22 + rng() * 0.26 : 0.56 + rng() * 0.36;
    const lx = Math.cos(theta) * sinPhi * 0.62 * rScale;
    const ly = cosPhi * 0.42 * rScale;
    const lz = Math.sin(theta) * sinPhi * 0.6 * rScale;

    vPos.set(center.x + lx, Math.max(0.16, center.y + ly), center.z + lz);

    // Smooth radial canopy normal biased gently upward so lower bush undersides stay softly shaded
    cNorm
      .set(lx, ly + 0.16, lz)
      .normalize();

    // Build varied angled card basis around outward direction
    const tiltYaw = theta + (rng() - 0.5) * 1.35;
    tangentRef.set(Math.cos(tiltYaw), (rng() - 0.5) * 0.7, Math.sin(tiltYaw)).normalize();
    rightVec.crossVectors(cNorm, tangentRef);
    if (rightVec.lengthSq() < 0.01) {
      rightVec.set(1, 0, 0);
    } else {
      rightVec.normalize();
    }
    upVec.crossVectors(rightVec, cNorm).normalize();

    const roll = rng() * Math.PI * 2;
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);
    const rx = rightVec.x * cosR + upVec.x * sinR;
    const ry = rightVec.y * cosR + upVec.y * sinR;
    const rz = rightVec.z * cosR + upVec.z * sinR;
    const ux = -rightVec.x * sinR + upVec.x * cosR;
    const uy = -rightVec.y * sinR + upVec.y * cosR;
    const uz = -rightVec.z * sinR + upVec.z * cosR;

    const halfW = (isInner ? 0.33 + rng() * 0.08 : 0.27 + rng() * 0.09);
    const halfH = halfW * (0.9 + rng() * 0.2);

    // Sample broadleaf right half (cols 2..3, u in 0.5..1.0) of the shared 1024x512 dual foliage atlas
    const cell = i % 4;
    const col = 2 + (cell % 2);
    const row = Math.floor(cell / 2);
    const u0 = col * 0.25 + 0.01;
    const v0 = row * 0.5 + 0.015;
    const u1 = u0 + 0.23;
    const v1 = v0 + 0.47;

    const shade = isInner ? 0.64 + rng() * 0.14 : 0.88 + rng() * 0.2;
    const flutter = isInner ? 0.14 : 0.32 + rng() * 0.28;

    const corners: ReadonlyArray<[number, number, number, number]> = [
      [-1, -1, u0, v0],
      [1, -1, u1, v0],
      [1, 1, u1, v1],
      [-1, 1, u0, v1],
    ];

    for (const [cxSign, cySign, cu, cv] of corners) {
      corner.set(
        vPos.x + (rx * cxSign * halfW + ux * cySign * halfH),
        Math.max(0.03, vPos.y + (ry * cxSign * halfW + uy * cySign * halfH)),
        vPos.z + (rz * cxSign * halfW + uz * cySign * halfH)
      );
      positions.push(corner.x, corner.y, corner.z);
      uvs.push(cu, cv);
      canopyNormals.push(cNorm.x, cNorm.y, cNorm.z);
      flutters.push(flutter);
      cardShades.push(shade);
    }

    indices.push(
      vertBase,
      vertBase + 1,
      vertBase + 2,
      vertBase,
      vertBase + 2,
      vertBase + 3
    );
    vertBase += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute(
    "aCanopyNormal",
    new THREE.Float32BufferAttribute(canopyNormals, 3)
  );
  geo.setAttribute("aFlutter", new THREE.Float32BufferAttribute(flutters, 1));
  geo.setAttribute("aCardShade", new THREE.Float32BufferAttribute(cardShades, 1));
  geo.computeBoundingSphere();
  return geo;
}

export function createBerryBushVisual(
  bushCardsGeo: THREE.BufferGeometry,
  bushCardsMat: THREE.Material,
  bushCardsDepthMat: THREE.Material,
  woodMat: THREE.Material,
  berryMat: THREE.Material,
  berryDarkMat: THREE.Material,
  externalTemplate?: THREE.Group | null
): BerryBushVisual {
  const root = new THREE.Group();
  if (externalTemplate) {
    root.add(externalTemplate.clone(true));
  } else {
    // Subtle dark woody stems anchoring the leafy shrub cleanly to terrain
    const stemGeo = new THREE.CylinderGeometry(0.022, 0.036, 0.42, 5);
    const stemAngles: ReadonlyArray<[number, number, number]> = [
      [0.06, 0.2, 0.22],
      [-0.08, -0.24, 0.16],
      [0.02, 0.14, -0.25],
    ];
    for (const [sx, rx, rz] of stemAngles) {
      const stem = new THREE.Mesh(stemGeo, woodMat);
      stem.position.set(sx, 0.19, 0);
      stem.rotation.set(rx, 0, rz);
      root.add(stem);
    }

    // 18 alpha-cutout painterly rosette leaf cards (no shiny plastic green spheres!)
    const foliageMesh = new THREE.Mesh(bushCardsGeo, bushCardsMat);
    foliageMesh.castShadow = true;
    foliageMesh.receiveShadow = true;
    foliageMesh.customDepthMaterial = bushCardsDepthMat;
    root.add(foliageMesh);
  }

  // 7 varied-size wild crimson & burgundy berries tucked naturally around exterior foliage
  const berriesGroup = new THREE.Group();
  const berryGeo = new THREE.IcosahedronGeometry(1, 1);
  const berrySpecs: ReadonlyArray<[number, number, number, number, boolean]> = [
    [0.48, 0.56, 0.34, 0.064, false],
    [0.41, 0.62, 0.41, 0.048, true],
    [-0.44, 0.58, 0.28, 0.066, false],
    [-0.49, 0.44, -0.26, 0.052, true],
    [0.16, 0.78, -0.34, 0.062, false],
    [0.36, 0.43, -0.44, 0.056, true],
    [-0.08, 0.68, 0.48, 0.07, false],
  ];
  for (const [bx, by, bz, r, useDark] of berrySpecs) {
    const berry = new THREE.Mesh(berryGeo, useDark ? berryDarkMat : berryMat);
    berry.position.set(bx, by, bz);
    berry.scale.setScalar(r);
    berriesGroup.add(berry);
  }
  root.add(berriesGroup);

  return { root, berriesGroup };
}

export function createDropMesh(
  kind: DropKind,
  woodMat: THREE.Material,
  rockMat: THREE.Material,
  berryMat: THREE.Material,
  fiberMat: THREE.Material,
  ironMat: THREE.Material,
  hideMat: THREE.Material,
  meatMat: THREE.Material,
  frostCrystalMat?: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  if (kind === "WOOD") {
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.125, 0.84, 8),
      woodMat
    );
    log.rotation.z = Math.PI / 2;
    log.position.y = 0.12;
    log.castShadow = true;
    g.add(log);
  } else if (kind === "STONE") {
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.21, 0), rockMat);
    st.scale.set(1.15, 0.78, 1.0);
    st.position.y = 0.16;
    st.castShadow = true;
    g.add(st);
  } else if (kind === "FIBER") {
    const bundle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 0.56, 6),
      fiberMat
    );
    bundle.rotation.z = Math.PI / 2.2;
    bundle.position.y = 0.12;
    g.add(bundle);
  } else if (kind === "IRON_ORE") {
    const ore = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), ironMat);
    ore.scale.set(1.18, 0.82, 1.02);
    ore.position.y = 0.17;
    ore.castShadow = true;
    g.add(ore);
  } else if (kind === "HIDE") {
    const roll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.52, 7),
      hideMat
    );
    roll.rotation.z = Math.PI / 2;
    roll.position.y = 0.12;
    g.add(roll);
  } else if (kind === "RAW_MEAT") {
    const cut = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), meatMat);
    cut.scale.set(1.3, 0.62, 0.92);
    cut.position.y = 0.12;
    g.add(cut);
  } else if (kind === "COAL") {
    const lump = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.19, 0),
      rockMat
    );
    lump.scale.set(1.1, 0.82, 0.96);
    lump.position.y = 0.15;
    g.add(lump);
  } else if (kind === "ANCIENT_CORE") {
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 2.6,
      roughness: 0.18,
    });
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), coreMat);
    orb.position.y = 0.34;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.035, 6, 16),
      coreMat
    );
    ring.rotation.x = Math.PI / 3;
    ring.position.y = 0.34;
    g.add(orb, ring);
  } else if (kind === "FOREST_FANG") {
    const fangMat = new THREE.MeshStandardMaterial({
      color: 0xa7f3d0,
      emissive: new THREE.Color(0x10b981),
      emissiveIntensity: 2.35,
      roughness: 0.2,
    });
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.48, 5), fangMat);
    fang.position.y = 0.28;
    fang.rotation.z = 0.32;
    g.add(fang);
  } else if (kind === "FROST_CRYSTAL") {
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      frostCrystalMat ?? ironMat
    );
    shard.scale.set(0.75, 1.45, 0.75);
    shard.position.y = 0.22;
    g.add(shard);
  } else {
    const br = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), berryMat);
    br.position.y = 0.14;
    g.add(br);
  }
  return g;
}

// ============================================================================
// 2. Buildable Structures (Campfire with HDR Flame — Light driven by 4-Light Pool!)
// ============================================================================

export interface CampfireVisual {
  root: THREE.Group;
  flameGroup: THREE.Group;
}

export function createCampfireVisual(
  rockMat: THREE.Material,
  woodMat: THREE.Material,
  externalTemplate?: THREE.Group | null
): CampfireVisual {
  const root = new THREE.Group();

  if (externalTemplate) {
    root.add(externalTemplate.clone(true));
  } else {
    const stoneGeo = new THREE.DodecahedronGeometry(0.16, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const s = new THREE.Mesh(stoneGeo, rockMat);
      s.position.set(Math.cos(a) * 0.56, 0.11, Math.sin(a) * 0.56);
      s.scale.set(1.2, 0.72, 1.0);
      s.castShadow = true;
      root.add(s);
    }

    const logGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.92, 6);
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(logGeo, woodMat);
      const a = (i / 4) * Math.PI;
      log.position.y = 0.14;
      log.rotation.z = Math.PI / 2 - 0.32;
      log.rotation.y = a;
      root.add(log);
    }

    // Glowing HDR coal bed (selective Bloom > 1.1)
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0x451a0e,
      emissive: new THREE.Color(0xff4c12),
      emissiveIntensity: 1.9,
      roughness: 0.82,
    });
    const coals = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.42, 0.08, 10),
      coalMat
    );
    coals.position.y = 0.05;
    root.add(coals);
  }

  // Layered HDR emissive flame tongues (selective Bloom)
  const flameGroup = new THREE.Group();
  const outerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.86, 7),
    new THREE.MeshStandardMaterial({
      color: 0xff7e1f,
      emissive: new THREE.Color(0xff6b16),
      emissiveIntensity: 2.2,
      roughness: 0.38,
      transparent: true,
      opacity: 0.92,
    })
  );
  outerFlame.position.y = 0.48;

  const innerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.56, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffe484,
      emissive: new THREE.Color(0xffda6b),
      emissiveIntensity: 2.85,
      roughness: 0.28,
      transparent: true,
      opacity: 0.96,
    })
  );
  innerFlame.position.y = 0.38;
  flameGroup.add(outerFlame, innerFlame);
  root.add(flameGroup);

  return { root, flameGroup };
}

/** Wooden Palisade Fence segment: 3.1m wide along local X, forward +Z, pivot y = 0 */
export function createFenceMesh(
  woodMat: THREE.Material,
  externalTemplate?: THREE.Group | null
): THREE.Group {
  if (externalTemplate) {
    return externalTemplate.clone(true);
  }
  const root = new THREE.Group();

  const stakeGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.95, 6);
  const tipGeo = new THREE.ConeGeometry(0.11, 0.32, 6);

  for (let i = -2; i <= 2; i++) {
    const xOff = i * 0.62;
    const hJitter = i % 2 === 0 ? 0.08 : -0.04;
    const stake = new THREE.Mesh(stakeGeo, woodMat);
    stake.position.set(xOff, 0.97 + hJitter, 0);
    stake.castShadow = true;
    stake.receiveShadow = true;

    const tip = new THREE.Mesh(tipGeo, woodMat);
    tip.position.set(xOff, 2.1 + hJitter, 0);
    tip.castShadow = true;

    root.add(stake, tip);
  }

  const barGeo = new THREE.BoxGeometry(3.05, 0.12, 0.1);
  const lowerBar = new THREE.Mesh(barGeo, woodMat);
  lowerBar.position.set(0, 0.65, 0.11);
  const upperBar = new THREE.Mesh(barGeo, woodMat);
  upperBar.position.set(0, 1.48, 0.11);
  root.add(lowerBar, upperBar);

  return root;
}

export function createBlueprintGhost(kind: PlacementKind): {
  root: THREE.Group;
  material: THREE.MeshBasicMaterial;
} {
  if (kind !== "CAMPFIRE" && kind !== "FENCE") {
    return createExtendedBlueprintGhost(kind);
  }
  const material = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });

  const root =
    kind === "CAMPFIRE"
      ? createCampfireGhostGroup(material)
      : createFenceMesh(material);

  return { root, material };
}

function createCampfireGhostGroup(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.12, 6, 12), mat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.12;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 7), mat);
  cone.position.y = 0.45;
  g.add(ring, cone);
  return g;
}

// ============================================================================
// 3. Unified Stylized Painterly Survivor Rig (with Fresnel Rim + Torch Bounce)
// ============================================================================

export interface WeaponSlotsGroup {
  stoneAxe: THREE.Group;
  ironAxe: THREE.Group;
  stonePickaxe: THREE.Group;
  ironPickaxe: THREE.Group;
  woodSpear: THREE.Group;
}

export interface OffhandGearGroup {
  woodShield: THREE.Group;
  ironShield: THREE.Group;
  torchGroup: THREE.Group;
  torchFlame: THREE.Mesh;
  lanternGroup: THREE.Group;
  lanternCore: THREE.Mesh;
}

export interface PlayerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  proceduralBody: THREE.Group;
  externalBodySlot: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  tpsRightArm: THREE.Group;
  tpsLeftArm: THREE.Group;
  tpsWeapons: WeaponSlotsGroup;
  tpsOffhand: OffhandGearGroup;
  fpsViewmodel: THREE.Group;
  fpsAxePivot: THREE.Group;
  fpsOffhandPivot: THREE.Group;
  fpsWeapons: WeaponSlotsGroup;
  fpsOffhand: OffhandGearGroup;
}

function createWeaponSlots(
  env: PainterlyEnvUniforms,
  isFps: boolean
): { pivot: THREE.Group; slots: WeaponSlotsGroup } {
  const pivot = new THREE.Group();
  const stoneAxe = createDetailedAxeModel(env, "stone");
  const ironAxe = createDetailedAxeModel(env, "iron");
  const stonePickaxe = createPickaxeModel(env, "stone");
  const ironPickaxe = createPickaxeModel(env, "iron");
  const woodSpear = createSpearModel(env);

  if (isFps) {
    stoneAxe.rotation.set(0.18, Math.PI, 0.12);
    ironAxe.rotation.set(0.18, Math.PI, 0.12);
    stonePickaxe.rotation.set(0.18, Math.PI, 0.12);
    ironPickaxe.rotation.set(0.18, Math.PI, 0.12);
    woodSpear.rotation.set(-Math.PI * 0.36, 0, 0.08);
    woodSpear.position.set(-0.04, -0.05, 0.14);
  } else {
    stoneAxe.rotation.set(Math.PI * 0.38, 0, 0.06);
    ironAxe.rotation.set(Math.PI * 0.38, 0, 0.06);
    stonePickaxe.rotation.set(Math.PI * 0.38, 0, 0.06);
    ironPickaxe.rotation.set(Math.PI * 0.38, 0, 0.06);
    woodSpear.rotation.set(Math.PI * 0.42, 0, 0.04);
  }

  ironAxe.visible = false;
  stonePickaxe.visible = false;
  ironPickaxe.visible = false;
  woodSpear.visible = false;

  pivot.add(stoneAxe, ironAxe, stonePickaxe, ironPickaxe, woodSpear);
  return {
    pivot,
    slots: { stoneAxe, ironAxe, stonePickaxe, ironPickaxe, woodSpear },
  };
}

function createHandheldTorchModel(
  env: PainterlyEnvUniforms
): { group: THREE.Group; flame: THREE.Mesh } {
  const group = new THREE.Group();
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.031, 0.54, 7),
    createPainterlyEntityMaterial(env, { colorHex: 0x735032, rimStrength: 0.22 })
  );
  stick.position.y = 0.25;

  const cloth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.038, 0.13, 7),
    createPainterlyEntityMaterial(env, { colorHex: 0x4d3a2c, rimStrength: 0.22 })
  );
  cloth.position.y = 0.52;

  // HDR emissive flame (triggers soft selective Bloom)
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.082, 0.26, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffac3e,
      emissive: new THREE.Color(0xff9426),
      emissiveIntensity: 2.55,
      roughness: 0.32,
      transparent: true,
      opacity: 0.96,
    })
  );
  flame.position.y = 0.67;

  group.add(stick, cloth, flame);
  return { group, flame };
}

/**
 * Stylized low-poly survivor rig shaded with `sunlit()` + luminous Fresnel rim lighting
 * along shoulders, cap, scarf, and canvas pack so the character always pops against grass & shade.
 */
export function createPlayerRig(env: PainterlyEnvUniforms): PlayerRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const proceduralBody = new THREE.Group();
  const externalBodySlot = new THREE.Group();
  externalBodySlot.visible = false;
  bodyGroup.add(proceduralBody, externalBodySlot);
  root.add(bodyGroup);

  const jacketMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x527060, // Luminous muted sage-teal explorer parka
    rimColorHex: 0xfff3cc,
    rimStrength: 0.44,
    rimPower: 2.4,
  });
  const yokeMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x3b4d56, // Slate-blue shoulder yoke
    rimColorHex: 0xd9f0ff,
    rimStrength: 0.46,
    rimPower: 2.3,
  });
  const scarfMat = createPainterlyEntityMaterial(env, {
    colorHex: 0xc26d48, // Warm terracotta explorer scarf (clean focal pop!)
    rimColorHex: 0xffe8c2,
    rimStrength: 0.42,
    rimPower: 2.5,
  });
  const packMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x8f6f4c, // Sunlit khaki expedition backpack
    rimColorHex: 0xfff0cc,
    rimStrength: 0.42,
    rimPower: 2.5,
  });
  const matRollMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x4b7868,
    rimColorHex: 0xdbf5e6,
    rimStrength: 0.4,
  });
  const pantsMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x394352,
    rimColorHex: 0xcce2f5,
    rimStrength: 0.32,
  });
  const bootMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x4f3b2c,
    rimStrength: 0.25,
  });
  const skinMat = createPainterlyEntityMaterial(env, {
    colorHex: 0xebc29e,
    rimColorHex: 0xfff4d6,
    rimStrength: 0.3,
  });
  const hoodMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x3b525c, // Deep cerulean-slate mountain cap with bright rim
    rimColorHex: 0xe6f4ff,
    rimStrength: 0.48,
    rimPower: 2.2,
  });

  // Tapered Low-Poly Legs + Trail Boots (pivot at hip y = 0.82)
  const buildLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, 0.82, 0);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.072, 0.42, 7),
      pantsMat
    );
    thigh.position.y = -0.21;
    thigh.castShadow = true;

    const calf = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.056, 0.32, 7),
      pantsMat
    );
    calf.position.y = -0.56;
    calf.castShadow = true;

    const boot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.072, 0.14, 7),
      bootMat
    );
    boot.position.set(0, -0.75, 0.025);
    boot.scale.set(1.0, 1.0, 1.35);
    boot.castShadow = true;

    leg.add(thigh, calf, boot);
    proceduralBody.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(0.115);
  const rightLeg = buildLeg(-0.115);

  // Tapered Parka Torso + Shoulder Yoke + Belt
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195, 0.225, 0.56, 8),
    jacketMat
  );
  torso.scale.set(1.12, 1.0, 0.74);
  torso.position.y = 1.11;
  torso.castShadow = true;
  proceduralBody.add(torso);

  const shoulderYoke = new THREE.Mesh(
    new THREE.CylinderGeometry(0.215, 0.205, 0.16, 8),
    yokeMat
  );
  shoulderYoke.scale.set(1.16, 1.0, 0.76);
  shoulderYoke.position.y = 1.32;
  shoulderYoke.castShadow = true;
  proceduralBody.add(shoulderYoke);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.215, 0.07, 8),
    bootMat
  );
  belt.scale.set(1.13, 1.0, 0.77);
  belt.position.y = 0.88;
  proceduralBody.add(belt);

  // Warm Explorer Neck Scarf
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.128, 0.044, 6, 10),
    scarfMat
  );
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.42;
  proceduralBody.add(scarf);

  // Contoured Expedition Backpack + Bedroll (-Z back)
  const packBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.165, 0.42, 7),
    packMat
  );
  packBody.scale.set(1.22, 1.0, 0.72);
  packBody.position.set(0, 1.12, -0.22);
  packBody.castShadow = true;
  proceduralBody.add(packBody);

  const bedroll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.36, 7),
    matRollMat
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.36, -0.22);
  bedroll.castShadow = true;
  proceduralBody.add(bedroll);

  // Faceted Low-Poly Head + Contoured Trail Cap
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.44, 0.01);
  const cranium = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.135, 1),
    skinMat
  );
  cranium.scale.set(0.92, 1.06, 0.96);
  cranium.position.y = 0.14;
  cranium.castShadow = true;

  const hoodCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.148, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hoodMat
  );
  hoodCap.scale.set(0.96, 1.02, 1.02);
  hoodCap.position.set(0, 0.165, -0.01);
  hoodCap.rotation.x = -0.14;
  hoodCap.castShadow = true;
  headGroup.add(cranium, hoodCap);
  proceduralBody.add(headGroup);

  // TPS Right Arm + Swappable Weapons (Axe, Pickaxe, Spear)
  const tpsRightArm = new THREE.Group();
  tpsRightArm.position.set(-0.265, 1.34, 0);
  const rUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.056, 0.3, 7),
    yokeMat
  );
  rUpper.position.y = -0.14;
  rUpper.castShadow = true;
  const rForearm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.054, 0.044, 0.24, 7),
    jacketMat
  );
  rForearm.position.set(0, -0.36, 0.05);
  rForearm.rotation.x = -0.32;
  rForearm.castShadow = true;
  const rHand = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.048, 0),
    bootMat
  );
  rHand.position.set(0, -0.47, 0.1);
  const tpsWeap = createWeaponSlots(env, false);
  tpsWeap.pivot.position.set(0, -0.47, 0.12);
  tpsRightArm.add(rUpper, rForearm, rHand, tpsWeap.pivot);
  proceduralBody.add(tpsRightArm);

  // TPS Left Arm + Swappable Offhand (Torch, Iron Lantern, Wood/Iron Shield)
  const tpsLeftArm = new THREE.Group();
  tpsLeftArm.position.set(0.265, 1.34, 0);
  const lUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.056, 0.3, 7),
    yokeMat
  );
  lUpper.position.y = -0.14;
  lUpper.castShadow = true;
  const lForearm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.054, 0.044, 0.24, 7),
    jacketMat
  );
  lForearm.position.set(0, -0.36, 0.05);
  lForearm.rotation.x = -0.32;
  lForearm.castShadow = true;
  const lHand = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.048, 0),
    bootMat
  );
  lHand.position.set(0, -0.47, 0.1);

  const tpsTorch = createHandheldTorchModel(env);
  tpsTorch.group.position.set(0.02, -0.44, 0.17);
  tpsTorch.group.rotation.set(0.32, 0, -0.06);

  const tpsLantern = createIronLanternModel(env);
  tpsLantern.group.position.set(0.02, -0.68, 0.18);
  tpsLantern.group.visible = false;

  const tpsWoodShield = createShieldModel(env, "wood");
  tpsWoodShield.position.set(0.08, -0.38, 0.16);
  tpsWoodShield.rotation.y = 0.25;
  tpsWoodShield.visible = false;

  const tpsIronShield = createShieldModel(env, "iron");
  tpsIronShield.position.set(0.08, -0.38, 0.16);
  tpsIronShield.rotation.y = 0.25;
  tpsIronShield.visible = false;

  tpsLeftArm.add(
    lUpper,
    lForearm,
    lHand,
    tpsTorch.group,
    tpsLantern.group,
    tpsWoodShield,
    tpsIronShield
  );
  proceduralBody.add(tpsLeftArm);

  // FPS Viewmodel (attached directly to camera — zero light allocation; uses 4-light pool!)
  const fpsViewmodel = new THREE.Group();
  const fpsWeap = createWeaponSlots(env, true);
  const fpsAxePivot = fpsWeap.pivot;
  fpsAxePivot.position.set(0.36, -0.34, -0.58);
  fpsViewmodel.add(fpsAxePivot);

  const fpsOffhandPivot = new THREE.Group();
  fpsOffhandPivot.position.set(-0.36, -0.36, -0.56);

  const fpsTorch = createHandheldTorchModel(env);
  fpsTorch.group.rotation.set(0.16, 0, -0.1);

  const fpsLantern = createIronLanternModel(env);
  fpsLantern.group.position.set(0, -0.06, 0);
  fpsLantern.group.visible = false;

  const fpsWoodShield = createShieldModel(env, "wood");
  fpsWoodShield.position.set(0.04, 0.08, 0.06);
  fpsWoodShield.rotation.set(0.08, 0.42, -0.05);
  fpsWoodShield.visible = false;

  const fpsIronShield = createShieldModel(env, "iron");
  fpsIronShield.position.set(0.04, 0.08, 0.06);
  fpsIronShield.rotation.set(0.08, 0.42, -0.05);
  fpsIronShield.visible = false;

  fpsOffhandPivot.add(
    fpsTorch.group,
    fpsLantern.group,
    fpsWoodShield,
    fpsIronShield
  );
  fpsViewmodel.add(fpsOffhandPivot);

  return {
    root,
    bodyGroup,
    proceduralBody,
    externalBodySlot,
    headGroup,
    leftLeg,
    rightLeg,
    tpsRightArm,
    tpsLeftArm,
    tpsWeapons: tpsWeap.slots,
    tpsOffhand: {
      woodShield: tpsWoodShield,
      ironShield: tpsIronShield,
      torchGroup: tpsTorch.group,
      torchFlame: tpsTorch.flame,
      lanternGroup: tpsLantern.group,
      lanternCore: tpsLantern.coreMesh,
    },
    fpsViewmodel,
    fpsAxePivot,
    fpsOffhandPivot,
    fpsWeapons: fpsWeap.slots,
    fpsOffhand: {
      woodShield: fpsWoodShield,
      ironShield: fpsIronShield,
      torchGroup: fpsTorch.group,
      torchFlame: fpsTorch.flame,
      lanternGroup: fpsLantern.group,
      lanternCore: fpsLantern.coreMesh,
    },
  };
}

export function syncPlayerRigGear(
  rig: PlayerRig,
  p: PlayerState,
  torchFlicker: number
): void {
  const showPick = p.activeSlot === 2 && p.pickaxeTier !== "none";
  const showSpear = p.activeSlot === 3 && p.spearTier !== "none";
  const showAxe = !showPick && !showSpear;

  const syncWeapons = (w: WeaponSlotsGroup) => {
    w.stoneAxe.visible = showAxe && p.axeTier === "stone";
    w.ironAxe.visible = showAxe && p.axeTier === "iron";
    w.stonePickaxe.visible = showPick && p.pickaxeTier === "stone";
    w.ironPickaxe.visible = showPick && p.pickaxeTier === "iron";
    w.woodSpear.visible = showSpear;
  };
  syncWeapons(rig.fpsWeapons);
  syncWeapons(rig.tpsWeapons);

  const hasShield = p.shieldTier !== "none";
  const showShieldNow = hasShield && (p.isBlocking || !p.torchLit || p.activeSlot === 4);
  const showLantern = p.lightGear === "lantern" && !showShieldNow;
  const showTorch = p.lightGear === "torch" && !showShieldNow;

  const syncOffhand = (o: OffhandGearGroup) => {
    o.woodShield.visible = showShieldNow && p.shieldTier === "wood";
    o.ironShield.visible = showShieldNow && p.shieldTier === "iron";
    o.torchGroup.visible = showTorch;
    o.torchFlame.visible = showTorch && p.torchLit;
    o.lanternGroup.visible = showLantern;
    o.lanternCore.visible = showLantern && p.torchLit;
    if (o.torchFlame.visible) o.torchFlame.scale.setScalar(torchFlicker);
    if (o.lanternCore.visible) {
      o.lanternCore.scale.setScalar(0.94 + (torchFlicker - 0.88) * 0.45);
    }
  };
  syncOffhand(rig.fpsOffhand);
  syncOffhand(rig.tpsOffhand);
}

// ============================================================================
// 4. Nocturnal Forest Stalker Monster Rig (Telegraph WINDUP + STAGGERED Visuals)
// ============================================================================

export type MonsterVisualMode =
  | "NONE"
  | "WINDUP"
  | "STAGGERED"
  | "ARMOR_BROKEN"
  | "HIT";

export interface MonsterRig {
  root: THREE.Group;
  torso: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  setVisualMode: (mode: MonsterVisualMode) => void;
}

export function createMonsterRig(
  env: PainterlyEnvUniforms,
  externalTemplate?: THREE.Group | null
): MonsterRig {
  const root = new THREE.Group();
  const bodyMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x333a4a, // Cool indigo-charcoal bark creature readable in cobalt night
    rimColorHex: 0x82b4f5,
    rimStrength: 0.45,
    rimPower: 2.3,
  });

  // HDR emissive eyes (amber normally -> fiery orange-red during WINDUP telegraph!)
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xffd275,
    emissive: new THREE.Color(0xffbe42),
    emissiveIntensity: 2.45,
    roughness: 0.25,
  });

  const setVisualMode = (mode: MonsterVisualMode) => {
    const uEm = bodyMat.uniforms.uEmissive.value as THREE.Color;
    if (mode === "HIT") {
      uEm.setHex(0xffffff);
      bodyMat.uniforms.uEmissiveIntensity.value = 0.85;
      eyeMat.emissive.setHex(0xffbe42);
      eyeMat.emissiveIntensity = 2.45;
    } else if (mode === "WINDUP") {
      // Unmistakable orange-red glow telegraphing imminent attack for Timed Parry!
      uEm.setHex(0xff4a18);
      bodyMat.uniforms.uEmissiveIntensity.value = 0.95;
      eyeMat.emissive.setHex(0xff3812);
      eyeMat.emissiveIntensity = 4.2;
    } else if (mode === "STAGGERED") {
      uEm.setHex(0xffdf66);
      bodyMat.uniforms.uEmissiveIntensity.value = 0.5;
      eyeMat.emissive.setHex(0x9be7ff);
      eyeMat.emissiveIntensity = 1.6;
    } else {
      uEm.setHex(0x000000);
      bodyMat.uniforms.uEmissiveIntensity.value = 0;
      eyeMat.emissive.setHex(0xffbe42);
      eyeMat.emissiveIntensity = 2.45;
    }
  };

  if (externalTemplate) {
    const cloned = externalTemplate.clone(true);
    const dummy = new THREE.Group();
    root.add(cloned);
    return {
      root,
      torso: cloned,
      leftArm: dummy,
      rightArm: dummy,
      leftLeg: dummy,
      rightLeg: dummy,
      setVisualMode,
    };
  }

  const buildLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, 0.96, 0);
    const limb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.045, 0.96, 6),
      bodyMat
    );
    limb.position.y = -0.48;
    limb.castShadow = true;
    leg.add(limb);
    root.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(0.16);
  const rightLeg = buildLeg(-0.16);

  const torso = new THREE.Group();
  torso.position.set(0, 0.96, 0);
  const rib = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.14, 0.74, 7),
    bodyMat
  );
  rib.scale.set(1.15, 1.0, 0.72);
  rib.position.set(0, 0.36, 0.06);
  rib.rotation.x = 0.22;
  rib.castShadow = true;
  torso.add(rib);

  const head = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.19, 0),
    bodyMat
  );
  head.position.set(0, 0.84, 0.22);
  torso.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.032, 6, 6);
  const lEye = new THREE.Mesh(eyeGeo, eyeMat);
  lEye.position.set(0.075, 0.86, 0.39);
  const rEye = new THREE.Mesh(eyeGeo, eyeMat);
  rEye.position.set(-0.075, 0.86, 0.39);
  torso.add(lEye, rEye);

  const hornGeo = new THREE.CylinderGeometry(0.015, 0.035, 0.42, 5);
  const lHorn = new THREE.Mesh(hornGeo, bodyMat);
  lHorn.position.set(0.15, 1.1, 0.16);
  lHorn.rotation.z = -0.45;
  const rHorn = new THREE.Mesh(hornGeo, bodyMat);
  rHorn.position.set(-0.15, 1.1, 0.16);
  rHorn.rotation.z = 0.45;
  torso.add(lHorn, rHorn);

  const buildArm = (xOff: number) => {
    const arm = new THREE.Group();
    arm.position.set(xOff, 0.68, 0.12);
    const limb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.035, 0.88, 6),
      bodyMat
    );
    limb.position.y = -0.42;
    limb.castShadow = true;
    arm.add(limb);
    torso.add(arm);
    return arm;
  };
  const leftArm = buildArm(0.29);
  const rightArm = buildArm(-0.29);

  root.add(torso);

  return {
    root,
    torso,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    setVisualMode,
  };
}
