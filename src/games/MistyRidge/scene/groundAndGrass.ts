import * as THREE from "three";
import {
  GRAPHICS_PRESETS,
  SNOW_LINE_Y,
  TERRAIN_SIZE,
  WORLD_RADIUS,
} from "../constants";
import { createSeededRng, getGroundHeight } from "../engine/worldGen";
import type { GraphicsQuality, WorldState } from "../types";
import {
  GLSL_NOISE_HELPERS,
  GLSL_PAINTERLY_LIGHTING,
  GLSL_PAINTERLY_UNIFORMS,
  type PainterlyEnvUniforms,
  bindPainterlyUniforms,
} from "./shaders/painterly";

export interface GroundAndGrassSystem {
  group: THREE.Group;
  setQuality: (quality: GraphicsQuality, world: WorldState) => void;
  rebuildFlora: (world: WorldState) => void;
  update: (world: WorldState) => void;
  dispose: () => void;
}

const BLADES_PER_CLUMP = 24;
const GRASS_FIELD_SPAN = 52; // Covers full 22..26m distance culling ring cleanly without pop-in

interface GrassClumpSeed {
  baseX: number;
  baseZ: number;
  wide: number;
  scale: number;
  seedYaw: number;
}

/**
 * Builds a single 4-segment tapered grass blade geometry (y in [0..1])
 * pointing upward with `aBladeT` for quadratic bending & root-to-tip shading.
 */
function createGrassBladeGeometry(): THREE.BufferGeometry {
  const segs = 4;
  const baseWidth = 0.118;
  const positions: number[] = [];
  const bladeTs: number[] = [];

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const w0 = baseWidth * (1 - t0 * 0.85);
    const w1 = i === segs - 1 ? 0 : baseWidth * (1 - t1 * 0.85);

    if (i < segs - 1) {
      // Quad split into 2 triangles
      positions.push(
        -w0 * 0.5, t0, 0,
        w0 * 0.5, t0, 0,
        w1 * 0.5, t1, 0,
        -w0 * 0.5, t0, 0,
        w1 * 0.5, t1, 0,
        -w1 * 0.5, t1, 0
      );
      bladeTs.push(t0, t0, t1, t0, t1, t1);
    } else {
      // Sharp single-vertex grass tip triangle
      positions.push(
        -w0 * 0.5, t0, 0,
        w0 * 0.5, t0, 0,
        0, t1, 0
      );
      bladeTs.push(t0, t0, t1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("aBladeT", new THREE.Float32BufferAttribute(bladeTs, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a graceful arching forest fern rosette (6 radiating curved fronds).
 */
function createFernGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const tipWeights: number[] = [];
  const fronds = 6;
  const segs = 4;

  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    ta: number,
    tb: number,
    tc: number
  ) => {
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    const n = new THREE.Vector3().crossVectors(ab, ac).normalize();
    if (n.y < 0) n.negate();
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
    tipWeights.push(ta, tb, tc);
  };

  for (let f = 0; f < fronds; f++) {
    const angle = (f / fronds) * Math.PI * 2 + (f % 2) * 0.25;
    const len = 0.62 + (f % 3) * 0.1;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const perpX = -dirZ;
    const perpZ = dirX;

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const r0 = t0 * len;
      const r1 = t1 * len;
      const y0 = Math.sin(t0 * Math.PI * 0.78) * 0.34 + 0.03;
      const y1 = Math.sin(t1 * Math.PI * 0.78) * 0.34 + 0.03;
      const w0 = Math.sin(Math.max(0.12, t0) * Math.PI) * 0.17;
      const w1 = s === segs - 1 ? 0 : Math.sin(t1 * Math.PI) * 0.17;

      const l0 = new THREE.Vector3(dirX * r0 - perpX * w0, y0, dirZ * r0 - perpZ * w0);
      const p0 = new THREE.Vector3(dirX * r0 + perpX * w0, y0, dirZ * r0 + perpZ * w0);
      const l1 = new THREE.Vector3(dirX * r1 - perpX * w1, y1, dirZ * r1 - perpZ * w1);
      const p1 = new THREE.Vector3(dirX * r1 + perpX * w1, y1, dirZ * r1 + perpZ * w1);

      if (s < segs - 1) {
        pushTri(l0, p0, p1, t0, t0, t1);
        pushTri(l0, p1, l1, t0, t1, t1);
      } else {
        const tip = new THREE.Vector3(dirX * r1, y1, dirZ * r1);
        pushTri(l0, p0, tip, t0, t0, t1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("aTip", new THREE.Float32BufferAttribute(tipWeights, 1));
  return geo;
}

/**
 * Tiny wildflower cluster (3 slender stems topped with soft cream/yellow blossoms).
 */
function createWildflowerGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const isPetal: number[] = [];

  const offsets: ReadonlyArray<[number, number, number]> = [
    [0, 0, 0.34],
    [0.14, 0.08, 0.28],
    [-0.12, 0.11, 0.31],
  ];

  const appendMesh = (geo: THREE.BufferGeometry, petalFlag: number) => {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    nonIdx.computeVertexNormals();
    const pos = nonIdx.getAttribute("position");
    const norm = nonIdx.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      isPetal.push(petalFlag);
    }
    if (nonIdx !== geo) nonIdx.dispose();
    geo.dispose();
  };

  for (const [ox, oz, h] of offsets) {
    const stem = new THREE.CylinderGeometry(0.011, 0.014, h, 4);
    stem.translate(ox, h * 0.5, oz);
    appendMesh(stem, 0);

    const blossom = new THREE.OctahedronGeometry(0.056, 0);
    blossom.scale(1.25, 0.55, 1.25);
    blossom.translate(ox, h + 0.02, oz);
    appendMesh(blossom, 1);
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("aPetal", new THREE.Float32BufferAttribute(isPetal, 1));
  return merged;
}

/**
 * Miniature glowing forest mushroom cluster (3 caps tucked beside pine roots & rocks).
 */
function createMushroomGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const isCap: number[] = [];

  const specs: ReadonlyArray<{ x: number; z: number; h: number; r: number; tilt: number }> = [
    { x: 0, z: 0, h: 0.2, r: 0.11, tilt: 0.08 },
    { x: 0.14, z: 0.06, h: 0.15, r: 0.08, tilt: -0.14 },
    { x: -0.11, z: 0.09, h: 0.12, r: 0.065, tilt: 0.18 },
  ];

  const appendPart = (geo: THREE.BufferGeometry, capFlag: number) => {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    nonIdx.computeVertexNormals();
    const pos = nonIdx.getAttribute("position");
    const norm = nonIdx.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      isCap.push(capFlag);
    }
    if (nonIdx !== geo) nonIdx.dispose();
    geo.dispose();
  };

  for (const s of specs) {
    const stalk = new THREE.CylinderGeometry(s.r * 0.24, s.r * 0.34, s.h, 5);
    stalk.rotateZ(s.tilt);
    stalk.translate(s.x, s.h * 0.5, s.z);
    appendPart(stalk, 0);

    const cap = new THREE.ConeGeometry(s.r, s.r * 0.85, 7);
    cap.rotateZ(s.tilt);
    cap.translate(s.x - Math.sin(s.tilt) * s.h * 0.4, s.h + s.r * 0.2, s.z);
    appendPart(cap, 1);
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("aCap", new THREE.Float32BufferAttribute(isCap, 1));
  return merged;
}

// ============================================================================
// Ground & Grass System Constructor
// ============================================================================

export function createGroundAndGrassSystem(
  env: PainterlyEnvUniforms,
  initialWorld: WorldState,
  initialQuality: GraphicsQuality
): GroundAndGrassSystem {
  const group = new THREE.Group();
  let currentQuality: GraphicsQuality = initialQuality;

  // 1. Single Unified Painterly Heightmap Terrain Mesh (Meadow -> Alpine Snow Peak!)
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 128, 128);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.getAttribute("position");
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, getGroundHeight(vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.ShaderMaterial({
    lights: true,
    uniforms: bindPainterlyUniforms(
      env,
      {
        uWorldRadius: { value: WORLD_RADIUS },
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

      uniform float uWorldRadius;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 n = normalize(vWorldNormal);
        float shadow = getShadowMask();

        // Crisp stretched painterly lawn patches (noise2(worldPos.xz * vec2(0.18, 0.55)))
        float streak = noise2(vWorldPos.xz * vec2(0.18, 0.55));
        float broad = fbm2(vWorldPos.xz * 0.085 + vec2(3.1, -1.7));
        float micro = noise2(vWorldPos.xz * 1.45);
        float tone = streak * 0.52 + broad * 0.38 + micro * 0.10;

        // Rich high-contrast Ghibli meadow greens (deep mossy shadow turf -> vibrant sunlit lawn)
        vec3 grassDeep = vec3(0.15, 0.39, 0.22);
        vec3 grassMid = vec3(0.27, 0.57, 0.26);
        vec3 grassSun = vec3(0.45, 0.72, 0.29);
        vec3 grass = mix(grassDeep, grassMid, smoothstep(0.24, 0.68, tone));
        grass = mix(grass, grassSun, smoothstep(0.60, 0.86, broad) * 0.62);

        // Clear warm golden-ochre camp dirt clearing & winding forest path
        float centerDist = length(vWorldPos.xz);
        float pathWave = sin(vWorldPos.z * 0.2) * 2.1;
        float trailDist = abs(vWorldPos.x - pathWave) + max(0.0, centerDist - 14.0) * 0.32;
        float clearingSoil = smoothstep(5.4, 2.2, centerDist + (broad - 0.5) * 2.2) * 0.78;
        float trailSoil = smoothstep(2.6, 0.85, trailDist + (streak - 0.5) * 1.1) * 0.72;
        float campSoil0 = uCampfireInt0 > 0.01 ? smoothstep(2.8, 1.0, length(vWorldPos.xz - uCampfirePos0.xz)) : 0.0;
        float campSoil1 = uCampfireInt1 > 0.01 ? smoothstep(2.8, 1.0, length(vWorldPos.xz - uCampfirePos1.xz)) : 0.0;
        float steepness = smoothstep(0.86, 0.62, n.y);
        float cliffEdge = smoothstep(uWorldRadius - 4.5, uWorldRadius + 1.5, centerDist);

        float soil = clamp(max(max(clearingSoil, trailSoil), max(campSoil0, campSoil1)), 0.0, 1.0);
        vec3 earthWarm = mix(vec3(0.48, 0.35, 0.22), vec3(0.70, 0.54, 0.35), smoothstep(0.25, 0.75, micro * 0.55 + broad * 0.45));
        vec3 cliffSlate = mix(vec3(0.35, 0.38, 0.41), vec3(0.49, 0.48, 0.46), smoothstep(0.3, 0.75, broad));

        vec3 paint = mix(grass, earthWarm, smoothstep(0.20, 0.60, soil));
        paint = mix(paint, cliffSlate, clamp(steepness * 0.85 + cliffEdge * 0.9, 0.0, 1.0));

        // Smooth single-heightmap Alpine Snow Peak transition via worldPos.y + normal.y + noise!
        float snowLine = vWorldPos.y + (broad - 0.5) * 2.8 + (n.y - 0.72) * 3.8;
        float snowMask = smoothstep(6.2, 10.6, snowLine);
        vec3 snowFresh = mix(vec3(0.84, 0.91, 0.97), vec3(0.95, 0.97, 1.0), smoothstep(0.3, 0.78, streak * 0.55 + micro * 0.45));
        vec3 snowScouredRock = vec3(0.45, 0.53, 0.62);
        vec3 alpineCol = mix(snowFresh, snowScouredRock, smoothstep(0.84, 0.56, n.y) * 0.75);
        paint = mix(paint, alpineCol, snowMask);

        // Sunlit painterly lighting + soft cool-teal shadow map (richer contrast, NEVER black!)
        float ndl = dot(n, uSunDir);
        float light = smoothstep(-0.10, 0.58, ndl) * mix(0.24, 1.0, shadow);
        vec3 col = sunlit(paint, light);
        col = applyWarmFireBounce(col, paint, vWorldPos, n);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Luminous Misty Valley Water Floor far beneath the expanded cliff rim
  const waterGeo = new THREE.PlaneGeometry(720, 720);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: bindPainterlyUniforms(env, {}, false),
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${GLSL_NOISE_HELPERS}
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}
      varying vec3 vWorldPos;
      void main() {
        float ripple = noise2(vWorldPos.xz * 0.14 + vec2(uTime * 0.35, -uTime * 0.22));
        vec3 deepWater = mix(vec3(0.22, 0.44, 0.56), vec3(0.08, 0.15, 0.26), uNightBlend);
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, 0.35);
        vec3 col = mix(deepWater, skyRefl, 0.42 + ripple * 0.16);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = -11.5;
  group.add(waterMesh);

  // 3. 3D Curved Phyllotaxis Grass Blades (1 InstancedMesh draw call wrapped around player!)
  const maxBlades = GRAPHICS_PRESETS.high.grassBlades;
  const maxClumps = Math.ceil(maxBlades / BLADES_PER_CLUMP);
  const bladeGeo = createGrassBladeGeometry();

  // Per-instance attributes for fast GPU wind & quadratic blade curvature
  const instOffsets = new Float32Array(maxBlades * 3);
  const instParams = new Float32Array(maxBlades * 4); // [height, yaw, lean, shadeTint]

  const clumpRng = createSeededRng(initialWorld.worldSeed ^ 0x67726173);
  const clumpSeeds: GrassClumpSeed[] = [];
  // Group clumps into connected sweeping meadow beds instead of sparse isolated dots
  const bedCenters: Array<[number, number]> = [];
  for (let m = 0; m < 18; m++) {
    bedCenters.push([
      (clumpRng() - 0.5) * GRASS_FIELD_SPAN,
      (clumpRng() - 0.5) * GRASS_FIELD_SPAN,
    ]);
  }
  for (let c = 0; c < maxClumps; c++) {
    let bx: number;
    let bz: number;
    if (clumpRng() < 0.72) {
      const [mx, mz] = bedCenters[c % bedCenters.length];
      const ang = clumpRng() * Math.PI * 2;
      const rad = Math.sqrt(clumpRng()) * 5.8;
      bx = mx + Math.cos(ang) * rad;
      bz = mz + Math.sin(ang) * rad;
    } else {
      bx = (clumpRng() - 0.5) * GRASS_FIELD_SPAN;
      bz = (clumpRng() - 0.5) * GRASS_FIELD_SPAN;
    }
    clumpSeeds.push({
      baseX: bx,
      baseZ: bz,
      wide: 0.72 + clumpRng() * 0.58,
      scale: 0.78 + clumpRng() * 0.62,
      seedYaw: clumpRng() * Math.PI * 2,
    });
  }

  // Precompute local Golden-Angle Phyllotaxis offsets inside each lush clump
  const localBladeOffsetX = new Float32Array(maxBlades);
  const localBladeOffsetZ = new Float32Array(maxBlades);
  for (let c = 0; c < maxClumps; c++) {
    const cl = clumpSeeds[c];
    for (let b = 0; b < BLADES_PER_CLUMP; b++) {
      const idx = c * BLADES_PER_CLUMP + b;
      if (idx >= maxBlades) break;
      // Exact Golden-Angle Phyllotaxis spiral distribution
      const a = b * 2.399 + 0.4 + cl.seedYaw;
      const r = cl.wide * Math.sqrt((b + 0.35) / BLADES_PER_CLUMP);
      localBladeOffsetX[idx] = Math.cos(a) * r;
      localBladeOffsetZ[idx] = Math.sin(a) * r;

      const pIdx = idx * 4;
      instParams[pIdx] = (0.4 + clumpRng() * 0.42) * cl.scale; // fuller lush height
      instParams[pIdx + 1] = a + (clumpRng() - 0.5) * 0.7; // facing yaw
      instParams[pIdx + 2] = 0.16 + clumpRng() * 0.28; // natural quadratic bend
      instParams[pIdx + 3] = clumpRng(); // shade variation
    }
  }

  const instOffsetAttr = new THREE.InstancedBufferAttribute(instOffsets, 3);
  instOffsetAttr.setUsage(THREE.DynamicDrawUsage);
  const instParamAttr = new THREE.InstancedBufferAttribute(instParams, 4);
  bladeGeo.setAttribute("aInstPos", instOffsetAttr);
  bladeGeo.setAttribute("aInstParam", instParamAttr);

  const uPlayerPos = { value: new THREE.Vector3(0, 0, 0) };
  const uGrassFadeStart = {
    value: GRAPHICS_PRESETS[initialQuality].grassFadeStart,
  };
  const uGrassFadeEnd = {
    value: GRAPHICS_PRESETS[initialQuality].grassFadeEnd,
  };

  const grassMat = new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    uniforms: bindPainterlyUniforms(
      env,
      {
        uPlayerPos,
        uGrassFadeStart,
        uGrassFadeEnd,
      },
      true
    ),
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>
      ${GLSL_PAINTERLY_UNIFORMS}

      attribute float aBladeT;
      attribute vec3 aInstPos;
      attribute vec4 aInstParam;

      uniform vec3 uPlayerPos;
      uniform float uGrassFadeStart;
      uniform float uGrassFadeEnd;

      varying vec3 vWorldPos;
      varying float vT;
      varying float vShadeVar;
      varying float vWindSheen;

      void main() {
        float height = aInstParam.x;
        float yaw = aInstParam.y;
        float lean = aInstParam.z;
        float shadeVar = aInstParam.w;

        // Smooth distance taper per quality preset (20m Low / 22m Med / 24m High) + suppress on snow slopes
        float distToPlayer = length(aInstPos.xz - uPlayerPos.xz);
        float distFade = smoothstep(uGrassFadeEnd, uGrassFadeStart, distToPlayer);
        float snowFade = smoothstep(7.2, 5.4, aInstPos.y);
        // Suppressed clumps sit below y = -500
        float aliveMask = step(-100.0, aInstPos.y) * distFade * snowFade;

        float t = aBladeT;
        float c = cos(yaw);
        float s = sin(yaw);

        // Rotate blade width around Y
        vec3 local = vec3(
          position.x * c - position.z * s,
          position.y * height * aliveMask,
          position.x * s + position.z * c
        );

        // Quadratic curve bend + hillside rolling wind wave (push * t * t)
        float windWave = sin(uTime * 2.15 + aInstPos.x * 0.34 + aInstPos.z * 0.25)
                       + cos(uTime * 3.4 - aInstPos.x * 0.52) * 0.32;
        vec2 leanDir = vec2(s, c);
        vec2 windDir = vec2(0.84, 0.54);
        vec2 push = leanDir * lean + windDir * (windWave * 0.16 * uWindStrength);
        local += vec3(push.x, -length(push) * 0.22, push.y) * (t * t) * aliveMask;

        vec4 worldPosition = vec4(aInstPos + local, 1.0);
        vec3 transformedNormal = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
        vec4 mvPosition = viewMatrix * worldPosition;

        vWorldPos = worldPosition.xyz;
        vT = t;
        vShadeVar = shadeVar;
        vWindSheen = clamp(windWave * 0.5 + 0.5, 0.0, 1.0);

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
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}

      varying vec3 vWorldPos;
      varying float vT;
      varying float vShadeVar;
      varying float vWindSheen;

      void main() {
        float shadow = getShadowMask();

        // Root-to-tip painterly grass gradient matching deeper ground shadows -> sunlit tips
        vec3 rootCol = mix(vec3(0.12, 0.34, 0.20), vec3(0.18, 0.42, 0.22), vShadeVar);
        vec3 midCol = mix(vec3(0.27, 0.58, 0.24), vec3(0.37, 0.66, 0.27), vShadeVar);
        vec3 tipGlow = mix(vec3(0.56, 0.80, 0.30), vec3(0.72, 0.87, 0.36), vWindSheen);

        vec3 paint = mix(rootCol, midCol, smoothstep(0.0, 0.58, vT));
        paint = mix(paint, tipGlow, smoothstep(0.55, 1.0, vT));

        // Upward normal gives soft cohesive meadow shading matching terrain lawn
        vec3 n = vec3(0.0, 1.0, 0.0);
        float sunElev = clamp(uSunDir.y * 1.35 + 0.2, 0.0, 1.0);
        float light = mix(0.32, 1.0, shadow) * mix(0.55, 1.0, vT) * sunElev;
        vec3 col = sunlit(paint, light);

        // Subtle wind shimmer on tips in sunlight
        col += uSunTint * (vWindSheen * vT * vT * 0.12 * shadow * (1.0 - uNightBlend));
        col = applyWarmFireBounce(col, paint, vWorldPos, n);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, maxBlades);
  grassMesh.frustumCulled = false;
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;
  grassMesh.count = GRAPHICS_PRESETS[initialQuality].grassBlades;
  // Identity matrix for every instance (world placement done cleanly via `aInstPos`)
  const identityMat = new THREE.Matrix4();
  for (let i = 0; i < maxBlades; i++) {
    grassMesh.setMatrixAt(i, identityMat);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  group.add(grassMesh);

  // 4. Close-Up Ecological Flora: Ferns, Wildflowers, Bioluminescent Night Mushrooms
  const fernGeo = createFernGeometry();
  const fernMat = new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    uniforms: bindPainterlyUniforms(env, {}, true),
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>
      ${GLSL_PAINTERLY_UNIFORMS}

      attribute float aTip;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vTip;

      void main() {
        vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float sway = sin(uTime * 1.9 + worldPosition.x * 0.5 + worldPosition.z * 0.4) * aTip * 0.06 * uWindStrength;
        worldPosition.x += sway;
        worldPosition.z += sway * 0.7;

        vec3 worldN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vec3 transformedNormal = normalize(mat3(viewMatrix) * worldN);
        vec4 mvPosition = viewMatrix * worldPosition;

        vWorldPos = worldPosition.xyz;
        vWorldNormal = worldN;
        vTip = aTip;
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
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vTip;

      void main() {
        vec3 n = normalize(vWorldNormal);
        float shadow = getShadowMask();
        vec3 paint = mix(vec3(0.16, 0.42, 0.25), vec3(0.42, 0.74, 0.34), smoothstep(0.15, 0.95, vTip));
        float light = smoothstep(-0.15, 0.65, dot(n, uSunDir)) * mix(0.42, 1.0, shadow);
        vec3 col = sunlit(paint, light);
        col = applyWarmFireBounce(col, paint, vWorldPos, n);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const flowerGeo = createWildflowerGeometry();
  const flowerMat = new THREE.ShaderMaterial({
    lights: true,
    uniforms: bindPainterlyUniforms(env, {}, true),
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>
      ${GLSL_PAINTERLY_UNIFORMS}

      attribute float aPetal;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vPetal;
      varying vec3 vTint;

      void main() {
        vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float sway = sin(uTime * 2.3 + worldPosition.x * 0.7) * position.y * 0.14 * uWindStrength;
        worldPosition.x += sway;
        vec3 worldN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vec3 transformedNormal = normalize(mat3(viewMatrix) * worldN);
        vec4 mvPosition = viewMatrix * worldPosition;

        vWorldPos = worldPosition.xyz;
        vWorldNormal = worldN;
        vPetal = aPetal;
        vTint = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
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
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vPetal;
      varying vec3 vTint;

      void main() {
        vec3 n = normalize(vWorldNormal);
        float shadow = getShadowMask();
        vec3 stemCol = vec3(0.28, 0.58, 0.28);
        vec3 petalCol = vTint;
        vec3 paint = mix(stemCol, petalCol, vPetal);
        float light = smoothstep(-0.2, 0.6, dot(n, uSunDir)) * mix(0.5, 1.0, shadow);
        vec3 col = sunlit(paint, mix(light, max(light, 0.72), vPetal));
        col = applyWarmFireBounce(col, paint, vWorldPos, n);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mushroomGeo = createMushroomGeometry();
  const mushroomMat = new THREE.ShaderMaterial({
    lights: true,
    uniforms: bindPainterlyUniforms(env, {}, true),
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>

      attribute float aCap;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vCap;

      void main() {
        vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 worldN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vec3 transformedNormal = normalize(mat3(viewMatrix) * worldN);
        vec4 mvPosition = viewMatrix * worldPosition;

        vWorldPos = worldPosition.xyz;
        vWorldNormal = worldN;
        vCap = aCap;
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
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vCap;

      void main() {
        vec3 n = normalize(vWorldNormal);
        float shadow = getShadowMask();
        vec3 stalk = vec3(0.76, 0.78, 0.72);
        vec3 capDay = vec3(0.36, 0.72, 0.66);
        vec3 paint = mix(stalk, capDay, vCap);
        float light = smoothstep(-0.15, 0.6, dot(n, uSunDir)) * mix(0.45, 1.0, shadow);
        vec3 col = sunlit(paint, light);

        // Delicate cyan-emerald bioluminescent glow at night (triggers soft selective Bloom!)
        float pulse = 0.85 + 0.15 * sin(uTime * 2.4 + vWorldPos.x * 1.7 + vWorldPos.z);
        float nightGlow = smoothstep(0.3, 0.92, uNightBlend) * vCap * pulse;
        col += vec3(0.38, 1.32, 1.18) * nightGlow;

        col = applyWarmFireBounce(col, paint, vWorldPos, n);
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const maxFerns = 150;
  const maxFlowers = 140;
  const maxMushrooms = 72;

  const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, maxFerns);
  fernMesh.castShadow = false;
  fernMesh.receiveShadow = true;
  fernMesh.frustumCulled = false;

  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, maxFlowers);
  flowerMesh.castShadow = false;
  flowerMesh.receiveShadow = true;
  flowerMesh.frustumCulled = false;

  const mushroomMesh = new THREE.InstancedMesh(mushroomGeo, mushroomMat, maxMushrooms);
  mushroomMesh.castShadow = false;
  mushroomMesh.receiveShadow = true;
  mushroomMesh.frustumCulled = false;

  group.add(fernMesh, flowerMesh, mushroomMesh);

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  const populateFlora = (world: WorldState) => {
    const rng = createSeededRng(world.worldSeed ^ 0x666c6f72);
    const scaleFactor = GRAPHICS_PRESETS[currentQuality].floraScale;

    // Ferns nestled around pine roots & mossy boulders
    let fernCount = 0;
    const fernTarget = Math.round(maxFerns * scaleFactor);
    for (let i = 0; i < world.trees.length && fernCount < fernTarget; i++) {
      const t = world.trees[i];
      const clustersHere = rng() < 0.72 ? 1 : 2;
      for (let k = 0; k < clustersHere && fernCount < fernTarget; k++) {
        const ang = rng() * Math.PI * 2;
        const dist = t.trunkRadius + 0.55 + rng() * 1.45;
        const fx = t.x + Math.cos(ang) * dist;
        const fz = t.z + Math.sin(ang) * dist;
        if (Math.hypot(fx, fz) > WORLD_RADIUS - 3) continue;
        const fy = getGroundHeight(fx, fz);
        if (fy >= SNOW_LINE_Y - 1.0) continue;
        dummy.position.set(fx, fy, fz);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.75 + rng() * 0.65);
        dummy.updateMatrix();
        fernMesh.setMatrixAt(fernCount, dummy.matrix);
        fernCount += 1;
      }
    }
    fernMesh.count = fernCount;
    fernMesh.instanceMatrix.needsUpdate = true;

    // Wildflower clusters scattered in sunlit clearings & meadow gaps
    let flowerCount = 0;
    const flowerTarget = Math.round(maxFlowers * scaleFactor);
    let attempts = 0;
    while (flowerCount < flowerTarget && attempts < 700) {
      attempts += 1;
      const ang = rng() * Math.PI * 2;
      const rad = 3.2 + Math.sqrt(rng()) * (WORLD_RADIUS - 7);
      const fx = Math.cos(ang) * rad;
      const fz = Math.sin(ang) * rad;
      const fy = getGroundHeight(fx, fz);
      if (fy >= SNOW_LINE_Y - 1.2) continue;
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.75 + rng() * 0.55);
      dummy.updateMatrix();
      flowerMesh.setMatrixAt(flowerCount, dummy.matrix);
      // Warm cream-white or soft butter-yellow blossoms
      if (rng() < 0.55) {
        tmpColor.setHex(0xfff9e6);
      } else {
        tmpColor.setHex(0xffe985);
      }
      flowerMesh.setColorAt(flowerCount, tmpColor);
      flowerCount += 1;
    }
    flowerMesh.count = flowerCount;
    flowerMesh.instanceMatrix.needsUpdate = true;
    if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;

    // Night-glowing tiny mushrooms tucked beside pine trunks & rocks
    let mushCount = 0;
    const mushTarget = Math.round(maxMushrooms * scaleFactor);
    for (let i = 0; i < world.trees.length && mushCount < mushTarget; i += 2) {
      const t = world.trees[i];
      const ang = rng() * Math.PI * 2;
      const dist = t.trunkRadius + 0.35 + rng() * 0.7;
      const mx = t.x + Math.cos(ang) * dist;
      const mz = t.z + Math.sin(ang) * dist;
      if (Math.hypot(mx, mz) > WORLD_RADIUS - 3.5) continue;
      dummy.position.set(mx, getGroundHeight(mx, mz), mz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.8 + rng() * 0.65);
      dummy.updateMatrix();
      mushroomMesh.setMatrixAt(mushCount, dummy.matrix);
      mushCount += 1;
    }
    for (let i = 0; i < world.rocks.length && mushCount < mushTarget; i++) {
      const r = world.rocks[i];
      const ang = rng() * Math.PI * 2;
      const mx = r.x + Math.cos(ang) * (0.78 + rng() * 0.35);
      const mz = r.z + Math.sin(ang) * (0.78 + rng() * 0.35);
      dummy.position.set(mx, getGroundHeight(mx, mz), mz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.75 + rng() * 0.55);
      dummy.updateMatrix();
      mushroomMesh.setMatrixAt(mushCount, dummy.matrix);
      mushCount += 1;
    }
    mushroomMesh.count = mushCount;
    mushroomMesh.instanceMatrix.needsUpdate = true;
  };

  // Grass toroidal update state
  let lastWrapX = Number.NaN;
  let lastWrapZ = Number.NaN;
  let lastStructureCount = -1;
  let lastCollectedRocks = -1;

  const isGrassSuppressed = (
    x: number,
    z: number,
    world: WorldState
  ): boolean => {
    const rCenter = Math.hypot(x, z);
    if (rCenter > WORLD_RADIUS - 3.2) return true;
    // Clear small dirt hearth patch at spawn center
    if (rCenter < 1.9) return true;
    // Hide 3D grass above alpine snowline & around Summit Beacon
    if (getGroundHeight(x, z) >= SNOW_LINE_Y - 1.0) return true;
    if (Math.hypot(x - world.beacon.x, z - world.beacon.z) < 2.8) return true;
    for (let i = 0; i < world.structures.length; i++) {
      const s = world.structures[i];
      const clearR =
        s.kind === "CAMPFIRE" || s.kind === "SHELTER"
          ? 2.15
          : s.kind === "WORKBENCH" || s.kind === "FURNACE"
            ? 1.55
            : 1.05;
      if (Math.hypot(x - s.x, z - s.z) < clearR) return true;
    }
    for (let i = 0; i < world.rocks.length; i++) {
      const rk = world.rocks[i];
      if (!rk.collected && Math.hypot(x - rk.x, z - rk.z) < 0.92 * rk.scale) {
        return true;
      }
    }
    for (let i = 0; i < world.ironVeins.length; i++) {
      const iv = world.ironVeins[i];
      if (!iv.depleted && Math.hypot(x - iv.x, z - iv.z) < 1.15 * iv.scale) {
        return true;
      }
    }
    return false;
  };

  const syncGrassField = (world: WorldState, force = false) => {
    const px = world.player.x;
    const pz = world.player.z;
    uPlayerPos.value.set(px, world.player.y, pz);

    let collectedRocks = 0;
    for (let i = 0; i < world.rocks.length; i++) {
      if (world.rocks[i].collected) collectedRocks += 1;
    }

    const movedFar =
      force ||
      Number.isNaN(lastWrapX) ||
      Math.hypot(px - lastWrapX, pz - lastWrapZ) > 1.25 ||
      world.structures.length !== lastStructureCount ||
      collectedRocks !== lastCollectedRocks;

    if (!movedFar) return;

    lastWrapX = px;
    lastWrapZ = pz;
    lastStructureCount = world.structures.length;
    lastCollectedRocks = collectedRocks;

    const activeBlades = GRAPHICS_PRESETS[currentQuality].grassBlades;
    const activeClumps = Math.ceil(activeBlades / BLADES_PER_CLUMP);
    const halfSpan = GRASS_FIELD_SPAN * 0.5;

    for (let c = 0; c < activeClumps; c++) {
      const cl = clumpSeeds[c];
      // Seamless toroidal wrap around player's XZ position
      const wx =
        px +
        ((((cl.baseX - px + halfSpan) % GRASS_FIELD_SPAN) + GRASS_FIELD_SPAN) %
          GRASS_FIELD_SPAN) -
        halfSpan;
      const wz =
        pz +
        ((((cl.baseZ - pz + halfSpan) % GRASS_FIELD_SPAN) + GRASS_FIELD_SPAN) %
          GRASS_FIELD_SPAN) -
        halfSpan;

      const suppressed = isGrassSuppressed(wx, wz, world);
      for (let b = 0; b < BLADES_PER_CLUMP; b++) {
        const idx = c * BLADES_PER_CLUMP + b;
        if (idx >= activeBlades) break;
        const bx = wx + localBladeOffsetX[idx];
        const bz = wz + localBladeOffsetZ[idx];
        const pIdx = idx * 3;
        instOffsets[pIdx] = bx;
        instOffsets[pIdx + 1] = suppressed ? -999 : getGroundHeight(bx, bz) - 0.03;
        instOffsets[pIdx + 2] = bz;
      }
    }

    grassMesh.count = activeBlades;
    instOffsetAttr.needsUpdate = true;
  };

  populateFlora(initialWorld);
  syncGrassField(initialWorld, true);

  return {
    group,
    setQuality: (quality: GraphicsQuality, world: WorldState) => {
      currentQuality = quality;
      const preset = GRAPHICS_PRESETS[quality];
      uGrassFadeStart.value = preset.grassFadeStart;
      uGrassFadeEnd.value = preset.grassFadeEnd;
      populateFlora(world);
      syncGrassField(world, true);
    },
    rebuildFlora: (world: WorldState) => {
      populateFlora(world);
      syncGrassField(world, true);
    },
    update: (world: WorldState) => {
      syncGrassField(world, false);
    },
    dispose: () => {
      terrainGeo.dispose();
      terrainMat.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      bladeGeo.dispose();
      grassMat.dispose();
      grassMesh.dispose();
      fernGeo.dispose();
      fernMat.dispose();
      fernMesh.dispose();
      flowerGeo.dispose();
      flowerMat.dispose();
      flowerMesh.dispose();
      mushroomGeo.dispose();
      mushroomMat.dispose();
      mushroomMesh.dispose();
    },
  };
}
