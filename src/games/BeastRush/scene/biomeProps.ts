import * as THREE from "three";
import {
  BIOME_CHASM_END,
  BIOME_FOREST_END,
  BIOME_SAKURA_END,
  GRAPHICS_PRESETS,
  ROAD_HALF_WIDTH,
  SLIDING_WINDOW_AHEAD,
  SLIDING_WINDOW_BACK,
} from "../constants";
import { nextPrng, sampleTrackAt } from "../engine/splineTrack";
import type { GraphicsQuality, SplineSample, TrackData } from "../types";

// ============================================================================
// Painterly Biome Corridor Props:
//  - Rolling verdant hills & rocky chasm cliffs flanking Zones 1–3
//  - Green Forest Trees & Pink Sakura Blossom Trees built ONLY with curved trunks
//    + 2-layer alpha-cutout rosette foliage clusters (`InstancedMesh`, ZERO cones / ZERO solid cores!)
//  - Sliding-Window Culling `[-45m, +220m]` (zero per-frame allocations!)
//  - GPU Drifting Sakura Petals (`Points` with soft circular petal GLSL shader!)
// ============================================================================

export interface BiomePropsSystem {
  root: THREE.Group;
  update: (
    playerPos: THREE.Vector3,
    playerS: number,
    elapsed: number
  ) => void;
  dispose: () => void;
}

interface TreePlacement {
  s: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  isSakura: boolean;
  tint: THREE.Color;
}

/**
 * Painterly 512x512 alpha-cutout Rosette Leaf Cluster texture (~72% coverage,
 * soft irregular brushstroke silhouette, shaded cool interior -> luminous sunlit tips).
 */
function createRosetteClusterTexture(isSakura: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);
    const rng = { value: isSakura ? 91273 : 48129 };

    // 1. Deeper dense interior leaf strokes (eliminates hollow core without solid sphere!)
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + nextPrng(rng) * 0.4;
      const rad = 28 + nextPrng(rng) * 115;
      const cx = 256 + Math.cos(ang) * rad;
      const cy = 256 + Math.sin(ang) * rad;
      const rx = 44 + nextPrng(rng) * 34;
      const ry = 28 + nextPrng(rng) * 24;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang + (nextPrng(rng) - 0.5) * 0.7);
      ctx.fillStyle = isSakura
        ? i % 2 === 0
          ? "#db6a97"
          : "#ec8ab1"
        : i % 2 === 0
          ? "#256d45"
          : "#2f8552";
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Bright sunlit outer painterly leaf puffs
    for (let i = 0; i < 56; i++) {
      const ang = (i / 56) * Math.PI * 2 + nextPrng(rng) * 0.35;
      const rad = 52 + nextPrng(rng) * 145;
      const cx = 256 + Math.cos(ang) * rad;
      const cy = 256 + Math.sin(ang) * rad;
      const rx = 34 + nextPrng(rng) * 26;
      const ry = 22 + nextPrng(rng) * 18;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang + (nextPrng(rng) - 0.5) * 0.9);
      ctx.fillStyle = isSakura
        ? i % 3 === 0
          ? "#ffd7e8"
          : i % 3 === 1
            ? "#fbc2da"
            : "#f7a4c6"
        : i % 3 === 0
          ? "#6fd078"
          : i % 3 === 1
            ? "#4cb866"
            : "#3fa35b";
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Merges a natural multi-card rosette canopy (inner dense cards + outer radial cards)
 * into ONE indexed BufferGeometry with radial canopy normals so 1 InstancedMesh draws
 * hundreds of lush painterly trees with ZERO solid core spheres or cones!
 */
function createMergedCanopyCardsGeometry(
  seed: number,
  archLeanX: number
): THREE.BufferGeometry {
  const rng = { value: seed };
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  // 2-layer canopy layout: 8 inner darker structural cards + 14 outer lush radial cards
  const crownCenterY = 5.4;
  const totalCards = 22;

  for (let c = 0; c < totalCards; c++) {
    const isInner = c < 8;
    const phi = Math.acos(1 - 2 * ((c + 0.5) / totalCards));
    const theta = Math.PI * (1 + Math.sqrt(5)) * c + nextPrng(rng) * 0.5;
    const rFactor = isInner ? 0.42 + nextPrng(rng) * 0.25 : 0.78 + nextPrng(rng) * 0.3;

    const rx = 2.95 * rFactor;
    const ry = 2.15 * rFactor;
    const rz = 2.95 * rFactor;

    const cx = archLeanX + Math.sin(phi) * Math.cos(theta) * rx;
    const cy = crownCenterY + Math.cos(phi) * ry;
    const cz = Math.sin(phi) * Math.sin(theta) * rz;

    const cardSize = isInner ? 2.75 : 2.25 + nextPrng(rng) * 0.65;
    const half = cardSize * 0.5;

    e.set(
      (nextPrng(rng) - 0.5) * 1.4,
      nextPrng(rng) * Math.PI * 2,
      (nextPrng(rng) - 0.5) * 1.1
    );
    q.setFromEuler(e);

    // Radial outward canopy normal so top-right catches bright sunlight & underside glows softly
    n.set(cx - archLeanX, (cy - crownCenterY) * 1.35 + 0.85, cz).normalize();

    const baseIdx = positions.length / 3;
    const corners: ReadonlyArray<[number, number, number, number]> = [
      [-half, -half, 0, 0],
      [half, -half, 1, 0],
      [-half, half, 0, 1],
      [half, half, 1, 1],
    ];
    for (let k = 0; k < 4; k++) {
      v.set(corners[k][0], corners[k][1], 0).applyQuaternion(q);
      positions.push(cx + v.x, cy + v.y, cz + v.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(corners[k][2], corners[k][3]);
    }
    indices.push(
      baseIdx,
      baseIdx + 1,
      baseIdx + 2,
      baseIdx + 1,
      baseIdx + 3,
      baseIdx + 2
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Curved painterly tapered trunk (for Sakura tunnel trees, arches gracefully inward over road!)
 */
function createCurvedTrunkGeometry(archLeanX: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(archLeanX * 0.28, 1.9, 0.12),
    new THREE.Vector3(archLeanX * 0.68, 3.8, -0.08),
    new THREE.Vector3(archLeanX, 5.2, 0),
  ]);
  const geo = new THREE.TubeGeometry(curve, 8, 0.34, 7, false);
  const pos = geo.getAttribute("position");
  // Gently flare roots at bottom and taper toward crown
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y / 5.2));
    const taper = 1.28 - t * 0.62;
    const cx = archLeanX * t * t;
    pos.setX(i, cx + (pos.getX(i) - cx) * taper);
    pos.setZ(i, pos.getZ(i) * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

function createFoliageShaderMaterial(
  map: THREE.CanvasTexture,
  sunDir: THREE.Vector3,
  fogColor: THREE.Color,
  fogDensity: number,
  isSakura: boolean
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
      uShadeTint: {
        value: new THREE.Color(isSakura ? 0xb47ea6 : 0x4c7c7a),
      },
      uSunTint: {
        value: new THREE.Color(isSakura ? 1.14 : 1.1, isSakura ? 1.04 : 1.1, isSakura ? 1.08 : 0.96),
      },
      uFogColor: { value: fogColor.clone() },
      uFogDensity: { value: fogDensity },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vTint;

      void main() {
        vUv = uv;
        vec3 p = position;
        #ifdef USE_INSTANCING
          vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sway = sin(uTime * 2.1 + instOrigin.x * 0.25 + instOrigin.z * 0.2) * 0.16 * smoothstep(2.0, 6.5, p.y);
          p.x += sway;
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
        #endif
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #else
          vTint = vec3(1.0);
        #endif
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      uniform vec3 uShadeTint;
      uniform vec3 uSunTint;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vTint;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.42) discard;

        vec3 N = normalize(vNormalW);
        float light = smoothstep(-0.25, 0.78, dot(N, normalize(uSunDir)));
        vec3 col = tex.rgb * vTint * mix(uShadeTint, uSunTint, light);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Builds continuous rolling emerald hillsides & rugged chasm canyon embankments
 * flanking the road from 0m to 1,765m (smoothly plunging down to sea level at Ocean Bridge!).
 */
function buildCorridorTerrainGeometry(track: TrackData): THREE.BufferGeometry {
  const step = 12;
  const maxS = BIOME_SAKURA_END + 30;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const sSample: SplineSample = {
    s: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0,
    ux: 0, uy: 1, uz: 0, curvature: 0, biome: "FOREST_HILLS",
  };
  const col = new THREE.Color();

  // Cross-section offsets on each side (tucked cleanly beneath curb edge -> rolling hills -> outer coast drop)
  const profileU = [ROAD_HALF_WIDTH + 0.15, 16, 36, 68];

  for (const side of [-1, 1]) {
    const startVert = positions.length / 3;
    let ringCount = 0;

    for (let s = -20; s <= maxS; s += step) {
      sampleTrackAt(track, Math.max(0, Math.min(track.length, s)), sSample);
      const coastalDrop =
        s > BIOME_SAKURA_END - 55
          ? Math.max(0, Math.min(1, (s - (BIOME_SAKURA_END - 55)) / 85))
          : 0;
      const inChasm = s >= BIOME_FOREST_END + 10 && s <= BIOME_CHASM_END - 10;
      const inSakura = s >= BIOME_CHASM_END;

      for (let p = 0; p < profileU.length; p++) {
        const distU = profileU[p];
        const wx = sSample.x + sSample.rx * side * distU;
        const wz = sSample.z + sSample.rz * side * distU;

        const hillWave =
          Math.sin(s * 0.022 + side * 1.4 + p * 0.9) * 4.5 +
          Math.cos(s * 0.041 - p * 1.2) * 2.4;

        let wy = sSample.y - 0.18;
        if (p === 0) {
          // Drop slightly in chasm gap sections to accentuate cliff drop-off!
          wy = inChasm ? sSample.y - 8.5 : sSample.y - 0.18;
        } else if (p === 1) {
          wy = inChasm
            ? sSample.y - 3.5 + hillWave * 0.55
            : sSample.y + 1.8 + hillWave * 0.55;
        } else if (p === 2) {
          wy = sSample.y + (inChasm ? 11.5 : 8.5) + hillWave * 1.2;
        } else {
          wy = -4.5;
        }
        // Taper terrain smoothly beneath ocean waves as road enters Ocean Bridge!
        wy = wy * (1 - coastalDrop) + -5.5 * coastalDrop;

        positions.push(wx, wy, wz);

        // Rich painterly vertex tint per biome (meadow green / canyon slate / soft blossom moss)
        if (inChasm) {
          col.setHex(p <= 1 ? 0x64748b : 0x526575);
        } else if (inSakura) {
          col.setHex(p === 0 ? 0x6ab578 : p === 1 ? 0x57a66a : 0x458e62);
        } else {
          col.setHex(p === 0 ? 0x5eb868 : p === 1 ? 0x47a45c : 0x368652);
        }
        colors.push(col.r, col.g, col.b);
      }
      ringCount++;
    }

    const stride = profileU.length;
    for (let r = 0; r < ringCount - 1; r++) {
      for (let p = 0; p < stride - 1; p++) {
        const a = startVert + r * stride + p;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        // Right-hand rule: +R x +T = +Y (UP) for side === 1; -R x +T = -Y so flip for side === -1!
        if (side === 1) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createBiomePropsSystem(
  track: TrackData,
  quality: GraphicsQuality,
  sunDir: THREE.Vector3,
  fogColor: THREE.Color,
  fogDensity: number
): BiomePropsSystem {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const preset = GRAPHICS_PRESETS[quality];

  // 1. Sculpted Corridor Hills & Canyon Cliffs
  const terrainGeo = buildCorridorTerrainGeometry(track);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  geos.push(terrainGeo);
  mats.push(terrainMat);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // 2. Painterly Green & Sakura Blossom Trees (Trunk + 2-Layer Rosette Alpha Cards, 0 Cones/Spheres!)
  const greenLeafTex = createRosetteClusterTexture(false);
  const sakuraLeafTex = createRosetteClusterTexture(true);
  textures.push(greenLeafTex, sakuraLeafTex);

  const greenTrunkGeo = createCurvedTrunkGeometry(0.45);
  const greenCanopyGeo = createMergedCanopyCardsGeometry(101, 0.45);
  const sakuraTrunkGeo = createCurvedTrunkGeometry(1.75); // Arches gracefully over road forming Sakura Tunnel!
  const sakuraCanopyGeo = createMergedCanopyCardsGeometry(202, 1.75);
  geos.push(greenTrunkGeo, greenCanopyGeo, sakuraTrunkGeo, sakuraCanopyGeo);

  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x5c4230,
    roughness: 0.92,
  });
  const sakuraBarkMat = new THREE.MeshStandardMaterial({
    color: 0x4a3335,
    roughness: 0.88,
  });
  const greenLeafMat = createFoliageShaderMaterial(
    greenLeafTex,
    sunDir,
    fogColor,
    fogDensity,
    false
  );
  const sakuraLeafMat = createFoliageShaderMaterial(
    sakuraLeafTex,
    sunDir,
    fogColor,
    fogDensity,
    true
  );
  mats.push(barkMat, sakuraBarkMat, greenLeafMat, sakuraLeafMat);

  // Pre-compute deterministic tree positions along Zones 1–3
  const rng = { value: 77421 };
  const trees: TreePlacement[] = [];
  const tmpSample: SplineSample = {
    s: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0,
    ux: 0, uy: 1, uz: 0, curvature: 0, biome: "FOREST_HILLS",
  };

  const spacingForest = Math.round(13 / preset.treeDensityScale);
  const spacingSakura = Math.round(10.5 / preset.treeDensityScale);

  // Forest Hills (0 - 650m)
  for (let s = 14; s < BIOME_FOREST_END; s += spacingForest) {
    sampleTrackAt(track, s, tmpSample);
    for (const side of [-1, 1]) {
      const dist = ROAD_HALF_WIDTH + 3.2 + nextPrng(rng) * 16;
      const wx = tmpSample.x + tmpSample.rx * side * dist;
      const wz = tmpSample.z + tmpSample.rz * side * dist;
      const elev = tmpSample.y + (dist > 14 ? 2.2 : 0.0);
      trees.push({
        s,
        x: wx,
        y: elev - 0.35,
        z: wz,
        scale: 0.85 + nextPrng(rng) * 0.58,
        yaw: nextPrng(rng) * Math.PI * 2,
        isSakura: false,
        tint: new THREE.Color().setHSL(
          0.34 + (nextPrng(rng) - 0.5) * 0.05,
          0.46,
          0.54 + (nextPrng(rng) - 0.5) * 0.1
        ),
      });
    }
  }

  // Sakura Blossom Tunnel (935 - 1745m): arching pink blossom canopy flanking BOTH sides!
  for (let s = BIOME_CHASM_END - 15; s < BIOME_SAKURA_END - 10; s += spacingSakura) {
    sampleTrackAt(track, s, tmpSample);
    const roadYaw = Math.atan2(tmpSample.tx, tmpSample.tz);
    for (const side of [-1, 1]) {
      // Inner row arching overhead into a picturesque petal tunnel + outer hillside grove
      const distInner = ROAD_HALF_WIDTH + 2.3 + nextPrng(rng) * 2.2;
      const leanYaw = side === 1 ? roadYaw + Math.PI : roadYaw;
      trees.push({
        s,
        x: tmpSample.x + tmpSample.rx * side * distInner,
        y: tmpSample.y - 0.45,
        z: tmpSample.z + tmpSample.rz * side * distInner,
        scale: 1.05 + nextPrng(rng) * 0.32,
        yaw: leanYaw + (nextPrng(rng) - 0.5) * 0.35,
        isSakura: true,
        tint: new THREE.Color().setHSL(
          0.95 + (nextPrng(rng) - 0.5) * 0.03,
          0.55,
          0.74 + (nextPrng(rng) - 0.5) * 0.08
        ),
      });

      if (nextPrng(rng) < 0.65) {
        const distOuter = ROAD_HALF_WIDTH + 11 + nextPrng(rng) * 14;
        trees.push({
          s,
          x: tmpSample.x + tmpSample.rx * side * distOuter,
          y: tmpSample.y + 1.4,
          z: tmpSample.z + tmpSample.rz * side * distOuter,
          scale: 0.9 + nextPrng(rng) * 0.45,
          yaw: nextPrng(rng) * Math.PI * 2,
          isSakura: true,
          tint: new THREE.Color().setHSL(0.96, 0.48, 0.72),
        });
      }
    }
  }

  // Sliding-window InstancedMesh capacity (at most ~90 trees visible inside [-45m, +220m]!)
  const maxVisibleGreen = 96;
  const maxVisibleSakura = 128;

  const greenTrunkInst = new THREE.InstancedMesh(greenTrunkGeo, barkMat, maxVisibleGreen);
  const greenLeafInst = new THREE.InstancedMesh(greenCanopyGeo, greenLeafMat, maxVisibleGreen);
  const sakuraTrunkInst = new THREE.InstancedMesh(sakuraTrunkGeo, sakuraBarkMat, maxVisibleSakura);
  const sakuraLeafInst = new THREE.InstancedMesh(sakuraCanopyGeo, sakuraLeafMat, maxVisibleSakura);

  greenTrunkInst.frustumCulled = false;
  greenLeafInst.frustumCulled = false;
  sakuraTrunkInst.frustumCulled = false;
  sakuraLeafInst.frustumCulled = false;
  root.add(greenTrunkInst, greenLeafInst, sakuraTrunkInst, sakuraLeafInst);

  // 3. GPU Swirling Sakura Petals (`Points` with soft rounded petal GLSL shader!)
  const petalCount = preset.petalCount;
  const petalPos = new Float32Array(petalCount * 3);
  const petalPhase = new Float32Array(petalCount);
  const petalRng = { value: 31905 };
  for (let i = 0; i < petalCount; i++) {
    petalPos[i * 3] = (nextPrng(petalRng) - 0.5) * 44;
    petalPos[i * 3 + 1] = nextPrng(petalRng) * 16;
    petalPos[i * 3 + 2] = (nextPrng(petalRng) - 0.5) * 76;
    petalPhase[i] = nextPrng(petalRng) * Math.PI * 2;
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute("position", new THREE.BufferAttribute(petalPos, 3));
  petalGeo.setAttribute("aPhase", new THREE.BufferAttribute(petalPhase, 1));
  geos.push(petalGeo);

  const petalMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      uniform vec3 uCenter;
      varying float vPhase;
      varying float vAlpha;

      void main() {
        vPhase = aPhase;
        vec3 rel = position;
        rel.y = mod(rel.y - uTime * 2.4 + aPhase * 3.0, 16.0) - 2.0;
        rel.x += sin(uTime * 1.9 + aPhase * 5.0) * 1.8;
        rel.z = mod(rel.z + uTime * 12.0 + aPhase * 9.0, 76.0) - 38.0;
        vec3 wp = uCenter + rel;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        float dist = max(1.0, -mv.z);
        vAlpha = smoothstep(2.0, 6.5, dist) * smoothstep(64.0, 26.0, dist);
        gl_PointSize = clamp(240.0 / dist, 4.0, 18.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vPhase;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        // Rotated soft oval blossom petal silhouette (NEVER a square!)
        float c = cos(vPhase * 2.0);
        float s = sin(vPhase * 2.0);
        vec2 p = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
        p.x *= 1.55;
        float d = length(p);
        float mask = 1.0 - smoothstep(0.55, 0.95, d);
        if (mask < 0.05) discard;
        vec3 petalCol = mix(vec3(1.0, 0.72, 0.84), vec3(1.0, 0.94, 0.97), 0.5 + 0.5 * uv.y);
        gl_FragColor = vec4(petalCol, mask * vAlpha * uOpacity);
      }
    `,
  });
  mats.push(petalMat);
  const petalsPoints = new THREE.Points(petalGeo, petalMat);
  petalsPoints.frustumCulled = false;
  root.add(petalsPoints);

  // Zero-alloc scratch transforms for sliding window updates
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();
  let lastCullBucket = -9999;

  return {
    root,
    update: (playerPos: THREE.Vector3, playerS: number, elapsed: number) => {
      greenLeafMat.uniforms.uTime.value = elapsed;
      sakuraLeafMat.uniforms.uTime.value = elapsed;

      // Update sliding window tree instances only when player advances >= 6m (zero GC, ultra-fast!)
      const bucket = Math.floor(playerS / 6);
      if (bucket !== lastCullBucket) {
        lastCullBucket = bucket;
        const minS = playerS - SLIDING_WINDOW_BACK;
        const maxS = playerS + SLIDING_WINDOW_AHEAD;
        let gCount = 0;
        let sCount = 0;

        for (let i = 0; i < trees.length; i++) {
          const t = trees[i];
          if (t.s < minS || t.s > maxS) continue;
          tmpPos.set(t.x, t.y, t.z);
          tmpEuler.set(0, t.yaw, 0, "YXZ");
          tmpQuat.setFromEuler(tmpEuler);
          tmpScale.setScalar(t.scale);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);

          if (t.isSakura) {
            if (sCount < maxVisibleSakura) {
              sakuraTrunkInst.setMatrixAt(sCount, tmpMat);
              sakuraLeafInst.setMatrixAt(sCount, tmpMat);
              sakuraLeafInst.setColorAt(sCount, t.tint);
              sCount++;
            }
          } else if (gCount < maxVisibleGreen) {
            greenTrunkInst.setMatrixAt(gCount, tmpMat);
            greenLeafInst.setMatrixAt(gCount, tmpMat);
            greenLeafInst.setColorAt(gCount, t.tint);
            gCount++;
          }
        }
        greenTrunkInst.count = gCount;
        greenLeafInst.count = gCount;
        greenTrunkInst.instanceMatrix.needsUpdate = true;
        greenLeafInst.instanceMatrix.needsUpdate = true;
        if (greenLeafInst.instanceColor) {
          greenLeafInst.instanceColor.needsUpdate = true;
        }

        sakuraTrunkInst.count = sCount;
        sakuraLeafInst.count = sCount;
        sakuraTrunkInst.instanceMatrix.needsUpdate = true;
        sakuraLeafInst.instanceMatrix.needsUpdate = true;
        if (sakuraLeafInst.instanceColor) {
          sakuraLeafInst.instanceColor.needsUpdate = true;
        }
      }

      // GPU Drifting Sakura Petals active smoothly through Sakura Tunnel (890m - 1810m)
      const inPetalZone = playerS > 890 && playerS < 1810;
      petalsPoints.visible = inPetalZone;
      if (inPetalZone) {
        const edgeFade = Math.min(
          1,
          (playerS - 890) / 80,
          (1810 - playerS) / 80
        );
        petalMat.uniforms.uTime.value = elapsed;
        petalMat.uniforms.uCenter.value.copy(playerPos);
        petalMat.uniforms.uOpacity.value = Math.max(0, edgeFade) * 0.92;
      }
    },
    dispose: () => {
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
      for (let i = 0; i < textures.length; i++) textures[i].dispose();
    },
  };
}
