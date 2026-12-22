import * as THREE from "three";
import { ARENA_RADIUS, MOVE_DATA } from "../constants";
import { shortestAngleDelta, shortestAngleLerp } from "../engine/combatEngine";
import { CombatEvent, CombatState, FighterState } from "../types";
import {
  createAvenueRoadTexture,
  createAwningStripeTexture,
  createFacadeTexture,
  createIntersectionRoadTexture,
  createShopSignTexture,
  createSidewalkTileTexture,
  createSkyDomeTexture,
} from "./textures";

interface FighterRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  groundRing: THREE.Mesh;
  jacketMat: THREE.MeshStandardMaterial;
  shirtMat: THREE.MeshStandardMaterial;
  gloveMat: THREE.MeshStandardMaterial;
  groundRingMat: THREE.MeshBasicMaterial;
  baseRingColor: number;
}

interface PooledSpark {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface PooledShockwave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  billboard: boolean;
}

interface PooledSwingArc {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  spinSpeed: number;
  baseScale: number;
  vertical: boolean;
}

interface PooledDust {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface FighterPalette {
  jacket: number;
  shirt: number;
  pants: number;
  skin: number;
  gloves: number;
  shoes: number;
  accent: number;
  hasHeadband: boolean;
}

const P1_PALETTE: FighterPalette = {
  jacket: 0xc43536, // Brick red street jacket
  shirt: 0xf4f0e6,
  pants: 0x222630,
  skin: 0xf0c29e,
  gloves: 0xdf4f3a,
  shoes: 0x1a1c22,
  accent: 0xfaf7ef, // Bright martial headband
  hasHeadband: true,
};

const P2_PALETTE: FighterPalette = {
  jacket: 0x234278, // Deep steel-navy jacket
  shirt: 0xd4dbe6,
  pants: 0x272c36,
  skin: 0xeab992,
  gloves: 0x3b82f6,
  shoes: 0x181b20,
  accent: 0xd49e1c, // Gold trim on street cap
  hasHeadband: false,
};

function createLimbBox(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  offsetY: number
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = offsetY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createFighterRig(palette: FighterPalette): FighterRig {
  const root = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({
    color: palette.jacket,
    roughness: 0.62,
    metalness: 0.08,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: palette.shirt,
    roughness: 0.78,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: palette.pants,
    roughness: 0.72,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: palette.skin,
    roughness: 0.68,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: palette.gloves,
    roughness: 0.45,
    metalness: 0.12,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: palette.shoes,
    roughness: 0.55,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: palette.accent,
    roughness: 0.5,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1b1a1e,
    roughness: 0.85,
  });

  // Ground halo ring under fighter (stays at y = 0.025 relative to root when grounded)
  const ringGeo = new THREE.RingGeometry(0.42, 0.52, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: palette.jacket,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });
  const groundRing = new THREE.Mesh(ringGeo, ringMat);
  groundRing.position.y = 0.025;
  root.add(groundRing);

  // Pelvis / Root of Skeleton
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92;
  root.add(pelvis);

  const hipMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.16, 0.22),
    pantsMat
  );
  hipMesh.castShadow = true;
  pelvis.add(hipMesh);

  // Belt
  const beltMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.06, 0.24),
    accentMat
  );
  beltMesh.position.y = 0.07;
  pelvis.add(beltMesh);

  // Torso
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  pelvis.add(torso);

  const chestMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.48, 0.24),
    jacketMat
  );
  chestMesh.position.y = 0.26;
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  torso.add(chestMesh);

  // Front Shirt Panel (helps player immediately read which way fighter is facing)
  const shirtPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.44, 0.03),
    shirtMat
  );
  shirtPanel.position.set(0, 0.25, 0.12);
  torso.add(shirtPanel);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0);
  torso.add(head);

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.07, 0.09, 10),
    skinMat
  );
  neckMesh.position.y = 0.02;
  head.add(neckMesh);

  const cranium = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.26, 0.24),
    skinMat
  );
  cranium.position.y = 0.18;
  cranium.castShadow = true;
  head.add(cranium);

  // Stylized Eyes facing +Z
  const eyeGeo = new THREE.BoxGeometry(0.04, 0.03, 0.02);
  const leftEye = new THREE.Mesh(eyeGeo, hairMat);
  leftEye.position.set(0.055, 0.2, 0.12);
  const rightEye = new THREE.Mesh(eyeGeo, hairMat);
  rightEye.position.set(-0.055, 0.2, 0.12);
  head.add(leftEye, rightEye);

  if (palette.hasHeadband) {
    // P1: Spiky dark hair + bright martial headband with trailing tails
    const hairTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.1, 0.26),
      hairMat
    );
    hairTop.position.set(0, 0.32, -0.01);
    head.add(hairTop);

    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.055, 0.26),
      accentMat
    );
    band.position.set(0, 0.265, 0);
    head.add(band);

    const tail1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.18, 0.02),
      accentMat
    );
    tail1.position.set(0.03, 0.2, -0.15);
    tail1.rotation.x = 0.35;
    tail1.rotation.z = -0.2;
    const tail2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.14, 0.02),
      accentMat
    );
    tail2.position.set(-0.03, 0.21, -0.15);
    tail2.rotation.x = 0.45;
    tail2.rotation.z = 0.25;
    head.add(tail1, tail2);
  } else {
    // P2: Street bomber cap with contrasting visor facing +Z
    const capCrown = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.11, 0.26),
      hairMat
    );
    capCrown.position.set(0, 0.31, 0);
    head.add(capCrown);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.03, 0.12),
      accentMat
    );
    visor.position.set(0, 0.27, 0.16);
    head.add(visor);
  }

  // Arms (Left = +X, Right = -X when facing +Z)
  const buildArm = (xOffset: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xOffset, 0.44, 0);
    torso.add(shoulder);

    shoulder.add(createLimbBox(0.13, 0.28, 0.13, jacketMat, -0.13));

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    elbow.add(createLimbBox(0.11, 0.25, 0.11, skinMat, -0.12));

    const glove = new THREE.Mesh(
      new THREE.BoxGeometry(0.145, 0.145, 0.165),
      gloveMat
    );
    glove.position.set(0, -0.27, 0.02);
    glove.castShadow = true;
    elbow.add(glove);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(0.29);
  const rightArm = buildArm(-0.29);

  // Legs
  const buildLeg = (xOffset: number) => {
    const hip = new THREE.Group();
    hip.position.set(xOffset, -0.06, 0);
    pelvis.add(hip);

    hip.add(createLimbBox(0.15, 0.42, 0.16, pantsMat, -0.21));

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    knee.add(createLimbBox(0.13, 0.39, 0.14, pantsMat, -0.19));

    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.1, 0.26),
      shoeMat
    );
    shoe.position.set(0, -0.41, 0.05);
    shoe.castShadow = true;
    knee.add(shoe);

    return { hip, knee };
  };

  const leftLeg = buildLeg(0.12);
  const rightLeg = buildLeg(-0.12);

  return {
    root,
    pelvis,
    torso,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    groundRing,
    jacketMat,
    shirtMat,
    gloveMat,
    groundRingMat: ringMat,
    baseRingColor: palette.jacket,
  };
}

function animateFighterRig(
  rig: FighterRig,
  fighter: FighterState,
  elapsed: number
): void {
  rig.root.position.set(fighter.x, fighter.y, fighter.z);
  rig.root.rotation.y = fighter.facingYaw;
  // Keep ground ring firmly on the road surface even while jumping
  rig.groundRing.position.y = 0.025 - fighter.y;

  // Dynamic Emissive Visual Feedback: Hit-Flash, Parry Glow, Full-Rage Aura, Guard Break
  if (fighter.hitFlashTimer > 0) {
    rig.jacketMat.emissive.setHex(0xffffff);
    rig.jacketMat.emissiveIntensity = 0.72;
    rig.shirtMat.emissive.setHex(0xffffff);
    rig.shirtMat.emissiveIntensity = 0.65;
    rig.gloveMat.emissive.setHex(0xffffff);
    rig.gloveMat.emissiveIntensity = 0.5;
  } else if (fighter.parryFlashTimer > 0) {
    rig.jacketMat.emissive.setHex(0xffe88a);
    rig.jacketMat.emissiveIntensity = 0.85;
    rig.shirtMat.emissive.setHex(0xfff4c2);
    rig.shirtMat.emissiveIntensity = 0.7;
    rig.gloveMat.emissive.setHex(0xfff8d6);
    rig.gloveMat.emissiveIntensity = 0.95;
  } else if (fighter.action === "SPECIAL_BURST") {
    rig.jacketMat.emissive.setHex(0xff3b2f);
    rig.jacketMat.emissiveIntensity = 0.6;
    rig.shirtMat.emissive.setHex(0xffb703);
    rig.shirtMat.emissiveIntensity = 0.45;
    rig.gloveMat.emissive.setHex(0xffd166);
    rig.gloveMat.emissiveIntensity = 0.95;
  } else if (fighter.rage >= fighter.maxRage) {
    const pulse = 0.35 + 0.35 * Math.sin(elapsed * 8.5);
    rig.jacketMat.emissive.setHex(0xff5a1f);
    rig.jacketMat.emissiveIntensity = pulse * 0.38;
    rig.shirtMat.emissive.setHex(0x000000);
    rig.shirtMat.emissiveIntensity = 0;
    rig.gloveMat.emissive.setHex(0xff9f1c);
    rig.gloveMat.emissiveIntensity = 0.3 + pulse * 0.55;
  } else {
    rig.jacketMat.emissive.setHex(0x000000);
    rig.jacketMat.emissiveIntensity = 0;
    rig.shirtMat.emissive.setHex(0x000000);
    rig.shirtMat.emissiveIntensity = 0;
    rig.gloveMat.emissive.setHex(0x000000);
    rig.gloveMat.emissiveIntensity = 0;
  }

  // Ground ring visual cue (Parry flash / Full Rage / Guard Break flicker / Default)
  if (fighter.parryFlashTimer > 0) {
    rig.groundRingMat.color.setHex(0xfff3b0);
    rig.groundRingMat.opacity = 0.95;
    rig.groundRing.scale.setScalar(1.22);
  } else if (fighter.guardBrokenTimer > 0) {
    rig.groundRingMat.color.setHex(0x38bdf8);
    rig.groundRingMat.opacity = 0.25 + 0.3 * Math.abs(Math.sin(elapsed * 20));
    rig.groundRing.scale.setScalar(0.92);
  } else if (fighter.rage >= fighter.maxRage) {
    rig.groundRingMat.color.setHex(0xffb703);
    rig.groundRingMat.opacity = 0.65 + 0.25 * Math.sin(elapsed * 8.5);
    rig.groundRing.scale.setScalar(1.08 + 0.06 * Math.sin(elapsed * 8.5));
  } else {
    rig.groundRingMat.color.setHex(rig.baseRingColor);
    rig.groundRingMat.opacity = 0.55;
    rig.groundRing.scale.setScalar(1);
  }

  // Reset base neutral transforms cleanly before applying action pose
  rig.pelvis.position.set(0, 0.92, 0);
  rig.pelvis.rotation.set(0, 0, 0);
  rig.torso.rotation.set(0.06, 0, 0);
  rig.head.rotation.set(0, 0, 0);

  // Default boxing guard stance
  rig.leftShoulder.rotation.set(-0.75, 0, 0.18);
  rig.leftElbow.rotation.set(-1.35, 0, 0);
  rig.rightShoulder.rotation.set(-0.85, 0, -0.18);
  rig.rightElbow.rotation.set(-1.45, 0, 0);

  rig.leftHip.rotation.set(-0.16, 0, 0.06);
  rig.leftKnee.rotation.set(0.28, 0, 0);
  rig.rightHip.rotation.set(0.16, 0, -0.06);
  rig.rightKnee.rotation.set(0.22, 0, 0);

  const t = fighter.actionTimer;

  switch (fighter.action) {
    case "IDLE": {
      const bob = Math.sin(elapsed * 4.4 + (fighter.side === "p1" ? 0 : 1.7));
      rig.pelvis.position.y = 0.9 + bob * 0.025;
      rig.torso.rotation.y = 0.22;
      rig.head.rotation.y = -0.22;
      rig.leftShoulder.rotation.x = -0.82 + bob * 0.06;
      rig.rightShoulder.rotation.x = -0.95 - bob * 0.06;
      break;
    }

    case "MOVE": {
      const stride = Math.sin(elapsed * 12.5);
      rig.pelvis.position.y = 0.89 + Math.abs(stride) * 0.04;
      rig.torso.rotation.x = 0.14;
      rig.torso.rotation.y = stride * 0.18;
      rig.leftHip.rotation.x = stride * 0.55;
      rig.leftKnee.rotation.x = Math.max(0.1, -stride * 0.55 + 0.2);
      rig.rightHip.rotation.x = -stride * 0.55;
      rig.rightKnee.rotation.x = Math.max(0.1, stride * 0.55 + 0.2);
      rig.leftShoulder.rotation.x = -0.85 - stride * 0.22;
      rig.rightShoulder.rotation.x = -0.85 + stride * 0.22;
      break;
    }

    case "SIDESTEP": {
      const dir = fighter.sidestepDir || 1;
      const cycle = Math.sin(elapsed * 15);
      rig.pelvis.position.y = 0.86 + Math.abs(cycle) * 0.045;
      rig.pelvis.rotation.z = -dir * 0.14;
      rig.pelvis.rotation.y = dir * 0.36;
      rig.torso.rotation.z = -dir * 0.1;
      rig.torso.rotation.y = -dir * 0.2;
      rig.head.rotation.y = -dir * 0.16;

      rig.leftHip.rotation.z = 0.18 + cycle * 0.28;
      rig.rightHip.rotation.z = -0.18 - cycle * 0.28;
      rig.leftHip.rotation.x = -0.22 + cycle * 0.25;
      rig.rightHip.rotation.x = -0.22 - cycle * 0.25;
      rig.leftKnee.rotation.x = 0.38;
      rig.rightKnee.rotation.x = 0.38;

      rig.leftShoulder.rotation.set(-1.05, 0, 0.22);
      rig.rightShoulder.rotation.set(-1.05, 0, -0.22);
      break;
    }

    case "DASH": {
      rig.pelvis.position.y = 0.82;
      rig.torso.rotation.x = 0.42;
      rig.leftShoulder.rotation.set(0.55, 0, 0.25);
      rig.rightShoulder.rotation.set(0.55, 0, -0.25);
      rig.leftElbow.rotation.x = -0.5;
      rig.rightElbow.rotation.x = -0.5;
      rig.leftHip.rotation.x = -0.55;
      rig.leftKnee.rotation.x = 0.85;
      rig.rightHip.rotation.x = 0.45;
      rig.rightKnee.rotation.x = 0.35;
      break;
    }

    case "JUMP": {
      const rising = fighter.vy > 0;
      rig.torso.rotation.x = rising ? 0.12 : 0.22;
      rig.leftHip.rotation.x = rising ? -0.7 : -0.35;
      rig.leftKnee.rotation.x = rising ? 1.1 : 0.45;
      rig.rightHip.rotation.x = rising ? -0.4 : -0.15;
      rig.rightKnee.rotation.x = rising ? 0.75 : 0.35;
      rig.leftShoulder.rotation.set(-1.25, 0, 0.35);
      rig.rightShoulder.rotation.set(-1.25, 0, -0.35);
      break;
    }

    case "LIGHT_PUNCH": {
      const m = MOVE_DATA.LIGHT_PUNCH;
      const total = m.startup + m.active + m.recovery;
      let ext = 0;
      if (t < m.startup) {
        ext = -(t / m.startup) * 0.25;
      } else if (t < m.startup + m.active) {
        const p = (t - m.startup) / m.active;
        ext = Math.sin(Math.min(1, p * 1.45) * (Math.PI / 2));
      } else {
        const p =
          (t - m.startup - m.active) /
          Math.max(0.01, total - m.startup - m.active);
        ext = Math.max(0, 1 - p);
      }

      if (fighter.comboStep === 2) {
        // Step 2: Sweeping Left Cross / Hook
        rig.torso.rotation.y = -ext * 0.88;
        rig.torso.rotation.x = 0.14 + ext * 0.14;
        rig.head.rotation.y = ext * 0.62;
        rig.leftShoulder.rotation.set(-0.95 - ext * 0.58, ext * 0.55, 0.38 * ext + 0.15);
        rig.leftElbow.rotation.x = -1.35 + ext * 0.95;
        rig.rightShoulder.rotation.set(-1.05, 0, -0.25);
        rig.rightElbow.rotation.x = -1.55;
      } else {
        // Step 1: Crisp Right Straight Jab
        rig.torso.rotation.y = ext * 0.72;
        rig.torso.rotation.x = 0.12 + ext * 0.14;
        rig.head.rotation.y = -ext * 0.55;
        rig.rightShoulder.rotation.set(-0.9 - ext * 0.72, 0, -0.12);
        rig.rightElbow.rotation.x = -1.4 + ext * 1.32;
        rig.leftShoulder.rotation.set(-1.05, 0, 0.28);
        rig.leftElbow.rotation.x = -1.55;
      }
      break;
    }

    case "UPPERCUT": {
      // Step 3 Finisher: Deep coil dip -> Explosive rising skyward uppercut!
      const m = MOVE_DATA.UPPERCUT;
      const total = m.startup + m.active + m.recovery;
      if (t < m.startup) {
        const c = t / m.startup;
        rig.pelvis.position.y = 0.92 - c * 0.2;
        rig.torso.rotation.x = 0.28 * c;
        rig.torso.rotation.y = -0.55 * c;
        rig.rightShoulder.rotation.set(0.35 * c - 0.3, 0, -0.25);
        rig.rightElbow.rotation.x = -1.5;
        rig.leftShoulder.rotation.set(-1.0, 0, 0.3);
        rig.leftHip.rotation.x = -0.35 * c;
        rig.leftKnee.rotation.x = 0.65 * c + 0.2;
      } else if (t < m.startup + m.active) {
        const p = Math.sin(((t - m.startup) / m.active) * (Math.PI / 2));
        rig.pelvis.position.y = 0.78 + p * 0.28;
        rig.torso.rotation.x = -0.24 * p;
        rig.torso.rotation.y = -0.45 + p * 1.3;
        rig.head.rotation.y = -0.65 * p;
        rig.head.rotation.x = -0.25 * p;
        // Right arm drives straight up into the sky!
        rig.rightShoulder.rotation.set(-2.55 * p - 0.3, 0, -0.12);
        rig.rightElbow.rotation.x = -1.1 + p * 0.75;
        rig.leftShoulder.rotation.set(0.35 * p - 0.6, 0, 0.45);
      } else {
        const p =
          (t - m.startup - m.active) /
          Math.max(0.01, total - m.startup - m.active);
        const rem = Math.max(0, 1 - p);
        rig.pelvis.position.y = 0.92 + rem * 0.14;
        rig.torso.rotation.y = rem * 0.85;
        rig.torso.rotation.x = -0.2 * rem;
        rig.rightShoulder.rotation.set(-0.85 - rem * 1.8, 0, -0.15);
        rig.rightElbow.rotation.x = -1.35 + rem * 0.95;
      }
      break;
    }

    case "HEAVY_KICK": {
      const m = MOVE_DATA.HEAVY_KICK;
      const total = m.startup + m.active + m.recovery;
      let ext = 0;
      if (t < m.startup) {
        ext = (t / m.startup) * 0.35;
      } else if (t < m.startup + m.active) {
        const p = (t - m.startup) / m.active;
        ext = 0.35 + Math.sin(Math.min(1, p * 1.6) * (Math.PI / 2)) * 0.65;
      } else {
        const p =
          (t - m.startup - m.active) /
          Math.max(0.01, total - m.startup - m.active);
        ext = Math.max(0, 1 - p);
      }

      rig.pelvis.position.y = 0.94 + ext * 0.06;
      rig.pelvis.rotation.y = -ext * 0.85;
      rig.pelvis.rotation.z = ext * 0.36;
      rig.torso.rotation.z = ext * 0.22;
      rig.torso.rotation.y = ext * 0.35;
      rig.head.rotation.y = ext * 0.45;

      rig.leftHip.rotation.set(0.05, 0, 0.05);
      rig.leftKnee.rotation.x = 0.15;

      rig.rightHip.rotation.set(-ext * 1.65, 0, -ext * 0.35);
      rig.rightKnee.rotation.x =
        t < m.startup ? 1.15 : Math.max(0.05, (1 - ext) * 1.1);

      rig.leftShoulder.rotation.set(-0.4, 0, 0.75 * ext + 0.2);
      rig.rightShoulder.rotation.set(0.35 * ext - 0.6, 0, -0.55 * ext - 0.2);
      break;
    }

    case "SPIN_KICK": {
      // Combo Kick Finisher: Full 360° spinning hurricane roundhouse!
      const m = MOVE_DATA.SPIN_KICK;
      const total = m.startup + m.active + m.recovery;
      const norm = Math.min(1, t / total);
      const spinAngle = Math.min(Math.PI * 2, norm * Math.PI * 2.15);

      let legExt = 0;
      if (t < m.startup) {
        legExt = (t / m.startup) * 0.5;
      } else if (t < m.startup + m.active) {
        legExt = 1.0;
      } else {
        const p =
          (t - m.startup - m.active) /
          Math.max(0.01, total - m.startup - m.active);
        legExt = Math.max(0, 1 - p);
      }

      rig.pelvis.position.y = 0.98 + legExt * 0.12;
      rig.pelvis.rotation.y = -spinAngle;
      rig.pelvis.rotation.z = legExt * 0.42;
      rig.torso.rotation.z = legExt * 0.28;

      rig.leftHip.rotation.set(0.08, 0, 0.08);
      rig.leftKnee.rotation.x = 0.18;

      rig.rightHip.rotation.set(-legExt * 1.72, 0, -legExt * 0.55);
      rig.rightKnee.rotation.x = Math.max(0.05, (1 - legExt) * 1.2);

      rig.leftShoulder.rotation.set(-0.3, 0, 0.95 * legExt + 0.2);
      rig.rightShoulder.rotation.set(-0.3, 0, -0.95 * legExt - 0.2);
      break;
    }

    case "SPECIAL_BURST": {
      // Dramatic power charge -> Blazing lunging double-palm/dragon-fist burst!
      const m = MOVE_DATA.SPECIAL_BURST;
      const total = m.startup + m.active + m.recovery;

      if (t < m.startup) {
        const c = t / m.startup;
        rig.pelvis.position.y = 0.92 - c * 0.16;
        rig.torso.rotation.x = -0.25 * c;
        rig.torso.rotation.y = -0.35 * c;
        // Pull both fists tightly back to ribs charging energy
        rig.leftShoulder.rotation.set(0.45 * c - 0.4, 0, 0.35);
        rig.leftElbow.rotation.x = -1.7;
        rig.rightShoulder.rotation.set(0.45 * c - 0.4, 0, -0.35);
        rig.rightElbow.rotation.x = -1.7;
        rig.leftHip.rotation.x = -0.42 * c;
        rig.leftKnee.rotation.x = 0.72 * c + 0.2;
      } else if (t < m.startup + m.active) {
        const p = Math.sin(((t - m.startup) / m.active) * (Math.PI / 2));
        rig.pelvis.position.y = 0.84 + p * 0.08;
        rig.torso.rotation.x = 0.38 * p;
        rig.torso.rotation.y = 0.28 * p;
        // Both blazing arms thrust violently forward!
        rig.leftShoulder.rotation.set(-1.58 * p - 0.2, -0.15, 0.08);
        rig.leftElbow.rotation.x = -0.12;
        rig.rightShoulder.rotation.set(-1.62 * p - 0.2, 0.15, -0.08);
        rig.rightElbow.rotation.x = -0.12;
        rig.leftHip.rotation.x = -0.55;
        rig.leftKnee.rotation.x = 0.7;
        rig.rightHip.rotation.x = 0.52;
        rig.rightKnee.rotation.x = 0.3;
      } else {
        const p =
          (t - m.startup - m.active) /
          Math.max(0.01, total - m.startup - m.active);
        const rem = Math.max(0, 1 - p);
        rig.torso.rotation.x = 0.32 * rem;
        rig.leftShoulder.rotation.set(-0.8 - 0.8 * rem, 0, 0.18);
        rig.leftElbow.rotation.x = -1.3 + 1.15 * rem;
        rig.rightShoulder.rotation.set(-0.85 - 0.8 * rem, 0, -0.18);
        rig.rightElbow.rotation.x = -1.35 + 1.2 * rem;
      }
      break;
    }

    case "BLOCK": {
      rig.pelvis.position.y = 0.84;
      rig.torso.rotation.x = 0.16;
      rig.leftShoulder.rotation.set(-1.35, 0.35, 0.12);
      rig.leftElbow.rotation.x = -1.65;
      rig.rightShoulder.rotation.set(-1.35, -0.35, -0.12);
      rig.rightElbow.rotation.x = -1.65;
      rig.leftHip.rotation.x = -0.32;
      rig.leftKnee.rotation.x = 0.52;
      rig.rightHip.rotation.x = 0.12;
      rig.rightKnee.rotation.x = 0.35;
      break;
    }

    case "PARRY": {
      // Crisp outward martial arts deflection stance
      const snap = Math.sin(
        Math.min(1, t / Math.max(0.12, fighter.actionDuration)) * Math.PI
      );
      rig.pelvis.position.y = 0.88;
      rig.torso.rotation.y = -0.58 * snap;
      rig.torso.rotation.x = -0.1 * snap;
      rig.head.rotation.y = 0.48 * snap;
      // Left arm sweeps outward deflecting the blow
      rig.leftShoulder.rotation.set(-1.25, -0.55 * snap, 0.85 * snap + 0.2);
      rig.leftElbow.rotation.x = -0.45;
      // Right fist chambered ready to punish!
      rig.rightShoulder.rotation.set(-0.45, 0, -0.25);
      rig.rightElbow.rotation.x = -1.55;
      break;
    }

    case "GUARD_BREAK": {
      // Wide-open staggered vulnerable sway with dizzy head wobble
      const sway = Math.sin(elapsed * 14);
      const stagger = Math.sin(
        Math.min(1, t / Math.max(0.3, fighter.actionDuration)) * Math.PI
      );
      rig.pelvis.position.y = 0.85;
      rig.torso.rotation.x = -0.28 * stagger;
      rig.torso.rotation.z = sway * 0.16;
      rig.head.rotation.z = -sway * 0.32;
      rig.head.rotation.x = -0.22;
      // Arms flung wide open unable to guard
      rig.leftShoulder.rotation.set(-0.25, 0, 1.15 + sway * 0.15);
      rig.leftElbow.rotation.x = -0.35;
      rig.rightShoulder.rotation.set(-0.25, 0, -1.15 + sway * 0.15);
      rig.rightElbow.rotation.x = -0.35;
      break;
    }

    case "HIT_STUN": {
      const recoil = Math.sin(
        Math.min(1, t / Math.max(0.1, fighter.actionDuration)) * Math.PI
      );
      rig.torso.rotation.x = -0.42 * recoil;
      rig.head.rotation.x = -0.48 * recoil;
      rig.leftShoulder.rotation.set(-0.35, 0, 0.68 * recoil + 0.2);
      rig.rightShoulder.rotation.set(-0.35, 0, -0.68 * recoil - 0.2);
      break;
    }

    case "KNOCKDOWN": {
      const dur = Math.max(0.4, fighter.actionDuration);
      const norm = Math.min(1, t / dur);
      let downFactor = 1;
      if (norm < 0.32) {
        downFactor = norm / 0.32;
      } else if (norm > 0.72) {
        downFactor = Math.max(0, 1 - (norm - 0.72) / 0.28);
      }
      rig.pelvis.position.y = 0.92 - downFactor * 0.7;
      rig.pelvis.rotation.x = -downFactor * (Math.PI / 2);
      rig.leftShoulder.rotation.set(-0.4, 0, 0.7 * downFactor);
      rig.rightShoulder.rotation.set(-0.4, 0, -0.7 * downFactor);
      rig.leftHip.rotation.x = -0.25 * downFactor;
      rig.rightHip.rotation.x = -0.15 * downFactor;
      break;
    }

    case "KO": {
      const downFactor = Math.min(1, t / 0.42);
      rig.pelvis.position.y = 0.92 - downFactor * 0.72;
      rig.pelvis.rotation.x = -downFactor * (Math.PI / 2);
      rig.head.rotation.z = downFactor * 0.35;
      rig.leftShoulder.rotation.set(-0.2, 0, 0.95 * downFactor);
      rig.rightShoulder.rotation.set(0.25, 0, -0.85 * downFactor);
      rig.leftHip.rotation.set(-0.1, 0, 0.25 * downFactor);
      rig.rightHip.rotation.set(-0.1, 0, -0.22 * downFactor);
      break;
    }

    case "VICTORY": {
      const pulse = Math.sin(elapsed * 5);
      rig.pelvis.position.y = 0.94 + pulse * 0.02;
      rig.torso.rotation.x = -0.08;
      rig.rightShoulder.rotation.set(-2.75, 0, -0.28);
      rig.rightElbow.rotation.x = -0.25 + pulse * 0.1;
      rig.leftShoulder.rotation.set(-0.5, 0, 0.35);
      rig.leftElbow.rotation.x = -0.9;
      break;
    }
  }
}

// ============================================================================
// Main StreetScene 3D Controller (Pure Three.js, Pooled VFX, Zero GC Spikes)
// ============================================================================

const SPARK_POOL_SIZE = 48;
const SHOCKWAVE_POOL_SIZE = 12;
const SWING_ARC_POOL_SIZE = 8;
const DUST_POOL_SIZE = 24;
const SUN_DUST_COUNT = 96;

export class StreetScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly p1Rig: FighterRig;
  private readonly p2Rig: FighterRig;

  // Pooled VFX resources (reused in-place to avoid per-hit GC churn)
  private readonly sparkPool: PooledSpark[] = [];
  private readonly shockwavePool: PooledShockwave[] = [];
  private readonly swingArcPool: PooledSwingArc[] = [];
  private readonly dustPool: PooledDust[] = [];
  private readonly sparkGeo: THREE.OctahedronGeometry;
  private readonly shockwaveGeo: THREE.RingGeometry;
  private readonly swingArcGeo: THREE.RingGeometry;
  private readonly dustGeo: THREE.IcosahedronGeometry;

  // Ambient Golden Hour floating sun motes
  private sunDustPoints: THREE.Points | null = null;
  private sunDustBasePos: Float32Array = new Float32Array(0);
  private readonly disposableTextures: THREE.Texture[] = [];

  private cameraYaw = 0;
  private cameraDist = 6.8;
  private cameraZoomOffset = 0;
  private koFocusTarget: THREE.Vector3 | null = null;
  private lookTarget = new THREE.Vector3(0, 1.08, 0);
  private shakeIntensity = 0;
  private elapsed = 0;
  private p1WasGrounded = true;
  private p2WasGrounded = true;
  private readonly handleResizeBound: () => void;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xd8a87e, 0.0125);

    this.camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      140
    );

    this.sparkGeo = new THREE.OctahedronGeometry(0.075, 0);
    this.shockwaveGeo = new THREE.RingGeometry(0.24, 0.38, 28);
    this.swingArcGeo = new THREE.RingGeometry(
      0.58,
      1.04,
      18,
      1,
      -Math.PI * 0.45,
      Math.PI * 0.9
    );
    this.dustGeo = new THREE.IcosahedronGeometry(0.13, 0);

    this.buildLightingAndSky();
    this.buildStreetEnvironment();
    this.buildAmbientSunDust();
    this.initVfxPools();

    this.p1Rig = createFighterRig(P1_PALETTE);
    this.p2Rig = createFighterRig(P2_PALETTE);
    this.scene.add(this.p1Rig.root, this.p2Rig.root);

    this.handleResizeBound = this.handleResize.bind(this);
    window.addEventListener("resize", this.handleResizeBound);
  }

  public getCameraYaw(): number {
    return this.cameraYaw;
  }

  public resetCamera(): void {
    this.cameraYaw = 0;
    this.cameraDist = 6.8;
    this.cameraZoomOffset = 0;
    this.koFocusTarget = null;
    this.lookTarget.set(0, 1.08, 0);
    this.shakeIntensity = 0;
    this.p1WasGrounded = true;
    this.p2WasGrounded = true;
  }

  private trackTexture<T extends THREE.Texture>(tex: T): T {
    this.disposableTextures.push(tex);
    return tex;
  }

  private buildLightingAndSky(): void {
    // Golden Hour Sky Dome
    const skyTex = this.trackTexture(createSkyDomeTexture());
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(95, 24, 24),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    this.scene.add(skyDome);

    // Warm Golden Sun Disc in the western sky
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(7.5, 28),
      new THREE.MeshBasicMaterial({ color: 0xffebb8, fog: false })
    );
    sunDisc.position.set(42, 24, -48);
    sunDisc.lookAt(0, 0, 0);
    this.scene.add(sunDisc);

    // Hemisphere sky-to-asphalt ambient light
    const hemiLight = new THREE.HemisphereLight(0xffe1be, 0x3b3446, 0.95);
    this.scene.add(hemiLight);

    // Low golden-hour Sun DirectionalLight with crisp soft shadows
    const sunLight = new THREE.DirectionalLight(0xffcf8c, 2.35);
    sunLight.position.set(17, 21, -15);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 65;
    sunLight.shadow.camera.left = -16;
    sunLight.shadow.camera.right = 16;
    sunLight.shadow.camera.top = 16;
    sunLight.shadow.camera.bottom = -16;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);

    // Cool evening rim fill from opposite side so fighters stay legible at all 360° angles
    const rimLight = new THREE.DirectionalLight(0x8aaae8, 0.6);
    rimLight.position.set(-15, 11, 16);
    this.scene.add(rimLight);
  }

  private buildStreetEnvironment(): void {
    // 1. Center Intersection Asphalt (22m x 22m)
    const intersectionTex = this.trackTexture(createIntersectionRoadTexture());
    const intersectionPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(22, 22),
      new THREE.MeshStandardMaterial({
        map: intersectionTex,
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    intersectionPlane.rotation.x = -Math.PI / 2;
    intersectionPlane.receiveShadow = true;
    this.scene.add(intersectionPlane);

    // Subtle raised warm chalk ring marking exact ARENA_RADIUS = 5.5m
    const arenaRing = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_RADIUS - 0.08, ARENA_RADIUS + 0.06, 72),
      new THREE.MeshBasicMaterial({
        color: 0xf4c676,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      })
    );
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.y = 0.015;
    this.scene.add(arenaRing);

    // 2. Four Open Avenues Extending Outward (keeps camera 100% unobstructed in 360°)
    const avenueTex = this.trackTexture(createAvenueRoadTexture());
    const avenueMat = new THREE.MeshStandardMaterial({
      map: avenueTex,
      roughness: 0.9,
      metalness: 0.03,
    });

    const northSouthGeo = new THREE.PlaneGeometry(21.6, 36);
    const northRoad = new THREE.Mesh(northSouthGeo, avenueMat);
    northRoad.rotation.x = -Math.PI / 2;
    northRoad.position.set(0, -0.004, -29);
    northRoad.receiveShadow = true;

    const southRoad = new THREE.Mesh(northSouthGeo, avenueMat);
    southRoad.rotation.x = -Math.PI / 2;
    southRoad.position.set(0, -0.004, 29);
    southRoad.receiveShadow = true;

    const eastRoad = new THREE.Mesh(northSouthGeo, avenueMat);
    eastRoad.rotation.x = -Math.PI / 2;
    eastRoad.rotation.z = Math.PI / 2;
    eastRoad.position.set(29, -0.004, 0);
    eastRoad.receiveShadow = true;

    const westRoad = new THREE.Mesh(northSouthGeo, avenueMat);
    westRoad.rotation.x = -Math.PI / 2;
    westRoad.rotation.z = Math.PI / 2;
    westRoad.position.set(-29, -0.004, 0);
    westRoad.receiveShadow = true;

    this.scene.add(northRoad, southRoad, eastRoad, westRoad);

    // 3. Four Corner Shophouse Blocks placed outside radius >= 11m (diagonal >= 16m!)
    const sidewalkTex = this.trackTexture(createSidewalkTileTexture());
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      roughness: 0.85,
    });

    const cornerSpecs: ReadonlyArray<{
      sx: 1 | -1;
      sz: 1 | -1;
      title: string;
      subtitle: string;
      signBg: string;
      signBorder: string;
      signText: string;
      wallColor: string;
      shutterColor: string;
      awningA: string;
      awningB: string;
      height: number;
    }> = [
      {
        sx: 1,
        sz: -1,
        title: "CÀ PHÊ GÓC PHỐ",
        subtitle: "SỮA ĐÁ · PHA PHIN",
        signBg: "#1e2d24",
        signBorder: "#e4b85b",
        signText: "#faf4e6",
        wallColor: "#d9b77a",
        shutterColor: "#2d5a42",
        awningA: "#b84035",
        awningB: "#f5ebd6",
        height: 9.2,
      },
      {
        sx: -1,
        sz: -1,
        title: "QUÁN PHỞ GIA TRUYỀN",
        subtitle: "TÁI · NẠM · GẦU",
        signBg: "#8a2722",
        signBorder: "#f4d06f",
        signText: "#fff7e6",
        wallColor: "#c98b6c",
        shutterColor: "#3d2f24",
        awningA: "#2d6a4f",
        awningB: "#f5ebd6",
        height: 8.6,
      },
      {
        sx: -1,
        sz: 1,
        title: "TIỆM SÁCH CŨ",
        subtitle: "VĂN HỌC · BĂNG ĐĨA",
        signBg: "#1d3557",
        signBorder: "#e9c46a",
        signText: "#f8f4e8",
        wallColor: "#92a896",
        shutterColor: "#463529",
        awningA: "#c87528",
        awningB: "#f5ebd6",
        height: 9.8,
      },
      {
        sx: 1,
        sz: 1,
        title: "TẠP HÓA SÀI GÒN",
        subtitle: "MỞ CỬA 24/7",
        signBg: "#2b2520",
        signBorder: "#e09f3e",
        signText: "#faf2df",
        wallColor: "#d7c7ad",
        shutterColor: "#284b63",
        awningA: "#234278",
        awningB: "#f5ebd6",
        height: 8.4,
      },
    ];

    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x8a8275,
      roughness: 0.9,
    });
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x262930,
      roughness: 0.45,
      metalness: 0.6,
    });
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe2a3 });
    const potMat = new THREE.MeshStandardMaterial({
      color: 0x9b5438,
      roughness: 0.8,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x3b6e44,
      roughness: 0.75,
    });

    for (const spec of cornerSpecs) {
      const cornerGroup = new THREE.Group();

      // Sidewalk platform starting at |x| = 10.8, |z| = 10.8 (16m x 16m slab)
      const sidewalk = new THREE.Mesh(
        new THREE.BoxGeometry(16, 0.24, 16),
        sidewalkMat
      );
      sidewalk.position.set(spec.sx * 18.8, 0.12, spec.sz * 18.8);
      sidewalk.receiveShadow = true;
      cornerGroup.add(sidewalk);

      // Stone curb trim along inner corner
      const curbX = new THREE.Mesh(
        new THREE.BoxGeometry(16.2, 0.26, 0.26),
        curbMat
      );
      curbX.position.set(spec.sx * 18.8, 0.13, spec.sz * 10.8);
      const curbZ = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.26, 16.2),
        curbMat
      );
      curbZ.position.set(spec.sx * 10.8, 0.13, spec.sz * 18.8);
      cornerGroup.add(curbX, curbZ);

      // Shophouse main structure pushed back to |x| = 12.6, |z| = 12.6
      const facadeTex = this.trackTexture(
        createFacadeTexture(spec.wallColor, spec.shutterColor)
      );
      const buildingMat = new THREE.MeshStandardMaterial({
        map: facadeTex,
        roughness: 0.8,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        color: 0x5c3c2e,
        roughness: 0.85,
      });

      const building = new THREE.Mesh(
        new THREE.BoxGeometry(11.6, spec.height, 11.6),
        buildingMat
      );
      building.position.set(
        spec.sx * 18.4,
        spec.height / 2 + 0.24,
        spec.sz * 18.4
      );
      building.castShadow = true;
      building.receiveShadow = true;
      cornerGroup.add(building);

      // Roof cornice cap
      const cornice = new THREE.Mesh(
        new THREE.BoxGeometry(12.2, 0.45, 12.2),
        roofMat
      );
      cornice.position.set(
        spec.sx * 18.4,
        spec.height + 0.42,
        spec.sz * 18.4
      );
      cornerGroup.add(cornice);

      // Striped Awning facing both roads along inner corner
      const awningTex = this.trackTexture(
        createAwningStripeTexture(spec.awningA, spec.awningB)
      );
      const awningMat = new THREE.MeshStandardMaterial({
        map: awningTex,
        roughness: 0.72,
      });

      const awningA = new THREE.Mesh(
        new THREE.BoxGeometry(9.6, 0.16, 1.8),
        awningMat
      );
      awningA.position.set(spec.sx * 17.6, 3.2, spec.sz * 12.0);
      awningA.rotation.x = spec.sz * -0.28;
      awningA.castShadow = true;
      cornerGroup.add(awningA);

      // Retro Vietnamese Shop Signboard facing the crossroads diagonally!
      const signTex = this.trackTexture(
        createShopSignTexture(
          spec.title,
          spec.subtitle,
          spec.signBg,
          spec.signBorder,
          spec.signText
        )
      );
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 1.75, 0.22),
        new THREE.MeshStandardMaterial({
          map: signTex,
          roughness: 0.55,
          emissive: new THREE.Color(0x3a2612),
          emissiveIntensity: 0.25,
        })
      );
      signBoard.position.set(spec.sx * 13.0, 4.55, spec.sz * 13.0);
      signBoard.lookAt(0, 4.55, 0);
      cornerGroup.add(signBoard);

      // Vintage Corner Street Lamp (kept out at 11.4m corner -> diagonal 16.1m)
      const lampPost = new THREE.Group();
      lampPost.position.set(spec.sx * 11.4, 0.24, spec.sz * 11.4);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.12, 5.4, 10),
        poleMat
      );
      pole.position.y = 2.7;
      pole.castShadow = true;
      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 12, 12),
        lampGlowMat
      );
      globe.position.y = 5.45;
      lampPost.add(pole, globe);
      cornerGroup.add(lampPost);

      // Potted Street Ficus Plant on sidewalk
      const potGroup = new THREE.Group();
      potGroup.position.set(spec.sx * 11.7, 0.24, spec.sz * 14.2);
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.28, 0.58, 10),
        potMat
      );
      pot.position.y = 0.29;
      pot.castShadow = true;
      const foliage = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.68, 0),
        leafMat
      );
      foliage.position.y = 1.08;
      foliage.castShadow = true;
      potGroup.add(pot, foliage);
      cornerGroup.add(potGroup);

      this.scene.add(cornerGroup);
    }

    // 4. Distant City Silhouette Blocks down the 4 avenues (fading into golden haze)
    const distantMat = new THREE.MeshStandardMaterial({
      color: 0x5c5358,
      roughness: 0.9,
    });
    const distantCoords: ReadonlyArray<[number, number, number, number, number]> = [
      [-14, 11, -38, 9, 8],
      [14, 14, -40, 10, 8],
      [-14, 12, 38, 9, 8],
      [14, 10, 39, 10, 8],
      [39, 13, -14, 8, 10],
      [38, 10, 14, 8, 9],
      [-39, 14, -14, 8, 10],
      [-38, 11, 14, 8, 9],
    ];
    for (const [bx, bh, bz, bw, bd] of distantCoords) {
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, bd),
        distantMat
      );
      block.position.set(bx, bh / 2, bz);
      this.scene.add(block);
    }
  }

  private buildAmbientSunDust(): void {
    const positions = new Float32Array(SUN_DUST_COUNT * 3);
    this.sunDustBasePos = new Float32Array(SUN_DUST_COUNT * 3);

    for (let i = 0; i < SUN_DUST_COUNT; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 1.2 + Math.random() * 11.5;
      const x = Math.cos(angle) * radius;
      const y = 0.4 + Math.random() * 4.8;
      const z = Math.sin(angle) * radius;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      this.sunDustBasePos[i * 3] = x;
      this.sunDustBasePos[i * 3 + 1] = y;
      this.sunDustBasePos[i * 3 + 2] = z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xffe4a8,
      size: 0.085,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.sunDustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.sunDustPoints);
  }

  private initVfxPools(): void {
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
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
        maxLife: 0.3,
        baseScale: 1,
      });
    }

    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwavePool.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.25,
        startScale: 0.4,
        endScale: 2.2,
        billboard: true,
      });
    }

    for (let i = 0; i < SWING_ARC_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffb703,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.swingArcGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.swingArcPool.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.18,
        spinSpeed: 8,
        baseScale: 1,
        vertical: false,
      });
    }

    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe6d4b8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.dustPool.push({
        mesh,
        mat,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.36,
        startScale: 0.45,
        endScale: 1.5,
      });
    }
  }

  public spawnCombatEvents(events: CombatEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case "HIT": {
          const isSpecial = ev.move === "SPECIAL_BURST";
          this.spawnSparks(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            isSpecial ? 0xff3b2f : ev.heavy ? 0xff7b29 : 0xffd166,
            isSpecial ? 20 : ev.heavy ? 14 : 8,
            isSpecial ? 1.35 : 1.0
          );
          this.spawnShockwave(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            isSpecial ? 0xff2a2a : ev.heavy ? 0xff8c24 : 0xffd166,
            0.35,
            isSpecial ? 3.2 : ev.heavy ? 2.1 : 1.35,
            isSpecial ? 0.34 : 0.22,
            true
          );
          if (isSpecial) {
            this.spawnShockwave(
              ev.impactX,
              ev.impactY,
              ev.impactZ,
              0xffd166,
              0.2,
              4.2,
              0.42,
              true
            );
            this.cameraZoomOffset = Math.min(this.cameraZoomOffset, -1.25);
          }
          this.shakeIntensity = Math.max(
            this.shakeIntensity,
            isSpecial ? 0.36 : ev.heavy ? 0.24 : 0.09
          );
          break;
        }

        case "COMBO_HIT": {
          const isSpecial = ev.move === "SPECIAL_BURST";
          this.spawnSparks(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            isSpecial ? 0xff3b2f : ev.heavy ? 0xff6b2b : 0xffbe3b,
            isSpecial ? 22 : ev.heavy ? 16 : 10,
            isSpecial ? 1.4 : 1.08
          );
          this.spawnShockwave(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            isSpecial ? 0xff2a2a : ev.heavy ? 0xff7b29 : 0xffd166,
            0.35,
            isSpecial ? 3.4 : ev.heavy ? 2.4 : 1.5,
            isSpecial ? 0.34 : 0.24,
            true
          );
          if (isSpecial) {
            this.spawnShockwave(
              ev.impactX,
              ev.impactY,
              ev.impactZ,
              0xffd166,
              0.25,
              4.4,
              0.42,
              true
            );
            this.cameraZoomOffset = Math.min(this.cameraZoomOffset, -1.3);
          }
          this.shakeIntensity = Math.max(
            this.shakeIntensity,
            isSpecial ? 0.38 : ev.heavy ? 0.26 : 0.11
          );
          break;
        }

        case "COUNTER_HIT": {
          this.spawnSparks(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0xff4526,
            18,
            1.28
          );
          this.spawnShockwave(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0xff4d2e,
            0.3,
            2.9,
            0.28,
            true
          );
          this.cameraZoomOffset = Math.min(this.cameraZoomOffset, -0.65);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
          break;
        }

        case "BLOCKED": {
          this.spawnSparks(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0x7dd3fc,
            8,
            0.85
          );
          this.spawnShockwave(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0x7dd3fc,
            0.3,
            1.35,
            0.18,
            true
          );
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.055);
          break;
        }

        case "PARRY": {
          this.spawnSparks(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0xfff5ba,
            20,
            1.25
          );
          this.spawnShockwave(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0xffffff,
            0.25,
            2.6,
            0.25,
            true
          );
          this.spawnShockwave(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0xffd166,
            0.4,
            3.6,
            0.34,
            true
          );
          this.cameraZoomOffset = Math.min(this.cameraZoomOffset, -0.8);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
          break;
        }

        case "GUARD_BREAK": {
          this.spawnSparks(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0x38bdf8,
            20,
            1.3
          );
          this.spawnShockwave(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0x38bdf8,
            0.35,
            3.1,
            0.32,
            true
          );
          this.spawnShockwave(
            ev.impactX,
            ev.impactY,
            ev.impactZ,
            0xfbbf24,
            0.2,
            2.1,
            0.24,
            true
          );
          this.cameraZoomOffset = Math.min(this.cameraZoomOffset, -0.75);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
          break;
        }

        case "SPECIAL_ACTIVATE": {
          // Ground fiery burst ring + camera punch zoom
          this.spawnShockwave(
            ev.x,
            ev.y + 0.08,
            ev.z,
            0xff2a2a,
            0.45,
            3.4,
            0.36,
            false
          );
          this.spawnShockwave(
            ev.x,
            ev.y + 0.14,
            ev.z,
            0xffd166,
            0.3,
            2.5,
            0.28,
            false
          );
          this.spawnDustBurst(ev.x, ev.z, 8, 1.35);
          this.cameraZoomOffset = Math.min(this.cameraZoomOffset, -1.35);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
          break;
        }

        case "DASH_START": {
          this.spawnDustBurst(
            ev.x - ev.dirX * 0.2,
            ev.z - ev.dirZ * 0.2,
            6,
            1.0
          );
          break;
        }

        case "SWING": {
          if (
            ev.move === "HEAVY_KICK" ||
            ev.move === "UPPERCUT" ||
            ev.move === "SPIN_KICK" ||
            ev.move === "SPECIAL_BURST"
          ) {
            this.spawnSwingArc(
              ev.x,
              ev.y,
              ev.z,
              ev.facingYaw,
              ev.move
            );
          }
          break;
        }

        case "KO_SLOWMO": {
          this.koFocusTarget = new THREE.Vector3(ev.x, ev.y, ev.z);
          this.cameraZoomOffset = Math.min(this.cameraZoomOffset, -1.55);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
          this.spawnShockwave(ev.x, ev.y, ev.z, 0xffd166, 0.4, 4.4, 0.55, true);
          break;
        }

        case "KO": {
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.34);
          break;
        }

        default:
          break;
      }
    }
  }

  private spawnSparks(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    scaleMult = 1
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.sparkPool.length && spawned < count; i++) {
      const s = this.sparkPool[i];
      if (s.active) continue;
      s.active = true;
      s.life = 0;
      s.maxLife = 0.22 + Math.random() * 0.18;
      s.baseScale = (0.85 + Math.random() * 0.45) * scaleMult;
      s.mat.color.setHex(colorHex);
      s.mat.opacity = 1;
      s.mesh.position.set(x, y, z);
      s.mesh.scale.setScalar(s.baseScale);
      s.mesh.visible = true;

      const angle = (Math.PI * 2 * spawned) / count + Math.random() * 0.45;
      const speed = (2.4 + Math.random() * 4.2) * scaleMult;
      s.vx = Math.cos(angle) * speed;
      s.vy = 1.0 + Math.random() * 3.6;
      s.vz = Math.sin(angle) * speed;
      spawned++;
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    duration: number,
    billboard: boolean
  ): void {
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const sw = this.shockwavePool[i];
      if (sw.active) continue;
      sw.active = true;
      sw.life = 0;
      sw.maxLife = duration;
      sw.startScale = startScale;
      sw.endScale = endScale;
      sw.billboard = billboard;
      sw.mat.color.setHex(colorHex);
      sw.mat.opacity = 0.92;
      sw.mesh.position.set(x, y, z);
      if (billboard) {
        sw.mesh.lookAt(this.camera.position);
      } else {
        sw.mesh.rotation.set(-Math.PI / 2, 0, 0);
      }
      sw.mesh.scale.setScalar(startScale);
      sw.mesh.visible = true;
      return;
    }
  }

  private spawnSwingArc(
    x: number,
    y: number,
    z: number,
    facingYaw: number,
    move: "HEAVY_KICK" | "UPPERCUT" | "SPIN_KICK" | "SPECIAL_BURST"
  ): void {
    for (let i = 0; i < this.swingArcPool.length; i++) {
      const arc = this.swingArcPool[i];
      if (arc.active) continue;
      arc.active = true;
      arc.life = 0;

      const fwdX = Math.sin(facingYaw);
      const fwdZ = Math.cos(facingYaw);

      if (move === "UPPERCUT") {
        arc.maxLife = 0.2;
        arc.vertical = true;
        arc.baseScale = 1.15;
        arc.spinSpeed = 5.5;
        arc.mat.color.setHex(0xff9f1c);
        arc.mesh.position.set(x + fwdX * 0.55, y + 1.15, z + fwdZ * 0.55);
        arc.mesh.rotation.set(0, facingYaw + Math.PI / 2, -0.4);
      } else if (move === "SPIN_KICK") {
        arc.maxLife = 0.24;
        arc.vertical = false;
        arc.baseScale = 1.5;
        arc.spinSpeed = 14;
        arc.mat.color.setHex(0xff7b29);
        arc.mesh.position.set(x + fwdX * 0.35, y + 1.08, z + fwdZ * 0.35);
        arc.mesh.rotation.set(-Math.PI / 2 + 0.14, 0, facingYaw);
      } else if (move === "SPECIAL_BURST") {
        arc.maxLife = 0.28;
        arc.vertical = false;
        arc.baseScale = 1.95;
        arc.spinSpeed = 10;
        arc.mat.color.setHex(0xff2a2a);
        arc.mesh.position.set(x + fwdX * 0.7, y + 1.15, z + fwdZ * 0.7);
        arc.mesh.rotation.set(-Math.PI / 2 + 0.2, 0, facingYaw);
      } else {
        // HEAVY_KICK
        arc.maxLife = 0.2;
        arc.vertical = false;
        arc.baseScale = 1.3;
        arc.spinSpeed = 9;
        arc.mat.color.setHex(0xffc947);
        arc.mesh.position.set(x + fwdX * 0.45, y + 1.05, z + fwdZ * 0.45);
        arc.mesh.rotation.set(-Math.PI / 2 + 0.1, 0, facingYaw);
      }

      arc.mat.opacity = 0.85;
      arc.mesh.scale.setScalar(arc.baseScale);
      arc.mesh.visible = true;
      return;
    }
  }

  private spawnDustBurst(
    x: number,
    z: number,
    count: number,
    scaleMult = 1
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.dustPool.length && spawned < count; i++) {
      const d = this.dustPool[i];
      if (d.active) continue;
      d.active = true;
      d.life = 0;
      d.maxLife = 0.3 + Math.random() * 0.18;
      d.startScale = 0.4 * scaleMult;
      d.endScale = (1.35 + Math.random() * 0.5) * scaleMult;
      d.mat.opacity = 0.48;

      const angle = (Math.PI * 2 * spawned) / count + Math.random() * 0.6;
      const spd = (0.7 + Math.random() * 1.4) * scaleMult;
      d.vx = Math.cos(angle) * spd;
      d.vy = 0.35 + Math.random() * 0.55;
      d.vz = Math.sin(angle) * spd;

      d.mesh.position.set(
        x + Math.cos(angle) * 0.16,
        0.1,
        z + Math.sin(angle) * 0.16
      );
      d.mesh.scale.setScalar(d.startScale);
      d.mesh.visible = true;
      spawned++;
    }
  }

  private updateVfxPools(vfxDt: number, realDt: number): void {
    // 1. Pooled Sparks
    for (let i = 0; i < this.sparkPool.length; i++) {
      const s = this.sparkPool[i];
      if (!s.active) continue;
      s.life += vfxDt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vy -= 12 * vfxDt;
      s.mesh.position.x += s.vx * vfxDt;
      s.mesh.position.y = Math.max(0.05, s.mesh.position.y + s.vy * vfxDt);
      s.mesh.position.z += s.vz * vfxDt;
      const ratio = 1 - s.life / s.maxLife;
      s.mesh.scale.setScalar(s.baseScale * ratio);
      s.mat.opacity = ratio;
    }

    // 2. Pooled Shockwaves
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const sw = this.shockwavePool[i];
      if (!sw.active) continue;
      sw.life += vfxDt;
      if (sw.life >= sw.maxLife) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const p = sw.life / sw.maxLife;
      const easeOut = 1 - (1 - p) * (1 - p);
      const scale = sw.startScale + (sw.endScale - sw.startScale) * easeOut;
      sw.mesh.scale.setScalar(scale);
      if (sw.billboard) {
        sw.mesh.lookAt(this.camera.position);
      }
      sw.mat.opacity = (1 - p) * 0.9;
    }

    // 3. Pooled Swing Arc Ribbons
    for (let i = 0; i < this.swingArcPool.length; i++) {
      const arc = this.swingArcPool[i];
      if (!arc.active) continue;
      arc.life += vfxDt;
      if (arc.life >= arc.maxLife) {
        arc.active = false;
        arc.mesh.visible = false;
        continue;
      }
      const p = arc.life / arc.maxLife;
      arc.mesh.rotation.z += arc.spinSpeed * vfxDt;
      arc.mesh.scale.setScalar(arc.baseScale * (0.9 + p * 0.35));
      arc.mat.opacity = (1 - p) * 0.85;
    }

    // 4. Pooled Foot Dust Puffs
    for (let i = 0; i < this.dustPool.length; i++) {
      const d = this.dustPool[i];
      if (!d.active) continue;
      d.life += vfxDt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const p = d.life / d.maxLife;
      d.mesh.position.x += d.vx * vfxDt;
      d.mesh.position.y += d.vy * vfxDt;
      d.mesh.position.z += d.vz * vfxDt;
      d.vx *= Math.exp(-4.5 * vfxDt);
      d.vz *= Math.exp(-4.5 * vfxDt);
      const scale = d.startScale + (d.endScale - d.startScale) * p;
      d.mesh.scale.setScalar(scale);
      d.mat.opacity = (1 - p) * 0.45;
    }

    // 5. Ambient Golden Hour Floating Sun Dust Motes
    if (this.sunDustPoints) {
      const posAttr = this.sunDustPoints.geometry.getAttribute(
        "position"
      ) as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const t = this.elapsed;
      for (let i = 0; i < SUN_DUST_COUNT; i++) {
        const bx = this.sunDustBasePos[i * 3];
        const by = this.sunDustBasePos[i * 3 + 1];
        const bz = this.sunDustBasePos[i * 3 + 2];
        arr[i * 3] = bx + Math.sin(t * 0.45 + i * 0.7) * 0.35;
        arr[i * 3 + 1] = by + Math.cos(t * 0.35 + i * 1.1) * 0.25;
        arr[i * 3 + 2] = bz + Math.cos(t * 0.4 + i * 0.9) * 0.35;
      }
      posAttr.needsUpdate = true;
    }

    // Smooth decay of camera punch zoom offset back to 0 in real time
    if (Math.abs(this.cameraZoomOffset) > 0.005) {
      this.cameraZoomOffset *= Math.exp(-5.2 * realDt);
    } else {
      this.cameraZoomOffset = 0;
    }
  }

  private updateCamera(
    state: CombatState,
    dt: number,
    isLobbyPreview: boolean
  ): void {
    if (isLobbyPreview) {
      this.cameraYaw = shortestAngleLerp(
        this.cameraYaw,
        this.cameraYaw + dt * 0.22,
        1
      );
      const previewDist = 7.6;
      this.camera.position.set(
        Math.sin(this.cameraYaw) * previewDist,
        2.9,
        Math.cos(this.cameraYaw) * previewDist
      );
      this.camera.lookAt(0, 1.15, 0);
      return;
    }

    const { p1, p2 } = state;

    // Pair midpoint (lightly clamped so camera stays centered cleanly in the crossroads)
    let midX = (p1.x + p2.x) * 0.5;
    let midZ = (p1.z + p2.z) * 0.5;

    // During KO Slow-Mo, subtly bias focus toward the defeated fighter
    const inKoSlowMo = state.koSlowMoTimer > 0 && this.koFocusTarget !== null;
    if (inKoSlowMo && this.koFocusTarget) {
      midX = midX * 0.45 + this.koFocusTarget.x * 0.55;
      midZ = midZ * 0.45 + this.koFocusTarget.z * 0.55;
    } else if (state.koSlowMoTimer <= 0) {
      this.koFocusTarget = null;
    }

    const midR = Math.hypot(midX, midZ);
    if (midR > 4.4) {
      midX = (midX / midR) * 4.4;
      midZ = (midZ / midR) * 4.4;
    }

    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const pairDist = Math.hypot(dx, dz);

    // Side-Orbit 360° Camera: choose whichever perpendicular side is closest to current cameraYaw
    if (pairDist > 0.6) {
      const pairAngle = Math.atan2(dx, dz);
      const candA = pairAngle - Math.PI / 2;
      const candB = pairAngle + Math.PI / 2;
      const deltaA = Math.abs(shortestAngleDelta(this.cameraYaw, candA));
      const deltaB = Math.abs(shortestAngleDelta(this.cameraYaw, candB));
      const targetYaw = deltaA <= deltaB ? candA : candB;

      const rotAlpha = 1 - Math.exp(-4.2 * dt);
      this.cameraYaw = shortestAngleLerp(this.cameraYaw, targetYaw, rotAlpha);
    }

    // Dynamic zoom distance + safe punch/KO zoom offset (clamped inside unobstructed crossroads)
    const baseDist = Math.max(6.0, Math.min(8.6, 5.2 + pairDist * 0.65));
    const koZoomExtra = inKoSlowMo ? -1.15 : 0;
    const desiredDist = Math.max(
      4.5,
      Math.min(8.8, baseDist + this.cameraZoomOffset + koZoomExtra)
    );
    const distAlpha = 1 - Math.exp(-5.8 * dt);
    this.cameraDist += (desiredDist - this.cameraDist) * distAlpha;

    const targetY = 1.05 + Math.max(p1.y, p2.y) * 0.3;
    const lookAlpha = 1 - Math.exp(-7.5 * dt);
    this.lookTarget.x += (midX - this.lookTarget.x) * lookAlpha;
    this.lookTarget.y += (targetY - this.lookTarget.y) * lookAlpha;
    this.lookTarget.z += (midZ - this.lookTarget.z) * lookAlpha;

    // Decaying impact screen shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.002) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-15 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    const camHeight = Math.max(1.85, 2.42 + (this.cameraDist - 6.0) * 0.16);
    this.camera.position.set(
      this.lookTarget.x + Math.sin(this.cameraYaw) * this.cameraDist + shakeX,
      camHeight + shakeY,
      this.lookTarget.z + Math.cos(this.cameraYaw) * this.cameraDist
    );
    this.camera.lookAt(this.lookTarget);
  }

  public renderFrame(
    state: CombatState,
    dt: number,
    isLobbyPreview: boolean
  ): void {
    const vfxDt = state.koSlowMoTimer > 0 ? dt * 0.32 : dt;
    this.elapsed += vfxDt;

    // Foot dust puffs on jump takeoff & landing
    if (!isLobbyPreview) {
      if (this.p1WasGrounded !== state.p1.grounded) {
        this.spawnDustBurst(state.p1.x, state.p1.z, 5, 0.85);
        this.p1WasGrounded = state.p1.grounded;
      }
      if (this.p2WasGrounded !== state.p2.grounded) {
        this.spawnDustBurst(state.p2.x, state.p2.z, 5, 0.85);
        this.p2WasGrounded = state.p2.grounded;
      }
    }

    animateFighterRig(this.p1Rig, state.p1, this.elapsed);
    animateFighterRig(this.p2Rig, state.p2, this.elapsed);
    this.updateVfxPools(vfxDt, dt);
    this.updateCamera(state, dt, isLobbyPreview);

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
    this.shockwavePool.length = 0;
    this.swingArcPool.length = 0;
    this.dustPool.length = 0;

    this.sparkGeo.dispose();
    this.shockwaveGeo.dispose();
    this.swingArcGeo.dispose();
    this.dustGeo.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.sunDustPoints = null;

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
