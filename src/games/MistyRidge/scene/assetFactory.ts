/**
 * Misty Ridge — 3D Asset Factory & Stage 2 `.glb` / `.hdr` Replacement Seam
 *
 * STRICT 3D ASSET CONVENTIONS (all procedural meshes & Stage 2B `.glb` models follow these):
 *   - Scale:   1 unit = 1 meter
 *   - Pivot:   Bottom-center grounded at y = 0
 *   - Forward: +Z faces forward (standard glTF 2.0 convention)
 *   - External asset root: `public/assets/misty-ridge/`
 *     Loaded asynchronously by `scene/assetLoader.ts` with instant fallback to the
 *     stylized low-poly procedural builders below when files are absent.
 */
import * as THREE from "three";
import type { DropKind, PlacementKind } from "../types";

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
// 1. Pine Forest Dual-Layer Instanced Geometries (Tapered Trunk + 4-Tier Crown)
// ============================================================================

/** Tapered pine trunk with flared root base, pivot strictly at y = 0, height = 5.6m */
export function createPineTrunkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.12, 0.35, 5.6, 8);
  geo.translate(0, 2.8, 0);
  return geo;
}

/**
 * Single merged-attribute 4-tier offset pine needle crown geometry (pivot y = 0)
 * with angular twist and slight natural organic offset per tier, rendering the whole
 * forest foliage in ONE InstancedMesh draw call.
 */
export function createPineFoliageGeometry(): THREE.BufferGeometry {
  const tiers: ReadonlyArray<{
    radius: number;
    height: number;
    centerY: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    offsetX: number;
    offsetZ: number;
  }> = [
    {
      radius: 2.15,
      height: 2.75,
      centerY: 3.75,
      rotY: 0.0,
      tiltX: 0.03,
      tiltZ: -0.02,
      offsetX: 0.05,
      offsetZ: -0.03,
    },
    {
      radius: 1.78,
      height: 2.6,
      centerY: 5.2,
      rotY: 0.48,
      tiltX: -0.025,
      tiltZ: 0.035,
      offsetX: -0.06,
      offsetZ: 0.04,
    },
    {
      radius: 1.38,
      height: 2.45,
      centerY: 6.55,
      rotY: 0.96,
      tiltX: 0.02,
      tiltZ: 0.025,
      offsetX: 0.04,
      offsetZ: 0.03,
    },
    {
      radius: 0.92,
      height: 2.15,
      centerY: 7.75,
      rotY: 1.45,
      tiltX: -0.02,
      tiltZ: -0.02,
      offsetX: -0.02,
      offsetZ: -0.02,
    },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  for (const tier of tiers) {
    const raw = new THREE.ConeGeometry(tier.radius, tier.height, 7);
    raw.rotateY(tier.rotY);
    raw.rotateX(tier.tiltX);
    raw.rotateZ(tier.tiltZ);
    raw.translate(tier.offsetX, tier.centerY, tier.offsetZ);

    const nonIndexed = raw.toNonIndexed();
    nonIndexed.computeVertexNormals();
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

export function createRockClusterMesh(
  rockMat: THREE.Material,
  externalTemplate?: THREE.Group | null
): THREE.Group {
  if (externalTemplate) {
    return externalTemplate.clone(true);
  }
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
  berryMat: THREE.Material,
  externalTemplate?: THREE.Group | null
): BerryBushVisual {
  const root = new THREE.Group();
  if (externalTemplate) {
    root.add(externalTemplate.clone(true));
  } else {
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), leafMat);
    body.scale.set(1.15, 0.82, 1.1);
    body.position.y = 0.46;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
  }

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
// 3. Buildable Structures (Campfire with HDR Flame & non-shadow PointLight, Fence)
// ============================================================================

export interface CampfireVisual {
  root: THREE.Group;
  flameGroup: THREE.Group;
  light: THREE.PointLight;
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

    // Glowing HDR coal bed (selective Bloom > 1.08)
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0x3b160c,
      emissive: new THREE.Color(0xff4a14),
      emissiveIntensity: 1.85,
      roughness: 0.85,
    });
    const coals = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.42, 0.08, 10),
      coalMat
    );
    coals.position.y = 0.05;
    root.add(coals);
  }

  // Layered HDR emissive flame tongues (triggers selective Bloom gently)
  const flameGroup = new THREE.Group();
  const outerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.84, 7),
    new THREE.MeshStandardMaterial({
      color: 0xff7b1c,
      emissive: new THREE.Color(0xff6b16),
      emissiveIntensity: 2.15,
      roughness: 0.4,
      transparent: true,
      opacity: 0.9,
    })
  );
  outerFlame.position.y = 0.48;

  const innerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.54, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffe484,
      emissive: new THREE.Color(0xffda6b),
      emissiveIntensity: 2.75,
      roughness: 0.3,
      transparent: true,
      opacity: 0.96,
    })
  );
  innerFlame.position.y = 0.38;
  flameGroup.add(outerFlame, innerFlame);
  root.add(flameGroup);

  // STRICT RULE: castShadow = false on every PointLight to keep FPS high!
  const light = new THREE.PointLight(0xff8a30, 14, 18, 1.55);
  light.position.set(0, 1.15, 0);
  light.castShadow = false;
  root.add(light);

  return { root, flameGroup, light };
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
// 4. Unified Stylized Low-Poly Survivor Rig (Shared for FPS & TPS)
// ============================================================================

export interface PlayerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  proceduralBody: THREE.Group;
  externalBodySlot: THREE.Group;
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
  /** Non-shadow torch PointLight */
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
    roughness: 0.62,
    metalness: 0.22,
    flatShading: true,
  });
  const wrapMat = new THREE.MeshStandardMaterial({
    color: 0x2e231c,
    roughness: 0.9,
  });

  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.028, 0.56, 7),
    handleMat
  );
  handle.position.y = 0.24;
  const wrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.09, 7),
    wrapMat
  );
  wrap.position.y = 0.46;
  const blade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.095, 0.18, 5),
    stoneHeadMat
  );
  blade.rotation.x = Math.PI / 2;
  blade.scale.set(0.45, 1.0, 0.78);
  blade.position.set(0, 0.48, 0.085);

  axe.add(handle, wrap, blade);
  return axe;
}

function createHandheldTorchModel(): { group: THREE.Group; flame: THREE.Mesh } {
  const group = new THREE.Group();
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.031, 0.54, 7),
    new THREE.MeshStandardMaterial({ color: 0x5c3e24, roughness: 0.88 })
  );
  stick.position.y = 0.25;

  const cloth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.038, 0.13, 7),
    new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.95 })
  );
  cloth.position.y = 0.52;

  // HDR emissive flame (selective Bloom > 1.08)
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.082, 0.25, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffa638,
      emissive: new THREE.Color(0xff9226),
      emissiveIntensity: 2.45,
      roughness: 0.35,
      transparent: true,
      opacity: 0.95,
    })
  );
  flame.position.y = 0.67;

  group.add(stick, cloth, flame);
  return { group, flame };
}

/**
 * Sleek stylized low-poly survivor fallback (tapered parka silhouette, soft faceted head &
 * mountain hood, rolled-mat canvas backpack, natural hatchet & torch hold).
 */
export function createPlayerRig(): PlayerRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const proceduralBody = new THREE.Group();
  const externalBodySlot = new THREE.Group();
  externalBodySlot.visible = false;
  bodyGroup.add(proceduralBody, externalBodySlot);
  root.add(bodyGroup);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d3f, // Deep misty highland moss-olive parka
    roughness: 0.82,
    flatShading: true,
  });
  const yokeMat = new THREE.MeshStandardMaterial({
    color: 0x2a3330, // Subtle dark charcoal shoulder yoke
    roughness: 0.86,
    flatShading: true,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0x7c5439, // Warm muted leather/wool neck wrap
    roughness: 0.88,
    flatShading: true,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: 0x5c4734, // Weathered expedition canvas pack
    roughness: 0.88,
    flatShading: true,
  });
  const matRollMat = new THREE.MeshStandardMaterial({
    color: 0x3d5248,
    roughness: 0.9,
    flatShading: true,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x242830,
    roughness: 0.84,
    flatShading: true,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x2e2119,
    roughness: 0.9,
    flatShading: true,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xddb391,
    roughness: 0.76,
    flatShading: true,
  });
  const hoodMat = new THREE.MeshStandardMaterial({
    color: 0x2c3b36, // Cohesive dark pine-slate trail cap/hood (no blocky red cube)
    roughness: 0.85,
    flatShading: true,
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

  // Tapered Parka Torso + Shoulder Yoke + Utility Belt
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

  // Warm neck scarf wrap
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.125, 0.042, 6, 9),
    scarfMat
  );
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.42;
  proceduralBody.add(scarf);

  // Contoured Expedition Survival Backpack + Bedroll on Top (-Z back)
  const packBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.16, 0.42, 7),
    packMat
  );
  packBody.scale.set(1.22, 1.0, 0.72);
  packBody.position.set(0, 1.12, -0.22);
  packBody.castShadow = true;
  proceduralBody.add(packBody);

  const bedroll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.36, 7),
    matRollMat
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.36, -0.22);
  bedroll.castShadow = true;
  proceduralBody.add(bedroll);

  // Sculpted Faceted Low-Poly Head + Contoured Mountain Cap/Hood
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

  // Tapered TPS Right Arm holding Stone-Wood Hatchet naturally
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
  const tpsAxe = createHatchetModel();
  tpsAxe.position.set(0, -0.47, 0.12);
  tpsAxe.rotation.set(Math.PI * 0.38, 0, 0.06);
  tpsRightArm.add(rUpper, rForearm, rHand, tpsAxe);
  proceduralBody.add(tpsRightArm);

  // Tapered TPS Left Arm holding Torch naturally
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
  const tpsTorch = createHandheldTorchModel();
  tpsTorch.group.position.set(0.02, -0.44, 0.17);
  tpsTorch.group.rotation.set(0.32, 0, -0.06);
  tpsLeftArm.add(lUpper, lForearm, lHand, tpsTorch.group);
  proceduralBody.add(tpsLeftArm);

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

  // STRICT RULE: castShadow = false on Handheld Torch PointLight
  const torchLight = new THREE.PointLight(0xff9b42, 0, 14, 1.6);
  torchLight.castShadow = false;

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

export function createMonsterRig(
  externalTemplate?: THREE.Group | null
): MonsterRig {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.82,
    metalness: 0.08,
    flatShading: true,
  });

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
      bodyMat,
    };
  }

  // HDR emissive pale-amber eyes (bloom subtly in dark pine mist)
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xffd275,
    emissive: new THREE.Color(0xffbd42),
    emissiveIntensity: 2.35,
    roughness: 0.25,
  });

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
    new THREE.CylinderGeometry(0.19, 0.14, 0.74, 7),
    bodyMat
  );
  rib.scale.set(1.15, 1.0, 0.72);
  rib.position.set(0, 0.36, 0.06);
  rib.rotation.x = 0.22;
  rib.castShadow = true;
  torso.add(rib);

  // Gaunt skull-like head + dark branch horns + glowing eyes (+Z)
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
