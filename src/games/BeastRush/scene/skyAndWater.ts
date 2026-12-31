import * as THREE from "three";
import { TRACK_LENGTH } from "../constants";
import { sampleTrackAt } from "../engine/splineTrack";
import type { SplineSample, TrackData } from "../types";

// ============================================================================
// Painterly Sky Dome (Bright Cerulean + Soft fBM Clouds), PMREM Env,
// Turquoise Stylized Ocean Shader + Coastal Landmarks (Lighthouse, Windmills, Sailboats)
// ============================================================================

export interface SkyAndWaterSystem {
  skyMesh: THREE.Mesh;
  oceanMesh: THREE.Mesh;
  landmarkGroup: THREE.Group;
  envMap: THREE.Texture;
  sunDir: THREE.Vector3;
  update: (
    cameraPos: THREE.Vector3,
    elapsed: number,
    playerS: number
  ) => void;
  dispose: () => void;
}

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uSakuraTint;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * noise2(p);
      p = p * 2.04 + vec2(11.3, 7.1);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    // Deep clear cerulean zenith fading cleanly into luminous crisp azure horizon (no flat gray haze!)
    vec3 zenith = mix(vec3(0.05, 0.32, 0.80), vec3(0.14, 0.38, 0.84), uSakuraTint);
    vec3 midSky = mix(vec3(0.20, 0.58, 0.94), vec3(0.42, 0.65, 0.94), uSakuraTint);
    vec3 horizon = mix(vec3(0.64, 0.85, 0.98), vec3(0.90, 0.82, 0.92), uSakuraTint * 0.5);

    vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.24, h));
    col = mix(col, zenith, smoothstep(0.20, 0.78, h));

    // Warm sun glow & crisp solar disc
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    col += vec3(1.0, 0.92, 0.74) * pow(sunDot, 16.0) * 0.28;
    col += vec3(1.35, 1.24, 1.0) * smoothstep(0.9968, 0.9992, sunDot);

    // Sculpted vivid painterly cumulus clouds with distinct sunlit crown & cool azure base
    if (dir.y > 0.015) {
      vec2 uv = dir.xz / (dir.y + 0.18) * 1.35;
      uv += vec2(uTime * 0.012, -uTime * 0.008);
      float c = fbm(uv);
      float cDetail = fbm(uv * 2.45 + vec2(4.2, 1.7));
      float cloudMask = smoothstep(0.44, 0.70, c * 0.76 + cDetail * 0.32);
      cloudMask *= smoothstep(0.015, 0.13, dir.y) * smoothstep(0.95, 0.42, dir.y);
      vec3 cloudLit = mix(vec3(1.0, 1.0, 1.0), vec3(1.0, 0.94, 0.97), uSakuraTint * 0.38);
      vec3 cloudShade = vec3(0.56, 0.74, 0.92);
      vec3 cloudCol = mix(cloudShade, cloudLit, smoothstep(0.28, 0.76, cDetail + sunDot * 0.32));
      col = mix(col, cloudCol, cloudMask * 0.92);
    }

    // Subtle below-horizon ocean mist continuity
    if (dir.y < 0.0) {
      col = mix(horizon, vec3(0.10, 0.56, 0.66), smoothstep(0.0, -0.25, dir.y));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const OCEAN_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vWaveH;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.045 + uTime * 1.35) * cos(wp.z * 0.038 + uTime * 0.95) * 0.38;
    float w2 = sin((wp.x + wp.z) * 0.09 - uTime * 1.9) * 0.18;
    wp.y += w1 + w2;
    vWaveH = w1 + w2;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec3 vWorldPos;
  varying float vWaveH;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 uv = vWorldPos.xz * 0.055;
    float n1 = noise2(uv + vec2(uTime * 0.35, -uTime * 0.22));
    float n2 = noise2(uv * 2.4 - vec2(uTime * 0.45, uTime * 0.31));
    float ripple = n1 * 0.6 + n2 * 0.4;

    // Approximate dynamic wave normal for Fresnel & crisp sunlit water sparkle
    vec3 N = normalize(vec3(
      (n1 - 0.5) * 0.32 + (n2 - 0.5) * 0.18,
      1.0,
      (n2 - 0.5) * 0.32 - (n1 - 0.5) * 0.18
    ));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    float spec = pow(max(dot(N, H), 0.0), 96.0);

    // Painterly turquoise coastal sea palette
    vec3 deepSea = vec3(0.04, 0.40, 0.56);
    vec3 shallowTurquoise = vec3(0.11, 0.72, 0.75);
    vec3 skyReflect = vec3(0.68, 0.88, 0.98);

    vec3 col = mix(deepSea, shallowTurquoise, smoothstep(0.25, 0.82, ripple + vWaveH * 0.35));
    col = mix(col, skyReflect, clamp(fresnel * 0.68, 0.0, 0.72));

    // Stylized white foam crests on wave ridges
    float foam = smoothstep(0.76, 0.92, ripple + vWaveH * 0.22);
    col = mix(col, vec3(0.94, 0.99, 1.0), foam * 0.45);
    col += vec3(1.4, 1.32, 1.1) * spec * 1.1;

    // Distance atmospheric haze matching scene FogExp2
    float dist = length(cameraPosition - vWorldPos);
    float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createLighthouseMesh(
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[]
): THREE.Group {
  const group = new THREE.Group();
  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Rocky sea islet base
  const rockMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x62707a,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  const island = new THREE.Mesh(
    regGeo(new THREE.CylinderGeometry(10.5, 16.5, 6.2, 9)),
    rockMat
  );
  island.position.y = 2.6;
  group.add(island);

  // Red & white striped lighthouse tower (CanvasTexture stripes)
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#f8fafc" : "#dc2626";
      ctx.fillRect(0, (i * 256) / 6, 128, 256 / 6 + 1);
    }
  }
  const stripeTex = new THREE.CanvasTexture(canvas);
  stripeTex.colorSpace = THREE.SRGBColorSpace;
  const towerMat = regMat(
    new THREE.MeshStandardMaterial({
      map: stripeTex,
      roughness: 0.55,
      metalness: 0.05,
    })
  );
  const tower = new THREE.Mesh(
    regGeo(new THREE.CylinderGeometry(2.1, 3.6, 26, 14)),
    towerMat
  );
  tower.position.y = 18.0;
  group.add(tower);

  // Balcony & glowing lantern dome
  const darkRedMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 })
  );
  const balcony = new THREE.Mesh(
    regGeo(new THREE.CylinderGeometry(2.9, 2.5, 1.1, 14)),
    darkRedMat
  );
  balcony.position.y = 31.1;
  group.add(balcony);

  const lanternMat = regMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.2, 1.85, 0.85), // HDR warm beacon for soft bloom
    })
  );
  const lantern = new THREE.Mesh(
    regGeo(new THREE.CylinderGeometry(1.75, 1.75, 3.0, 12)),
    lanternMat
  );
  lantern.position.y = 33.0;
  group.add(lantern);

  const roof = new THREE.Mesh(
    regGeo(new THREE.ConeGeometry(2.35, 3.4, 12)),
    darkRedMat
  );
  roof.position.y = 36.2;
  group.add(roof);

  // Dispose helper cleans stripeTex via material map disposal check
  group.userData.disposeTex = stripeTex;
  return group;
}

function createWindmillMesh(
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[]
): { root: THREE.Group; blades: THREE.Group } {
  const root = new THREE.Group();
  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const hillMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0x4ca66b, roughness: 0.88 })
  );
  const mound = new THREE.Mesh(
    regGeo(new THREE.CylinderGeometry(9.0, 15.0, 7.5, 9)),
    hillMat
  );
  mound.position.y = 3.2;
  root.add(mound);

  const wallMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.72 })
  );
  const roofMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0x2f6f95, roughness: 0.6 })
  );
  const sailMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      side: THREE.DoubleSide,
    })
  );
  const woodMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.82 })
  );

  const body = new THREE.Mesh(
    regGeo(new THREE.CylinderGeometry(2.2, 3.4, 14.5, 10)),
    wallMat
  );
  body.position.y = 13.8;
  root.add(body);

  const cap = new THREE.Mesh(regGeo(new THREE.ConeGeometry(2.75, 4.2, 10)), roofMat);
  cap.position.y = 23.0;
  root.add(cap);

  const blades = new THREE.Group();
  blades.position.set(0, 19.6, 2.55);
  const sparGeo = regGeo(new THREE.BoxGeometry(0.42, 11.2, 0.28));
  const sailGeo = regGeo(new THREE.PlaneGeometry(2.05, 8.6));

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    const spar = new THREE.Mesh(sparGeo, woodMat);
    spar.position.y = 5.6;
    const sail = new THREE.Mesh(sailGeo, sailMat);
    sail.position.set(1.05, 6.2, 0.08);
    arm.add(spar, sail);
    blades.add(arm);
  }
  root.add(blades);

  return { root, blades };
}

function createSailboatMesh(
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
  sailColor: number
): THREE.Group {
  const group = new THREE.Group();
  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const hullMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
  );
  const trimMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.5 })
  );
  const sailMat = regMat(
    new THREE.MeshStandardMaterial({
      color: sailColor,
      roughness: 0.55,
      side: THREE.DoubleSide,
    })
  );

  // Sleek tapered hull
  const hull = new THREE.Mesh(
    regGeo(new THREE.CapsuleGeometry(1.15, 5.2, 4, 10)),
    hullMat
  );
  hull.rotation.x = Math.PI / 2;
  hull.scale.set(1.1, 1.0, 0.65);
  hull.position.y = 0.45;
  group.add(hull);

  const mast = new THREE.Mesh(
    regGeo(new THREE.CylinderGeometry(0.11, 0.14, 9.2, 6)),
    trimMat
  );
  mast.position.set(0, 4.9, 0.2);
  group.add(mast);

  // Triangular painterly main sail
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 8.2);
  sailShape.lineTo(-4.4, 0.6);
  sailShape.closePath();
  const sail = new THREE.Mesh(regGeo(new THREE.ShapeGeometry(sailShape)), sailMat);
  sail.position.set(0, 1.2, 0.2);
  sail.rotation.y = Math.PI / 2;
  group.add(sail);

  return group;
}

export function createSkyAndWaterSystem(
  renderer: THREE.WebGLRenderer,
  track: TrackData,
  fogColor: THREE.Color,
  fogDensity: number
): SkyAndWaterSystem {
  const sunDir = new THREE.Vector3(0.48, 0.64, -0.58).normalize();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // 1. Sky Dome
  const skyGeo = new THREE.SphereGeometry(720, 28, 18);
  geos.push(skyGeo);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTime: { value: 0 },
      uSakuraTint: { value: 0 },
    },
  });
  mats.push(skyMat);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;

  // Bake lightweight procedural PMREM environment map directly from the bright sky dome
  // so wet asphalt puddles & beast Fresnel reflect authentic sunlit cerulean sky (0 HDRI files!)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(skyGeo, skyMat);
  envScene.add(envSky);
  const envTarget = pmrem.fromScene(envScene, 0.04);
  const envMap = envTarget.texture;
  pmrem.dispose();

  // 2. Turquoise Stylized Ocean Plane (follows camera XZ cleanly for seamless horizon!)
  const oceanGeo = new THREE.PlaneGeometry(1800, 1800, 64, 64);
  oceanGeo.rotateX(-Math.PI / 2);
  geos.push(oceanGeo);
  const oceanMat = new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
      uFogColor: { value: fogColor.clone() },
      uFogDensity: { value: fogDensity },
    },
  });
  mats.push(oceanMat);
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = 0;

  // 3. Coastal Landmarks around Ocean Bridge (1750m - 2600m) + Vista hills
  const landmarkGroup = new THREE.Group();
  const sampleScratch: SplineSample = {
    s: 0,
    x: 0,
    y: 0,
    z: 0,
    tx: 0,
    ty: 0,
    tz: -1,
    rx: 1,
    ry: 0,
    rz: 0,
    ux: 0,
    uy: 1,
    uz: 0,
    curvature: 0,
    biome: "OCEAN_BRIDGE",
  };

  // Red-white Striped Lighthouse on rocky islet off the right side of the Ocean Bridge
  sampleTrackAt(track, 2120, sampleScratch);
  const lighthouse = createLighthouseMesh(geos, mats);
  lighthouse.position.set(
    sampleScratch.x + sampleScratch.rx * 56,
    -0.5,
    sampleScratch.z + sampleScratch.rz * 56
  );
  if (lighthouse.userData.disposeTex instanceof THREE.Texture) {
    textures.push(lighthouse.userData.disposeTex);
  }
  landmarkGroup.add(lighthouse);

  // Secondary smaller lighthouse near the Finish bay
  sampleTrackAt(track, 2520, sampleScratch);
  const lighthouse2 = createLighthouseMesh(geos, mats);
  lighthouse2.scale.setScalar(0.78);
  lighthouse2.position.set(
    sampleScratch.x - sampleScratch.rx * 64,
    -0.5,
    sampleScratch.z - sampleScratch.rz * 64
  );
  if (lighthouse2.userData.disposeTex instanceof THREE.Texture) {
    textures.push(lighthouse2.userData.disposeTex);
  }
  landmarkGroup.add(lighthouse2);

  // Spinning Windmills flanking the Sakura-to-Coast overlook & Ocean Bridge islands
  const windmillBlades: THREE.Group[] = [];
  const windmillSpots = [
    { s: 1710, side: -1, dist: 52, rotY: 0.5 },
    { s: 1890, side: -1, dist: 62, rotY: 0.9 },
    { s: 2290, side: 1, dist: 66, rotY: -0.6 },
  ];
  for (let i = 0; i < windmillSpots.length; i++) {
    const ws = windmillSpots[i];
    sampleTrackAt(track, ws.s, sampleScratch);
    const wm = createWindmillMesh(geos, mats);
    wm.root.position.set(
      sampleScratch.x + sampleScratch.rx * ws.side * ws.dist,
      -0.8,
      sampleScratch.z + sampleScratch.rz * ws.side * ws.dist
    );
    wm.root.rotation.y = ws.rotY;
    landmarkGroup.add(wm.root);
    windmillBlades.push(wm.blades);
  }

  // Stylized Sailboats gently bobbing & gliding on the turquoise ocean!
  const sailboats: Array<{
    group: THREE.Group;
    baseX: number;
    baseZ: number;
    phase: number;
    dirX: number;
    dirZ: number;
  }> = [];
  const boatConfigs = [
    { s: 1840, side: 1, dist: 38, color: 0xffffff, heading: 0.35 },
    { s: 1990, side: -1, dist: 44, color: 0xfef08a, heading: -0.55 },
    { s: 2180, side: -1, dist: 34, color: 0xfbcfe8, heading: 0.7 },
    { s: 2360, side: 1, dist: 46, color: 0xffffff, heading: -0.25 },
    { s: 2490, side: 1, dist: 34, color: 0xbae6fd, heading: 0.45 },
  ];
  for (let i = 0; i < boatConfigs.length; i++) {
    const bc = boatConfigs[i];
    sampleTrackAt(track, Math.min(TRACK_LENGTH - 10, bc.s), sampleScratch);
    const bx = sampleScratch.x + sampleScratch.rx * bc.side * bc.dist;
    const bz = sampleScratch.z + sampleScratch.rz * bc.side * bc.dist;
    const boat = createSailboatMesh(geos, mats, bc.color);
    boat.position.set(bx, 0.05, bz);
    boat.rotation.y = bc.heading;
    landmarkGroup.add(boat);
    sailboats.push({
      group: boat,
      baseX: bx,
      baseZ: bz,
      phase: i * 1.4,
      dirX: Math.sin(bc.heading),
      dirZ: Math.cos(bc.heading),
    });
  }

  return {
    skyMesh,
    oceanMesh,
    landmarkGroup,
    envMap,
    sunDir,
    update: (cameraPos: THREE.Vector3, elapsed: number, playerS: number) => {
      skyMesh.position.copy(cameraPos);
      skyMat.uniforms.uTime.value = elapsed;

      // Subtle rose-warm sky glow inside Sakura Tunnel (950m - 1750m)
      const sakuraFactor =
        playerS > 880 && playerS < 1820
          ? Math.sin(
              Math.max(0, Math.min(1, (playerS - 880) / 940)) * Math.PI
            )
          : 0;
      skyMat.uniforms.uSakuraTint.value = sakuraFactor;

      // Snap ocean grid smoothly along camera XZ so turquoise ocean spans infinitely
      oceanMesh.position.set(
        Math.round(cameraPos.x / 32) * 32,
        0,
        Math.round(cameraPos.z / 32) * 32
      );
      oceanMat.uniforms.uTime.value = elapsed;

      // Spin coastal windmill sails
      for (let i = 0; i < windmillBlades.length; i++) {
        windmillBlades[i].rotation.z = -elapsed * (0.95 + i * 0.14);
      }
      // Bob & glide sailboats gently on the waves
      for (let i = 0; i < sailboats.length; i++) {
        const sb = sailboats[i];
        const drift = Math.sin(elapsed * 0.16 + sb.phase) * 10.5;
        sb.group.position.x = sb.baseX + sb.dirX * drift;
        sb.group.position.z = sb.baseZ + sb.dirZ * drift;
        sb.group.position.y = 0.08 + Math.sin(elapsed * 1.8 + sb.phase) * 0.24;
        sb.group.rotation.z = Math.sin(elapsed * 1.4 + sb.phase) * 0.065;
      }
    },
    dispose: () => {
      envTarget.dispose();
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
      for (let i = 0; i < textures.length; i++) textures[i].dispose();
    },
  };
}
