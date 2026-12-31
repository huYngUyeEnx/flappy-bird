import * as THREE from "three";
import {
  CAVE_BOSS_X,
  CAVE_BOSS_Z,
  CAVE_ENTRANCE_X,
  CAVE_ENTRANCE_Z,
  CAVE_EXIT_X,
  CAVE_EXIT_Z,
} from "../constants";
import {
  type CaveCrystalAnchor,
  CAVE_Z_MAX,
  CAVE_Z_MIN,
  evaluateCaveProfileAtZ,
  generateCaveNodes,
  getCaveCeilingHeight,
  getCaveFloorHeight,
} from "../engine/caveGen";
import { createSeededRng, getGroundHeight } from "../engine/worldGen";
import type { WorldState } from "../types";
import type { MonsterRig, MonsterVisualMode } from "./assetFactory";
import {
  GLSL_NOISE_HELPERS,
  GLSL_PAINTERLY_UNIFORMS,
  type PainterlyEnvUniforms,
  bindPainterlyUniforms,
  createPainterlyEntityMaterial,
} from "./shaders/painterly";

const ZERO_MAT = new THREE.Matrix4().makeScale(0, 0, 0);

// ============================================================================
// 1. Shared Coal Vein Geometry & Material (Used in Surface & Cave InstancedMeshes)
// ============================================================================

export function createCoalVeinGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const chunks: ReadonlyArray<[number, number, number, number, number, number]> = [
    [0, 0.34, 0, 0.62, 0.48, 0.56],
    [0.42, 0.24, 0.22, 0.38, 0.34, 0.36],
    [-0.36, 0.28, -0.2, 0.4, 0.42, 0.34],
    [0.12, 0.62, -0.08, 0.26, 0.28, 0.24],
  ];
  for (const [x, y, z, sx, sy, sz] of chunks) {
    const g = new THREE.DodecahedronGeometry(1, 0);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    const ni = g.toNonIndexed();
    ni.computeVertexNormals();
    const pos = ni.getAttribute("position");
    const norm = ni.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    g.dispose();
    ni.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

export function createCoalVeinMaterial(
  env: PainterlyEnvUniforms
): THREE.ShaderMaterial {
  return createPainterlyEntityMaterial(env, {
    colorHex: 0x1b1f26, // Glossy dark anthracite coal
    rimColorHex: 0x94a3b8,
    rimStrength: 0.64,
    rimPower: 1.9,
    emissiveHex: 0x0f172a,
    emissiveIntensity: 0.32,
  });
}

// ============================================================================
// 2. Surface Cave Entrance Monument (Placed on Eastern Mountain Flank)
// ============================================================================

export function createSurfaceCaveMouth(
  env: PainterlyEnvUniforms,
  rockMat: THREE.Material,
  woodMat: THREE.Material
): THREE.Group {
  const root = new THREE.Group();
  const baseY = getGroundHeight(CAVE_ENTRANCE_X, CAVE_ENTRANCE_Z);
  root.position.set(CAVE_ENTRANCE_X, baseY - 0.15, CAVE_ENTRANCE_Z);

  // Heavy mossy granite arch mound + flanking cliff boulders
  const archSpecs: ReadonlyArray<[number, number, number, number, number, number]> = [
    [-2.35, 1.25, 0.2, 1.45, 1.85, 1.6],
    [2.35, 1.25, 0.2, 1.45, 1.85, 1.6],
    [-1.75, 2.85, 0.05, 1.35, 1.25, 1.55],
    [1.75, 2.85, 0.05, 1.35, 1.25, 1.55],
    [0, 3.65, -0.15, 2.25, 1.15, 1.75],
    [0, 2.1, -1.55, 3.1, 2.45, 1.45],
  ];
  const boulderGeo = new THREE.DodecahedronGeometry(1, 1);
  for (const [x, y, z, sx, sy, sz] of archSpecs) {
    const b = new THREE.Mesh(boulderGeo, rockMat);
    b.position.set(x, y, z);
    b.scale.set(sx, sy, sz);
    b.castShadow = true;
    b.receiveShadow = true;
    root.add(b);
  }

  // Timber mine portal support posts & crossbeam
  const postGeo = new THREE.CylinderGeometry(0.18, 0.21, 3.05, 7);
  const lPost = new THREE.Mesh(postGeo, woodMat);
  lPost.position.set(-1.32, 1.5, 0.85);
  lPost.rotation.z = -0.06;
  const rPost = new THREE.Mesh(postGeo, woodMat);
  rPost.position.set(1.32, 1.5, 0.85);
  rPost.rotation.z = 0.06;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.32, 0.34), woodMat);
  beam.position.set(0, 2.98, 0.85);
  root.add(lPost, rPost, beam);

  // Pitch-dark mine interior recess + glowing cyan crystal marker outside entrance
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x050911 });
  const voidPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 2.95), voidMat);
  voidPlane.position.set(0, 1.48, 0.42);
  root.add(voidPlane);

  const markerCrystalMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x38e8ff,
    rimColorHex: 0xe0fbff,
    rimStrength: 0.8,
    emissiveHex: 0x22d3ee,
    emissiveIntensity: 1.65,
  });
  const markerA = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.88, 5),
    markerCrystalMat
  );
  markerA.position.set(-1.72, 0.44, 1.25);
  markerA.rotation.z = 0.18;
  const markerB = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.65, 5),
    markerCrystalMat
  );
  markerB.position.set(1.68, 0.32, 1.28);
  markerB.rotation.z = -0.22;
  root.add(markerA, markerB);

  return root;
}

// ============================================================================
// 3. Closed Procedural Cave Cavity Shell + Shared Wet Cavern Granite Shader
// ============================================================================

function createCaveRockMaterial(
  env: PainterlyEnvUniforms
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: false,
    side: THREE.DoubleSide,
    uniforms: bindPainterlyUniforms(env, {}, false),
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        mat4 worldMat = modelMatrix;
        #ifdef USE_INSTANCING
          worldMat = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = worldMat * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(worldMat) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${GLSL_NOISE_HELPERS}
      ${GLSL_PAINTERLY_UNIFORMS}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        if (!gl_FrontFacing) n = -n;

        // Multi-scale subterranean granite & wet slate strata
        float strata = fbm2(vec2(vWorldPos.x * 0.28 + vWorldPos.z * 0.22, vWorldPos.y * 0.62));
        float fine = noise2(vWorldPos.xz * 1.15 + vec2(vWorldPos.y * 0.8));

        vec3 rockDark = vec3(0.11, 0.14, 0.20);
        vec3 rockMid = vec3(0.20, 0.24, 0.31);
        vec3 rockWarm = vec3(0.28, 0.27, 0.28);
        vec3 paint = mix(rockDark, rockMid, smoothstep(0.22, 0.78, strata));
        paint = mix(paint, rockWarm, smoothstep(0.62, 0.9, fine) * 0.35);

        // Damp bioluminescent moss veins creeping along lower tunnel floors
        float mossNoise = fbm2(vWorldPos.xz * 0.38 + vec2(2.4, -1.3));
        float floorMask = smoothstep(0.45, 0.88, n.y);
        float dampMoss = floorMask * smoothstep(0.56, 0.82, mossNoise);
        paint = mix(paint, vec3(0.12, 0.32, 0.30), dampMoss * 0.55);

        // Intentionally deep dark-blue cavern ambience: Torch / Lantern is essential!
        float hemi = mix(0.14, 0.30, n.y * 0.5 + 0.5);
        vec3 col = paint * vec3(0.22, 0.36, 0.58) * hemi;

        // Faint cyan-teal guide bounce from nearby subterranean crystal veins
        float crystalHint = smoothstep(0.64, 0.92, mossNoise) * 0.16;
        col += vec3(0.06, 0.22, 0.28) * crystalHint;

        // Strong warm Torch / Iron Lantern illumination (15m-19m reach in dark cave!)
        if (uTorchInt > 0.01) {
          vec3 toLight = uTorchPos - vWorldPos;
          float dist = length(toLight);
          float range = uTorchInt > 1.3 ? 21.0 : 15.5;
          if (dist < range) {
            vec3 lDir = toLight / max(dist, 0.001);
            float atten = pow(1.0 - dist / range, 1.55);
            float ndl = max(dot(n, lDir), 0.28);
            vec3 warm = vec3(1.0, 0.68, 0.36);
            col += paint * warm * (uTorchInt * 1.45 * atten * ndl);

            // Wet rock specular highlight glinting off handheld firelight
            vec3 h = normalize(lDir + viewDir);
            float spec = pow(max(dot(n, h), 0.0), 22.0) * 0.22 * atten * uTorchInt;
            col += warm * spec;
          }
        }

        // Dense deep-indigo cave atmospheric fog
        float distCam = length(vWorldPos - cameraPosition);
        float fogT = clamp(1.0 - exp(-pow(distCam * 0.032, 1.35)), 0.0, 0.96);
        col = mix(col, vec3(0.03, 0.07, 0.13), fogT);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function createCaveShellGeometry(): THREE.BufferGeometry {
  const zSteps = 74;
  const ringSegs = 22;
  const positions: number[] = [];
  const indices: number[] = [];

  const ringStartIndex = (iz: number) => iz * ringSegs;

  for (let iz = 0; iz <= zSteps; iz++) {
    const t = iz / zSteps;
    const z = CAVE_Z_MAX - t * (CAVE_Z_MAX - CAVE_Z_MIN);
    const sl = evaluateCaveProfileAtZ(z);
    const isEndCap = iz === 0 || iz === zSteps;

    for (let ir = 0; ir < ringSegs; ir++) {
      // theta goes around tunnel cross-section: -PI/2 = floor center, 0 = right wall, +PI/2 = ceiling apex
      const u = ir / ringSegs;
      const theta = u * Math.PI * 2 - Math.PI * 0.5;

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Push visual walls slightly outside collision bounds (+0.32m) so player never clips visual rock
      const wallW = isEndCap ? 0.15 : sl.halfWidth + 0.34;
      const vx = sl.cx + cosT * wallW;

      let vy: number;
      if (isEndCap) {
        vy = sl.floorY + sl.ceilHeight * 0.38;
      } else if (sinT < -0.15) {
        // Walkable cavern floor matching `getCaveFloorHeight(vx, z)` 1-to-1!
        vy = getCaveFloorHeight(vx, z) - 0.04;
      } else {
        // Rugged arched rock walls & vaulted dome ceiling
        const ceilH = sl.ceilHeight + 0.25;
        const archFrac = (sinT + 0.15) / 1.15;
        const baseY = getCaveFloorHeight(vx, z);
        const rough =
          Math.sin(z * 0.52 + theta * 3.0) * 0.28 +
          Math.cos(z * 1.1 - theta * 5.0) * 0.14;
        vy = baseY + archFrac * ceilH + rough * Math.sin(archFrac * Math.PI);
      }

      positions.push(vx, vy, z);
    }
  }

  // Wind triangles inward so front faces point inside the cavern
  for (let iz = 0; iz < zSteps; iz++) {
    const r0 = ringStartIndex(iz);
    const r1 = ringStartIndex(iz + 1);
    for (let ir = 0; ir < ringSegs; ir++) {
      const nextR = (ir + 1) % ringSegs;
      const a = r0 + ir;
      const b = r0 + nextR;
      const c = r1 + nextR;
      const d = r1 + ir;
      indices.push(a, c, b, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// 4. Complete Cave Scene System (Ultra-Low Draw Calls: ~7 DC Total!)
// ============================================================================

export interface CaveSceneSystem {
  caveGroup: THREE.Group;
  guideLights: ReadonlyArray<{ x: number; y: number; z: number }>;
  syncVeins: (world: WorldState) => void;
  updateVisuals: (elapsed: number) => void;
  dispose: () => void;
}

export function createCaveSceneSystem(
  env: PainterlyEnvUniforms,
  world: WorldState,
  ironVeinGeo: THREE.BufferGeometry,
  ironVeinMat: THREE.Material,
  coalVeinGeo: THREE.BufferGeometry,
  coalVeinMat: THREE.Material,
  woodMat: THREE.Material
): CaveSceneSystem {
  const caveGroup = new THREE.Group();
  caveGroup.visible = false;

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

  const caveRockMat = trackMat(createCaveRockMaterial(env));
  const crystalMat = trackMat(
    createPainterlyEntityMaterial(env, {
      colorHex: 0x38e8ff,
      rimColorHex: 0xd8fbff,
      rimStrength: 0.78,
      rimPower: 1.8,
      emissiveHex: 0x16d4c8,
      emissiveIntensity: 1.9, // Triggers soft selective Bloom inside dark cavern!
    })
  );

  // 1. Main Seamless Tunnel + 2-Chamber Cavity Shell (1 DC)
  const shellGeo = trackGeo(createCaveShellGeometry());
  const shellMesh = new THREE.Mesh(shellGeo, caveRockMat);
  shellMesh.frustumCulled = false;
  caveGroup.add(shellMesh);

  // 2. Stalactites & Stalagmites (1 InstancedMesh sharing caveRockMat!)
  const rng = createSeededRng(world.worldSeed ^ 0x5354414c);
  const coneGeo = trackGeo(new THREE.ConeGeometry(0.45, 2.2, 6));
  coneGeo.translate(0, 1.1, 0);

  const stalactiteTransforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let z = 4; z >= -79; z -= 1.85) {
    const sl = evaluateCaveProfileAtZ(z);
    const countHere = sl.halfWidth > 9 ? 3 : 2;
    for (let k = 0; k < countHere; k++) {
      const rx = sl.cx + (rng() - 0.5) * sl.halfWidth * 1.65;
      const ceilY = getCaveCeilingHeight(rx, z);
      const len = 0.75 + rng() * (sl.halfWidth > 10 ? 2.4 : 1.15);
      const rad = 0.35 + rng() * 0.55;
      dummy.position.set(rx, ceilY + 0.15, z);
      dummy.rotation.set(Math.PI + (rng() - 0.5) * 0.14, rng() * Math.PI * 2, 0);
      dummy.scale.set(rad, len, rad);
      dummy.updateMatrix();
      stalactiteTransforms.push(dummy.matrix.clone());
    }
    // Wall-side stalagmites rising smoothly near cavern borders
    const side = rng() > 0.5 ? 1 : -1;
    const sx = sl.cx + side * (sl.halfWidth - 0.55);
    const sy = getCaveFloorHeight(sx, z);
    dummy.position.set(sx, sy - 0.15, z);
    dummy.rotation.set((rng() - 0.5) * 0.16, rng() * Math.PI * 2, 0);
    dummy.scale.set(0.45 + rng() * 0.5, 0.55 + rng() * 1.15, 0.45 + rng() * 0.5);
    dummy.updateMatrix();
    stalactiteTransforms.push(dummy.matrix.clone());
  }

  const stalactiteMesh = new THREE.InstancedMesh(
    coneGeo,
    caveRockMat,
    stalactiteTransforms.length
  );
  for (let i = 0; i < stalactiteTransforms.length; i++) {
    stalactiteMesh.setMatrixAt(i, stalactiteTransforms[i]);
  }
  stalactiteMesh.instanceMatrix.needsUpdate = true;
  stalactiteMesh.frustumCulled = false;
  caveGroup.add(stalactiteMesh);

  // 3. Structural Cavern Rock Pillars matching `world.cavePillars` 1-to-1 (1 InstancedMesh!)
  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.86, 1.08, 1.0, 8));
  pillarGeo.translate(0, 0.5, 0);
  const pillarMesh = new THREE.InstancedMesh(
    pillarGeo,
    caveRockMat,
    Math.max(1, world.cavePillars.length)
  );
  for (let i = 0; i < world.cavePillars.length; i++) {
    const pil = world.cavePillars[i];
    dummy.position.set(pil.x, pil.y, pil.z);
    dummy.rotation.set(0, i * 1.1, 0);
    dummy.scale.set(pil.radius, pil.height, pil.radius);
    dummy.updateMatrix();
    pillarMesh.setMatrixAt(i, dummy.matrix);
  }
  pillarMesh.instanceMatrix.needsUpdate = true;
  pillarMesh.frustumCulled = false;
  caveGroup.add(pillarMesh);

  // 4. Glowing Guide Crystals & Moss Lantern Clusters (1 InstancedMesh, HDR Bloom!)
  const generated = generateCaveNodes(world.worldSeed);
  const anchors: CaveCrystalAnchor[] = generated.crystalAnchors;
  const crystalClusterGeo = trackGeo(createCaveCrystalClusterGeometry());
  const crystalMesh = new THREE.InstancedMesh(
    crystalClusterGeo,
    crystalMat,
    Math.max(1, anchors.length)
  );
  const guideLights: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    dummy.position.set(a.x, a.y, a.z);
    dummy.rotation.set(0, a.yaw, 0);
    dummy.scale.setScalar(a.scale);
    dummy.updateMatrix();
    crystalMesh.setMatrixAt(i, dummy.matrix);
    if (a.isLightGuide) {
      guideLights.push({ x: a.x, y: a.y + 1.15, z: a.z });
    }
  }
  crystalMesh.instanceMatrix.needsUpdate = true;
  crystalMesh.frustumCulled = false;
  caveGroup.add(crystalMesh);

  // 5. Boss Arena Ancient Stone Dais Floor Platform (Chamber 2)
  const bossFloorY = getCaveFloorHeight(CAVE_BOSS_X, CAVE_BOSS_Z);
  const dais = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(4.6, 5.2, 0.32, 10)),
    caveRockMat
  );
  dais.position.set(CAVE_BOSS_X, bossFloorY + 0.08, CAVE_BOSS_Z);
  caveGroup.add(dais);

  // 6. Cave Exit Portal Arch at (CAVE_EXIT_X, CAVE_EXIT_Z)
  const exitY = getCaveFloorHeight(CAVE_EXIT_X, CAVE_EXIT_Z);
  const exitGroup = new THREE.Group();
  exitGroup.position.set(CAVE_EXIT_X, exitY, CAVE_EXIT_Z);
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 3.3, 7));
  const lPost = new THREE.Mesh(postGeo, woodMat);
  lPost.position.set(-1.5, 1.65, 0);
  const rPost = new THREE.Mesh(postGeo, woodMat);
  rPost.position.set(1.5, 1.65, 0);
  const lintel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.6, 0.34, 0.36)),
    woodMat
  );
  lintel.position.set(0, 3.25, 0);
  const portalGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.75, 1.25, 1.55),
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const portalCurtain = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.9, 3.15)),
    portalGlowMat
  );
  portalCurtain.position.set(0, 1.6, 0.12);
  exitGroup.add(lPost, rPost, lintel, portalCurtain);
  caveGroup.add(exitGroup);

  // 7. Cave Iron Ore & Coal Vein InstancedMeshes (1 DC each, synced cleanly!)
  const ironMesh = new THREE.InstancedMesh(
    ironVeinGeo,
    ironVeinMat,
    Math.max(1, world.caveIronVeins.length)
  );
  ironMesh.frustumCulled = false;
  caveGroup.add(ironMesh);

  const coalMesh = new THREE.InstancedMesh(
    coalVeinGeo,
    coalVeinMat,
    Math.max(1, world.caveCoalVeins.length)
  );
  coalMesh.frustumCulled = false;
  caveGroup.add(coalMesh);

  const ironCache: boolean[] = new Array<boolean>(world.caveIronVeins.length).fill(false);
  const coalCache: boolean[] = new Array<boolean>(world.caveCoalVeins.length).fill(false);
  const scratchMat = new THREE.Matrix4();
  const scratchPos = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchEuler = new THREE.Euler();
  const scratchScale = new THREE.Vector3();

  const syncVeins = (w: WorldState, force = false) => {
    let dirtyIron = false;
    for (let i = 0; i < w.caveIronVeins.length; i++) {
      const v = w.caveIronVeins[i];
      const vis = !v.depleted;
      if (force || ironCache[i] !== vis) {
        ironCache[i] = vis;
        if (vis) {
          scratchPos.set(v.x, v.y, v.z);
          scratchEuler.set(0, v.yaw, 0);
          scratchQuat.setFromEuler(scratchEuler);
          scratchScale.setScalar(v.scale);
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          ironMesh.setMatrixAt(i, scratchMat);
        } else {
          ironMesh.setMatrixAt(i, ZERO_MAT);
        }
        dirtyIron = true;
      }
    }
    if (dirtyIron) ironMesh.instanceMatrix.needsUpdate = true;

    let dirtyCoal = false;
    for (let i = 0; i < w.caveCoalVeins.length; i++) {
      const cv = w.caveCoalVeins[i];
      const vis = !cv.depleted;
      if (force || coalCache[i] !== vis) {
        coalCache[i] = vis;
        if (vis) {
          scratchPos.set(cv.x, cv.y, cv.z);
          scratchEuler.set(0, cv.yaw, 0);
          scratchQuat.setFromEuler(scratchEuler);
          scratchScale.setScalar(cv.scale);
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          coalMesh.setMatrixAt(i, scratchMat);
        } else {
          coalMesh.setMatrixAt(i, ZERO_MAT);
        }
        dirtyCoal = true;
      }
    }
    if (dirtyCoal) coalMesh.instanceMatrix.needsUpdate = true;
  };

  syncVeins(world, true);

  return {
    caveGroup,
    guideLights,
    syncVeins: (w: WorldState) => syncVeins(w, false),
    updateVisuals: (elapsed: number) => {
      // Gentle living pulse on exit portal mist & subterranean guide crystals
      portalGlowMat.opacity = 0.36 + 0.08 * Math.sin(elapsed * 2.1);
      crystalMat.uniforms.uEmissiveIntensity.value =
        1.75 + 0.25 * Math.sin(elapsed * 1.6);
    },
    dispose: () => {
      stalactiteMesh.dispose();
      pillarMesh.dispose();
      crystalMesh.dispose();
      ironMesh.dispose();
      coalMesh.dispose();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

function createCaveCrystalClusterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const spikes: ReadonlyArray<[number, number, number, number, number, number]> = [
    [0, 0, 0.14, 0.92, 0.08, -0.06],
    [0.18, 0.1, 0.11, 0.62, -0.35, 0.2],
    [-0.16, 0.14, 0.1, 0.56, 0.28, 0.26],
    [0.05, -0.18, 0.09, 0.48, -0.22, -0.32],
  ];
  for (const [ox, oz, rad, h, rx, rz] of spikes) {
    const c = new THREE.CylinderGeometry(0.015, rad, h, 5);
    c.translate(0, h * 0.45, 0);
    c.rotateX(rx);
    c.rotateZ(rz);
    c.translate(ox, 0, oz);
    const ni = c.toNonIndexed();
    ni.computeVertexNormals();
    const pos = ni.getAttribute("position");
    const norm = ni.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    c.dispose();
    ni.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

// ============================================================================
// 5. Towering Armored Stone Golem — Khổng Lồ Đá (Cave Brute Mini-Boss Rig)
// ============================================================================

export function createCaveBruteRig(env: PainterlyEnvUniforms): MonsterRig {
  const root = new THREE.Group();

  const stoneMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x3b4454, // Heavy iron-slate granite carapace
    rimColorHex: 0x6ee7f9,
    rimStrength: 0.58,
    rimPower: 2.0,
  });
  const armorPlateMat = createPainterlyEntityMaterial(env, {
    colorHex: 0x525d70,
    rimColorHex: 0xbfe8ff,
    rimStrength: 0.65,
    rimPower: 1.9,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x5eead4,
    emissive: new THREE.Color(0x22d3ee),
    emissiveIntensity: 2.6,
    roughness: 0.2,
  });

  const setVisualMode = (mode: MonsterVisualMode) => {
    const uEm = stoneMat.uniforms.uEmissive.value as THREE.Color;
    const uPlateEm = armorPlateMat.uniforms.uEmissive.value as THREE.Color;
    if (mode === "HIT") {
      uEm.setHex(0xffffff);
      stoneMat.uniforms.uEmissiveIntensity.value = 0.85;
      uPlateEm.setHex(0xffffff);
      armorPlateMat.uniforms.uEmissiveIntensity.value = 0.7;
    } else if (mode === "WINDUP") {
      // Colossal blazing orange-amber telegraph during slow 0.85s slam windup!
      uEm.setHex(0xff5214);
      stoneMat.uniforms.uEmissiveIntensity.value = 1.05;
      uPlateEm.setHex(0xff841f);
      armorPlateMat.uniforms.uEmissiveIntensity.value = 1.1;
      coreMat.emissive.setHex(0xff4210);
      coreMat.emissiveIntensity = 4.6;
    } else if (mode === "ARMOR_BROKEN" || mode === "STAGGERED") {
      // Cracked molten-gold exposed stone armor!
      uEm.setHex(0xfbbf24);
      stoneMat.uniforms.uEmissiveIntensity.value = 0.62;
      uPlateEm.setHex(0xfde047);
      armorPlateMat.uniforms.uEmissiveIntensity.value = 0.42;
      coreMat.emissive.setHex(0xfde047);
      coreMat.emissiveIntensity = 3.8;
    } else {
      uEm.setHex(0x000000);
      stoneMat.uniforms.uEmissiveIntensity.value = 0;
      uPlateEm.setHex(0x000000);
      armorPlateMat.uniforms.uEmissiveIntensity.value = 0;
      coreMat.emissive.setHex(0x22d3ee);
      coreMat.emissiveIntensity = 2.6;
    }
  };

  // Massive pillar legs
  const buildLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, 1.18, 0);
    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 1.18, 7),
      stoneMat
    );
    thigh.position.y = -0.59;
    leg.add(thigh);
    root.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(0.42);
  const rightLeg = buildLeg(-0.42);

  // Broad boulder torso + Ancient Core chest heart + jagged shoulder plates
  const torso = new THREE.Group();
  torso.position.set(0, 1.18, 0);

  const chest = new THREE.Mesh(new THREE.DodecahedronGeometry(0.84, 0), stoneMat);
  chest.scale.set(1.25, 1.12, 0.88);
  chest.position.set(0, 0.72, 0.04);
  torso.add(chest);

  const coreHeart = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), coreMat);
  coreHeart.position.set(0, 0.76, 0.68);
  torso.add(coreHeart);

  const lShoulder = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.48, 0),
    armorPlateMat
  );
  lShoulder.position.set(0.92, 1.12, 0.02);
  const rShoulder = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.48, 0),
    armorPlateMat
  );
  rShoulder.position.set(-0.92, 1.12, 0.02);
  torso.add(lShoulder, rShoulder);

  // Horned stone head + glowing cyan-gold eyes
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), stoneMat);
  head.position.set(0, 1.62, 0.2);
  torso.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.055, 6, 6);
  const lEye = new THREE.Mesh(eyeGeo, coreMat);
  lEye.position.set(0.13, 1.66, 0.5);
  const rEye = new THREE.Mesh(eyeGeo, coreMat);
  rEye.position.set(-0.13, 1.66, 0.5);
  torso.add(lEye, rEye);

  // Colossal stone club arms
  const buildArm = (xOff: number) => {
    const arm = new THREE.Group();
    arm.position.set(xOff, 1.05, 0.08);
    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.18, 0.85, 7),
      stoneMat
    );
    upper.position.y = -0.42;
    const fist = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.34, 0),
      armorPlateMat
    );
    fist.scale.set(1.0, 1.25, 1.0);
    fist.position.y = -1.04;
    arm.add(upper, fist);
    torso.add(arm);
    return arm;
  };
  const leftArm = buildArm(0.98);
  const rightArm = buildArm(-0.98);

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

