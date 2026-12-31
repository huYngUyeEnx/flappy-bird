import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  GRAPHICS_PRESETS,
  MS_TO_KMH,
  getPlayableBeastSpec,
} from "../constants";
import { sampleTrackAt } from "../engine/splineTrack";
import type {
  GraphicsQuality,
  PlayableBeastId,
  RaceEvent,
  RaceState,
  SplineSample,
} from "../types";
import type { BeastVisualController } from "./beastFactory";
import {
  type LoadedBeastPack,
  instantiateBeastController,
  loadExternalBeastPack,
} from "./beastLoader";
import { renderBeastThumbnails } from "./beastThumbnails";
import { type BiomePropsSystem, createBiomePropsSystem } from "./biomeProps";
import { type SkyAndWaterSystem, createSkyAndWaterSystem } from "./skyAndWater";
import { type SpeedVfxSystem, createSpeedVfxSystem } from "./speedVfx";
import { type TrackVisualSystem, createTrackVisualSystem } from "./trackBuilder";

// ============================================================================
// BeastRushScene — Pure Three.js Renderer (Zero React Re-Renders, Zero Per-Frame Allocs)
//  - Half-res UnrealBloomPass (off on `low`), strict DPR guard (1.0 / 1.5 / 1.75)
//  - 1 DirectionalLight shadow caster + HemisphereLight (0 PointLight castShadow!)
//  - Dynamic Spline Chase Camera with FOV Warp (62 -> 86 deg) & 0.45s Ultimate Close-Up!
//  - Hot-swappable Plug-and-Play `.glb` Rigged Beast Support via SkeletonUtils.clone()
// ============================================================================

export class BeastRushScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fogColor = new THREE.Color(0xa6d4f7);
  private readonly fogDensity = 0.00135;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private quality: GraphicsQuality;

  private readonly skyWater: SkyAndWaterSystem;
  private readonly trackVisual: TrackVisualSystem;
  private biomeProps: BiomePropsSystem;
  private readonly speedVfx: SpeedVfxSystem;

  private externalPack: LoadedBeastPack | null = null;
  private packPromise: Promise<LoadedBeastPack> | null = null;
  private readonly onExternalAssetsReady?: (
    active: boolean,
    thumbnails: Partial<Record<PlayableBeastId, string>>
  ) => void;
  private readonly onBeastSlotLoadingChange?: (
    slot: PlayableBeastId,
    loading: boolean
  ) => void;
  private latestState: RaceState;
  private beastControllers: BeastVisualController[] = [];
  private disposed = false;
  private elapsed = 0;

  // Persistent Zero-Allocation Scratch Objects for Hot Render Loop
  private readonly tmpSample: SplineSample = {
    s: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0,
    ux: 0, uy: 1, uz: 0, curvature: 0, biome: "FOREST_HILLS",
  };
  private readonly tmpPlayerPos = new THREE.Vector3();
  private readonly tmpPlayerFwd = new THREE.Vector3(0, 0, -1);
  private readonly tmpPlayerRight = new THREE.Vector3(1, 0, 0);
  private readonly tmpCamTargetPos = new THREE.Vector3();
  private readonly tmpCamLookAt = new THREE.Vector3();
  private readonly tmpCamSmoothPos = new THREE.Vector3();
  private readonly tmpCamSmoothLook = new THREE.Vector3();
  private readonly tmpBasisMat = new THREE.Matrix4();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpBurstPos = new THREE.Vector3();
  private cameraInitialized = false;
  private currentFov = 62;
  /** Interactive horizontal turntable offset (rad) on Title Showcase screen */
  private titleOrbitYaw = 0.54;
  private titleOrbitAutoSpin = true;

  constructor(
    container: HTMLElement,
    initialState: RaceState,
    quality: GraphicsQuality,
    onExternalAssetsReady?: (
      active: boolean,
      thumbnails: Partial<Record<PlayableBeastId, string>>
    ) => void,
    onBeastSlotLoadingChange?: (
      slot: PlayableBeastId,
      loading: boolean
    ) => void
  ) {
    this.container = container;
    this.quality = quality;
    this.latestState = initialState;
    this.onExternalAssetsReady = onExternalAssetsReady;
    this.onBeastSlotLoadingChange = onBeastSlotLoadingChange;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const preset = GRAPHICS_PRESETS[quality];

    this.renderer = new THREE.WebGLRenderer({
      antialias: quality !== "low",
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio)
    );
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(this.fogColor.getHex(), this.fogDensity);

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.25, 1100);

    // 1. Sky Dome, Procedural PMREM Environment (applied ONLY to wet road deck, NOT hills/fur!) & Turquoise Ocean
    this.skyWater = createSkyAndWaterSystem(
      this.renderer,
      initialState.track,
      this.fogColor,
      this.fogDensity
    );
    this.scene.add(
      this.skyWater.skyMesh,
      this.skyWater.oceanMesh,
      this.skyWater.landmarkGroup
    );

    // 2. Single Crisp Daylight DirectionalLight + Balanced Hemisphere Bounce (0 PointLight shadows!)
    this.hemiLight = new THREE.HemisphereLight(0x8fd0ff, 0x4f7a5e, 0.95);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff5dc, 1.8);
    this.dirLight.castShadow = preset.shadowsEnabled;
    this.dirLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 140;
    this.dirLight.shadow.camera.left = -32;
    this.dirLight.shadow.camera.right = 32;
    this.dirLight.shadow.camera.top = 32;
    this.dirLight.shadow.camera.bottom = -32;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight, this.dirLight.target);

    // 3. Track Ribbon (Wet Asphalt), Ocean Bridge, Finish Arch & Sliding-Window Rings/Orbs/Obstacles
    this.trackVisual = createTrackVisualSystem(
      initialState.track,
      this.skyWater.envMap
    );
    this.scene.add(this.trackVisual.root);

    // 4. Painterly Hills, Green & Sakura Trees (Alpha Rosette Cards) + GPU Falling Petals
    this.biomeProps = createBiomePropsSystem(
      initialState.track,
      quality,
      this.skyWater.sunDir,
      this.fogColor,
      this.fogDensity
    );
    this.scene.add(this.biomeProps.root);

    // 5. High-Speed VFX (Fullscreen Radial Speed Lines + Ultimate Vortex + Burst Particles)
    this.speedVfx = createSpeedVfxSystem();
    this.scene.add(this.speedVfx.worldGroup);

    // 6. Instantiate 6 Racer Beasts (Instant Procedural Rig; seamlessly upgrades if external GLBs load!)
    this.rebuildBeastControllers(initialState, null);

    // 7. Post-processing Composer with Half-Res UnrealBloomPass (off on `low`)
    this.setupComposer(width, height);

    // Emit instant procedural 3D thumbnails ONLY for lightweight base beasts while GLBs load
    const initialSlot = initialState.racers[0].modelSlot;
    const initialSlots: PlayableBeastId[] = Array.from(
      new Set<PlayableBeastId>(["wolf", "phoenix", initialSlot])
    );
    const fallbackThumbs = renderBeastThumbnails(
      this.renderer,
      null,
      this.skyWater.sunDir,
      ["wolf", "phoenix"]
    );
    this.onExternalAssetsReady?.(false, fallbackThumbs);

    // 8. Async External Pack Preload (ONLY wolf + phoenix + saved selection -> ~5.73 MB initial payload!)
    for (let i = 0; i < initialSlots.length; i++) {
      this.onBeastSlotLoadingChange?.(initialSlots[i], true);
    }
    this.packPromise = loadExternalBeastPack(initialSlots).then((pack) => {
      for (let i = 0; i < initialSlots.length; i++) {
        this.onBeastSlotLoadingChange?.(initialSlots[i], false);
      }
      if (this.disposed) {
        pack.dispose();
        return pack;
      }
      this.externalPack = pack;
      if (pack.hasAnyExternal) {
        this.rebuildBeastControllers(this.latestState, pack);
        const loadedThumbs = renderBeastThumbnails(
          this.renderer,
          pack,
          this.skyWater.sunDir,
          initialSlots
        );
        this.onExternalAssetsReady?.(true, loadedThumbs);
      } else {
        this.onExternalAssetsReady?.(false, fallbackThumbs);
      }
      return pack;
    });
  }

  /**
   * On-demand lazy loader for FBX characters when clicked in the Title Hangar.
   * Deduplicates concurrent requests, caches in RAM, renders only that slot's 256×256 portrait,
   * and swaps the live 3D showcase if it is still the active selection!
   */
  public async ensureBeastSlotLoaded(slot: PlayableBeastId): Promise<boolean> {
    if (this.disposed) return false;
    const pack =
      this.externalPack ?? (this.packPromise ? await this.packPromise : null);
    if (!pack || this.disposed) return false;
    if (pack.hasSlot(slot)) return true;

    this.onBeastSlotLoadingChange?.(slot, true);
    const tpl = await pack.ensureSlotLoaded(slot);
    this.onBeastSlotLoadingChange?.(slot, false);
    if (!tpl || this.disposed) return false;

    const singleThumb = renderBeastThumbnails(
      this.renderer,
      pack,
      this.skyWater.sunDir,
      [slot]
    );
    this.onExternalAssetsReady?.(pack.hasAnyExternal, singleThumb);

    if (this.latestState.racers[0].modelSlot === slot) {
      this.rebuildBeastControllers(this.latestState, pack);
      if (this.latestState.phase === "TITLE") {
        const p = this.latestState.racers[0];
        sampleTrackAt(this.latestState.track, p.s, this.tmpSample);
        this.speedVfx.spawnBurst(
          this.tmpSample.x + this.tmpSample.rx * p.u,
          this.tmpSample.y + 1.05,
          this.tmpSample.z + this.tmpSample.rz * p.u,
          p.accentHex,
          24,
          7.5
        );
      }
    }
    return true;
  }

  /** Interactive 360° turntable rotation when user drags horizontally on Title Screen! */
  public rotateTitleOrbit(deltaRad: number): void {
    this.titleOrbitAutoSpin = false;
    this.titleOrbitYaw += deltaRad;
  }

  /** Instantly swaps 3D beast meshes + celebratory spark burst when player picks a beast on Title Screen! */
  public syncRacers(state: RaceState, withBurst = false): void {
    if (this.disposed) return;
    this.latestState = state;
    this.rebuildBeastControllers(state, this.externalPack);
    if (withBurst && state.phase === "TITLE") {
      const p = state.racers[0];
      sampleTrackAt(state.track, p.s, this.tmpSample);
      this.speedVfx.spawnBurst(
        this.tmpSample.x + this.tmpSample.rx * p.u,
        this.tmpSample.y + 1.05,
        this.tmpSample.z + this.tmpSample.rz * p.u,
        p.accentHex,
        24,
        7.5
      );
    }
  }

  private setupComposer(width: number, height: number): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
    }
    const preset = GRAPHICS_PRESETS[this.quality];
    if (!preset.bloomEnabled) return;

    const composer = new EffectComposer(this.renderer);
    composer.setSize(width, height);
    composer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio)
    );
    composer.addPass(new RenderPass(this.scene, this.camera));

    // Half-resolution Bloom pass preserves lush golden/cyan glow while halving GPU fill-rate!
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.floor(width * 0.5)),
        Math.max(1, Math.floor(height * 0.5))
      ),
      preset.bloomStrength,
      preset.bloomRadius,
      preset.bloomThreshold
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloomPass = bloomPass;
  }

  private rebuildBeastControllers(
    state: RaceState,
    pack: LoadedBeastPack | null
  ): void {
    for (let i = 0; i < this.beastControllers.length; i++) {
      this.scene.remove(this.beastControllers[i].root);
      this.beastControllers[i].dispose();
    }
    this.beastControllers = [];

    for (let i = 0; i < state.racers.length; i++) {
      const r = state.racers[i];
      const ctrl = instantiateBeastController(
        pack,
        r.modelSlot,
        r.isPlayer,
        r.colorHex,
        r.accentHex,
        r.rimHex,
        this.skyWater.sunDir
      );
      this.scene.add(ctrl.root);
      this.beastControllers.push(ctrl);
    }
  }

  public setQuality(quality: GraphicsQuality, state: RaceState): void {
    if (this.quality === quality || this.disposed) return;
    this.quality = quality;
    const preset = GRAPHICS_PRESETS[quality];

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio)
    );
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.dirLight.castShadow = preset.shadowsEnabled;
    this.dirLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.dirLight.shadow.map?.dispose();
    this.dirLight.shadow.map = null;

    // Rebuild biome trees/petals density cleanly for the chosen graphics tier
    this.scene.remove(this.biomeProps.root);
    this.biomeProps.dispose();
    this.biomeProps = createBiomePropsSystem(
      state.track,
      quality,
      this.skyWater.sunDir,
      this.fogColor,
      this.fogDensity
    );
    this.scene.add(this.biomeProps.root);

    this.setupComposer(width, height);
  }

  public resetCamera(): void {
    this.cameraInitialized = false;
    this.currentFov = 62;
    this.titleOrbitYaw = 0.54;
    this.titleOrbitAutoSpin = true;
  }

  public resize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const preset = GRAPHICS_PRESETS[this.quality];
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio)
    );
    this.renderer.setSize(width, height);
    if (this.composer && this.bloomPass) {
      this.composer.setSize(width, height);
      this.bloomPass.setSize(
        Math.max(1, Math.floor(width * 0.5)),
        Math.max(1, Math.floor(height * 0.5))
      );
    }
  }

  private handleEventsForVfx(state: RaceState, events: RaceEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === "ORB_COLLECT" && ev.racerIndex === 0) {
        sampleTrackAt(state.track, ev.s, this.tmpSample);
        this.tmpBurstPos.set(
          this.tmpSample.x + this.tmpSample.rx * ev.u,
          this.tmpSample.y + ev.y,
          this.tmpSample.z + this.tmpSample.rz * ev.u
        );
        this.speedVfx.spawnBurst(
          this.tmpBurstPos.x,
          this.tmpBurstPos.y,
          this.tmpBurstPos.z,
          0x22d3ee,
          16,
          9.5
        );
      } else if (ev.type === "RING_BOOST" && ev.racerIndex === 0) {
        sampleTrackAt(state.track, ev.s, this.tmpSample);
        this.tmpBurstPos.set(
          this.tmpSample.x + this.tmpSample.rx * ev.u,
          this.tmpSample.y + ev.y,
          this.tmpSample.z + this.tmpSample.rz * ev.u
        );
        this.speedVfx.spawnBurst(
          this.tmpBurstPos.x,
          this.tmpBurstPos.y,
          this.tmpBurstPos.z,
          0xfacc15,
          26,
          14.0
        );
      } else if (ev.type === "EVOLVE" && ev.racerIndex === 0) {
        this.speedVfx.spawnBurst(
          this.tmpPlayerPos.x,
          this.tmpPlayerPos.y + 1.2,
          this.tmpPlayerPos.z,
          0xfef08a,
          42,
          16.5
        );
      } else if (ev.type === "OBSTACLE_SMASH" && ev.racerIndex === 0) {
        sampleTrackAt(state.track, ev.s, this.tmpSample);
        this.tmpBurstPos.set(
          this.tmpSample.x + this.tmpSample.rx * ev.u,
          this.tmpSample.y + ev.y,
          this.tmpSample.z + this.tmpSample.rz * ev.u
        );
        this.speedVfx.spawnBurst(
          this.tmpBurstPos.x,
          this.tmpBurstPos.y,
          this.tmpBurstPos.z,
          0xf97316,
          30,
          18.0
        );
      } else if (ev.type === "ULT_BURST" && ev.racerIndex === 0) {
        this.speedVfx.spawnBurst(
          this.tmpPlayerPos.x,
          this.tmpPlayerPos.y + 1.0,
          this.tmpPlayerPos.z,
          0x38bdf8,
          44,
          21.0
        );
      }
    }
  }

  public renderFrame(state: RaceState, events: RaceEvent[], dt: number): void {
    if (this.disposed) return;
    this.latestState = state;
    this.elapsed += dt;

    // 1. Update Racer Transforms & Procedural/Rigged Animations (spotlight only chosen beast on Title Hangar!)
    for (let i = 0; i < state.racers.length; i++) {
      const r = state.racers[i];
      const ctrl = this.beastControllers[i];
      if (!ctrl) continue;

      const visible = state.phase !== "TITLE" || r.isPlayer;
      ctrl.root.visible = visible;
      if (!visible) continue;

      sampleTrackAt(state.track, r.s, this.tmpSample);
      const wx = this.tmpSample.x + this.tmpSample.rx * r.u;
      const wy = this.tmpSample.y + r.y;
      const wz = this.tmpSample.z + this.tmpSample.rz * r.u;

      ctrl.root.position.set(wx, wy, wz);
      const roadYaw = Math.atan2(this.tmpSample.tx, this.tmpSample.tz);
      this.tmpEuler.set(-r.pitchAngle, roadYaw, r.bankAngle, "YXZ");
      this.tmpQuat.setFromEuler(this.tmpEuler);
      ctrl.root.quaternion.copy(this.tmpQuat);
      ctrl.bodyGroup.scale.setScalar(r.scale);

      ctrl.update(
        dt,
        this.elapsed + i * 0.7,
        r.animState,
        r.stridePhase,
        r.speed,
        r.evolutionStage,
        r.skill1ActiveTimer > 0,
        r.ultPhase === "ACTIVE",
        r.ultPhase === "WINDUP",
        r.evolutionFlashTimer
      );

      if (r.isPlayer) {
        this.tmpPlayerPos.set(wx, wy, wz);
        this.tmpPlayerFwd.set(
          this.tmpSample.tx,
          this.tmpSample.ty,
          this.tmpSample.tz
        );
        this.tmpPlayerRight.set(this.tmpSample.rx, 0, this.tmpSample.rz);
      }
    }

    // 2. Process Gameplay Events for GPU Burst VFX
    if (events.length > 0) {
      this.handleEventsForVfx(state, events);
    }

    // 3. Dynamic Chase Camera (Title Hero Orbit / Racing Smooth Follow / 0.45s Ultimate Close-Up / FOV Warp!)
    const player = state.racers[0];
    const speedKmh = player.speed * MS_TO_KMH;
    sampleTrackAt(state.track, player.s, this.tmpSample);

    if (state.phase === "TITLE") {
      // Heroic Front-3/4 Center-Stage Turntable Showcase (unobstructed live 3D Beast Hangar!)
      if (this.titleOrbitAutoSpin) {
        this.titleOrbitYaw += dt * 0.22;
      }
      const spec = getPlayableBeastSpec(player.modelSlot);
      const isFlying = spec.locomotion === "AIR";
      const radius = isFlying ? 5.6 : 4.55;
      const camH = isFlying ? 2.45 : 1.9;
      // Compute world angle relative to beast's forward (+T) so yaw=0 looks straight at beast's face!
      const sinA = Math.sin(this.titleOrbitYaw);
      const cosA = Math.cos(this.titleOrbitYaw);

      this.tmpCamTargetPos.set(
        this.tmpPlayerPos.x +
          (this.tmpPlayerFwd.x * cosA + this.tmpPlayerRight.x * sinA) * radius,
        this.tmpPlayerPos.y + camH,
        this.tmpPlayerPos.z +
          (this.tmpPlayerFwd.z * cosA + this.tmpPlayerRight.z * sinA) * radius
      );
      // Aim slightly below beast center so the beast stands prominently in the open upper-center stage!
      this.tmpCamLookAt.set(
        this.tmpPlayerPos.x,
        this.tmpPlayerPos.y + (isFlying ? 1.0 : 0.62),
        this.tmpPlayerPos.z
      );
    } else if (player.ultPhase === "WINDUP") {
      // 0.45s Ultimate Cinematic Close-Up: tight low heroic front-quarter swing!
      const swing = 1 - player.ultTimer / 0.45;
      const closeDist = 4.4 - swing * 0.7;
      const sideOff = 2.6 * (1 - swing * 0.35);
      this.tmpCamTargetPos.set(
        this.tmpPlayerPos.x - this.tmpPlayerFwd.x * closeDist + this.tmpPlayerRight.x * sideOff,
        this.tmpPlayerPos.y + 2.15,
        this.tmpPlayerPos.z - this.tmpPlayerFwd.z * closeDist + this.tmpPlayerRight.z * sideOff
      );
      this.tmpCamLookAt.set(
        this.tmpPlayerPos.x + this.tmpPlayerFwd.x * 4.0,
        this.tmpPlayerPos.y + 1.25,
        this.tmpPlayerPos.z + this.tmpPlayerFwd.z * 4.0
      );
    } else {
      // Exhilarating spline chase camera with smooth lateral follow & curve look-ahead
      const chaseDist =
        player.ultPhase === "ACTIVE"
          ? 9.6
          : player.skill1ActiveTimer > 0
            ? 8.7
            : 7.8 + (player.evolutionStage === 2 ? 0.65 : 0);
      const chaseHeight = player.ultPhase === "ACTIVE" ? 3.55 : 3.25;
      const lateralFollow = player.u * 0.58;
      const curveShift = this.tmpSample.curvature * 14.0;

      this.tmpCamTargetPos.set(
        this.tmpSample.x +
          this.tmpSample.rx * (lateralFollow - curveShift) -
          this.tmpSample.tx * chaseDist,
        this.tmpSample.y + Math.max(0, player.y * 0.68) + chaseHeight,
        this.tmpSample.z +
          this.tmpSample.rz * (lateralFollow - curveShift) -
          this.tmpSample.tz * chaseDist
      );

      this.tmpCamLookAt.set(
        this.tmpPlayerPos.x +
          this.tmpSample.tx * 20 +
          this.tmpSample.rx * (curveShift * 2.2),
        this.tmpPlayerPos.y + 1.55,
        this.tmpPlayerPos.z +
          this.tmpSample.tz * 20 +
          this.tmpSample.rz * (curveShift * 2.2)
      );
    }

    if (!this.cameraInitialized) {
      this.tmpCamSmoothPos.copy(this.tmpCamTargetPos);
      this.tmpCamSmoothLook.copy(this.tmpCamLookAt);
      this.cameraInitialized = true;
    } else {
      const posRate = player.ultPhase === "WINDUP" ? 16 : 9.5;
      const lookRate = 13.5;
      this.tmpCamSmoothPos.lerp(this.tmpCamTargetPos, Math.min(1, dt * posRate));
      this.tmpCamSmoothLook.lerp(this.tmpCamLookAt, Math.min(1, dt * lookRate));
    }

    // Apply subtle damped speed / impact shake
    const shakeMag =
      state.cameraShake * 0.34 +
      (player.ultPhase === "ACTIVE" ? 0.085 : 0);
    const shakeX = Math.sin(this.elapsed * 53) * shakeMag;
    const shakeY = Math.cos(this.elapsed * 67) * shakeMag * 0.7;

    this.camera.position.set(
      this.tmpCamSmoothPos.x + shakeX,
      this.tmpCamSmoothPos.y + shakeY,
      this.tmpCamSmoothPos.z
    );
    this.camera.lookAt(this.tmpCamSmoothLook);

    // Smooth Dynamic FOV Warp: 62 deg -> 86 deg at Ultimate hyper-speed!
    const targetFov =
      player.ultPhase === "WINDUP"
        ? 56
        : player.ultPhase === "ACTIVE"
          ? 86
          : 62 + Math.max(0, Math.min(1, (speedKmh - 95) / 145)) * 18;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 8.5);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.04) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // 4. Track Sun DirectionalLight Shadow Frustum tightly around Player Beast
    this.dirLight.position.set(
      this.tmpPlayerPos.x + this.skyWater.sunDir.x * 58,
      this.tmpPlayerPos.y + this.skyWater.sunDir.y * 58,
      this.tmpPlayerPos.z + this.skyWater.sunDir.z * 58
    );
    this.dirLight.target.position.copy(this.tmpPlayerPos);

    // 5. Update Environment, Sliding-Window Props & Speed VFX
    this.skyWater.update(this.camera.position, this.elapsed, player.s);
    this.trackVisual.update(state, player.s, this.elapsed);
    this.biomeProps.update(this.tmpPlayerPos, player.s, this.elapsed);
    this.speedVfx.update(
      dt,
      this.elapsed,
      this.tmpPlayerPos,
      this.tmpPlayerFwd,
      this.tmpPlayerRight,
      speedKmh,
      player.skill1ActiveTimer > 0,
      player.ultPhase === "WINDUP",
      player.ultPhase === "ACTIVE"
    );

    // 6. Render World (Half-Res Bloom on medium/high, direct on low) + Fullscreen Speed-Lines Overlay!
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Composite radial speed-lines shader quad cleanly on top without clearing color buffer
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.speedVfx.overlayScene, this.speedVfx.overlayCamera);
    this.renderer.autoClear = true;
  }

  public dispose(): void {
    this.disposed = true;
    for (let i = 0; i < this.beastControllers.length; i++) {
      this.beastControllers[i].dispose();
    }
    this.beastControllers = [];
    this.externalPack?.dispose();
    this.externalPack = null;

    this.skyWater.dispose();
    this.trackVisual.dispose();
    this.biomeProps.dispose();
    this.speedVfx.dispose();

    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.dirLight.shadow.map?.dispose();

    // Prevent unused reference warning while keeping basis helper ready
    this.tmpBasisMat.identity();
    this.tmpUp.set(0, 1, 0);

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
