import * as THREE from "three";
import { DAY_CYCLE_SECONDS, DAY_DURATION_SECONDS } from "../../constants";

/**
 * Shared live uniform bus bound across EVERY painterly GLSL shader in Misty Ridge.
 * Updating these objects once per frame updates sky, terrain, grass, foliage,
 * boulders, characters, Hanoi skyline, and GPU particles in lockstep.
 */
export interface PainterlyEnvUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunTint: { value: THREE.Color };
  uShade: { value: THREE.Color };
  uSkyZenith: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
  uNightBlend: { value: number };
  uSunsetBlend: { value: number };
  uCampfirePos0: { value: THREE.Vector3 };
  uCampfireInt0: { value: number };
  uCampfirePos1: { value: THREE.Vector3 };
  uCampfireInt1: { value: number };
  uTorchPos: { value: THREE.Vector3 };
  uTorchInt: { value: number };
  uWindStrength: { value: number };
}

export function createPainterlyEnvUniforms(): PainterlyEnvUniforms {
  return {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.46, 0.62, -0.63).normalize() },
    uSunTint: { value: new THREE.Color(0xfff1cc) },
    uShade: { value: new THREE.Color(0x5b7c8a) },
    uSkyZenith: { value: new THREE.Color(0x3d78b8) },
    uSkyHorizon: { value: new THREE.Color(0xa9d2e0) },
    uFogColor: { value: new THREE.Color(0xb2d2df) },
    uFogDensity: { value: 0.0078 },
    uNightBlend: { value: 0 },
    uSunsetBlend: { value: 0 },
    uCampfirePos0: { value: new THREE.Vector3(0, -100, 0) },
    uCampfireInt0: { value: 0 },
    uCampfirePos1: { value: new THREE.Vector3(0, -100, 0) },
    uCampfireInt1: { value: 0 },
    uTorchPos: { value: new THREE.Vector3(0, -100, 0) },
    uTorchInt: { value: 0 },
    uWindStrength: { value: 1.0 },
  };
}

/**
 * Merges Three.js light uniforms (cloned safely per material) with LIVE references
 * to `PainterlyEnvUniforms` so per-frame atmosphere updates propagate automatically.
 */
export function bindPainterlyUniforms(
  env: PainterlyEnvUniforms,
  extra: Record<string, THREE.IUniform> = {},
  includeLights = true
): Record<string, THREE.IUniform> {
  const base: Record<string, THREE.IUniform> = includeLights
    ? (THREE.UniformsUtils.clone(
        THREE.UniformsLib.lights
      ) as Record<string, THREE.IUniform>)
    : {};
  return Object.assign(base, env, extra);
}

// ============================================================================
// Reusable Painterly GLSL Chunks
// ============================================================================

export const GLSL_NOISE_HELPERS = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    value += amp * noise2(p);
    p = rot * p * 2.02 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return value;
}
`;

export const GLSL_PAINTERLY_UNIFORMS = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunTint;
uniform vec3 uShade;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uNightBlend;
uniform float uSunsetBlend;
uniform vec3 uCampfirePos0;
uniform float uCampfireInt0;
uniform vec3 uCampfirePos1;
uniform float uCampfireInt1;
uniform vec3 uTorchPos;
uniform float uTorchInt;
uniform float uWindStrength;
`;

export const GLSL_PAINTERLY_LIGHTING = /* glsl */ `
vec3 sunlit(vec3 paint, float light) {
  return paint * mix(uShade, uSunTint, clamp(light, 0.0, 1.0));
}

float fresnelRim(vec3 viewDir, vec3 worldNormal, float power) {
  return pow(1.0 - max(dot(normalize(viewDir), normalize(worldNormal)), 0.0), power);
}

vec3 computeWarmPointLight(vec3 worldPos, vec3 worldNormal, vec3 lightPos, float intensity, float range) {
  if (intensity <= 0.001) return vec3(0.0);
  vec3 toLight = lightPos - worldPos;
  float dist = length(toLight);
  if (dist >= range) return vec3(0.0);
  vec3 lDir = toLight / max(dist, 0.001);
  float atten = pow(1.0 - dist / range, 1.85);
  float ndl = max(dot(worldNormal, lDir), 0.22);
  vec3 warmColor = vec3(1.0, 0.56, 0.22);
  return warmColor * (intensity * atten * ndl);
}

vec3 applyWarmFireBounce(vec3 litColor, vec3 paint, vec3 worldPos, vec3 worldNormal) {
  vec3 fireGlow =
    computeWarmPointLight(worldPos, worldNormal, uCampfirePos0, uCampfireInt0, 15.5) +
    computeWarmPointLight(worldPos, worldNormal, uCampfirePos1, uCampfireInt1, 15.5) +
    computeWarmPointLight(worldPos, worldNormal, uTorchPos, uTorchInt, 11.5);
  return litColor + paint * fireGlow;
}

/**
 * Height-based + radial atmospheric haze that matches skyDome horizon color cleanly
 * (no muddy brown sepia box, clear separation between foreground pines & misty skyline).
 */
vec3 applyPainterlyFog(vec3 color, vec3 worldPos, vec3 camPos) {
  float dist = length(worldPos - camPos);
  float heightFactor = exp(-max(worldPos.y + 5.0, 0.0) * 0.048);
  float radialFog = 1.0 - exp(-pow(dist * uFogDensity, 1.38));
  float mistLayer = clamp(radialFog * mix(0.68, 1.12, heightFactor), 0.0, 0.92);
  vec3 dir = normalize(worldPos - camPos);
  float sunGlint = pow(max(dot(dir, uSunDir), 0.0), 6.0) * (1.0 - uNightBlend * 0.85);
  vec3 hazeColor = mix(uFogColor, uSunTint, sunGlint * 0.26);
  return mix(color, hazeColor, mistLayer);
}
`;

export const GLSL_TRIPLANAR_SAMPLER = /* glsl */ `
vec4 sampleTriplanar(sampler2D tex, vec3 worldPos, vec3 worldNormal, float scale) {
  vec3 w = pow(abs(worldNormal), vec3(4.5));
  w /= max(w.x + w.y + w.z, 0.0001);
  vec4 xProj = texture2D(tex, worldPos.yz * scale);
  vec4 yProj = texture2D(tex, worldPos.xz * scale);
  vec4 zProj = texture2D(tex, worldPos.xy * scale);
  return xProj * w.x + yProj * w.y + zProj * w.z;
}
`;

// ============================================================================
// Reusable Stylized Entity Material (Survivor, Props, Campfire Base, Stalker)
// ============================================================================

export function createPainterlyEntityMaterial(
  env: PainterlyEnvUniforms,
  options: {
    colorHex: number;
    rimColorHex?: number;
    rimStrength?: number;
    rimPower?: number;
    emissiveHex?: number;
    emissiveIntensity?: number;
    flatShading?: boolean;
  }
): THREE.ShaderMaterial {
  const uniforms = bindPainterlyUniforms(
    env,
    {
      uBaseColor: { value: new THREE.Color(options.colorHex) },
      uRimColor: {
        value: new THREE.Color(options.rimColorHex ?? 0xfff3d4),
      },
      uRimStrength: { value: options.rimStrength ?? 0.32 },
      uRimPower: { value: options.rimPower ?? 2.8 },
      uEmissive: { value: new THREE.Color(options.emissiveHex ?? 0x000000) },
      uEmissiveIntensity: { value: options.emissiveIntensity ?? 0.0 },
    },
    true
  );

  return new THREE.ShaderMaterial({
    lights: true,
    uniforms,
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        mat4 worldMat = modelMatrix;
        #ifdef USE_INSTANCING
          worldMat = modelMatrix * instanceMatrix;
        #endif
        vec4 worldPosition = worldMat * vec4(position, 1.0);
        vec3 worldN = normalize(mat3(worldMat) * normal);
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
      ${GLSL_PAINTERLY_UNIFORMS}
      ${GLSL_PAINTERLY_LIGHTING}

      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform float uRimPower;
      uniform vec3 uEmissive;
      uniform float uEmissiveIntensity;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float shadow = getShadowMask();
        float ndl = dot(n, uSunDir);
        float light = smoothstep(-0.14, 0.56, ndl) * mix(0.45, 1.0, shadow);

        vec3 col = sunlit(uBaseColor, light);
        // Soft painterly sky-bounce fill on upper faces so shadows stay luminous
        col += uBaseColor * uSkyHorizon * (max(n.y, 0.0) * 0.14);
        col = applyWarmFireBounce(col, uBaseColor, vWorldPos, n);

        // Fresnel rim light along shoulders, cap, backpack, and props
        float rim = fresnelRim(viewDir, n, uRimPower);
        vec3 rimTint = mix(uRimColor, uSkyHorizon, uNightBlend * 0.65);
        float sunSideRim = mix(0.45, 1.1, max(ndl * 0.5 + 0.5, 0.0));
        col += rimTint * (rim * uRimStrength * sunSideRim);

        // Extra warm rim when torch/campfire illuminates back/shoulders
        if (uTorchInt > 0.01) {
          float tDist = length(uTorchPos - vWorldPos);
          float tRim = rim * clamp(1.0 - tDist / 4.5, 0.0, 1.0) * uTorchInt * 0.45;
          col += vec3(1.0, 0.62, 0.28) * tRim;
        }

        col += uEmissive * uEmissiveIntensity;
        col = applyPainterlyFog(col, vWorldPos, cameraPosition);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// ============================================================================
// Painterly Day -> Sunset -> Moonlit Night Palette Evaluator
// ============================================================================

const COL_DAY_ZENITH = new THREE.Color(0x3a77ba);
const COL_DAY_HORIZON = new THREE.Color(0xa6d1e0);
const COL_DAY_SUN = new THREE.Color(0xfff2cf);
const COL_DAY_SHADE = new THREE.Color(0x587a88);
const COL_DAY_FOG = new THREE.Color(0xaed0de);

// Refined cool-blue golden twilight (no overly harsh magenta-pink wash!)
const COL_DUSK_ZENITH = new THREE.Color(0x45608a);
const COL_DUSK_HORIZON = new THREE.Color(0xd9b89c);
const COL_DUSK_SUN = new THREE.Color(0xffdfa8);
const COL_DUSK_SHADE = new THREE.Color(0x4b6378);
const COL_DUSK_FOG = new THREE.Color(0xb6bac4);

const COL_NIGHT_ZENITH = new THREE.Color(0x0f1f3a);
const COL_NIGHT_HORIZON = new THREE.Color(0x1c3559);
const COL_NIGHT_MOON = new THREE.Color(0xa3c9f7);
const COL_NIGHT_SHADE = new THREE.Color(0x233b5c);
const COL_NIGHT_FOG = new THREE.Color(0x192e4d);

const TMP_A = new THREE.Color();

export interface AtmosphereSnapshot {
  nightBlend: number;
  sunsetBlend: number;
  dirLightColor: THREE.Color;
  dirLightIntensity: number;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
}

const SNAP_DIR_COLOR = new THREE.Color();
const SNAP_HEMI_SKY = new THREE.Color();
const SNAP_HEMI_GND = new THREE.Color();

/**
 * Evaluates crisp Ghibli/Genshin painterly daylight -> pastel sunset -> cobalt-indigo night
 * and writes directly into the shared `PainterlyEnvUniforms`.
 */
export function evaluatePainterlyAtmosphere(
  env: PainterlyEnvUniforms,
  dayTime: number,
  elapsed: number,
  hasExternalHdri: boolean
): AtmosphereSnapshot {
  env.uTime.value = elapsed;

  // Compute smooth phase weights from [0..180s] cycle (t=45s Title/Opening = crisp clear morning/day!)
  let nightBlend = 0;
  let sunsetBlend = 0;

  if (dayTime < 14) {
    // Dawn: night -> soft golden morning -> clear daylight
    const p = dayTime / 14;
    nightBlend = Math.max(0, 1 - p * 1.45);
    sunsetBlend = Math.sin(p * Math.PI) * 0.42;
  } else if (dayTime < 82) {
    // Crisp clear cerulean daylight & golden afternoon (keeps early game bright & fresh!)
    nightBlend = 0;
    sunsetBlend = Math.max(0, (dayTime - 70) / 12) * 0.25;
  } else if (dayTime < DAY_DURATION_SECONDS + 8) {
    // Refined golden-blue twilight -> moonlit nightfall (82..108s)
    const span = DAY_DURATION_SECONDS + 8 - 82;
    const p = Math.min(1, (dayTime - 82) / span);
    sunsetBlend = Math.sin(p * Math.PI) * 0.85;
    nightBlend = Math.pow(Math.max(0, (p - 0.3) / 0.7), 1.3);
  } else if (dayTime > DAY_CYCLE_SECONDS - 14) {
    // Pre-dawn transition
    const p = (dayTime - (DAY_CYCLE_SECONDS - 14)) / 14;
    nightBlend = 1 - p * 0.28;
    sunsetBlend = p * 0.32;
  } else {
    // Full cobalt-indigo moonlit night
    nightBlend = 1;
    sunsetBlend = 0;
  }

  env.uNightBlend.value = nightBlend;
  env.uSunsetBlend.value = sunsetBlend;

  // Sun/Moon arc: warm angled sun over the misty valley by day; crisp high moon at night
  const dayArc = Math.min(1, Math.max(0, dayTime / DAY_DURATION_SECONDS));
  const sunElev =
    nightBlend > 0.55
      ? 0.58 + Math.sin(dayTime * 0.02) * 0.06
      : Math.max(0.16, Math.sin(0.28 + dayArc * 2.35) * 0.72);
  const sunAzim = nightBlend > 0.55 ? -0.55 : -0.68 + dayArc * 1.45;
  const horiz = Math.sqrt(Math.max(0.05, 1 - sunElev * sunElev));
  env.uSunDir.value
    .set(Math.sin(sunAzim) * horiz, sunElev, -Math.cos(sunAzim) * horiz)
    .normalize();

  // Interpolate Zenith, Horizon, SunTint, Shade & Atmospheric Fog
  TMP_A.copy(COL_DAY_ZENITH).lerp(COL_DUSK_ZENITH, sunsetBlend);
  env.uSkyZenith.value.copy(TMP_A).lerp(COL_NIGHT_ZENITH, nightBlend);

  TMP_A.copy(COL_DAY_HORIZON).lerp(COL_DUSK_HORIZON, sunsetBlend);
  env.uSkyHorizon.value.copy(TMP_A).lerp(COL_NIGHT_HORIZON, nightBlend);

  TMP_A.copy(COL_DAY_SUN).lerp(COL_DUSK_SUN, sunsetBlend);
  env.uSunTint.value.copy(TMP_A).lerp(COL_NIGHT_MOON, nightBlend);

  TMP_A.copy(COL_DAY_SHADE).lerp(COL_DUSK_SHADE, sunsetBlend);
  env.uShade.value.copy(TMP_A).lerp(COL_NIGHT_SHADE, nightBlend);

  TMP_A.copy(COL_DAY_FOG).lerp(COL_DUSK_FOG, sunsetBlend);
  env.uFogColor.value.copy(TMP_A).lerp(COL_NIGHT_FOG, nightBlend);

  // Clean subtle distance haze (clearer in crisp daylight, slightly denser moody mist at night)
  env.uFogDensity.value = 0.0074 + sunsetBlend * 0.0014 + nightBlend * 0.0046;
  env.uWindStrength.value = 0.85 + nightBlend * 0.35;

  // Match Three.js Directional & Hemisphere lights for standard materials (Campfire/Drops/etc.)
  SNAP_DIR_COLOR.copy(env.uSunTint.value);
  SNAP_HEMI_SKY.copy(env.uSkyHorizon.value);
  SNAP_HEMI_GND.copy(env.uShade.value);

  const hdriScale = hasExternalHdri ? 0.65 : 1.0;
  return {
    nightBlend,
    sunsetBlend,
    dirLightColor: SNAP_DIR_COLOR,
    dirLightIntensity: 2.05 - nightBlend * 0.85,
    hemiSkyColor: SNAP_HEMI_SKY,
    hemiGroundColor: SNAP_HEMI_GND,
    hemiIntensity: (1.05 - nightBlend * 0.22) * hdriScale,
  };
}
