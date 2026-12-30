import * as THREE from "three";
import { GRAPHICS_PRESETS } from "../constants";
import type { GraphicsQuality, SurvivalEvent, WorldState } from "../types";
import {
  GLSL_PAINTERLY_UNIFORMS,
  type PainterlyEnvUniforms,
  bindPainterlyUniforms,
} from "./shaders/painterly";

export interface CameraShakeOffset {
  x: number;
  y: number;
  roll: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

const GPU_PARTICLE_CAPACITY = 420;
const MAX_AMBIENT_MOTES = 118;
const SHOCK_RING_POOL = 4;
const AMBIENT_SPAN_XZ = 30;
const AMBIENT_SPAN_Y = 7.2;

/**
 * Organic dual-harmonic warm firelight flicker (strictly non-shadow PointLights).
 */
export function computeFireFlicker(elapsed: number, seed: number): number {
  return (
    0.88 +
    Math.sin(elapsed * 13.5 + seed * 1.7) * 0.08 +
    Math.cos(elapsed * 22.8 - seed * 2.3) * 0.05
  );
}

/**
 * Custom GLSL GPU Particle & Game-Feel Engine for Misty Ridge:
 * - Exponential drag + gravity integrated directly in Vertex Shader (0 per-particle CPU physics)
 * - Soft circular / diamond painterly sprites with near-camera fade (eliminates square Points artifacts!)
 * - `spawnSkirtBurst` (radial ground ring + glowing shock wave) for Campfire/Fence builds, Dawn/Night & kills
 * - `spawnDirectionalBurst` for wood chips, stone splinters, pine needles, and melee sparks
 * - Continuous rising campfire/torch embers + daytime sunlit pollen <-> nighttime glowing fireflies
 * - Amplitude-capped camera shake respecting user settings
 */
export class MistyRidgeGpuParticles {
  private readonly scene: THREE.Scene;
  private quality: GraphicsQuality;
  private cameraShakeEnabled: boolean;
  private currentTime = 0;

  // 1. GPU Burst Particle Ring Buffer (drag + gravity in vertex shader)
  private readonly burstGeo: THREE.BufferGeometry;
  private readonly burstMat: THREE.ShaderMaterial;
  private readonly burstPoints: THREE.Points;
  private readonly aFrom = new Float32Array(GPU_PARTICLE_CAPACITY * 3);
  private readonly aGo = new Float32Array(GPU_PARTICLE_CAPACITY * 3);
  private readonly aMeta = new Float32Array(GPU_PARTICLE_CAPACITY * 4); // [spawnTime, life, drag, gravity]
  private readonly aStyle = new Float32Array(GPU_PARTICLE_CAPACITY * 4); // [r, g, b, size]
  private readonly aFromAttr: THREE.BufferAttribute;
  private readonly aGoAttr: THREE.BufferAttribute;
  private readonly aMetaAttr: THREE.BufferAttribute;
  private readonly aStyleAttr: THREE.BufferAttribute;
  private burstCursor = 0;
  private burstDirty = false;
  private emberSpawnAccum = 0;

  // 2. Ground Shock-Wave Rings for `spawnSkirtBurst`
  private readonly ringGeo: THREE.RingGeometry;
  private readonly shockRings: ShockRing[] = [];

  // 3. Ambient Daytime Sunlit Pollen <-> Nighttime Glowing Fireflies (circular soft sprites!)
  private readonly ambientGeo: THREE.BufferGeometry;
  private readonly ambientMat: THREE.ShaderMaterial;
  private readonly ambientPoints: THREE.Points;
  private readonly uAmbientCenter = { value: new THREE.Vector3(0, 0, 0) };

  // 4. Short amplitude-capped camera shake + zero-allocation scratch objects
  private shakeIntensity = 0;
  private shakeTimer = 0;
  private shakeDuration = 0.14;
  private shakeSeed = 0;
  private readonly tmpColor = new THREE.Color();
  private readonly tmpShake: CameraShakeOffset = { x: 0, y: 0, roll: 0 };

  constructor(
    scene: THREE.Scene,
    env: PainterlyEnvUniforms,
    quality: GraphicsQuality,
    cameraShakeEnabled: boolean
  ) {
    this.scene = scene;
    this.quality = quality;
    this.cameraShakeEnabled = cameraShakeEnabled;

    // 1. GPU Drag/Gravity Burst Buffer
    // Initialize spawnTime far in the past so unused slots render invisible
    for (let i = 0; i < GPU_PARTICLE_CAPACITY; i++) {
      this.aMeta[i * 4] = -1000;
      this.aMeta[i * 4 + 1] = 0.1;
      this.aMeta[i * 4 + 2] = 1.0;
      this.aMeta[i * 4 + 3] = 0;
    }

    this.burstGeo = new THREE.BufferGeometry();
    // Dummy base position attribute required by WebGL vertex stream
    this.burstGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(GPU_PARTICLE_CAPACITY * 3), 3)
    );
    this.aFromAttr = new THREE.BufferAttribute(this.aFrom, 3);
    this.aGoAttr = new THREE.BufferAttribute(this.aGo, 3);
    this.aMetaAttr = new THREE.BufferAttribute(this.aMeta, 4);
    this.aStyleAttr = new THREE.BufferAttribute(this.aStyle, 4);
    this.aFromAttr.setUsage(THREE.DynamicDrawUsage);
    this.aGoAttr.setUsage(THREE.DynamicDrawUsage);
    this.aMetaAttr.setUsage(THREE.DynamicDrawUsage);
    this.aStyleAttr.setUsage(THREE.DynamicDrawUsage);

    this.burstGeo.setAttribute("aFrom", this.aFromAttr);
    this.burstGeo.setAttribute("aGo", this.aGoAttr);
    this.burstGeo.setAttribute("aMeta", this.aMetaAttr);
    this.burstGeo.setAttribute("aStyle", this.aStyleAttr);

    this.burstMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: bindPainterlyUniforms(env, {}, false),
      vertexShader: /* glsl */ `
        ${GLSL_PAINTERLY_UNIFORMS}

        attribute vec3 aFrom;
        attribute vec3 aGo;
        attribute vec4 aMeta;  // x=spawnTime, y=life, z=drag, w=gravity
        attribute vec4 aStyle; // rgb=hdrColor, w=size

        varying vec3 vColor;
        varying float vAlpha;
        varying float vViewDist;

        void main() {
          float age = uTime - aMeta.x;
          float life = aMeta.y;
          if (age < 0.0 || age > life || life <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            vColor = vec3(0.0);
            vViewDist = 100.0;
            return;
          }

          float drag = aMeta.z;
          float gravity = aMeta.w;
          // Exact analytical integration of exponential drag + gravity on GPU
          float dragFactor = (1.0 - exp(-drag * age)) / max(drag, 0.001);
          vec3 worldPos = aFrom + aGo * dragFactor + vec3(0.0, 0.5 * gravity * age * age, 0.0);

          vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
          float viewDist = max(0.25, -mvPos.z);
          float normAge = clamp(age / life, 0.0, 1.0);
          float scaleEnvelope = sin(min(1.0, normAge * 5.0) * 1.570796) * (1.0 - normAge * 0.88);

          vColor = aStyle.rgb;
          vAlpha = 1.0 - smoothstep(0.55, 1.0, normAge);
          vViewDist = viewDist;

          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = clamp((aStyle.w * scaleEnvelope * 280.0) / viewDist, 1.5, 42.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vViewDist;

        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 p = gl_PointCoord - 0.5;
          float dist = length(p);
          if (dist > 0.5) discard;

          // Soft circular painterly orb + near-camera fade so particles never blob on lens
          float core = smoothstep(0.5, 0.08, dist);
          float nearFade = smoothstep(0.95, 2.2, vViewDist);
          float alpha = core * vAlpha * nearFade;
          if (alpha <= 0.01) discard;

          gl_FragColor = vec4(vColor, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.burstPoints = new THREE.Points(this.burstGeo, this.burstMat);
    this.burstPoints.frustumCulled = false;
    this.scene.add(this.burstPoints);

    // 2. Ground Shock-Wave Rings Pool
    this.ringGeo = new THREE.RingGeometry(0.76, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < SHOCK_RING_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffc86b,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockRings.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.55,
        maxRadius: 3.5,
      });
    }

    // 3. Ambient Daytime Sunlit Pollen <-> Nighttime Glowing Fireflies (100% circular, near-camera faded!)
    const ambPositions = new Float32Array(MAX_AMBIENT_MOTES * 3);
    const ambSeeds = new Float32Array(MAX_AMBIENT_MOTES * 3);
    for (let i = 0; i < MAX_AMBIENT_MOTES; i++) {
      ambPositions[i * 3] = (Math.random() - 0.5) * AMBIENT_SPAN_XZ;
      ambPositions[i * 3 + 1] = 0.4 + Math.random() * AMBIENT_SPAN_Y;
      ambPositions[i * 3 + 2] = (Math.random() - 0.5) * AMBIENT_SPAN_XZ;
      ambSeeds[i * 3] = Math.random() * Math.PI * 2;
      ambSeeds[i * 3 + 1] = 0.65 + Math.random() * 0.9;
      ambSeeds[i * 3 + 2] = Math.random();
    }

    this.ambientGeo = new THREE.BufferGeometry();
    this.ambientGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(ambPositions, 3)
    );
    this.ambientGeo.setAttribute(
      "aSeed",
      new THREE.BufferAttribute(ambSeeds, 3)
    );

    this.ambientMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: bindPainterlyUniforms(
        env,
        {
          uCenter: this.uAmbientCenter,
        },
        false
      ),
      vertexShader: /* glsl */ `
        ${GLSL_PAINTERLY_UNIFORMS}

        attribute vec3 aSeed;
        uniform vec3 uCenter;

        varying float vPulse;
        varying float vViewDist;
        varying float vTone;

        void main() {
          float spanXZ = ${AMBIENT_SPAN_XZ.toFixed(1)};
          float halfXZ = spanXZ * 0.5;
          float spanY = ${AMBIENT_SPAN_Y.toFixed(1)};

          // Gentle floating drift wrapped seamlessly around uCenter on GPU
          vec3 drifted = position;
          drifted.x += sin(uTime * 0.45 * aSeed.y + aSeed.x) * 1.45 + uTime * 0.18;
          drifted.y += cos(uTime * 0.65 * aSeed.y + aSeed.x * 1.7) * 0.55;
          drifted.z += cos(uTime * 0.38 * aSeed.y - aSeed.x) * 1.45;

          vec3 wrapped;
          wrapped.x = uCenter.x + mod(drifted.x - uCenter.x + halfXZ, spanXZ) - halfXZ;
          wrapped.z = uCenter.z + mod(drifted.z - uCenter.z + halfXZ, spanXZ) - halfXZ;
          wrapped.y = uCenter.y + 0.35 + mod(drifted.y, spanY);

          vec4 mvPos = viewMatrix * vec4(wrapped, 1.0);
          float viewDist = max(0.3, -mvPos.z);

          vPulse = 0.55 + 0.45 * sin(uTime * (2.4 + aSeed.y * 1.8) + aSeed.x * 3.1);
          vViewDist = viewDist;
          vTone = aSeed.z;

          float baseSize = mix(0.11, 0.16, uNightBlend) * (0.75 + aSeed.z * 0.55);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = clamp((baseSize * 210.0) / viewDist, 2.0, 14.0);
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_PAINTERLY_UNIFORMS}

        varying float vPulse;
        varying float vViewDist;
        varying float vTone;

        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          if (d > 0.5) discard;

          // Smooth circular halo + strict near-camera clear zone (NO grey squares on lens!)
          float circle = smoothstep(0.5, 0.06, d);
          float nearFade = smoothstep(2.4, 5.2, vViewDist);
          float farFade = smoothstep(21.0, 12.0, vViewDist);

          // Day: sunlit warm pollen dust; Night: gentle glowing yellow-green fireflies
          vec3 pollenCol = mix(vec3(1.0, 0.96, 0.80), vec3(0.95, 0.98, 1.0), vTone);
          vec3 fireflyCol = mix(vec3(1.25, 1.55, 0.45), vec3(0.68, 1.48, 0.95), vTone) * (0.7 + vPulse * 0.65);
          vec3 col = mix(pollenCol, fireflyCol, uNightBlend);

          float dayAlpha = 0.34 * (0.7 + vPulse * 0.3);
          float nightAlpha = 0.85 * vPulse;
          float alpha = circle * nearFade * farFade * mix(dayAlpha, nightAlpha, uNightBlend);
          if (alpha <= 0.01) discard;

          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.ambientPoints = new THREE.Points(this.ambientGeo, this.ambientMat);
    this.ambientPoints.frustumCulled = false;
    this.scene.add(this.ambientPoints);

    this.applyQuality();
  }

  public setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    this.applyQuality();
  }

  public setCameraShakeEnabled(enabled: boolean): void {
    this.cameraShakeEnabled = enabled;
    if (!enabled) {
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
    }
  }

  private applyQuality(): void {
    const count = Math.min(
      MAX_AMBIENT_MOTES,
      GRAPHICS_PRESETS[this.quality].dustCount
    );
    this.ambientGeo.setDrawRange(0, count);
    this.ambientPoints.visible = count > 0;
  }

  private emitGpuParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    drag: number,
    gravity: number,
    r: number,
    g: number,
    b: number,
    size: number
  ): void {
    const idx = this.burstCursor;
    this.burstCursor = (this.burstCursor + 1) % GPU_PARTICLE_CAPACITY;

    const i3 = idx * 3;
    this.aFrom[i3] = x;
    this.aFrom[i3 + 1] = y;
    this.aFrom[i3 + 2] = z;

    this.aGo[i3] = vx;
    this.aGo[i3 + 1] = vy;
    this.aGo[i3 + 2] = vz;

    const i4 = idx * 4;
    this.aMeta[i4] = this.currentTime;
    this.aMeta[i4 + 1] = life;
    this.aMeta[i4 + 2] = drag;
    this.aMeta[i4 + 3] = gravity;

    this.aStyle[i4] = r;
    this.aStyle[i4 + 1] = g;
    this.aStyle[i4 + 2] = b;
    this.aStyle[i4 + 3] = size;

    this.burstDirty = true;
  }

  /**
   * Radial ground skirt burst + glowing shock wave ring (building structures, night/dawn, heavy hits).
   */
  public spawnSkirtBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    baseCount = 24,
    ringRadius = 3.2,
    hdrBoost = 1.45
  ): void {
    const scale = GRAPHICS_PRESETS[this.quality].particleScale;
    const count = Math.max(8, Math.round(baseCount * scale));
    this.tmpColor.setHex(colorHex);
    const cr = this.tmpColor.r * hdrBoost;
    const cg = this.tmpColor.g * hdrBoost;
    const cb = this.tmpColor.b * hdrBoost;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const spd = 2.6 + Math.random() * 2.8;
      this.emitGpuParticle(
        x + Math.cos(ang) * 0.25,
        y + 0.14,
        z + Math.sin(ang) * 0.25,
        Math.cos(ang) * spd,
        1.1 + Math.random() * 1.45,
        Math.sin(ang) * spd,
        0.55 + Math.random() * 0.32,
        2.9,
        -4.2,
        cr,
        cg,
        cb,
        0.16 + Math.random() * 0.1
      );
    }

    // Activate pooled shock wave ring on ground
    for (let i = 0; i < this.shockRings.length; i++) {
      const ring = this.shockRings[i];
      if (!ring.active) {
        ring.active = true;
        ring.life = 0;
        ring.maxLife = 0.52;
        ring.maxRadius = ringRadius;
        ring.mat.color.setHex(colorHex);
        ring.mat.opacity = 0.72;
        ring.mesh.position.set(x, y + 0.08, z);
        ring.mesh.scale.setScalar(0.25);
        ring.mesh.visible = true;
        break;
      }
    }
  }

  /**
   * Directional burst for chopping wood chips, foliage leaves, stone splinters, and combat impacts.
   */
  public spawnDirectionalBurst(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    colorHex: number,
    baseCount = 14,
    speed = 3.8,
    hdrBoost = 1.0
  ): void {
    const scale = GRAPHICS_PRESETS[this.quality].particleScale;
    const count = Math.max(4, Math.round(baseCount * scale));
    this.tmpColor.setHex(colorHex);
    const cr = this.tmpColor.r * hdrBoost;
    const cg = this.tmpColor.g * hdrBoost;
    const cb = this.tmpColor.b * hdrBoost;

    for (let i = 0; i < count; i++) {
      const spreadA = Math.random() * Math.PI * 2;
      const spreadR = 0.5 + Math.random() * 1.15;
      const vx = dirX * speed + Math.cos(spreadA) * spreadR * 1.8;
      const vy = dirY * speed + 1.4 + Math.random() * 2.4;
      const vz = dirZ * speed + Math.sin(spreadA) * spreadR * 1.8;
      this.emitGpuParticle(
        x + (Math.random() - 0.5) * 0.24,
        y + (Math.random() - 0.5) * 0.2,
        z + (Math.random() - 0.5) * 0.24,
        vx,
        vy,
        vz,
        0.38 + Math.random() * 0.34,
        1.8,
        -11.5,
        cr,
        cg,
        cb,
        0.13 + Math.random() * 0.09
      );
    }
  }

  public handleEvents(events: SurvivalEvent[]): void {
    for (const ev of events) {
      if (ev.type === "CHOP") {
        this.spawnDirectionalBurst(
          ev.x,
          ev.y,
          ev.z,
          0,
          0.55,
          0,
          0xd4a46a,
          ev.heavy ? 22 : 14,
          ev.heavy ? 2.8 : 2.2,
          1.0
        );
        this.triggerShake(ev.heavy ? 0.048 : 0.03, ev.heavy ? 0.13 : 0.1);
      } else if (ev.type === "MINE") {
        this.spawnDirectionalBurst(
          ev.x,
          ev.y,
          ev.z,
          0,
          0.6,
          0,
          ev.effective ? 0xffd56b : 0x9ca3af,
          ev.effective ? 18 : 8,
          ev.effective ? 3.2 : 1.9,
          ev.effective ? 1.85 : 1.0
        );
        this.triggerShake(ev.effective ? 0.04 : 0.02, 0.1);
      } else if (ev.type === "TREE_FALL") {
        this.spawnDirectionalBurst(ev.x, ev.y + 1.2, ev.z, 0, 0.7, 0, 0x5ca94b, 20, 2.6, 1.0);
        this.triggerShake(0.048, 0.2);
      } else if (ev.type === "BUILD") {
        const tint =
          ev.kind === "CAMPFIRE" || ev.kind === "FURNACE" ? 0xffa63a : 0x7fd17a;
        this.spawnSkirtBurst(
          ev.x,
          ev.y,
          ev.z,
          tint,
          26,
          ev.kind === "CAMPFIRE" ? 3.8 : 2.8,
          1.55
        );
      } else if (ev.type === "PARRY") {
        // Brilliant golden spark shower + shock ring on Timed Parry!
        this.spawnDirectionalBurst(ev.x, ev.y, ev.z, 0, 0.8, 0, 0xffe26b, 28, 3.9, 2.2);
        this.spawnSkirtBurst(ev.x, ev.y - 0.85, ev.z, 0xffd147, 18, 2.6, 1.9);
        this.triggerShake(0.068, 0.14);
      } else if (ev.type === "BLOCK_HIT") {
        this.spawnDirectionalBurst(
          ev.x,
          ev.y,
          ev.z,
          0,
          0.55,
          0,
          ev.hasShield ? 0xcbd5e1 : 0xd9a86c,
          14,
          2.6,
          1.35
        );
        this.triggerShake(0.042, 0.11);
      } else if (ev.type === "MONSTER_WINDUP") {
        this.spawnDirectionalBurst(ev.x, ev.y, ev.z, 0, 0.5, 0, 0xff6229, 10, 1.6, 1.85);
      } else if (ev.type === "TRAP_TRIGGER") {
        this.spawnDirectionalBurst(ev.x, ev.y, ev.z, 0, 0.65, 0, 0xef4444, 10, 2.1, 1.3);
      } else if (ev.type === "REFUEL") {
        this.triggerShake(0.02, 0.08);
      } else if (ev.type === "FENCE_HIT") {
        this.spawnDirectionalBurst(ev.x, ev.y, ev.z, 0, 0.5, 0, 0xc29258, 12, 2.1, 1.0);
      } else if (ev.type === "FENCE_BROKEN") {
        this.triggerShake(0.042, 0.14);
      } else if (ev.type === "MONSTER_HIT") {
        const tint = ev.riposte ? 0xffd652 : ev.heavy ? 0xff8042 : 0xff5a52;
        this.spawnDirectionalBurst(
          ev.x,
          ev.y,
          ev.z,
          0,
          0.6,
          0,
          tint,
          ev.riposte || ev.heavy ? 22 : 14,
          ev.riposte ? 3.4 : 2.5,
          ev.riposte ? 1.9 : 1.4
        );
        this.triggerShake(ev.riposte || ev.heavy ? 0.068 : 0.048, 0.14);
      } else if (ev.type === "MONSTER_DEAD") {
        this.spawnSkirtBurst(ev.x, ev.y - 0.8, ev.z, 0xff7043, 24, 3.0, 1.65);
        this.triggerShake(0.068, 0.16);
      } else if (ev.type === "PLAYER_HURT" && ev.cause === "MONSTER") {
        this.triggerShake(0.095, 0.22);
      }
    }
  }

  public triggerShake(intensity: number, duration: number): void {
    if (!this.cameraShakeEnabled) return;
    const clamped = Math.min(0.11, Math.max(0, intensity));
    if (clamped >= this.shakeIntensity || this.shakeTimer <= 0.02) {
      this.shakeIntensity = clamped;
      this.shakeDuration = Math.max(0.06, duration);
      this.shakeTimer = this.shakeDuration;
      this.shakeSeed += 13.7;
    }
  }

  public sampleCameraShake(dt: number): CameraShakeOffset {
    if (!this.cameraShakeEnabled || this.shakeTimer <= 0) {
      this.tmpShake.x = 0;
      this.tmpShake.y = 0;
      this.tmpShake.roll = 0;
      return this.tmpShake;
    }
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    const decay = this.shakeTimer / this.shakeDuration;
    const amp = this.shakeIntensity * decay * decay;
    const t = this.shakeSeed + (this.shakeDuration - this.shakeTimer) * 58;
    this.tmpShake.x = Math.sin(t * 1.3) * amp;
    this.tmpShake.y = Math.cos(t * 1.9) * amp * 0.78;
    this.tmpShake.roll = Math.sin(t * 1.1) * amp * 0.18;
    return this.tmpShake;
  }

  public update(
    state: WorldState,
    torchWorldPos: THREE.Vector3,
    torchLit: boolean,
    elapsed: number,
    dt: number
  ): void {
    this.currentTime = elapsed;
    this.uAmbientCenter.value.set(state.player.x, state.player.y, state.player.z);

    // Emit rising HDR campfire & handheld torch embers into GPU burst buffer
    const scale = GRAPHICS_PRESETS[this.quality].particleScale;
    const emberInterval = scale <= 0.45 ? 0.22 : 0.085 / scale;
    this.emberSpawnAccum += dt;
    if (this.emberSpawnAccum >= emberInterval) {
      this.emberSpawnAccum = 0;
      for (let i = 0; i < state.structures.length; i++) {
        const s = state.structures[i];
        if (s.kind === "CAMPFIRE" && s.fuel > 0) {
          this.emitGpuParticle(
            s.x + (Math.random() - 0.5) * 0.42,
            s.y + 0.42,
            s.z + (Math.random() - 0.5) * 0.42,
            (Math.random() - 0.5) * 0.75,
            1.45 + Math.random() * 1.25,
            (Math.random() - 0.5) * 0.75,
            0.95 + Math.random() * 0.85,
            0.85,
            0.35, // Gentle upward thermal buoyancy
            2.1,
            1.15,
            0.28,
            0.13 + Math.random() * 0.07
          );
        }
      }
      if (torchLit) {
        this.emitGpuParticle(
          torchWorldPos.x + (Math.random() - 0.5) * 0.14,
          torchWorldPos.y + 0.08,
          torchWorldPos.z + (Math.random() - 0.5) * 0.14,
          (Math.random() - 0.5) * 0.45,
          0.95 + Math.random() * 0.7,
          (Math.random() - 0.5) * 0.45,
          0.65 + Math.random() * 0.45,
          1.2,
          0.25,
          2.0,
          1.2,
          0.3,
          0.09 + Math.random() * 0.05
        );
      }
    }

    // Upload GPU ring buffer only when new particles were emitted
    if (this.burstDirty) {
      this.burstDirty = false;
      this.aFromAttr.needsUpdate = true;
      this.aGoAttr.needsUpdate = true;
      this.aMetaAttr.needsUpdate = true;
      this.aStyleAttr.needsUpdate = true;
    }

    // Animate expanding ground shock-wave rings
    for (let i = 0; i < this.shockRings.length; i++) {
      const ring = this.shockRings[i];
      if (!ring.active) continue;
      ring.life += dt;
      if (ring.life >= ring.maxLife) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      const p = ring.life / ring.maxLife;
      const eased = 1 - Math.pow(1 - p, 2.5);
      ring.mesh.scale.setScalar(0.25 + eased * ring.maxRadius);
      ring.mat.opacity = (1 - p) * 0.68;
    }
  }

  public dispose(): void {
    this.scene.remove(this.burstPoints);
    this.scene.remove(this.ambientPoints);
    this.burstGeo.dispose();
    this.burstMat.dispose();
    this.ambientGeo.dispose();
    this.ambientMat.dispose();

    for (const r of this.shockRings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    this.ringGeo.dispose();
  }
}
