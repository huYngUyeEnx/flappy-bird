import * as THREE from "three";
import type { BeastAnimState, EvolutionStage } from "../types";

// ============================================================================
// Sleek Muscular 4-Legged Spirit Beast Procedural Rig (0 Boxy Cubes!)
// Uses CapsuleGeometry, LatheGeometry & TubeGeometry + Painterly `sunlit` Fresnel Shader.
// Also provides reusable Stage 2 / Ultimate Aura Attachments shared with external `.glb` beasts!
// ============================================================================

export interface BeastVisualController {
  root: THREE.Group;
  /** Animated visual sub-group scaled smoothly for Stage 1 -> Stage 2 -> Ultimate */
  bodyGroup: THREE.Group;
  /** Update gallop/jump/skill animation + Stage 2 / Ultimate Fresnel rim & aura ribbons */
  update: (
    dt: number,
    elapsed: number,
    animState: BeastAnimState,
    stridePhase: number,
    speedMs: number,
    evolutionStage: EvolutionStage,
    skillActive: boolean,
    ultActive: boolean,
    ultWindup: boolean,
    evolutionFlash: number
  ) => void;
  dispose: () => void;
}

const BEAST_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BEAST_FRAG = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uShadeColor;
  uniform vec3 uSunDir;
  uniform vec3 uRimColor;
  uniform float uRimStrength;
  uniform vec3 uEmissive;
  uniform float uEmissiveIntensity;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  vec3 sunlit(vec3 paint, float light) {
    return paint * mix(uShadeColor, vec3(1.12, 1.08, 1.02), light);
  }

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(vViewDir);

    float ndl = dot(N, L);
    float light = smoothstep(-0.18, 0.72, ndl);
    vec3 col = sunlit(uBaseColor, light);

    // Subtle glossy coat specular highlight
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.24;
    col += vec3(1.0, 0.98, 0.92) * spec;

    // Crisp Fresnel rim light (boosts dramatically on Evolution Stage 2 & Ultimate!)
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.35);
    col += uRimColor * fresnel * uRimStrength;
    col += uEmissive * uEmissiveIntensity;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createBeastSunlitMaterial(
  colorHex: number,
  rimHex: number,
  sunDir: THREE.Vector3,
  rimStrength = 0.72
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: BEAST_VERT,
    fragmentShader: BEAST_FRAG,
    uniforms: {
      uBaseColor: { value: new THREE.Color(colorHex) },
      uShadeColor: { value: new THREE.Color(0x5f7da8) }, // Cool azure painterly shadow, never black!
      uSunDir: { value: sunDir.clone() },
      uRimColor: { value: new THREE.Color(rimHex) },
      uRimStrength: { value: rimStrength },
      uEmissive: { value: new THREE.Color(rimHex) },
      uEmissiveIntensity: { value: 0 },
    },
  });
}

/**
 * Reusable Stage 2 / Ultimate Aura Attachment (glowing dorsal spirit-ribbons + ground energy ring).
 * Works identically on BOTH procedural beasts AND external Sketchfab `.glb` models!
 */
export interface BeastAuraOverlay {
  group: THREE.Group;
  update: (
    elapsed: number,
    evolutionStage: EvolutionStage,
    skillActive: boolean,
    ultActive: boolean,
    ultWindup: boolean,
    evolutionFlash: number
  ) => void;
  dispose: () => void;
}

export function createBeastAuraOverlay(accentHex: number): BeastAuraOverlay {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // Sweeping twin spirit-wing energy ribbons curving back from shoulders (Stage 2 + Ultimate!)
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex).multiplyScalar(1.9), // HDR for soft half-res bloom!
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(ribbonMat);

  const ribbons: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.32, 1.05, 0.35),
      new THREE.Vector3(side * 0.85, 1.32, -0.35),
      new THREE.Vector3(side * 1.15, 1.48, -1.25),
      new THREE.Vector3(side * 0.72, 1.18, -2.05),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 14, 0.065, 6, false);
    geos.push(tubeGeo);
    const mesh = new THREE.Mesh(tubeGeo, ribbonMat);
    group.add(mesh);
    ribbons.push(mesh);
  }

  // Radiant energy halo ring encircling beast waist/feet during Evolution / Skill / Ultimate
  const haloGeo = new THREE.RingGeometry(0.92, 1.24, 28);
  haloGeo.rotateX(-Math.PI / 2);
  geos.push(haloGeo);
  const haloMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex).multiplyScalar(1.85),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(haloMat);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.08;
  group.add(halo);

  // Evolution burst expanding shell
  const burstGeo = new THREE.SphereGeometry(1.15, 16, 12);
  geos.push(burstGeo);
  const burstMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 1.9, 0.8),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(burstMat);
  const burst = new THREE.Mesh(burstGeo, burstMat);
  burst.position.y = 0.9;
  group.add(burst);

  return {
    group,
    update: (
      elapsed,
      evolutionStage,
      skillActive,
      ultActive,
      ultWindup,
      evolutionFlash
    ) => {
      const showRibbons = evolutionStage === 2 || skillActive || ultActive || ultWindup;
      const targetRibbonOp = ultActive
        ? 0.92
        : ultWindup
          ? 0.78
          : skillActive
            ? 0.65
            : evolutionStage === 2
              ? 0.44
              : 0;
      ribbonMat.opacity = targetRibbonOp;
      for (let i = 0; i < ribbons.length; i++) {
        const side = i === 0 ? -1 : 1;
        ribbons[i].visible = showRibbons;
        if (showRibbons) {
          const flutter = Math.sin(elapsed * (ultActive ? 22 : 11) + i * 1.7) * 0.14;
          ribbons[i].rotation.z = side * flutter;
          const s = ultActive ? 1.32 : skillActive ? 1.15 : 1.0;
          ribbons[i].scale.set(s, s, ultActive ? 1.45 : 1.0);
        }
      }

      const showHalo = evolutionStage === 2 || skillActive || ultActive || ultWindup;
      halo.visible = showHalo;
      if (showHalo) {
        haloMat.opacity = ultActive ? 0.85 : ultWindup ? 0.75 : skillActive ? 0.55 : 0.28;
        const pulse = 1 + Math.sin(elapsed * (ultActive ? 18 : 8)) * 0.12;
        halo.scale.setScalar((ultActive ? 1.45 : 1.08) * pulse);
        halo.rotation.z = elapsed * (ultActive ? 6.5 : 2.2);
      }

      if (evolutionFlash > 0.01) {
        burst.visible = true;
        const t = 1 - Math.min(1, evolutionFlash / 1.6);
        burst.scale.setScalar(0.8 + t * 2.8);
        burstMat.opacity = (1 - t) * 0.75;
      } else {
        burst.visible = false;
      }
    },
    dispose: () => {
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
    },
  };
}

/**
 * Constructs a sleek athletic quadruped Spirit Beast facing +Z with feet grounded at y = 0.
 * Zero cubes — crafted from CapsuleGeometry, LatheGeometry, and curved TubeGeometry!
 */
export function createProceduralBeastRig(
  colorHex: number,
  accentHex: number,
  rimHex: number,
  sunDir: THREE.Vector3
): BeastVisualController {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const coatMat = regMat(createBeastSunlitMaterial(colorHex, rimHex, sunDir, 0.36));
  const accentMat = regMat(
    createBeastSunlitMaterial(accentHex, 0xffffff, sunDir, 0.48)
  );
  const darkClawMat = regMat(
    createBeastSunlitMaterial(0x1f2937, rimHex, sunDir, 0.45)
  );
  const eyeMat = regMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.75, 0.65),
    })
  );

  // Soft elliptical contact shadow disc on ground (cheap & grounds paws crisply)
  const shadowGeo = regGeo(new THREE.CircleGeometry(1.05, 18));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.scale.set(0.72, 1.0, 1.38);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // Pivot for agile spine flex & breathing bob (centered at hip-shoulder axis y = 0.88)
  const spineGroup = new THREE.Group();
  spineGroup.position.set(0, 0.88, 0);
  bodyGroup.add(spineGroup);

  // Sculpted muscular torso via LatheGeometry (broad chest tapering into athletic waist & haunches)
  const torsoPts = [
    new THREE.Vector2(0.01, -0.92),
    new THREE.Vector2(0.26, -0.82),
    new THREE.Vector2(0.32, -0.45),
    new THREE.Vector2(0.24, -0.05),
    new THREE.Vector2(0.37, 0.42),
    new THREE.Vector2(0.34, 0.72),
    new THREE.Vector2(0.01, 0.86),
  ];
  const torsoGeo = regGeo(new THREE.LatheGeometry(torsoPts, 14));
  torsoGeo.rotateX(Math.PI / 2);
  const torsoMesh = new THREE.Mesh(torsoGeo, coatMat);
  torsoMesh.scale.set(0.88, 1.04, 1.0);
  torsoMesh.castShadow = true;
  spineGroup.add(torsoMesh);

  // Sleek glowing dorsal mane / crest flowing along the neck & spine
  const maneCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.48, 0.92),
    new THREE.Vector3(0, 0.46, 0.48),
    new THREE.Vector3(0, 0.34, 0.0),
    new THREE.Vector3(0, 0.24, -0.55),
  ]);
  const maneMesh = new THREE.Mesh(
    regGeo(new THREE.TubeGeometry(maneCurve, 12, 0.13, 7, false)),
    accentMat
  );
  maneMesh.scale.set(0.62, 1.25, 1.0);
  maneMesh.castShadow = true;
  spineGroup.add(maneMesh);

  // Neck + Expressive Canine/Lupine Spirit Head + Swept Ears
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.24, 0.76);
  spineGroup.add(headGroup);

  const neck = new THREE.Mesh(
    regGeo(new THREE.CapsuleGeometry(0.18, 0.34, 6, 10)),
    coatMat
  );
  neck.position.set(0, 0.14, 0.12);
  neck.rotation.x = 0.56;
  neck.castShadow = true;
  headGroup.add(neck);

  const cranium = new THREE.Mesh(
    regGeo(new THREE.CapsuleGeometry(0.21, 0.26, 6, 12)),
    coatMat
  );
  cranium.position.set(0, 0.32, 0.36);
  cranium.rotation.x = Math.PI / 2 - 0.14;
  cranium.scale.set(0.95, 1.0, 0.86);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const snout = new THREE.Mesh(
    regGeo(new THREE.CapsuleGeometry(0.105, 0.24, 5, 10)),
    coatMat
  );
  snout.position.set(0, 0.27, 0.62);
  snout.rotation.x = Math.PI / 2 + 0.06;
  headGroup.add(snout);

  // Swept-back aerodynamic fox/lynx spirit ears
  const earGeo = regGeo(new THREE.ConeGeometry(0.085, 0.36, 7));
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, accentMat);
    ear.position.set(side * 0.15, 0.54, 0.24);
    ear.rotation.x = -0.52;
    ear.rotation.z = side * -0.28;
    headGroup.add(ear);
  }

  // Glowing focused spirit eyes
  const eyeGeo = regGeo(new THREE.SphereGeometry(0.042, 8, 6));
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.135, 0.36, 0.48);
    headGroup.add(eye);
  }

  // Flowing twin curved energy tail (TubeGeometry)
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.12, -0.86);
  spineGroup.add(tailGroup);

  const tailCurveA = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.08, 0.22, -0.45),
    new THREE.Vector3(-0.04, 0.34, -0.95),
    new THREE.Vector3(0.06, 0.18, -1.38),
  ]);
  const tailA = new THREE.Mesh(
    regGeo(new THREE.TubeGeometry(tailCurveA, 12, 0.085, 7, false)),
    accentMat
  );
  tailA.castShadow = true;
  tailGroup.add(tailA);

  // 4 Articulated 2-Segment Athletic Legs (upper thigh/shoulder + lower shin/paw)
  const upperLegGeo = regGeo(new THREE.CapsuleGeometry(0.105, 0.36, 5, 9));
  const lowerLegGeo = regGeo(new THREE.CapsuleGeometry(0.072, 0.34, 5, 8));
  const pawGeo = regGeo(new THREE.SphereGeometry(0.082, 8, 6));

  interface ArticulatedLeg {
    hip: THREE.Group;
    knee: THREE.Group;
    phaseOffset: number;
    isFront: boolean;
  }

  const legs: ArticulatedLeg[] = [];
  const legSpecs = [
    { x: 0.26, y: -0.04, z: 0.54, phase: 0.0, isFront: true },
    { x: -0.26, y: -0.04, z: 0.54, phase: 0.72, isFront: true },
    { x: 0.25, y: -0.02, z: -0.58, phase: Math.PI, isFront: false },
    { x: -0.25, y: -0.02, z: -0.58, phase: Math.PI + 0.72, isFront: false },
  ];

  for (let i = 0; i < legSpecs.length; i++) {
    const ls = legSpecs[i];
    const hip = new THREE.Group();
    hip.position.set(ls.x, ls.y, ls.z);
    spineGroup.add(hip);

    const upper = new THREE.Mesh(upperLegGeo, coatMat);
    upper.position.y = -0.22;
    upper.castShadow = true;
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const lower = new THREE.Mesh(lowerLegGeo, coatMat);
    lower.position.y = -0.2;
    lower.castShadow = true;
    knee.add(lower);

    const paw = new THREE.Mesh(pawGeo, darkClawMat);
    paw.scale.set(1.0, 0.65, 1.35);
    paw.position.set(0, -0.39, 0.05);
    knee.add(paw);

    legs.push({ hip, knee, phaseOffset: ls.phase, isFront: ls.isFront });
  }

  const aura = createBeastAuraOverlay(accentHex);
  bodyGroup.add(aura.group);

  return {
    root,
    bodyGroup,
    update: (
      _dt,
      elapsed,
      animState,
      stridePhase,
      speedMs,
      evolutionStage,
      skillActive,
      ultActive,
      ultWindup,
      evolutionFlash
    ) => {
      // Dynamic Fresnel Rim & Emissive Glow across Stage 1 -> Stage 2 -> Skill -> Ultimate (no pastel washout!)
      const rimStrength = ultActive
        ? 1.15
        : ultWindup
          ? 1.05
          : skillActive
            ? 0.75
            : evolutionStage === 2
              ? 0.62
              : 0.34;
      coatMat.uniforms.uRimStrength.value = rimStrength;
      coatMat.uniforms.uEmissiveIntensity.value = ultActive
        ? 0.28
        : ultWindup
          ? 0.34
          : evolutionFlash > 0
            ? Math.min(0.55, evolutionFlash * 0.35)
            : skillActive
              ? 0.14
              : evolutionStage === 2
                ? 0.06
                : 0;
      accentMat.uniforms.uEmissiveIntensity.value = ultActive
        ? 0.68
        : evolutionStage === 2
          ? 0.24
          : 0.04;

      aura.update(
        elapsed,
        evolutionStage,
        skillActive,
        ultActive,
        ultWindup,
        evolutionFlash
      );

      // Galloping Quadruped Procedural Animation
      if (animState === "IDLE") {
        const breath = Math.sin(elapsed * 3.1) * 0.035;
        spineGroup.position.y = 0.88 + breath;
        spineGroup.rotation.x = 0.02 * Math.sin(elapsed * 2.2);
        headGroup.rotation.x = Math.sin(elapsed * 2.0) * 0.06;
        tailGroup.rotation.y = Math.sin(elapsed * 3.2) * 0.28;
        tailGroup.rotation.x = 0.12;
        for (let i = 0; i < legs.length; i++) {
          legs[i].hip.rotation.x = legs[i].isFront ? -0.06 : 0.08;
          legs[i].knee.rotation.x = legs[i].isFront ? 0.1 : -0.14;
        }
      } else if (animState === "JUMP") {
        // Athletic mid-air leap pose (front paws extended, hind legs swept back)
        spineGroup.position.y = 0.94;
        spineGroup.rotation.x = -0.12;
        headGroup.rotation.x = 0.12;
        tailGroup.rotation.x = -0.25;
        tailGroup.rotation.y = Math.sin(elapsed * 9) * 0.12;
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          l.hip.rotation.x = l.isFront ? -0.82 : 0.86;
          l.knee.rotation.x = l.isFront ? 0.55 : -0.42;
        }
      } else {
        // High-speed fluid rotary gallop (faster & lower aerodynamic crouch on Skill/Ultimate!)
        const gallopAmp = ultActive ? 1.12 : skillActive ? 1.02 : Math.min(0.95, 0.45 + speedMs * 0.015);
        const bounce = Math.abs(Math.sin(stridePhase)) * 0.14 * gallopAmp;
        spineGroup.position.y = (ultActive ? 0.78 : 0.85) + bounce;
        spineGroup.rotation.x =
          Math.cos(stridePhase) * 0.16 * gallopAmp + (ultActive ? 0.12 : 0.04);
        headGroup.rotation.x = -spineGroup.rotation.x * 0.65 + (ultActive ? 0.15 : 0);
        tailGroup.rotation.y = Math.sin(stridePhase * 0.85) * 0.34;
        tailGroup.rotation.x = -0.18 + Math.cos(stridePhase) * 0.18;

        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          const sVal = Math.sin(stridePhase + l.phaseOffset);
          const cVal = Math.cos(stridePhase + l.phaseOffset);
          l.hip.rotation.x = sVal * 0.95 * gallopAmp;
          // Knee bends naturally on recovery swing
          l.knee.rotation.x = l.isFront
            ? Math.max(0.05, cVal * 0.75 + 0.35)
            : Math.min(-0.05, -cVal * 0.7 - 0.25);
        }
      }
    },
    dispose: () => {
      aura.dispose();
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
    },
  };
}
