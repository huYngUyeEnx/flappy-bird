import * as THREE from "three";
import { createSeededRng } from "../engine/worldGen";
import {
  GLSL_NOISE_HELPERS,
  GLSL_PAINTERLY_LIGHTING,
  GLSL_PAINTERLY_UNIFORMS,
  GLSL_TRIPLANAR_SAMPLER,
  type PainterlyEnvUniforms,
  bindPainterlyUniforms,
} from "./shaders/painterly";

export interface BoulderAssetPack {
  variants: THREE.BufferGeometry[];
  material: THREE.ShaderMaterial;
  flakesTex: THREE.CanvasTexture;
  dispose: () => void;
}

interface FlakesBakeResult {
  texture: THREE.CanvasTexture;
  size: number;
  highField: Float32Array;
}

function buildPeriodicCellPoints(
  freqX: number,
  freqY: number,
  seed: number
): Float32Array {
  const rng = createSeededRng(seed);
  const pts = new Float32Array(freqX * freqY * 2);
  for (let cy = 0; cy < freqY; cy++) {
    for (let cx = 0; cx < freqX; cx++) {
      const idx = (cy * freqX + cx) * 2;
      pts[idx] = cx + 0.14 + rng() * 0.72;
      pts[idx + 1] = cy + 0.14 + rng() * 0.72;
    }
  }
  return pts;
}

function sampleTileableVoronoi(
  u: number,
  v: number,
  freqX: number,
  freqY: number,
  pts: Float32Array
): { f1: number; edge: number } {
  const gx = u * freqX;
  const gy = v * freqY;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);

  let d1 = 999;
  let d2 = 999;

  for (let oy = -1; oy <= 1; oy++) {
    const ny = iy + oy;
    const wy = ((ny % freqY) + freqY) % freqY;
    const shiftY = ny - wy;

    for (let ox = -1; ox <= 1; ox++) {
      const nx = ix + ox;
      const wx = ((nx % freqX) + freqX) % freqX;
      const shiftX = nx - wx;

      const idx = (wy * freqX + wx) * 2;
      const px = pts[idx] + shiftX;
      const py = pts[idx + 1] + shiftY;
      const dx = px - gx;
      const dy = py - gy;
      const distSq = dx * dx + dy * dy;

      if (distSq < d1) {
        d2 = d1;
        d1 = distSq;
      } else if (distSq < d2) {
        d2 = distSq;
      }
    }
  }

  const r1 = Math.sqrt(d1);
  const r2 = Math.sqrt(d2);
  return { f1: r1, edge: r2 - r1 };
}

/**
 * Pure TypeScript 512x512 multi-frequency tileable Voronoi flakes map
 * across frequencies (4x6), (9x15), and (19x36) with subtle chipped rock relief
 * (avoids polka-dot contrast while preserving crisp rock crevices).
 */
export function bakeVoronoiFlakesTexture(): FlakesBakeResult {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create 2D canvas context for Voronoi flakes texture");
  }

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const highField = new Float32Array(size * size);

  const ptsLow = buildPeriodicCellPoints(4, 6, 1301);
  const ptsMid = buildPeriodicCellPoints(9, 15, 2909);
  const ptsHigh = buildPeriodicCellPoints(19, 36, 6143);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const low = sampleTileableVoronoi(u, v, 4, 6, ptsLow);
      const mid = sampleTileableVoronoi(u, v, 9, 15, ptsMid);
      const hi = sampleTileableVoronoi(u, v, 19, 36, ptsHigh);

      // Subtle terraced rock strata height (softened to eliminate rounded polka-dot artifacts)
      const flakeHigh = Math.max(
        0,
        Math.min(1, 0.35 + (1 - hi.f1) * 0.32 + (1 - mid.f1) * 0.33)
      );
      const slabMid = Math.max(
        0,
        Math.min(1, 0.3 + (1 - mid.f1) * 0.35 + (1 - low.f1) * 0.35)
      );
      // Thin natural fracture lines along Voronoi cell ridges
      const crackLow = Math.min(1, low.edge / 0.11);
      const crackMid = Math.min(1, mid.edge / 0.14);
      const crackHi = Math.min(1, hi.edge / 0.18);
      const crevice = Math.max(
        0,
        Math.min(1, crackLow * 0.52 + crackMid * 0.32 + crackHi * 0.16)
      );

      const pIdx = y * size + x;
      highField[pIdx] = flakeHigh;

      const cIdx = pIdx * 4;
      data[cIdx] = Math.round(flakeHigh * 255);
      data[cIdx + 1] = Math.round(slabMid * 255);
      data[cIdx + 2] = Math.round(crevice * 255);
      data[cIdx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return { texture, size, highField };
}

interface CutPlane {
  nx: number;
  ny: number;
  nz: number;
  dist: number;
}

function sampleBakedFlakeHigh(
  flakes: FlakesBakeResult,
  x: number,
  y: number,
  z: number
): number {
  const s = flakes.size;
  const u = (((x * 0.7 + z * 0.5) % 1) + 1) % 1;
  const v = (((y * 0.8 - x * 0.3) % 1) + 1) % 1;
  const ix = Math.min(s - 1, Math.floor(u * s));
  const iy = Math.min(s - 1, Math.floor(v * s));
  return flakes.highField[iy * s + ix];
}

/**
 * Sculpts a faceted natural granite mass using 8-10 gently angled planes (`planes.push`)
 * and subtle flake displacement (avoids razor-flat single horizontal slice tops).
 */
function buildSculptedStoneMass(
  radiusX: number,
  radiusY: number,
  radiusZ: number,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  seed: number,
  flakes: FlakesBakeResult
): THREE.BufferGeometry {
  const rng = createSeededRng(seed);
  const raw = new THREE.IcosahedronGeometry(1, 2);
  const nonIdx = raw.toNonIndexed();
  raw.dispose();

  const planeCount = 8 + Math.floor(rng() * 3);
  const planes: CutPlane[] = [];
  for (let i = 0; i < planeCount; i++) {
    const theta = (i / planeCount) * Math.PI * 2 + (rng() - 0.5) * 0.5;
    // Gently tilted shoulder & crown facets so moss blends organically over curved ridges
    const ny = i < 2 ? 0.55 + rng() * 0.28 : -0.15 + rng() * 0.82;
    const horiz = Math.sqrt(Math.max(0.05, 1 - ny * ny));
    const nx = Math.cos(theta) * horiz;
    const nz = Math.sin(theta) * horiz;
    const dist = 0.68 + rng() * 0.22;
    planes.push({ nx, ny, nz, dist });
  }

  const pos = nonIdx.getAttribute("position");
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));

    for (let p = 0; p < planes.length; p++) {
      const pl = planes[p];
      const d = v.x * pl.nx + v.y * pl.ny + v.z * pl.nz;
      if (d > pl.dist) {
        const excess = d - pl.dist;
        v.x -= pl.nx * excess;
        v.y -= pl.ny * excess;
        v.z -= pl.nz * excess;
      }
    }

    const flakeHigh = sampleBakedFlakeHigh(flakes, v.x + seed, v.y, v.z);
    const disp = 1 + (flakeHigh - 0.1) * 0.065;
    v.multiplyScalar(disp);

    pos.setXYZ(
      i,
      v.x * radiusX + offsetX,
      v.y * radiusY + offsetY,
      v.z * radiusZ + offsetZ
    );
  }

  nonIdx.computeVertexNormals();
  return nonIdx;
}

function mergeBoulderParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];

  for (const part of parts) {
    const pos = part.getAttribute("position");
    const norm = part.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    part.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));

  merged.computeBoundingBox();
  if (merged.boundingBox) {
    const cx = (merged.boundingBox.min.x + merged.boundingBox.max.x) * 0.5;
    const cz = (merged.boundingBox.min.z + merged.boundingBox.max.z) * 0.5;
    const minY = merged.boundingBox.min.y;
    merged.translate(-cx, -minY - 0.04, -cz);
  }
  merged.computeVertexNormals();
  return merged;
}

/**
 * Triplanar Painterly Mossy Granite Shader:
 * - Natural warm-cool granite grey (#5d646b -> #7d7b74) with subtle Voronoi fractures (no polka dots!)
 * - Soft feathered moss transition (`smoothstep(0.55, 0.85, n.y + fbmNoise * 0.28)`)
 *   blending deep forest moss (#488B33) and warm sage-moss (#7da657) organically over top ridges.
 */
function createBoulderMaterial(
  env: PainterlyEnvUniforms,
  flakesTex: THREE.CanvasTexture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: bindPainterlyUniforms(
      env,
      {
        uFlakesTex: { value: flakesTex },
      },
      true
    ),
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vec3 worldN = normalize(mat3(modelMatrix) * normal);
        vec3 transformedNormal = normalize(mat3(viewMatrix) * worldN);
        vec4 mvPosition = viewMatrix * worldPosition;

        vWorldPos = worldPosition.xyz;
        vWorldNormal = worldN;
        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      ${GLSL_NOISE_HELPERS}
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}
      ${GLSL_TRIPLANAR_SAMPLER}

      uniform sampler2D uFlakesTex;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float shadow = getShadowMask();

        // Subtle triplanar Voronoi rock strata & fine fractures (no loud polka dots)
        vec4 flakes = sampleTriplanar(uFlakesTex, vWorldPos, n, 0.58);
        float flakeHigh = flakes.r;
        float slabMid = flakes.g;
        float crevice = flakes.b;
        float strata = fbm2(vec2(vWorldPos.x * 1.4 + vWorldPos.z * 1.1, vWorldPos.y * 3.8));

        // Natural warm-cool granite palette (#5d646b -> #7d7b74)
        vec3 stoneCool = vec3(0.365, 0.392, 0.420); // #5d646b
        vec3 stoneWarm = vec3(0.490, 0.482, 0.455); // #7d7b74
        vec3 stoneLight = vec3(0.585, 0.576, 0.545);
        vec3 stone = mix(stoneCool, stoneWarm, smoothstep(0.28, 0.74, strata * 0.65 + slabMid * 0.35));
        stone = mix(stone, stoneLight, smoothstep(0.62, 0.92, flakeHigh) * 0.24);
        // Subtle crisp rock crack darkening
        stone *= mix(0.76, 1.02, smoothstep(0.15, 0.85, crevice));

        // Organic feathered moss bleed across top ridges (eliminates razor-flat slice caps!)
        float mossFbm = (fbm2(vWorldPos.xz * 2.1 + vec2(vWorldPos.y * 1.5)) - 0.5) * 0.85
                      + (fbm2(vWorldPos.xz * 5.6 - vec2(vWorldPos.y * 2.4)) - 0.5) * 0.38;
        float moss = smoothstep(0.55, 0.85, n.y + mossFbm * 0.28 + (1.0 - crevice) * 0.08);

        vec3 mossDeep = vec3(0.282, 0.545, 0.200); // #488B33
        vec3 mossSage = vec3(0.490, 0.651, 0.341); // #7da657
        vec3 mossPaint = mix(mossDeep, mossSage, smoothstep(0.28, 0.76, strata * 0.6 + flakeHigh * 0.4));
        // Transition top moss smoothly into crisp alpine snow caps above Snow Peak snowline!
        float snowAlt = smoothstep(6.0, 9.8, vWorldPos.y);
        vec3 topCover = mix(mossPaint, vec3(0.91, 0.96, 1.0), snowAlt);
        vec3 coldStone = mix(stone, vec3(0.44, 0.51, 0.59), snowAlt * 0.45);
        vec3 paint = mix(coldStone, topCover, moss * mix(0.92, 0.97, snowAlt));

        float ndl = dot(n, uSunDir);
        float light = smoothstep(-0.14, 0.58, ndl) * mix(0.44, 1.0, shadow);
        vec3 col = sunlit(paint, light);
        col += paint * uSkyHorizon * (max(n.y, 0.0) * 0.1);

        float rim = fresnelRim(viewDir, n, 3.4) * (1.0 - moss * 0.45);
        col += mix(uSunTint, uSkyHorizon, uNightBlend) * rim * 0.12;

        col = applyWarmFireBounce(col, paint, vWorldPos, n);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createPainterlyBoulders(
  env: PainterlyEnvUniforms
): BoulderAssetPack {
  const flakes = bakeVoronoiFlakesTexture();

  const v0 = mergeBoulderParts([
    buildSculptedStoneMass(0.68, 0.52, 0.58, 0, 0.32, 0, 101, flakes),
    buildSculptedStoneMass(0.38, 0.34, 0.36, 0.48, 0.2, 0.26, 102, flakes),
  ]);

  const v1 = mergeBoulderParts([
    buildSculptedStoneMass(0.56, 0.64, 0.52, -0.08, 0.36, 0, 203, flakes),
    buildSculptedStoneMass(0.42, 0.38, 0.44, 0.38, 0.22, -0.22, 204, flakes),
    buildSculptedStoneMass(0.28, 0.22, 0.26, -0.44, 0.12, 0.28, 205, flakes),
  ]);

  const v2 = mergeBoulderParts([
    buildSculptedStoneMass(0.76, 0.44, 0.62, 0.04, 0.25, -0.04, 307, flakes),
    buildSculptedStoneMass(0.36, 0.46, 0.34, -0.42, 0.26, 0.22, 308, flakes),
  ]);

  const material = createBoulderMaterial(env, flakes.texture);

  return {
    variants: [v0, v1, v2],
    material,
    flakesTex: flakes.texture,
    dispose: () => {
      for (const g of [v0, v1, v2]) g.dispose();
      material.dispose();
      flakes.texture.dispose();
    },
  };
}
