import * as THREE from "three";
import {
  GLSL_NOISE_HELPERS,
  GLSL_PAINTERLY_UNIFORMS,
  type PainterlyEnvUniforms,
  bindPainterlyUniforms,
} from "./shaders/painterly";

export interface PainterlySkySystem {
  dome: THREE.Mesh;
  mountainRing: THREE.Mesh;
  updateCameraPosition: (camPos: THREE.Vector3) => void;
  dispose: () => void;
}

/**
 * Procedural Painterly Sky Dome + Distant Misty Mountain Ridge Silhouette Ring.
 * - Replaces flat sepia background & heavy fog box completely
 * - Day: clear cerulean zenith (#3d78b8) -> turquoise-mist horizon (#a9d2e0) + creamy fBM clouds + warm solar glow
 * - Sunset: pastel lavender zenith + soft peach-apricot horizon band
 * - Night: deep cobalt-indigo sky (#0f1f3a) + silver moon disc + delicate twinkling starfield
 */
export function createPainterlySky(
  env: PainterlyEnvUniforms
): PainterlySkySystem {
  // 1. Sky Dome Sphere (follows camera seamlessly, never writes depth; radius 450 covers expanded 108m map & Hanoi skyline)
  const domeGeo = new THREE.SphereGeometry(450, 36, 22);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms: bindPainterlyUniforms(env, {}, false),
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${GLSL_NOISE_HELPERS}
      ${GLSL_PAINTERLY_UNIFORMS}

      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);

        // Smooth Ghibli vertical sky gradient (zenith -> luminous misty horizon)
        float horizonCurve = pow(1.0 - h, 2.15);
        vec3 sky = mix(uSkyZenith, uSkyHorizon, horizonCurve);

        // Soft golden horizon glow toward sun without washing daytime sky pink
        float sunCos = max(dot(d, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunCos, 6.0) * (1.0 - uNightBlend * 0.75);
        vec3 warmHalo = mix(vec3(1.0, 0.95, 0.80), vec3(0.98, 0.78, 0.56), uSunsetBlend);
        sky += warmHalo * sunGlow * (0.26 + uSunsetBlend * 0.16);

        // Crisp sun disc by day / cool silver moon disc at night (below Bloom overdrive)
        float disc = smoothstep(0.9978, 0.9993, sunCos);
        vec3 celestialColor = mix(vec3(1.05, 0.98, 0.84), vec3(0.88, 0.95, 1.08), uNightBlend);
        sky = mix(sky, celestialColor, disc * 0.92);

        // Painterly drifting fBM cloud puffs across upper hemisphere
        if (d.y > 0.03) {
          vec2 cloudUv = d.xz / (d.y + 0.26) * 1.45 + vec2(uTime * 0.012, -uTime * 0.007);
          float baseNoise = fbm2(cloudUv);
          float detailNoise = fbm2(cloudUv * 2.35 + vec2(4.2, -3.1));
          float cloudShape = baseNoise * 0.72 + detailNoise * 0.28;
          float cloudMask = smoothstep(0.50, 0.73, cloudShape) * smoothstep(0.03, 0.24, d.y);

          // Sample slightly toward sun for painterly top-lit creamy clouds vs cool shadow bellies
          vec2 sunShift = normalize(uSunDir.xz + vec2(0.001)) * 0.14;
          float litSample = fbm2(cloudUv + sunShift);
          float cloudLight = smoothstep(0.36, 0.72, cloudShape - (litSample - baseNoise) * 1.15);

          vec3 dayCloudLit = vec3(0.99, 0.99, 0.96);
          vec3 dayCloudShade = mix(vec3(0.68, 0.82, 0.91), vec3(0.66, 0.70, 0.80), uSunsetBlend);
          vec3 duskCloudLit = vec3(0.98, 0.89, 0.78);
          vec3 nightCloudLit = vec3(0.24, 0.37, 0.54);
          vec3 nightCloudShade = vec3(0.11, 0.20, 0.34);

          vec3 cLit = mix(mix(dayCloudLit, duskCloudLit, uSunsetBlend), nightCloudLit, uNightBlend);
          vec3 cShade = mix(dayCloudShade, nightCloudShade, uNightBlend);
          vec3 cloudCol = mix(cShade, cLit, cloudLight);

          // Soft sunlit rim on cloud edges facing sun
          cloudCol += warmHalo * pow(sunCos, 4.0) * 0.18 * (1.0 - uNightBlend);
          sky = mix(sky, cloudCol, cloudMask * mix(0.86, 0.52, uNightBlend));
        }

        // Delicate twinkling starfield at night (high sky only)
        if (uNightBlend > 0.15 && d.y > 0.08) {
          vec2 starGrid = floor(d.xz / (d.y + 0.35) * 95.0);
          float starRand = hash21(starGrid);
          if (starRand > 0.992) {
            float twinkle = 0.55 + 0.45 * sin(uTime * (2.2 + fract(starRand * 71.0) * 3.0) + starRand * 40.0);
            float starAlpha = smoothstep(0.15, 0.85, uNightBlend) * smoothstep(0.08, 0.35, d.y) * twinkle;
            sky += vec3(0.85, 0.92, 1.0) * starAlpha * 0.75;
          }
        }

        // Height-based lower horizon atmospheric mist band matching ground fog smoothly
        float lowerMist = smoothstep(0.14, -0.06, d.y);
        sky = mix(sky, uFogColor, lowerMist * 0.88);

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;

  // 2. Distant Layered Misty Highland Ridge Silhouette Ring (behind expanded Hanoi skyline at r = 340..360)
  const ridgeGeo = new THREE.CylinderGeometry(340, 360, 74, 72, 1, true);
  const posAttr = ridgeGeo.getAttribute("position");
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const ang = Math.atan2(vz, vx);
    if (vy > 0) {
      // Lower northern vista (-Z, around ang = -PI/2) gently so distant Hanoi skyline reads cleanly
      const northOpen = Math.exp(-Math.pow(Math.sin(ang) + 1.0, 2.0) * 3.2);
      const peakA = Math.sin(ang * 5.0 + 0.7) * 12.5;
      const peakB = Math.cos(ang * 11.0 - 1.3) * 6.2;
      const peakC = Math.sin(ang * 19.0 + 2.1) * 2.8;
      const ridgeHeight = (22 + peakA + peakB + peakC) * (1.0 - northOpen * 0.62);
      posAttr.setY(i, ridgeHeight - 7);
    } else {
      posAttr.setY(i, -32);
    }
  }
  ridgeGeo.computeVertexNormals();

  const ridgeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: true,
    transparent: false,
    uniforms: bindPainterlyUniforms(env, {}, false),
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying float vElev;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vElev = clamp((position.y + 18.0) / 38.0, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${GLSL_PAINTERLY_UNIFORMS}
      varying vec3 vWorldPos;
      varying float vElev;

      void main() {
        // Cool misty blue-pine distant ridge silhouette with valley mist fading bottom -> top
        vec3 ridgeDay = vec3(0.30, 0.48, 0.53);
        vec3 ridgeDusk = vec3(0.38, 0.36, 0.52);
        vec3 ridgeNight = vec3(0.08, 0.16, 0.28);
        vec3 baseCol = mix(mix(ridgeDay, ridgeDusk, uSunsetBlend), ridgeNight, uNightBlend);

        vec3 col = mix(uFogColor, baseCol, smoothstep(0.08, 0.85, vElev) * 0.65);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mountainRing = new THREE.Mesh(ridgeGeo, ridgeMat);
  mountainRing.frustumCulled = false;

  return {
    dome,
    mountainRing,
    updateCameraPosition: (camPos: THREE.Vector3) => {
      dome.position.copy(camPos);
    },
    dispose: () => {
      domeGeo.dispose();
      domeMat.dispose();
      ridgeGeo.dispose();
      ridgeMat.dispose();
    },
  };
}
