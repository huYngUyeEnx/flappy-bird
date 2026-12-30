import * as THREE from "three";
import { SNOW_WEATHER_START_Y } from "../constants";
import { createSeededRng } from "../engine/worldGen";
import type { BeaconState, GraphicsQuality } from "../types";
import type { MonsterRig, MonsterVisualMode } from "./assetFactory";
import {
  GLSL_PAINTERLY_UNIFORMS,
  type PainterlyEnvUniforms,
  bindPainterlyUniforms,
  createPainterlyEntityMaterial,
} from "./shaders/painterly";

// ============================================================================
// 1. Harvestable Frost Crystal Outcrop Geometry & Material (1 InstancedMesh)
// ============================================================================

export function createFrostCrystalGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const shards: ReadonlyArray<[number, number, number, number, number, number]> = [
    [0, 0, 0.22, 1.15, 0.08, -0.06],
    [0.24, 0.14, 0.16, 0.78, -0.32, 0.22],
    [-0.22, 0.18, 0.15, 0.72, 0.28, 0.26],
    [0.08, -0.24, 0.14, 0.65, -0.18, -0.34],
    [-0.18, -0.18, 0.12, 0.56, 0.34, -0.24],
  ];

  for (const [ox, oz, rad, h, rx, rz] of shards) {
    const prism = new THREE.CylinderGeometry(0.02, rad, h, 5);
    prism.translate(0, h * 0.45, 0);
    prism.rotateX(rx);
    prism.rotateZ(rz);
    prism.translate(ox, 0, oz);
    parts.push(prism.toNonIndexed());
    prism.dispose();
  }

  const positions: number[] = [];
  const normals: number[] = [];
  for (const p of parts) {
    p.computeVertexNormals();
    const pos = p.getAttribute("position");
    const norm = p.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

export function createFrostCrystalMaterial(
  env: PainterlyEnvUniforms
): THREE.ShaderMaterial {
  return createPainterlyEntityMaterial(env, {
    colorHex: 0x7ae6ff,
    rimColorHex: 0xe6fbff,
    rimStrength: 0.72,
    rimPower: 1.9,
    emissiveHex: 0x38d8ff,
    emissiveIntensity: 1.15,
  });
}

// ============================================================================
// 2. Summit Beacon Monument + 240m HDR Sky-Beam Finale Visual
// ============================================================================

export interface SummitBeaconVisual {
  root: THREE.Group;
  update: (beacon: BeaconState, elapsed: number) => void;
  dispose: () => void;
}

export function createSummitBeaconVisual(
  env: PainterlyEnvUniforms
): SummitBeaconVisual {
  const root = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const stoneMat = trackMat(
    createPainterlyEntityMaterial(env, {
      colorHex: 0x5c6670,
      rimColorHex: 0xdff2ff,
      rimStrength: 0.42,
    })
  );
  const darkIronMat = trackMat(
    createPainterlyEntityMaterial(env, {
      colorHex: 0x2d3640,
      rimColorHex: 0x9fd0f5,
      rimStrength: 0.48,
      rimPower: 2.1,
    })
  );

  // Stepped octagonal ancient mountain altar plinth
  const step1 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.75, 2.05, 0.42, 8)),
    stoneMat
  );
  step1.position.y = 0.21;
  step1.castShadow = true;
  step1.receiveShadow = true;

  const step2 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.22, 1.48, 0.56, 8)),
    stoneMat
  );
  step2.position.y = 0.68;
  step2.castShadow = true;
  step2.receiveShadow = true;

  // Main carved obelisk column + 4 iron rib buttresses
  const pillar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.56, 0.86, 2.65, 8)),
    stoneMat
  );
  pillar.position.y = 2.15;
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  root.add(step1, step2, pillar);

  const ribGeo = trackGeo(new THREE.BoxGeometry(0.18, 2.85, 0.34));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const rib = new THREE.Mesh(ribGeo, darkIronMat);
    rib.position.set(Math.cos(a) * 0.72, 2.25, Math.sin(a) * 0.72);
    rib.rotation.y = -a;
    rib.castShadow = true;
    root.add(rib);
  }

  // Iron lantern crown cage holding the floating crystal core
  const crownBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.95, 0.68, 0.32, 8)),
    darkIronMat
  );
  crownBase.position.y = 3.55;
  root.add(crownBase);

  const prongGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.09, 1.45, 6));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const prong = new THREE.Mesh(prongGeo, darkIronMat);
    prong.position.set(Math.cos(a) * 0.68, 4.35, Math.sin(a) * 0.68);
    prong.rotation.z = Math.cos(a) * -0.18;
    prong.rotation.x = Math.sin(a) * 0.18;
    root.add(prong);
  }

  // Floating Crystal Core (dims icy blue when UNLIT -> blazing HDR cyan-gold when DEFENDING/LIT)
  const coreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8beeff,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.15,
    })
  );
  const coreMesh = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.46, 0)),
    coreMat
  );
  coreMesh.position.y = 4.45;
  root.add(coreMesh);

  // Orbiting HDR energy rings
  const ringMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe48a,
      emissive: new THREE.Color(0x5eead4),
      emissiveIntensity: 1.6,
      roughness: 0.25,
      transparent: true,
      opacity: 0.85,
    })
  );
  const ringA = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.95, 0.045, 8, 28)),
    ringMat
  );
  ringA.position.y = 4.45;
  const ringB = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.24, 0.035, 8, 28)),
    ringMat
  );
  ringB.position.y = 4.45;
  root.add(ringA, ringB);

  // Monumental 240m HDR Sky-Beam (Inner bright core + outer additive aura)
  const innerBeamGeo = trackGeo(
    new THREE.CylinderGeometry(0.28, 0.52, 240, 12, 1, true)
  );
  innerBeamGeo.translate(0, 120, 0);
  const innerBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.4, 2.35, 2.8), // Selective HDR Bloom sky pillar!
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const innerBeam = new THREE.Mesh(innerBeamGeo, innerBeamMat);
  innerBeam.position.y = 4.4;
  innerBeam.visible = false;
  innerBeam.frustumCulled = false;

  const outerBeamGeo = trackGeo(
    new THREE.CylinderGeometry(0.88, 1.35, 240, 14, 1, true)
  );
  outerBeamGeo.translate(0, 120, 0);
  const outerBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.55, 1.55, 2.2),
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const outerBeam = new THREE.Mesh(outerBeamGeo, outerBeamMat);
  outerBeam.position.y = 4.4;
  outerBeam.visible = false;
  outerBeam.frustumCulled = false;

  root.add(innerBeam, outerBeam);

  return {
    root,
    update: (beacon: BeaconState, elapsed: number) => {
      root.position.set(beacon.x, beacon.y, beacon.z);
      const pulse = 0.88 + 0.12 * Math.sin(elapsed * 4.5);

      if (beacon.status === "UNLIT") {
        const progress =
          (beacon.depositedIngots + beacon.depositedCrystals) / 6;
        coreMesh.position.y = 4.42 + Math.sin(elapsed * 1.8) * 0.1;
        coreMesh.rotation.y = elapsed * 0.65;
        coreMesh.scale.setScalar(0.82 + progress * 0.25);
        coreMat.emissive.setHex(0x38bdf8);
        coreMat.emissiveIntensity = 0.65 + progress * 1.35;

        ringA.visible = progress > 0.01;
        ringB.visible = false;
        ringA.rotation.set(elapsed * 0.8, elapsed * 0.6, 0);
        innerBeam.visible = false;
        outerBeam.visible = false;
      } else if (beacon.status === "DEFENDING") {
        const pct =
          1 -
          Math.max(0, Math.min(1, beacon.defenseTimer / beacon.defenseDuration));
        coreMesh.position.y = 4.55 + Math.sin(elapsed * 7.5) * 0.14;
        coreMesh.rotation.y = elapsed * 3.8;
        coreMesh.scale.setScalar((1.08 + pct * 0.26) * pulse);
        coreMat.emissive.setHex(0x7df9ff);
        coreMat.emissiveIntensity = 2.8 + pct * 1.4;

        ringA.visible = true;
        ringB.visible = true;
        ringA.rotation.set(elapsed * 2.4, elapsed * 1.8, 0.35);
        ringB.rotation.set(-elapsed * 1.9, elapsed * 2.6, -0.5);
        ringMat.emissive.setHex(0x67e8f9);
        ringMat.emissiveIntensity = 2.4;

        innerBeam.visible = true;
        outerBeam.visible = true;
        const beamScaleY = 0.35 + pct * 0.65;
        innerBeam.scale.set(0.8 + pct * 0.35 * pulse, beamScaleY, 0.8 + pct * 0.35 * pulse);
        outerBeam.scale.set(0.9 + pct * 0.4 * pulse, beamScaleY, 0.9 + pct * 0.4 * pulse);
        innerBeamMat.opacity = 0.62 + pct * 0.26;
        outerBeamMat.opacity = 0.22 + pct * 0.16;
      } else {
        // LIT — triumphant radiant golden-cyan victory pillar visible across the entire valley!
        coreMesh.position.y = 4.65 + Math.sin(elapsed * 3.2) * 0.12;
        coreMesh.rotation.y = elapsed * 1.9;
        coreMesh.scale.setScalar(1.32 * pulse);
        coreMat.emissive.setHex(0xfff0a8);
        coreMat.emissiveIntensity = 3.6;

        ringA.visible = true;
        ringB.visible = true;
        ringA.rotation.set(elapsed * 1.1, elapsed * 1.4, 0.25);
        ringB.rotation.set(-elapsed * 0.9, elapsed * 1.3, -0.4);
        ringMat.emissive.setHex(0xfde68a);
        ringMat.emissiveIntensity = 2.8;

        innerBeam.visible = true;
        outerBeam.visible = true;
        innerBeam.scale.set(1.15 * pulse, 1.0, 1.15 * pulse);
        outerBeam.scale.set(1.35 * pulse, 1.0, 1.35 * pulse);
        innerBeamMat.color.setRGB(2.2, 2.5, 2.75);
        outerBeamMat.color.setRGB(0.85, 1.75, 2.3);
        innerBeamMat.opacity = 0.86;
        outerBeamMat.opacity = 0.34;
      }
    },
    dispose: () => {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

// ============================================================================
// 3. Snow Peak Frost Wolf / Ice Prowler Stylized Rig (Implements MonsterRig)
// ============================================================================

export function createFrostWolfRig(env: PainterlyEnvUniforms): MonsterRig {
  const root = new THREE.Group();

  const furMat = createPainterlyEntityMaterial(env, {
    colorHex: 0xcbe0f0, // Glacier-white wolf pelt
    rimColorHex: 0x8ef0ff,
    rimStrength: 0.62,
    rimPower: 2.1,
  });
  const spineMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x4ca8cf, // Frosted ice-blue ridge armor
    rimColorHex: 0xd8f8ff,
    rimStrength: 0.68,
    rimPower: 2.0,
    emissiveHex: 0x166b8c,
    emissiveIntensity: 0.45,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x9bf6ff,
    emissive: new THREE.Color(0x38e8ff),
    emissiveIntensity: 2.8,
    roughness: 0.2,
  });

  const setVisualMode = (mode: MonsterVisualMode) => {
    const uEm = furMat.uniforms.uEmissive.value as THREE.Color;
    if (mode === "HIT") {
      uEm.setHex(0xffffff);
      furMat.uniforms.uEmissiveIntensity.value = 0.9;
      eyeMat.emissive.setHex(0x38e8ff);
      eyeMat.emissiveIntensity = 2.8;
    } else if (mode === "WINDUP") {
      // Unmistakable fiery amber-orange flash on icy pelt for crisp Timed Parry timing!
      uEm.setHex(0xff521b);
      furMat.uniforms.uEmissiveIntensity.value = 1.0;
      eyeMat.emissive.setHex(0xff3b14);
      eyeMat.emissiveIntensity = 4.4;
    } else if (mode === "STAGGERED") {
      uEm.setHex(0xffe066);
      furMat.uniforms.uEmissiveIntensity.value = 0.55;
      eyeMat.emissive.setHex(0xbef8ff);
      eyeMat.emissiveIntensity = 1.4;
    } else {
      uEm.setHex(0x000000);
      furMat.uniforms.uEmissiveIntensity.value = 0;
      eyeMat.emissive.setHex(0x38e8ff);
      eyeMat.emissiveIntensity = 2.8;
    }
  };

  // Quadrupedal hunched wolf body + jagged dorsal ice shards
  const torso = new THREE.Group();
  torso.position.set(0, 0.86, 0);

  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.22, 1.02, 7),
    furMat
  );
  chest.rotation.x = Math.PI / 2;
  chest.scale.set(1.05, 1.0, 0.92);
  chest.position.set(0, 0.08, 0.04);
  chest.castShadow = true;
  torso.add(chest);

  const mane = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), furMat);
  mane.scale.set(1.05, 0.95, 0.9);
  mane.position.set(0, 0.16, 0.36);
  mane.castShadow = true;
  torso.add(mane);

  // Dorsal crystalline ice spikes along spine
  const spikeGeo = new THREE.ConeGeometry(0.075, 0.38, 5);
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(spikeGeo, spineMat);
    sp.position.set(0, 0.36 - i * 0.03, 0.34 - i * 0.24);
    sp.rotation.x = -0.35 - i * 0.08;
    torso.add(sp);
  }

  // Snarling angular wolf head + pointed ears + glowing cyan eyes
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), furMat);
  head.scale.set(0.95, 0.86, 1.25);
  head.position.set(0, 0.26, 0.66);
  head.castShadow = true;
  torso.add(head);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 5), furMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.21, 0.94);
  torso.add(snout);

  const earGeo = new THREE.ConeGeometry(0.055, 0.22, 4);
  const lEar = new THREE.Mesh(earGeo, spineMat);
  lEar.position.set(0.11, 0.46, 0.6);
  lEar.rotation.z = -0.22;
  const rEar = new THREE.Mesh(earGeo, spineMat);
  rEar.position.set(-0.11, 0.46, 0.6);
  rEar.rotation.z = 0.22;
  torso.add(lEar, rEar);

  const eyeGeo = new THREE.SphereGeometry(0.035, 6, 6);
  const lEye = new THREE.Mesh(eyeGeo, eyeMat);
  lEye.position.set(0.085, 0.29, 0.84);
  const rEye = new THREE.Mesh(eyeGeo, eyeMat);
  rEye.position.set(-0.085, 0.29, 0.84);
  torso.add(lEye, rEye);

  // Ice-tipped bushy wolf tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.62, 6), spineMat);
  tail.position.set(0, 0.16, -0.68);
  tail.rotation.x = -1.15;
  torso.add(tail);

  // Front legs act as leftArm / rightArm (rear up sharply on WINDUP & STRIKE!)
  const buildLimb = (xOff: number, zOff: number, parent: THREE.Object3D, topY: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, topY, zOff);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.048, 0.82, 6),
      furMat
    );
    mesh.position.y = -0.41;
    mesh.castShadow = true;
    leg.add(mesh);
    parent.add(leg);
    return leg;
  };

  const leftArm = buildLimb(0.21, 0.36, torso, 0.0);
  const rightArm = buildLimb(-0.21, 0.36, torso, 0.0);
  const leftLeg = buildLimb(0.19, -0.34, root, 0.84);
  const rightLeg = buildLimb(-0.19, -0.34, root, 0.84);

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
// 4. Single-Draw-Call GPU Snowfall Points (Wraps Around Camera; Auto-Hides Low)
// ============================================================================

export interface SnowfallSystem {
  points: THREE.Points;
  update: (
    playerX: number,
    playerY: number,
    playerZ: number,
    nearShelter: boolean,
    quality: GraphicsQuality
  ) => void;
  dispose: () => void;
}

export function createSnowfallSystem(env: PainterlyEnvUniforms): SnowfallSystem {
  const maxFlakes = 320;
  const boxHalf = 22.0;
  const boxHeight = 18.0;
  const rng = createSeededRng(99241);

  const offsets = new Float32Array(maxFlakes * 3);
  const seeds = new Float32Array(maxFlakes * 3); // [phase, size, fallSpeed]

  for (let i = 0; i < maxFlakes; i++) {
    offsets[i * 3] = (rng() - 0.5) * boxHalf * 2;
    offsets[i * 3 + 1] = rng() * boxHeight;
    offsets[i * 3 + 2] = (rng() - 0.5) * boxHalf * 2;

    seeds[i * 3] = rng() * Math.PI * 2;
    seeds[i * 3 + 1] = 2.6 + rng() * 3.8;
    seeds[i * 3 + 2] = 1.9 + rng() * 1.45;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(offsets, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));

  const uAnchor = { value: new THREE.Vector3(0, 12, -72) };
  const uIntensity = { value: 0.0 };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: bindPainterlyUniforms(
      env,
      {
        uAnchor,
        uIntensity,
        uBoxSpan: { value: boxHalf * 2 },
        uBoxHeight: { value: boxHeight },
      },
      false
    ),
    vertexShader: /* glsl */ `
      ${GLSL_PAINTERLY_UNIFORMS}
      attribute vec3 aSeed;
      uniform vec3 uAnchor;
      uniform float uIntensity;
      uniform float uBoxSpan;
      uniform float uBoxHeight;

      varying float vAlpha;

      void main() {
        float phase = aSeed.x;
        float size = aSeed.y;
        float fallSpeed = aSeed.z;

        // GPU toroidal wrap around player anchor (0 CPU loop per frame!)
        vec3 rel = position;
        rel.x += sin(uTime * 0.85 + phase) * 1.85 + uTime * 0.9;
        rel.z += cos(uTime * 0.72 + phase * 1.3) * 1.6 + uTime * 0.45;
        rel.y -= uTime * fallSpeed;

        vec3 wrapped;
        wrapped.x = mod(rel.x - uAnchor.x + uBoxSpan * 0.5, uBoxSpan) - uBoxSpan * 0.5 + uAnchor.x;
        wrapped.z = mod(rel.z - uAnchor.z + uBoxSpan * 0.5, uBoxSpan) - uBoxSpan * 0.5 + uAnchor.z;
        wrapped.y = mod(rel.y - (uAnchor.y - 3.5), uBoxHeight) + (uAnchor.y - 3.5);

        vec4 mvPos = viewMatrix * vec4(wrapped, 1.0);
        float dist = max(1.5, -mvPos.z);
        gl_PointSize = clamp(size * (18.0 / dist), 1.5, 9.0);
        gl_Position = projectionMatrix * mvPos;

        float edgeFade = smoothstep(22.0, 11.0, length(wrapped.xz - uAnchor.xz));
        vAlpha = uIntensity * edgeFade * smoothstep(2.0, 4.5, dist);
      }
    `,
    fragmentShader: /* glsl */ `
      ${GLSL_PAINTERLY_UNIFORMS}
      varying float vAlpha;

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float r = length(c);
        if (r > 0.5) discard;
        float soft = smoothstep(0.5, 0.14, r);
        vec3 snowCol = mix(vec3(0.95, 0.98, 1.0), vec3(0.72, 0.86, 0.98), uNightBlend * 0.65);
        gl_FragColor = vec4(snowCol, soft * vAlpha * 0.82);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;

  return {
    points,
    update: (
      playerX: number,
      playerY: number,
      playerZ: number,
      nearShelter: boolean,
      quality: GraphicsQuality
    ) => {
      // Stop rendering completely when in warm lower meadow or sheltered indoors!
      if (playerY < SNOW_WEATHER_START_Y || nearShelter) {
        points.visible = false;
        uIntensity.value = 0;
        return;
      }

      const activeCount =
        quality === "low" ? 130 : quality === "medium" ? 220 : maxFlakes;
      geo.setDrawRange(0, activeCount);
      uAnchor.value.set(playerX, playerY, playerZ);
      uIntensity.value = Math.min(1, (playerY - SNOW_WEATHER_START_Y) / 3.8);
      points.visible = uIntensity.value > 0.02;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
