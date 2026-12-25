/**
 * Misty Ridge — 3D Asset Factory & Stage 2 `.glb` Replacement Seam
 *
 * STRICT 3D ASSET CONVENTIONS (all procedural meshes & future `.glb` models follow these):
 *   - Scale:   1 unit = 1 meter
 *   - Pivot:   Bottom-center grounded at y = 0
 *   - Forward: +Z faces forward (standard glTF 2.0 convention)
 *   - Future asset root: `public/assets/misty-ridge/`
 *     (Stage 2 will plug GLTFLoader into `ASSET_MANIFEST` with automatic fallback to the
 *      procedural builders below whenever a `.glb` file is not present.)
 */
import * as THREE from "three";
import type { DropKind, PlacementKind } from "../types";

export interface AssetManifestEntry {
  key: string;
  glbPath: string;
  fallbackProcedural: boolean;
}

export const ASSET_MANIFEST: Readonly<Record<string, AssetManifestEntry>> = {
  pineTrunk: {
    key: "pineTrunk",
    glbPath: "/assets/misty-ridge/pine_trunk.glb",
    fallbackProcedural: true,
  },
  pineFoliage: {
    key: "pineFoliage",
    glbPath: "/assets/misty-ridge/pine_foliage.glb",
    fallbackProcedural: true,
  },
  rock: {
    key: "rock",
    glbPath: "/assets/misty-ridge/rock_cluster.glb",
    fallbackProcedural: true,
  },
  berryBush: {
    key: "berryBush",
    glbPath: "/assets/misty-ridge/berry_bush.glb",
    fallbackProcedural: true,
  },
  campfire: {
    key: "campfire",
    glbPath: "/assets/misty-ridge/campfire.glb",
    fallbackProcedural: true,
  },
  fence: {
    key: "fence",
    glbPath: "/assets/misty-ridge/wood_fence.glb",
    fallbackProcedural: true,
  },
  survivor: {
    key: "survivor",
    glbPath: "/assets/misty-ridge/survivor_rig.glb",
    fallbackProcedural: true,
  },
  stalker: {
    key: "stalker",
    glbPath: "/assets/misty-ridge/forest_stalker.glb",
    fallbackProcedural: true,
  },
};

// ============================================================================
// 1. Pine Forest Dual-Layer Instanced Geometries (Trunk + Layered Foliage)
// ============================================================================

/** Tapered pine trunk with pivot strictly at y = 0, height = 5.4m */
export function createPineTrunkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.14, 0.34, 5.4, 7);
  geo.translate(0, 2.7, 0);
  return geo;
}

/**
 * Single merged-attribute 3-tier pine needle crown geometry with pivot at y = 0
 * so the entire forest foliage renders in ONE InstancedMesh draw call!
 */
export function createPineFoliageGeometry(): THREE.BufferGeometry {
  const tiers: ReadonlyArray<{ radius: number; height: number; centerY: number }> = [
    { radius: 2.05, height: 3.1, centerY: 4.35 },
    { radius: 1.62, height: 2.8, centerY: 6.05 },
    { radius: 1.1, height: 2.4, centerY: 7.6 },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  for (const tier of tiers) {
    const raw = new THREE.ConeGeometry(tier.radius, tier.height, 7);
    raw.translate(0, tier.centerY, 0);
    const nonIndexed = raw.toNonIndexed();
    const pos = nonIndexed.getAttribute("position");
    const norm = nonIndexed.getAttribute("normal");
    const uv = nonIndexed.getAttribute("uv");

    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    raw.dispose();
    nonIndexed.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return merged;
}

/** Standalone temporary pine mesh spawned when a tree falls (pivot at y = 0 stump) */
export function createFallingPineMesh(
  trunkGeo: THREE.BufferGeometry,
  trunkMat: THREE.Material,
  foliageGeo: THREE.BufferGeometry,
  foliageMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.castShadow = true;
  const foliage = new THREE.Mesh(foliageGeo, foliageMat);
  foliage.castShadow = true;
  group.add(trunk, foliage);
  return group;
}

// ============================================================================
// 2. Gatherable Rocks, Berry Bushes & Resource Drops
// ============================================================================

export function createRockClusterMesh(rockMat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const main = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), rockMat);
  main.scale.set(1.2, 0.72, 1.0);
  main.position.set(0, 0.26, 0);
  main.castShadow = true;
  main.receiveShadow = true;

  const side = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), rockMat);
  side.position.set(0.36, 0.16, 0.22);
  side.rotation.set(0.4, 0.8, 0.2);
  side.castShadow = true;

  group.add(main, side);
  return group;
}

export interface BerryBushVisual {
  root: THREE.Group;
  berriesGroup: THREE.Group;
}

export function createBerryBushVisual(
  leafMat: THREE.Material,
  berryMat: THREE.Material
): BerryBushVisual {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), leafMat);
  body.scale.set(1.15, 0.82, 1.1);
  body.position.y = 0.46;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const berriesGroup = new THREE.Group();
  const berryGeo = new THREE.SphereGeometry(0.065, 6, 6);
  const offsets: ReadonlyArray<[number, number, number]> = [
    [0.42, 0.56, 0.34],
    [-0.38, 0.62, 0.28],
    [0.12, 0.76, -0.35],
    [-0.45, 0.44, -0.25],
    [0.32, 0.42, -0.4],
    [0.05, 0.66, 0.52],
  ];
  for (const [bx, by, bz] of offsets) {
    const berry = new THREE.Mesh(berryGeo, berryMat);
    berry.position.set(bx, by, bz);
    berriesGroup.add(berry);
  }
  root.add(berriesGroup);

  return { root, berriesGroup };
}

export function createDropMesh(
  kind: DropKind,
  woodMat: THREE.Material,
  rockMat: THREE.Material,
  berryMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  if (kind === "WOOD") {
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.12, 0.82, 7),
      woodMat
    );
    log.rotation.z = Math.PI / 2;
    log.position.y = 0.12;
    log.castShadow = true;
    g.add(log);
  } else if (kind === "STONE") {
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), rockMat);
    st.position.y = 0.16;
    g.add(st);
  } else {
    const br = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), berryMat);
    br.position.y = 0.14;
    g.add(br);
  }
  return g;
}

// ============================================================================
// 3. Buildable Structures (Campfire with non-shadow PointLight, Palisade Fence)
// ============================================================================

export interface CampfireVisual {
  root: THREE.Group;
  flameGroup: THREE.Group;
  light: THREE.PointLight;
  embers: THREE.Mesh[];
}

export function createCampfireVisual(
  rockMat: THREE.Material,
  woodMat: THREE.Material
): CampfireVisual {
  const root = new THREE.Group();

  // Circle of 8 campfire stones
  const stoneGeo = new THREE.DodecahedronGeometry(0.16, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = new THREE.Mesh(stoneGeo, rockMat);
    s.position.set(Math.cos(a) * 0.56, 0.11, Math.sin(a) * 0.56);
    s.scale.set(1.2, 0.72, 1.0);
    s.castShadow = true;
    root.add(s);
  }

  // Crossed firewood logs
  const logGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.92, 6);
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(logGeo, woodMat);
    const a = (i / 4) * Math.PI;
    log.position.y = 0.14;
    log.rotation.z = Math.PI / 2 - 0.32;
    log.rotation.y = a;
    root.add(log);
  }

  // Glowing coal bed
  const coalMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
  const coals = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.42, 0.08, 10),
    coalMat
  );
  coals.position.y = 0.05;
  root.add(coals);

  // Layered flame tongues
  const flameGroup = new THREE.Group();
  const outerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.82, 7),
    new THREE.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.9,
    })
  );
  outerFlame.position.y = 0.48;

  const innerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.56, 6),
    new THREE.MeshBasicMaterial({
      color: 0xffe27a,
      transparent: true,
      opacity: 0.95,
    })
  );
  innerFlame.position.y = 0.38;
  flameGroup.add(outerFlame, innerFlame);
  root.add(flameGroup);

  // Rising lightweight ember sparks (pooled right inside campfire)
  const embers: THREE.Mesh[] = [];
  const emberGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xffb74d });
  for (let i = 0; i < 6; i++) {
    const e = new THREE.Mesh(emberGeo, emberMat);
    e.position.set(0, 0.4 + i * 0.25, 0);
    flameGroup.add(e);
    embers.push(e);
  }

  // IMPORTANT: castShadow = false on PointLight to guarantee silky-smooth FPS!
  const light = new THREE.PointLight(0xff8a30, 14, 18, 1.55);
  light.position.set(0, 1.15, 0);
  light.castShadow = false;
  root.add(light);

  return { root, flameGroup, light, embers };
}

/** Wooden Palisade Fence segment: 3.1m wide along local X, forward +Z, pivot y = 0 */
export function createFenceMesh(woodMat: THREE.Material): THREE.Group {
  const root = new THREE.Group();

  const stakeGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.95, 6);
  const tipGeo = new THREE.ConeGeometry(0.11, 0.32, 6);

  for (let i = -2; i <= 2; i++) {
    const xOff = i * 0.62;
    const hJitter = (i % 2 === 0 ? 0.08 : -0.04);
    const stake = new THREE.Mesh(stakeGeo, woodMat);
    stake.position.set(xOff, 0.97 + hJitter, 0);
    stake.castShadow = true;
    stake.receiveShadow = true;

    const tip = new THREE.Mesh(tipGeo, woodMat);
    tip.position.set(xOff, 2.1 + hJitter, 0);
    tip.castShadow = true;

    root.add(stake, tip);
  }

  // Horizontal binding crossbars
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
  const material = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.42,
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
// 4. Unified Stylized Survivor Rig (Shared for FPS & TPS)
// ============================================================================

export interface PlayerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  /** World-space TPS right arm + hatchet */
  tpsRightArm: THREE.Group;
  /** World-space TPS left arm + torch */
  tpsLeftArm: THREE.Group;
  tpsTorchGroup: THREE.Group;
  tpsTorchFlame: THREE.Mesh;
  /** Camera-attached FPS viewmodel group (hatchet + torch) */
  fpsViewmodel: THREE.Group;
  fpsAxePivot: THREE.Group;
  fpsTorchGroup: THREE.Group;
  fpsTorchFlame: THREE.Mesh;
  /** Non-shadow torch PointLight (reparented or positioned dynamically) */
  torchLight: THREE.PointLight;
}

function createHatchetModel(): THREE.Group {
  const axe = new THREE.Group();
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0x6e4b2e,
    roughness: 0.85,
  });
  const stoneHeadMat = new THREE.MeshStandardMaterial({
    color: 0x7b818c,
    roughness: 0.65,
    metalness: 0.2,
  });
  const wrapMat = new THREE.MeshStandardMaterial({
    color: 0x2e231c,
    roughness: 0.9,
  });

  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.03, 0.56, 7),
    handleMat
  );
  handle.position.y = 0.24;
  const wrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, 0.09, 7),
    wrapMat
  );
  wrap.position.y = 0.46;
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.13, 0.22),
    stoneHeadMat
  );
  blade.position.set(0, 0.48, 0.075);

  axe.add(handle, wrap, blade);
  return axe;
}

function createHandheldTorchModel(): { group: THREE.Group; flame: THREE.Mesh } {
  const group = new THREE.Group();
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.032, 0.54, 7),
    new THREE.MeshStandardMaterial({ color: 0x5c3e24, roughness: 0.88 })
  );
  stick.position.y = 0.25;

  const cloth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.04, 0.13, 7),
    new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.95 })
  );
  cloth.position.y = 0.52;

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.085, 0.26, 6),
    new THREE.MeshBasicMaterial({
      color: 0xffa638,
      transparent: true,
      opacity: 0.95,
    })
  );
  flame.position.y = 0.68;

  group.add(stick, cloth, flame);
  return { group, flame };
}

export function createPlayerRig(): PlayerRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0x3f4e3d, // Muted olive mountain parka
    roughness: 0.78,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: 0x5e432c, // Canvas backpack
    roughness: 0.85,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x262932,
    roughness: 0.8,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe3b896,
    roughness: 0.72,
  });
  const beanieMat = new THREE.MeshStandardMaterial({
    color: 0x99352b, // High-contrast muted terracotta knit beanie for TPS readability!
    roughness: 0.82,
  });

  // Legs (pivot at hip y = 0.82)
  const buildLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, 0.82, 0);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.8, 0.19),
      pantsMat
    );
    mesh.position.y = -0.4;
    mesh.castShadow = true;
    leg.add(mesh);
    bodyGroup.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(0.13);
  const rightLeg = buildLeg(-0.13);

  // Torso & Backpack
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.58, 0.26),
    jacketMat
  );
  torso.position.y = 1.12;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const backpack = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.42, 0.18),
    packMat
  );
  backpack.position.set(0, 1.14, -0.2);
  backpack.castShadow = true;
  bodyGroup.add(backpack);

  // Head + Knit Beanie
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.44, 0);
  const cranium = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.26, 0.26),
    skinMat
  );
  cranium.position.y = 0.13;
  cranium.castShadow = true;
  const beanie = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.13, 0.28),
    beanieMat
  );
  beanie.position.y = 0.25;
  headGroup.add(cranium, beanie);
  bodyGroup.add(headGroup);

  // TPS Right Arm holding Hatchet
  const tpsRightArm = new THREE.Group();
  tpsRightArm.position.set(-0.3, 1.34, 0);
  const rArmMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.52, 0.14),
    jacketMat
  );
  rArmMesh.position.y = -0.24;
  rArmMesh.castShadow = true;
  const tpsAxe = createHatchetModel();
  tpsAxe.position.set(0, -0.46, 0.12);
  tpsAxe.rotation.x = Math.PI * 0.42;
  tpsRightArm.add(rArmMesh, tpsAxe);
  bodyGroup.add(tpsRightArm);

  // TPS Left Arm holding Torch
  const tpsLeftArm = new THREE.Group();
  tpsLeftArm.position.set(0.3, 1.34, 0);
  const lArmMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.52, 0.14),
    jacketMat
  );
  lArmMesh.position.y = -0.24;
  lArmMesh.castShadow = true;
  const tpsTorch = createHandheldTorchModel();
  tpsTorch.group.position.set(0.02, -0.42, 0.18);
  tpsTorch.group.rotation.x = 0.35;
  tpsLeftArm.add(lArmMesh, tpsTorch.group);
  bodyGroup.add(tpsLeftArm);

  // FPS Viewmodel (attached directly to camera in MistyRidgeScene)
  const fpsViewmodel = new THREE.Group();
  const fpsAxePivot = new THREE.Group();
  fpsAxePivot.position.set(0.36, -0.34, -0.58);
  const fpsAxe = createHatchetModel();
  fpsAxe.rotation.set(0.18, Math.PI, 0.12);
  fpsAxePivot.add(fpsAxe);
  fpsViewmodel.add(fpsAxePivot);

  const fpsTorch = createHandheldTorchModel();
  fpsTorch.group.position.set(-0.36, -0.36, -0.56);
  fpsTorch.group.rotation.set(0.16, 0, -0.1);
  fpsViewmodel.add(fpsTorch.group);

  // Non-shadow PointLight for Handheld Torch
  const torchLight = new THREE.PointLight(0xff9b42, 0, 14, 1.6);
  torchLight.castShadow = false;

  return {
    root,
    bodyGroup,
    headGroup,
    leftLeg,
    rightLeg,
    tpsRightArm,
    tpsLeftArm,
    tpsTorchGroup: tpsTorch.group,
    tpsTorchFlame: tpsTorch.flame,
    fpsViewmodel,
    fpsAxePivot,
    fpsTorchGroup: fpsTorch.group,
    fpsTorchFlame: fpsTorch.flame,
    torchLight,
  };
}

// ============================================================================
// 5. Nocturnal Forest Stalker Monster Rig (Forward = +Z, Pivot = y 0)
// ============================================================================

export interface MonsterRig {
  root: THREE.Group;
  torso: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
}

export function createMonsterRig(): MonsterRig {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.82,
    metalness: 0.08,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffc857 });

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

  // Hunched gaunt torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.96, 0);
  const rib = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.72, 0.26),
    bodyMat
  );
  rib.position.set(0, 0.36, 0.06);
  rib.rotation.x = 0.22;
  rib.castShadow = true;
  torso.add(rib);

  // Gaunt skull-like head + dark branch horns + glowing pale-amber eyes (+Z)
  const head = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.2, 0),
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

  // Long clawed arms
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
    bodyMat,
  };
}
