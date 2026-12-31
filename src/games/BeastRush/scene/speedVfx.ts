import * as THREE from "three";
import { SPEED_LINES_THRESHOLD_KMH } from "../constants";

// ============================================================================
// High-Speed Juice & VFX System (Zero Per-Frame Allocations!)
//  1. Fullscreen Radial Speed-Lines GLSL Shader Quad (> 200 km/h, blazing in Ultimate!)
//  2. Ultimate Energy Vortex Rings encircling the beast during 0.45s windup & 4.5s surge
//  3. Trailing Back Wind-Stream Ribbons behind player beast
//  4. Pooled GPU Burst Sparks for Orb Collect, Ring Boost, Evolution & Obstacle Smash!
// ============================================================================

export interface SpeedVfxSystem {
  worldGroup: THREE.Group;
  overlayScene: THREE.Scene;
  overlayCamera: THREE.OrthographicCamera;
  spawnBurst: (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number
  ) => void;
  update: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    playerRight: THREE.Vector3,
    speedKmh: number,
    skillActive: boolean,
    ultWindup: boolean,
    ultActive: boolean
  ) => void;
  dispose: () => void;
}

const SPEED_LINES_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const SPEED_LINES_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uUltMode;
  varying vec2 vUv;

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  void main() {
    if (uIntensity <= 0.005) discard;
    vec2 centered = vUv * 2.0 - 1.0;
    float dist = length(centered);
    float angle = atan(centered.y, centered.x);

    // Crisp radial anime speed streaks concentrated around screen periphery!
    float radialMask = smoothstep(0.42 - uUltMode * 0.1, 1.08, dist);
    float sectorA = floor((angle + 3.14159) * 34.0);
    float sectorB = floor((angle + 3.14159) * 62.0 + 17.0);

    float streakA = step(0.62 - uIntensity * 0.22, hash11(sectorA + floor(uTime * 28.0) * 1.37));
    float streakB = step(0.70 - uIntensity * 0.20, hash11(sectorB + floor(uTime * 36.0) * 2.13));

    float sharpA = smoothstep(0.25, 0.85, sin((angle + 3.14159) * 34.0 * 6.28318));
    float sharpB = smoothstep(0.35, 0.9, sin((angle + 3.14159) * 62.0 * 6.28318));

    float alpha = (streakA * sharpA * 0.72 + streakB * sharpB * 0.55) * radialMask * uIntensity;
    if (alpha < 0.02) discard;

    // Electric cyan-white at 200+ km/h, golden-cyan hyper flash during Ultimate!
    vec3 normalCol = vec3(0.78, 0.96, 1.0);
    vec3 ultCol = mix(vec3(0.35, 0.95, 1.0), vec3(1.0, 0.86, 0.35), streakB);
    vec3 col = mix(normalCol, ultCol, uUltMode);

    gl_FragColor = vec4(col, alpha * 0.78);
  }
`;

export function createSpeedVfxSystem(): SpeedVfxSystem {
  const worldGroup = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // 1. Fullscreen Radial Speed-Lines Overlay Scene (1 lightweight quad)
  const overlayScene = new THREE.Scene();
  const overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const speedLinesMat = new THREE.ShaderMaterial({
    vertexShader: SPEED_LINES_VERT,
    fragmentShader: SPEED_LINES_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uUltMode: { value: 0 },
    },
  });
  geos.push(quadGeo);
  mats.push(speedLinesMat);
  const quadMesh = new THREE.Mesh(quadGeo, speedLinesMat);
  quadMesh.frustumCulled = false;
  overlayScene.add(quadMesh);

  // 2. Ultimate Energy Vortex Rings (3 concentric HDR spinning rings around player)
  const vortexGroup = new THREE.Group();
  vortexGroup.visible = false;
  const vortexMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.55, 2.2, 2.6),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const vortexGoldMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.5, 1.85, 0.45),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(vortexMat, vortexGoldMat);

  const vortexRings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const rGeo = new THREE.TorusGeometry(1.55 + i * 0.42, 0.085, 8, 28);
    geos.push(rGeo);
    const mesh = new THREE.Mesh(rGeo, i % 2 === 0 ? vortexMat : vortexGoldMat);
    vortexGroup.add(mesh);
    vortexRings.push(mesh);
  }
  worldGroup.add(vortexGroup);

  // 3. Back Wind-Stream Slipstream Streaks (4 HDR additive streaks streaming behind beast)
  const windGroup = new THREE.Group();
  windGroup.visible = false;
  const streakGeo = new THREE.CylinderGeometry(0.025, 0.09, 5.2, 5, 1, true);
  streakGeo.rotateX(Math.PI / 2);
  const windMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.45, 2.05, 2.35),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  geos.push(streakGeo);
  mats.push(windMat);

  const windStreaks: THREE.Mesh[] = [];
  const streakOffsets = [
    { x: -1.15, y: 0.72, z: -2.6 },
    { x: 1.15, y: 0.72, z: -2.6 },
    { x: -0.65, y: 1.38, z: -3.1 },
    { x: 0.65, y: 1.38, z: -3.1 },
  ];
  for (let i = 0; i < streakOffsets.length; i++) {
    const mesh = new THREE.Mesh(streakGeo, windMat);
    mesh.position.set(streakOffsets[i].x, streakOffsets[i].y, streakOffsets[i].z);
    windGroup.add(mesh);
    windStreaks.push(mesh);
  }
  worldGroup.add(windGroup);

  // 4. Pooled GPU Burst Sparks (Orb collect, Ring boost, Evolution, Obstacle smash!)
  const MAX_SPARKS = 140;
  const sPos = new Float32Array(MAX_SPARKS * 3);
  const sVel = new Float32Array(MAX_SPARKS * 3);
  const sCol = new Float32Array(MAX_SPARKS * 3);
  const sLife = new Float32Array(MAX_SPARKS);
  const sMaxLife = new Float32Array(MAX_SPARKS);
  let sparkCursor = 0;
  const tmpColor = new THREE.Color();

  const sparkGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(sPos, 3);
  const colAttr = new THREE.BufferAttribute(sCol, 3);
  const lifeAttr = new THREE.BufferAttribute(sLife, 1);
  sparkGeo.setAttribute("position", posAttr);
  sparkGeo.setAttribute("aColor", colAttr);
  sparkGeo.setAttribute("aLife", lifeAttr);
  geos.push(sparkGeo);

  const sparkMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aLife;
      varying vec3 vColor;
      varying float vLife;
      void main() {
        vColor = aColor;
        vLife = aLife;
        vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        gl_PointSize = aLife > 0.001 ? clamp((220.0 * aLife) / dist, 3.0, 26.0) : 0.0;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vLife;
      void main() {
        if (vLife <= 0.01) discard;
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float d = length(uv);
        float soft = 1.0 - smoothstep(0.15, 1.0, d);
        if (soft < 0.02) discard;
        gl_FragColor = vec4(vColor * 1.9, soft * vLife);
      }
    `,
  });
  mats.push(sparkMat);
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  worldGroup.add(sparkPoints);

  const tmpBasis = new THREE.Matrix4();
  const tmpUp = new THREE.Vector3(0, 1, 0);
  let sparkPseudo = 1337;

  return {
    worldGroup,
    overlayScene,
    overlayCamera,
    spawnBurst: (x, y, z, colorHex, count, speed) => {
      tmpColor.setHex(colorHex);
      for (let i = 0; i < count; i++) {
        const idx = sparkCursor % MAX_SPARKS;
        sparkCursor++;
        sparkPseudo = (sparkPseudo * 1664525 + 1013904223) >>> 0;
        const r1 = (sparkPseudo & 0xffff) / 65535;
        sparkPseudo = (sparkPseudo * 1664525 + 1013904223) >>> 0;
        const r2 = (sparkPseudo & 0xffff) / 65535;
        sparkPseudo = (sparkPseudo * 1664525 + 1013904223) >>> 0;
        const r3 = (sparkPseudo & 0xffff) / 65535;

        const theta = r1 * Math.PI * 2;
        const phi = r2 * Math.PI;
        const spd = speed * (0.45 + r3 * 0.85);
        sPos[idx * 3] = x;
        sPos[idx * 3 + 1] = y;
        sPos[idx * 3 + 2] = z;
        sVel[idx * 3] = Math.sin(phi) * Math.cos(theta) * spd;
        sVel[idx * 3 + 1] = Math.abs(Math.cos(phi)) * spd * 0.9 + 2.5;
        sVel[idx * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
        sCol[idx * 3] = tmpColor.r;
        sCol[idx * 3 + 1] = tmpColor.g;
        sCol[idx * 3 + 2] = tmpColor.b;
        sLife[idx] = 1.0;
        sMaxLife[idx] = 0.42 + r3 * 0.34;
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;
    },
    update: (
      dt,
      elapsed,
      playerPos,
      playerForward,
      playerRight,
      speedKmh,
      skillActive,
      ultWindup,
      ultActive
    ) => {
      // 1. Speed-Lines Fullscreen Quad (> 200 km/h)
      const speedFactor = Math.max(
        0,
        Math.min(1, (speedKmh - SPEED_LINES_THRESHOLD_KMH) / 145)
      );
      const targetIntensity = ultActive
        ? 1.0
        : ultWindup
          ? 0.65
          : skillActive
            ? Math.max(0.45, speedFactor)
            : speedFactor;
      speedLinesMat.uniforms.uTime.value = elapsed;
      speedLinesMat.uniforms.uIntensity.value +=
        (targetIntensity - speedLinesMat.uniforms.uIntensity.value) *
        Math.min(1, dt * 10);
      speedLinesMat.uniforms.uUltMode.value +=
        ((ultActive || ultWindup ? 1 : 0) - speedLinesMat.uniforms.uUltMode.value) *
        Math.min(1, dt * 8);

      // Build orientation matrix aligned to player travel vector
      tmpBasis.makeBasis(playerRight, tmpUp, playerForward);

      // 2. Ultimate Vortex Rings
      const showVortex = ultWindup || ultActive;
      vortexGroup.visible = showVortex;
      if (showVortex) {
        vortexGroup.position.set(playerPos.x, playerPos.y + 1.05, playerPos.z);
        vortexGroup.quaternion.setFromRotationMatrix(tmpBasis);
        const op = ultWindup ? 0.92 : 0.72;
        vortexMat.opacity = op;
        vortexGoldMat.opacity = op;
        for (let i = 0; i < vortexRings.length; i++) {
          const ring = vortexRings[i];
          const pulse = ultWindup
            ? 1.35 - ((elapsed * 4.5 + i * 0.33) % 1) * 0.75
            : 0.95 + Math.sin(elapsed * 14 + i * 2) * 0.14;
          ring.scale.setScalar(pulse);
          ring.position.z = ultActive ? -0.4 - i * 1.15 : (i - 1) * 0.35;
          ring.rotation.z = elapsed * (i % 2 === 0 ? 9.5 : -11.5);
        }
      }

      // 3. Back Wind-Stream Slipstream Streaks
      const showWind = speedKmh > 138 || skillActive || ultActive;
      windGroup.visible = showWind;
      if (showWind) {
        windGroup.position.copy(playerPos);
        windGroup.quaternion.setFromRotationMatrix(tmpBasis);
        const windOp = ultActive
          ? 0.88
          : skillActive
            ? 0.68
            : Math.min(0.45, (speedKmh - 138) / 110);
        windMat.opacity = windOp;
        for (let i = 0; i < windStreaks.length; i++) {
          const base = streakOffsets[i];
          const slide = ((elapsed * (ultActive ? 18 : 10) + i * 1.3) % 2.4) - 1.2;
          windStreaks[i].position.set(base.x, base.y, base.z - slide);
          windStreaks[i].scale.set(1, 1, ultActive ? 1.65 : skillActive ? 1.25 : 0.85);
        }
      }

      // 4. Advance GPU Burst Sparks (zero allocations!)
      let anySparkAlive = false;
      for (let i = 0; i < MAX_SPARKS; i++) {
        if (sLife[i] <= 0) continue;
        anySparkAlive = true;
        sLife[i] = Math.max(0, sLife[i] - dt / Math.max(0.1, sMaxLife[i]));
        sVel[i * 3 + 1] -= 18 * dt;
        sPos[i * 3] += sVel[i * 3] * dt;
        sPos[i * 3 + 1] += sVel[i * 3 + 1] * dt;
        sPos[i * 3 + 2] += sVel[i * 3 + 2] * dt;
      }
      if (anySparkAlive) {
        posAttr.needsUpdate = true;
        lifeAttr.needsUpdate = true;
      }
    },
    dispose: () => {
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
    },
  };
}
