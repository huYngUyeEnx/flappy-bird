import * as THREE from "three";
import {
  ALTAR_X,
  ALTAR_Z,
  BOSS_SWEEP_RADIUS_P1,
  BOSS_SWEEP_RADIUS_P2,
} from "../constants";
import { getGroundHeight } from "../engine/worldGen";
import type { WorldState } from "../types";
import type { MonsterRig, MonsterVisualMode } from "./assetFactory";
import {
  type PainterlyEnvUniforms,
  createPainterlyEntityMaterial,
} from "./shaders/painterly";

// ============================================================================
// 1. Stone Summoning Altar (Bàn Tế Đá) on Western Pine Ridge
// ============================================================================

export function createStoneAltarVisual(
  env: PainterlyEnvUniforms,
  rockMat: THREE.Material
): { root: THREE.Group; runeRing: THREE.Mesh; dispose: () => void } {
  const root = new THREE.Group();
  const y = getGroundHeight(ALTAR_X, ALTAR_Z);
  root.position.set(ALTAR_X, y - 0.08, ALTAR_Z);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Stepped circular druid stone slab
  const dais = new THREE.Mesh(
    tGeo(new THREE.CylinderGeometry(2.15, 2.45, 0.36, 9)),
    rockMat
  );
  dais.position.y = 0.18;
  dais.castShadow = true;
  dais.receiveShadow = true;

  const altarTable = new THREE.Mesh(
    tGeo(new THREE.CylinderGeometry(0.92, 1.15, 0.92, 7)),
    rockMat
  );
  altarTable.position.y = 0.78;
  altarTable.castShadow = true;
  altarTable.receiveShadow = true;
  root.add(dais, altarTable);

  // 4 standing carved rune monoliths encircling the Stone Altar
  const monolithGeo = tGeo(new THREE.BoxGeometry(0.42, 2.35, 0.34));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const mono = new THREE.Mesh(monolithGeo, rockMat);
    mono.position.set(Math.cos(a) * 1.85, 1.15, Math.sin(a) * 1.85);
    mono.rotation.y = -a;
    mono.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
    mono.castShadow = true;
    root.add(mono);
  }

  // Glowing emerald-amber mystical rune ring & floating forest fang sigil
  const runeMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: new THREE.Color(0x10b981),
      emissiveIntensity: 1.9,
      roughness: 0.25,
      transparent: true,
      opacity: 0.88,
    })
  );
  const runeRing = new THREE.Mesh(
    tGeo(new THREE.TorusGeometry(1.12, 0.045, 6, 28)),
    runeMat
  );
  runeRing.rotation.x = Math.PI / 2;
  runeRing.position.y = 1.32;

  const sigil = new THREE.Mesh(
    tGeo(new THREE.OctahedronGeometry(0.28, 0)),
    tMat(
      createPainterlyEntityMaterial(env, {
        colorHex: 0x6ee7b7,
        rimColorHex: 0xfef08a,
        rimStrength: 0.72,
        emissiveHex: 0x10b981,
        emissiveIntensity: 1.5,
      })
    )
  );
  sigil.scale.set(0.75, 1.45, 0.75);
  sigil.position.y = 1.72;
  root.add(runeRing, sigil);

  return {
    root,
    runeRing,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

// ============================================================================
// 2. Boss 1 Rig — Alpha Stalker (Lãnh Chúa Sương Mù, 2.75m Crowned Antler Sovereign)
// ============================================================================

export function createAlphaStalkerRig(env: PainterlyEnvUniforms): MonsterRig {
  const root = new THREE.Group();

  const bodyMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x1f2836, // Deep shadow-pine sovereign silhouette
    rimColorHex: 0x5eead4,
    rimStrength: 0.65,
    rimPower: 1.9,
  });
  const antlerMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x4b3f36,
    rimColorHex: 0xa7f3d0,
    rimStrength: 0.52,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x6ee7b7,
    emissive: new THREE.Color(0x10f5a0),
    emissiveIntensity: 3.1,
    roughness: 0.2,
  });

  const setVisualMode = (mode: MonsterVisualMode) => {
    const uEm = bodyMat.uniforms.uEmissive.value as THREE.Color;
    if (mode === "HIT") {
      uEm.setHex(0xffffff);
      bodyMat.uniforms.uEmissiveIntensity.value = 0.88;
    } else if (mode === "WINDUP") {
      // Unmistakable blazing crimson-amber windup flash for Parry / Sweep dodge!
      uEm.setHex(0xff3d14);
      bodyMat.uniforms.uEmissiveIntensity.value = 1.05;
      eyeMat.emissive.setHex(0xff2e0f);
      eyeMat.emissiveIntensity = 4.6;
    } else if (mode === "STAGGERED" || mode === "ARMOR_BROKEN") {
      uEm.setHex(0xfde047);
      bodyMat.uniforms.uEmissiveIntensity.value = 0.62;
      eyeMat.emissive.setHex(0xfef08a);
      eyeMat.emissiveIntensity = 2.0;
    } else {
      uEm.setHex(0x000000);
      bodyMat.uniforms.uEmissiveIntensity.value = 0;
      eyeMat.emissive.setHex(0x10f5a0);
      eyeMat.emissiveIntensity = 3.1;
    }
  };

  const buildLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, 1.24, 0);
    const limb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.075, 1.24, 7),
      bodyMat
    );
    limb.position.y = -0.62;
    limb.castShadow = true;
    leg.add(limb);
    root.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(0.24);
  const rightLeg = buildLeg(-0.24);

  const torso = new THREE.Group();
  torso.position.set(0, 1.24, 0);

  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.2, 0.98, 8),
    bodyMat
  );
  chest.scale.set(1.22, 1.0, 0.78);
  chest.position.set(0, 0.48, 0.08);
  chest.rotation.x = 0.24;
  chest.castShadow = true;
  torso.add(chest);

  // Glowing emerald heart core on chest
  const chestCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.18, 0),
    eyeMat
  );
  chestCore.position.set(0, 0.54, 0.34);
  torso.add(chestCore);

  // Skull-like horned forest lord head + towering branching antlers
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), bodyMat);
  head.scale.set(0.95, 1.05, 1.18);
  head.position.set(0, 1.12, 0.28);
  torso.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.048, 6, 6);
  const lEye = new THREE.Mesh(eyeGeo, eyeMat);
  lEye.position.set(0.1, 1.15, 0.51);
  const rEye = new THREE.Mesh(eyeGeo, eyeMat);
  rEye.position.set(-0.1, 1.15, 0.51);
  torso.add(lEye, rEye);

  const mainAntlerGeo = new THREE.CylinderGeometry(0.025, 0.058, 0.95, 6);
  const tineGeo = new THREE.CylinderGeometry(0.015, 0.032, 0.46, 5);
  for (const side of [-1, 1]) {
    const main = new THREE.Mesh(mainAntlerGeo, antlerMat);
    main.position.set(side * 0.28, 1.56, 0.2);
    main.rotation.z = side * -0.46;
    main.rotation.x = -0.18;
    const tine = new THREE.Mesh(tineGeo, antlerMat);
    tine.position.set(side * 0.46, 1.84, 0.28);
    tine.rotation.z = side * -0.12;
    tine.rotation.x = 0.26;
    torso.add(main, tine);
  }

  // Long sweeping clawed arms
  const buildArm = (xOff: number) => {
    const arm = new THREE.Group();
    arm.position.set(xOff, 0.9, 0.14);
    const limb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.055, 1.24, 7),
      bodyMat
    );
    limb.position.y = -0.6;
    limb.castShadow = true;
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.44, 5), eyeMat);
    claw.position.set(0, -1.32, 0.08);
    claw.rotation.x = Math.PI + 0.25;
    arm.add(limb, claw);
    torso.add(arm);
    return arm;
  };
  const leftArm = buildArm(0.45);
  const rightArm = buildArm(-0.45);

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

// ============================================================================
// 3. Boss Sweep Attack Ground Telegraph Ring (1 Draw Call, Zero Allocations!)
// ============================================================================

export interface BossSweepTelegraphVisual {
  group: THREE.Group;
  update: (world: WorldState, elapsed: number) => void;
  dispose: () => void;
}

export function createBossSweepTelegraph(): BossSweepTelegraphVisual {
  const group = new THREE.Group();
  group.visible = false;

  const outerGeo = new THREE.RingGeometry(0.91, 1.0, 36);
  outerGeo.rotateX(-Math.PI / 2);
  const outerMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.1, 0.32, 0.18), // Bright crimson HDR warning ring
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(outerGeo, outerMat);

  const fillGeo = new THREE.CircleGeometry(1.0, 36);
  fillGeo.rotateX(-Math.PI / 2);
  const fillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.4, 0.25, 0.12),
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fillDisc = new THREE.Mesh(fillGeo, fillMat);

  group.add(outerRing, fillDisc);

  return {
    group,
    update: (world: WorldState, elapsed: number) => {
      let found = false;
      let bx = 0;
      let by = 0;
      let bz = 0;
      let bRadius = BOSS_SWEEP_RADIUS_P1;
      let bProgress = 0.05;

      for (let i = 0; i < world.monsters.length; i++) {
        const m = world.monsters[i];
        if (
          m.isBoss &&
          m.zone === world.activeZone &&
          m.attackPhase === "WINDUP" &&
          m.attackPattern === "SWEEP"
        ) {
          bRadius =
            m.bossPhase === 2 ? BOSS_SWEEP_RADIUS_P2 : BOSS_SWEEP_RADIUS_P1;
          bProgress = Math.max(
            0.05,
            Math.min(
              1,
              1 - m.attackPhaseTimer / Math.max(0.1, m.attackWindupDuration)
            )
          );
          bx = m.x;
          by = m.y;
          bz = m.z;
          found = true;
          break;
        }
      }

      if (!found) {
        group.visible = false;
        return;
      }

      group.visible = true;
      group.position.set(bx, by + 0.12, bz);
      outerRing.scale.setScalar(bRadius);
      // Inner crimson fill expands cleanly from center -> rim to signal EXACT strike moment!
      fillDisc.scale.setScalar(bRadius * bProgress);
      outerMat.opacity = 0.72 + 0.24 * Math.sin(elapsed * 22);
      fillMat.opacity = 0.18 + bProgress * 0.24;
    },
    dispose: () => {
      outerGeo.dispose();
      outerMat.dispose();
      fillGeo.dispose();
      fillMat.dispose();
    },
  };
}
