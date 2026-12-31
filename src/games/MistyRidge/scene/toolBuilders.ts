import * as THREE from "three";
import type { PlacementKind, ShieldTier } from "../types";
import {
  type PainterlyEnvUniforms,
  createPainterlyEntityMaterial,
} from "./shaders/painterly";

// ============================================================================
// Detailed Stylized Low-Poly Tools, Weapons, Shields & Iron Lantern
// (All grounded/gripped cleanly for both FPS viewmodel and TPS survivor rig)
// ============================================================================

/**
 * Stylized Painterly Hatchet / Iron Axe:
 * - Curved tapered hickory handle + leather grip wrap + butt pommel
 * - Beveled double-cheek forged blade with crisp bright cutting edge bevel & lashing collar
 */
export function createDetailedAxeModel(
  env: PainterlyEnvUniforms,
  tier: "stone" | "iron"
): THREE.Group {
  const axe = new THREE.Group();
  const isIron = tier === "iron";

  const handleMat = createPainterlyEntityMaterial(env, {
    colorHex: isIron ? 0x6b4528 : 0x7d5636,
    rimColorHex: 0xffe6bd,
    rimStrength: 0.24,
  });
  const wrapMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x3b2920,
    rimStrength: 0.2,
  });
  const headMat = createPainterlyEntityMaterial(env, {
    colorHex: isIron ? 0x526070 : 0x575d63,
    rimColorHex: isIron ? 0xe2f0ff : 0xc7d2de,
    rimStrength: isIron ? 0.44 : 0.3,
    rimPower: 2.5,
  });
  const edgeMat = createPainterlyEntityMaterial(env, {
    colorHex: isIron ? 0x9aa9ba : 0x7a828c,
    rimColorHex: 0xffffff,
    rimStrength: 0.5,
    rimPower: 2.2,
  });

  // Lower curved ergonomic shaft + pommel cap
  const lowerShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.021, 0.026, 0.28, 7),
    handleMat
  );
  lowerShaft.position.set(0, 0.14, 0);
  lowerShaft.rotation.x = 0.05;

  const upperShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.021, 0.3, 7),
    handleMat
  );
  upperShaft.position.set(0, 0.41, -0.01);
  upperShaft.rotation.x = -0.04;

  const pommel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.031, 0.025, 0.05, 7),
    wrapMat
  );
  pommel.position.set(0, 0.015, 0.008);

  // Leather grip binding & lashing collar under axe head
  const gripWrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.027, 0.028, 0.12, 7),
    wrapMat
  );
  gripWrap.position.set(0, 0.11, 0.004);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.032, 0.11, 7),
    wrapMat
  );
  collar.position.set(0, 0.49, -0.012);

  // Forged head poll + tapered blade cheek + sharpened cutting bevel
  const poll = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.088, 0.078),
    headMat
  );
  poll.position.set(0, 0.5, -0.01);

  const cheek = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.086, 0.14, 4),
    headMat
  );
  cheek.rotation.x = Math.PI / 2;
  cheek.rotation.y = Math.PI / 4;
  cheek.scale.set(0.36, 1.0, 0.88);
  cheek.position.set(0, 0.5, 0.075);

  const bevel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.084, 0.045, 4),
    edgeMat
  );
  bevel.rotation.x = Math.PI / 2;
  bevel.rotation.y = Math.PI / 4;
  bevel.scale.set(0.2, 1.0, 0.92);
  bevel.position.set(0, 0.5, 0.155);

  axe.add(lowerShaft, upperShaft, pommel, gripWrap, collar, poll, cheek, bevel);
  return axe;
}

/**
 * Stylized Mining Pickaxe (Stone / Iron) with twin curved spikes & lashed collar.
 */
export function createPickaxeModel(
  env: PainterlyEnvUniforms,
  tier: "stone" | "iron"
): THREE.Group {
  const pick = new THREE.Group();
  const isIron = tier === "iron";

  const handleMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x765032,
    rimStrength: 0.24,
  });
  const wrapMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x3b2920,
    rimStrength: 0.2,
  });
  const headMat = createPainterlyEntityMaterial(env, {
    colorHex: isIron ? 0x556475 : 0x5f656b,
    rimColorHex: isIron ? 0xe6f3ff : 0xc7d1db,
    rimStrength: isIron ? 0.44 : 0.3,
  });

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.026, 0.62, 7),
    handleMat
  );
  shaft.position.y = 0.28;

  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.082, 0.09),
    wrapMat
  );
  collar.position.set(0, 0.54, 0);

  // Forward mining spike
  const frontSpike = new THREE.Mesh(
    new THREE.ConeGeometry(0.042, 0.22, 5),
    headMat
  );
  frontSpike.rotation.x = Math.PI * 0.58;
  frontSpike.scale.set(0.65, 1.0, 0.85);
  frontSpike.position.set(0, 0.52, 0.13);

  // Rear chisel / counterbalance pick
  const rearSpike = new THREE.Mesh(
    new THREE.ConeGeometry(0.036, 0.18, 5),
    headMat
  );
  rearSpike.rotation.x = -Math.PI * 0.58;
  rearSpike.scale.set(0.65, 1.0, 0.85);
  rearSpike.position.set(0, 0.52, -0.11);

  pick.add(shaft, collar, frontSpike, rearSpike);
  return pick;
}

/**
 * Long Stylized Wooden Spear with leather wraps & leaf-shaped lashed blade.
 */
export function createSpearModel(env: PainterlyEnvUniforms): THREE.Group {
  const spear = new THREE.Group();
  const shaftMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x86613e,
    rimColorHex: 0xffe8c2,
    rimStrength: 0.26,
  });
  const wrapMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x452d20,
    rimStrength: 0.2,
  });
  const tipMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x67727d,
    rimColorHex: 0xe6f2ff,
    rimStrength: 0.42,
  });

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.024, 1.24, 7),
    shaftMat
  );
  shaft.position.y = 0.42;

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.18, 7),
    wrapMat
  );
  grip.position.y = 0.18;

  const lashing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.027, 0.024, 0.09, 7),
    wrapMat
  );
  lashing.position.y = 1.02;

  const head = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.28, 4), tipMat);
  head.scale.set(0.45, 1.0, 1.0);
  head.position.y = 1.18;

  spear.add(shaft, grip, lashing, head);
  return spear;
}

/**
 * Stylized Buckler / Kite Shield (Wood planks + leather boss OR Riveted Forged Iron).
 */
export function createShieldModel(
  env: PainterlyEnvUniforms,
  tier: Exclude<ShieldTier, "none">
): THREE.Group {
  const shield = new THREE.Group();
  const isIron = tier === "iron";

  const bodyMat = createPainterlyEntityMaterial(env, {
    colorHex: isIron ? 0x4f5c6b : 0x7d5736,
    rimColorHex: isIron ? 0xe6f4ff : 0xffe6bd,
    rimStrength: isIron ? 0.46 : 0.3,
  });
  const rimMat = createPainterlyEntityMaterial(env, {
    colorHex: isIron ? 0x8697a8 : 0x4d3a2c,
    rimColorHex: 0xffffff,
    rimStrength: isIron ? 0.5 : 0.28,
  });

  const face = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.27, 0.04, 8),
    bodyMat
  );
  face.rotation.x = Math.PI / 2;
  face.scale.set(0.86, 1.0, 1.08);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.024, 6, 8), rimMat);
  rim.scale.set(0.86, 1.08, 1.0);
  rim.position.z = 0.012;

  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.078, 8, 6), rimMat);
  boss.scale.set(1.0, 1.0, 0.55);
  boss.position.z = 0.032;

  shield.add(face, rim, boss);
  return shield;
}

/**
 * Stylized Forged Iron Lantern with selective HDR warm amber glow core.
 */
export function createIronLanternModel(env: PainterlyEnvUniforms): {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const ironMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x38414c,
    rimColorHex: 0xd9e8f5,
    rimStrength: 0.4,
  });

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.1, 0.05, 6),
    ironMat
  );
  base.position.y = 0.03;

  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.09, 6),
    ironMat
  );
  cap.position.y = 0.27;

  const postGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.2, 4);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const post = new THREE.Mesh(postGeo, ironMat);
    post.position.set(Math.cos(a) * 0.072, 0.14, Math.sin(a) * 0.072);
    group.add(post);
  }

  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.075, 0.01, 5, 10, Math.PI),
    ironMat
  );
  handle.position.y = 0.31;

  // Warm glowing HDR lantern crystal (triggers soft selective Bloom when lit)
  const coreMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.058, 0.16, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: new THREE.Color(0xffaa38),
      emissiveIntensity: 2.5,
      roughness: 0.25,
      transparent: true,
      opacity: 0.95,
    })
  );
  coreMesh.position.y = 0.14;

  group.add(base, cap, handle, coreMesh);
  return { group, coreMesh };
}

// ============================================================================
// Phase 3A Crafting & Defense Structures (Workbench, Furnace, Trap, Shelter, Stone Wall)
// ============================================================================

export function createWorkbenchMesh(
  woodMat: THREE.Material,
  darkWoodMat: THREE.Material,
  ironMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const legGeo = new THREE.BoxGeometry(0.14, 0.84, 0.14);
  const legOffsets: ReadonlyArray<[number, number]> = [
    [-0.68, -0.36],
    [0.68, -0.36],
    [-0.68, 0.36],
    [0.68, 0.36],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(legGeo, darkWoodMat);
    leg.position.set(lx, 0.42, lz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    g.add(leg);
  }

  const shelf = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.07, 0.72),
    darkWoodMat
  );
  shelf.position.set(0, 0.26, 0);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.12, 0.94), woodMat);
  top.position.set(0, 0.88, 0);
  top.castShadow = true;
  top.receiveShadow = true;

  // Stylized craft anvil block + mallet on tabletop
  const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.2), ironMat);
  anvil.position.set(0.45, 1.0, -0.1);
  anvil.castShadow = true;

  const malletHead = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.18, 6),
    darkWoodMat
  );
  malletHead.rotation.z = Math.PI / 2;
  malletHead.position.set(-0.36, 0.99, 0.16);

  g.add(shelf, top, anvil, malletHead);
  return g;
}

export function createFurnaceMesh(stoneMat: THREE.Material): {
  root: THREE.Group;
  emberMesh: THREE.Mesh;
} {
  const root = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.74, 0.92, 0.82, 8),
    stoneMat
  );
  base.position.y = 0.41;
  base.castShadow = true;
  base.receiveShadow = true;

  const dome = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.74, 0.72, 8),
    stoneMat
  );
  dome.position.y = 1.15;
  dome.castShadow = true;

  const chimney = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.38, 0.65, 7),
    stoneMat
  );
  chimney.position.y = 1.78;
  chimney.castShadow = true;

  // Glowing HDR molten hearth opening (triggers soft selective Bloom!)
  const emberMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.34, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0xff621a,
      emissive: new THREE.Color(0xff5a12),
      emissiveIntensity: 2.35,
      roughness: 0.35,
    })
  );
  emberMesh.position.set(0, 0.34, 0.78);

  root.add(base, dome, chimney, emberMesh);
  return { root, emberMesh };
}

export function createSpikeTrapMesh(
  woodMat: THREE.Material,
  darkWoodMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const frameA = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.08, 0.18),
    darkWoodMat
  );
  frameA.position.set(0, 0.04, -0.52);
  const frameB = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.08, 0.18),
    darkWoodMat
  );
  frameB.position.set(0, 0.04, 0.52);
  const frameC = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.08, 1.25),
    darkWoodMat
  );
  frameC.position.set(-0.72, 0.04, 0);
  const frameD = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.08, 1.25),
    darkWoodMat
  );
  frameD.position.set(0.72, 0.04, 0);
  g.add(frameA, frameB, frameC, frameD);

  const spikeGeo = new THREE.ConeGeometry(0.068, 0.56, 5);
  for (let row = -1; row <= 1; row++) {
    for (let col = -2; col <= 2; col++) {
      const spike = new THREE.Mesh(spikeGeo, woodMat);
      spike.position.set(col * 0.34, 0.25, row * 0.36);
      spike.rotation.x = row * 0.18;
      spike.rotation.z = -col * 0.09;
      spike.castShadow = true;
      g.add(spike);
    }
  }
  return g;
}

export function createShelterMesh(
  woodMat: THREE.Material,
  hideMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  // Sturdy A-frame timber poles
  const poleGeo = new THREE.CylinderGeometry(0.065, 0.075, 2.35, 6);
  const zEnds = [-1.15, 1.15];
  for (const ez of zEnds) {
    const leftPole = new THREE.Mesh(poleGeo, woodMat);
    leftPole.position.set(-0.62, 0.92, ez);
    leftPole.rotation.z = -0.52;
    leftPole.castShadow = true;

    const rightPole = new THREE.Mesh(poleGeo, woodMat);
    rightPole.position.set(0.62, 0.92, ez);
    rightPole.rotation.z = 0.52;
    rightPole.castShadow = true;
    g.add(leftPole, rightPole);
  }

  const ridgeBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 2.65, 6),
    woodMat
  );
  ridgeBeam.rotation.x = Math.PI / 2;
  ridgeBeam.position.set(0, 1.88, 0);
  ridgeBeam.castShadow = true;

  // Stitched warm hide tent roof panels
  const roofGeo = new THREE.BoxGeometry(0.09, 2.25, 2.48);
  const leftRoof = new THREE.Mesh(roofGeo, hideMat);
  leftRoof.position.set(-0.59, 0.98, 0);
  leftRoof.rotation.z = -0.52;
  leftRoof.castShadow = true;
  leftRoof.receiveShadow = true;

  const rightRoof = new THREE.Mesh(roofGeo, hideMat);
  rightRoof.position.set(0.59, 0.98, 0);
  rightRoof.rotation.z = 0.52;
  rightRoof.castShadow = true;
  rightRoof.receiveShadow = true;

  // Warm hide sleeping mat inside shelter
  const bedMat = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.1, 1.85),
    hideMat
  );
  bedMat.position.set(0, 0.06, 0);
  bedMat.receiveShadow = true;

  g.add(ridgeBeam, leftRoof, rightRoof, bedMat);
  return g;
}

export function createStoneWallMesh(
  stoneMat: THREE.Material,
  darkStoneMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const baseBlock = new THREE.Mesh(
    new THREE.BoxGeometry(3.12, 0.85, 0.62),
    darkStoneMat
  );
  baseBlock.position.set(0, 0.425, 0);
  baseBlock.castShadow = true;
  baseBlock.receiveShadow = true;

  const midBlock = new THREE.Mesh(
    new THREE.BoxGeometry(3.04, 0.82, 0.54),
    stoneMat
  );
  midBlock.position.set(0, 1.24, 0);
  midBlock.castShadow = true;
  midBlock.receiveShadow = true;

  // 3 chiseled battlement merlons along top
  const merlonGeo = new THREE.BoxGeometry(0.76, 0.44, 0.52);
  for (let i = -1; i <= 1; i++) {
    const m = new THREE.Mesh(merlonGeo, i === 0 ? darkStoneMat : stoneMat);
    m.position.set(i * 1.05, 1.86, 0);
    m.castShadow = true;
    g.add(m);
  }

  g.add(baseBlock, midBlock);
  return g;
}

export function createExtendedBlueprintGhost(kind: PlacementKind): {
  root: THREE.Group;
  material: THREE.MeshBasicMaterial;
} {
  const material = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });

  let root: THREE.Group;
  if (kind === "WORKBENCH") {
    root = createWorkbenchMesh(material, material, material);
  } else if (kind === "FURNACE") {
    root = createFurnaceMesh(material).root;
  } else if (kind === "SPIKE_TRAP") {
    root = createSpikeTrapMesh(material, material);
  } else if (kind === "SHELTER") {
    root = createShelterMesh(material, material);
  } else if (kind === "STONE_WALL") {
    root = createStoneWallMesh(material, material);
  } else {
    // Fallback simple ring
    root = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 1.2), material);
    box.position.y = 0.5;
    root.add(box);
  }
  return { root, material };
}

// ============================================================================
// InstancedMesh Geometries for New Gatherables (Wild Fiber & Iron Ore Veins)
// ============================================================================

/** Tall golden-wheat tufted wild flax/fiber clump (1 InstancedMesh for entire forest!) */
export function createFiberClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const stalkCount = 13;

  const appendPart = (geo: THREE.BufferGeometry) => {
    const nonIdx = geo.toNonIndexed();
    nonIdx.computeVertexNormals();
    const pos = nonIdx.getAttribute("position");
    const norm = nonIdx.getAttribute("normal");
    for (let k = 0; k < pos.count; k++) {
      positions.push(pos.getX(k), pos.getY(k), pos.getZ(k));
      normals.push(norm.getX(k), norm.getY(k), norm.getZ(k));
    }
    geo.dispose();
    nonIdx.dispose();
  };

  for (let i = 0; i < stalkCount; i++) {
    const ang = (i / stalkCount) * Math.PI * 2 + (i % 2) * 0.25;
    const dist = 0.06 + (i % 3) * 0.11;
    const h = 0.85 + (i % 4) * 0.16;
    const tilt = 0.18 + (i % 3) * 0.13;

    const cone = new THREE.ConeGeometry(0.056, h, 4);
    cone.translate(0, h * 0.5, 0);
    cone.rotateZ(tilt);
    cone.rotateY(ang);
    cone.translate(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
    appendPart(cone);

    // Golden-wheat plume seed head on taller stalks so fiber stands out unmistakably!
    if (i % 2 === 0) {
      const tipDist = dist + Math.sin(tilt) * h * 0.92;
      const tipY = Math.cos(tilt) * h * 0.94;
      const plume = new THREE.OctahedronGeometry(0.085, 0);
      plume.scale(0.85, 1.55, 0.85);
      plume.translate(Math.cos(ang) * tipDist, tipY, Math.sin(ang) * tipDist);
      appendPart(plume);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/** Angular magnetite boulder laced with metallic iron ore seams (1 InstancedMesh!) */
export function createIronVeinGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const parts: ReadonlyArray<{
    r: number;
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
  }> = [
    { r: 0.64, x: 0, y: 0.34, z: 0, sx: 1.24, sy: 0.88, sz: 1.08, ry: 0.2 },
    { r: 0.42, x: 0.44, y: 0.24, z: 0.26, sx: 1.05, sy: 0.78, sz: 0.92, ry: 1.1 },
    { r: 0.36, x: -0.38, y: 0.28, z: -0.24, sx: 0.92, sy: 1.12, sz: 0.85, ry: 2.2 },
    { r: 0.22, x: 0.14, y: 0.74, z: -0.06, sx: 0.85, sy: 1.15, sz: 0.85, ry: 0.6 },
  ];

  for (const pt of parts) {
    const rock = new THREE.DodecahedronGeometry(pt.r, 0);
    rock.scale(pt.sx, pt.sy, pt.sz);
    rock.rotateY(pt.ry);
    rock.translate(pt.x, pt.y, pt.z);
    const nonIdx = rock.toNonIndexed();
    nonIdx.computeVertexNormals();
    const pos = nonIdx.getAttribute("position");
    const norm = nonIdx.getAttribute("normal");
    for (let k = 0; k < pos.count; k++) {
      positions.push(pos.getX(k), pos.getY(k), pos.getZ(k));
      normals.push(norm.getX(k), norm.getY(k), norm.getZ(k));
    }
    rock.dispose();
    nonIdx.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

// ============================================================================
// Merged Single-Draw-Call InstancedMesh Geometries for Base Walls & Traps!
// (Up to 96 built Fences, Stone Walls & Spike Traps rendered in 3 draw calls!)
// ============================================================================

function mergeNonIndexedParts(
  parts: THREE.BufferGeometry[]
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  for (const raw of parts) {
    const ni = raw.index ? raw.toNonIndexed() : raw;
    ni.computeVertexNormals();
    const pos = ni.getAttribute("position");
    const norm = ni.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    if (ni !== raw) ni.dispose();
    raw.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

/** Merged Palisade Wood Fence Geometry (3.1m wide, 1 InstancedMesh draw call!) */
export function createFenceMergedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = -2; i <= 2; i++) {
    const xOff = i * 0.62;
    const hJitter = i % 2 === 0 ? 0.08 : -0.04;
    const stake = new THREE.CylinderGeometry(0.11, 0.14, 1.95, 6);
    stake.translate(xOff, 0.97 + hJitter, 0);
    parts.push(stake);

    const tip = new THREE.ConeGeometry(0.11, 0.32, 6);
    tip.translate(xOff, 2.1 + hJitter, 0);
    parts.push(tip);
  }
  const lowerBar = new THREE.BoxGeometry(3.05, 0.12, 0.1);
  lowerBar.translate(0, 0.65, 0.11);
  parts.push(lowerBar);

  const upperBar = new THREE.BoxGeometry(3.05, 0.12, 0.1);
  upperBar.translate(0, 1.48, 0.11);
  parts.push(upperBar);

  return mergeNonIndexedParts(parts);
}

/** Merged Reinforced Stone Wall Geometry (3.1m wide, 1 InstancedMesh draw call!) */
export function createStoneWallMergedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const baseBlock = new THREE.BoxGeometry(3.12, 0.85, 0.62);
  baseBlock.translate(0, 0.425, 0);
  parts.push(baseBlock);

  const midBlock = new THREE.BoxGeometry(3.04, 0.82, 0.54);
  midBlock.translate(0, 1.24, 0);
  parts.push(midBlock);

  for (let i = -1; i <= 1; i++) {
    const merlon = new THREE.BoxGeometry(0.76, 0.44, 0.52);
    merlon.translate(i * 1.05, 1.86, 0);
    parts.push(merlon);
  }
  return mergeNonIndexedParts(parts);
}

/** Merged Spike Trap Bed Geometry (1 InstancedMesh draw call!) */
export function createSpikeTrapMergedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const fA = new THREE.BoxGeometry(1.75, 0.08, 0.18);
  fA.translate(0, 0.04, -0.52);
  const fB = new THREE.BoxGeometry(1.75, 0.08, 0.18);
  fB.translate(0, 0.04, 0.52);
  const fC = new THREE.BoxGeometry(0.18, 0.08, 1.25);
  fC.translate(-0.72, 0.04, 0);
  const fD = new THREE.BoxGeometry(0.18, 0.08, 1.25);
  fD.translate(0.72, 0.04, 0);
  parts.push(fA, fB, fC, fD);

  for (let row = -1; row <= 1; row++) {
    for (let col = -2; col <= 2; col++) {
      const spike = new THREE.ConeGeometry(0.068, 0.56, 5);
      spike.rotateX(row * 0.18);
      spike.rotateZ(-col * 0.09);
      spike.translate(col * 0.34, 0.25, row * 0.36);
      parts.push(spike);
    }
  }
  return mergeNonIndexedParts(parts);
}
