/*
 * Systems City: one persistent Three.js world behind the homepage.
 * Native scroll (via the conductor) drives the camera and the world state;
 * everything here is procedural, so the world ships no models or textures.
 */
import * as THREE from "three";
import type { ScrollConductor } from "./scroll-conductor";
import { createStudio } from "./studio";
import {
  BEACON,
  BRIDGE,
  CHAPTERS,
  FOUNDATION,
  LATTICE,
  RIVER,
  TOWERS,
  type CameraPose,
  type TowerSpec,
  type WorldChannels,
} from "./world-spec";

export interface CityStats {
  fps: number;
  calls: number;
  triangles: number;
  dpr: number;
  tier: string;
  exact: number;
  smooth: number;
  chapter: string;
}

export interface CityOptions {
  canvas: HTMLCanvasElement;
  conductor: ScrollConductor;
  dark: boolean;
  reducedMotion: boolean;
  roleCount: number;
  onFirstFrame?: () => void;
  onContextLost?: () => void;
  onStats?: (stats: CityStats) => void;
}

/* ------------------------------------------------------------------ */
/* Palette (sRGB hex; THREE.Color converts to the linear working space) */
/* ------------------------------------------------------------------ */

const PALETTE = {
  dark: {
    skyTop: "#050409",
    skyHorizon: "#22123a",
    skyGlow: "#5b2a86",
    fog: "#0b0910",
    ground: "#0c0a10",
    grid: "#4a2c6a",
    building: "#17131d",
    glass: "#09080d",
    river: "#040306",
    hemiSky: "#6f5c92",
    hemiGround: "#050407",
    key: "#cdc4ff",
    accent: "#b76ae3",
  },
  light: {
    skyTop: "#bfb3d3",
    skyHorizon: "#f3eef8",
    skyGlow: "#dcc6ef",
    fog: "#e7e1ef",
    ground: "#dcd5e6",
    grid: "#a58cc4",
    building: "#d6cfe1",
    glass: "#b4abc5",
    river: "#b2a8c4",
    hemiSky: "#ffffff",
    hemiGround: "#c2b5d3",
    key: "#fff2e2",
    accent: "#7131ad",
  },
} as const;

type PaletteKey = keyof typeof PALETTE.dark;

const SCALARS = {
  dark: { hemi: 0.5, key: 0.5, stars: 0.85, motes: 0.55 },
  light: { hemi: 1.25, key: 1.35, stars: 0, motes: 0.22 },
};

const TIERS = {
  high: { dpr: 1.75, filler: 950, motes: 520, stars: 900, antialias: true },
  medium: { dpr: 1.3, filler: 480, motes: 220, stars: 450, antialias: false },
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (current: number, target: number, lambda: number, dt: number) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function glowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.18, "rgba(255,255,255,0.55)");
  g.addColorStop(0.45, "rgba(255,255,255,0.12)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/* ------------------------------------------------------------------ */
/* World                                                               */
/* ------------------------------------------------------------------ */

export function createSystemsCity(options: CityOptions) {
  const { canvas, conductor } = options;
  let reduce = options.reducedMotion;

  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowHardware =
    (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  const tierName: keyof typeof TIERS =
    coarse || window.innerWidth < 768 || lowHardware ? "medium" : "high";
  const tier = TIERS[tierName];

  /* Renderer ------------------------------------------------------- */

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: tier.antialias,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  let dpr = Math.min(window.devicePixelRatio || 1, tier.dpr);
  renderer.setPixelRatio(dpr);

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(PALETTE.dark.fog, CHAPTERS[0].world.fog);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1600);

  /* Theme-driven colours ------------------------------------------- */

  const colors = {} as Record<PaletteKey, THREE.Color>;
  const darkColors = {} as Record<PaletteKey, THREE.Color>;
  const lightColors = {} as Record<PaletteKey, THREE.Color>;
  (Object.keys(PALETTE.dark) as PaletteKey[]).forEach((key) => {
    darkColors[key] = new THREE.Color(PALETTE.dark[key]);
    lightColors[key] = new THREE.Color(PALETTE.light[key]);
    colors[key] = new THREE.Color();
  });
  let themeMix = options.dark ? 1 : 0; // 1 = night
  let themeTarget = themeMix;

  const shared = {
    uWake: { value: CHAPTERS[0].world.wake },
    uNight: { value: themeMix },
    uTime: { value: 0 },
    uGlass: { value: colors.glass },
    uAccent: { value: colors.accent },
    // Studio windows: boxes the building shader cuts out of the core tower.
    uCutMin0: { value: new THREE.Vector3(1e5, 1e5, 1e5) },
    uCutMax0: { value: new THREE.Vector3(1e5, 1e5, 1e5) },
    uCutMin1: { value: new THREE.Vector3(1e5, 1e5, 1e5) },
    uCutMax1: { value: new THREE.Vector3(1e5, 1e5, 1e5) },
  };

  /* Lights ---------------------------------------------------------- */

  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.5);
  const key = new THREE.DirectionalLight(0xffffff, 0.5);
  key.position.set(-80, 140, 60);
  scene.add(hemi, key);

  const world = new THREE.Group();
  world.name = "world";
  scene.add(world);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T) => {
    disposables.push(item);
    return item;
  };
  const glow = track(glowTexture());

  /* Building material: procedural windows, contact darkening -------- */

  function buildingMaterial(
    color: THREE.ColorRepresentation,
    settings?: {
      boost?: number;
      top?: number;
      radial?: boolean;
      roughness?: number;
      metalness?: number;
    },
  ) {
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: settings?.roughness ?? 0.82,
      metalness: settings?.metalness ?? 0.08,
    });
    const highlight = { value: settings?.boost ?? 0 };
    const top = { value: settings?.top ?? 10000 };
    const radial = { value: settings?.radial ? 1 : 0 };
    const baseColor = new THREE.Color(color);
    material.userData = { highlight, baseColor };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared, {
        uHighlight: highlight,
        uTop: top,
        uRadial: radial,
      });
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uTop;
          varying vec3 vCityPos;
          varying vec3 vCityNormal;
          varying vec3 vCityOrigin;
          varying float vCitySeed;
          varying float vCityTop;`,
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
          mat4 cityModel = modelMatrix;
          #ifdef USE_INSTANCING
            cityModel = modelMatrix * instanceMatrix;
          #endif
          vCityPos = (cityModel * vec4(transformed, 1.0)).xyz;
          vCityNormal = normalize(mat3(cityModel) * objectNormal);
          vCityOrigin = (cityModel * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vCitySeed = fract(sin(dot(vCityOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);
          #ifdef USE_INSTANCING
            vCityTop = (cityModel * vec4(0.0, 1.0, 0.0, 1.0)).y;
          #else
            vCityTop = uTop;
          #endif`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uWake;
          uniform float uNight;
          uniform float uHighlight;
          uniform float uRadial;
          uniform vec3 uGlass;
          uniform vec3 uAccent;
          uniform vec3 uCutMin0;
          uniform vec3 uCutMax0;
          uniform vec3 uCutMin1;
          uniform vec3 uCutMax1;
          varying vec3 vCityPos;
          varying vec3 vCityNormal;
          varying vec3 vCityOrigin;
          varying float vCitySeed;
          varying float vCityTop;
          float cityHash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          if (all(greaterThan(vCityPos, uCutMin0)) && all(lessThan(vCityPos, uCutMax0))) discard;
          if (all(greaterThan(vCityPos, uCutMin1)) && all(lessThan(vCityPos, uCutMax1))) discard;
          vec3 cityN = normalize(vCityNormal);
          float cityVertical = 1.0 - step(0.6, abs(cityN.y));
          vec2 cityT = normalize(vec2(-cityN.z, cityN.x) + vec2(1e-4));
          vec2 cityRel = vCityPos.xz - vCityOrigin.xz;
          float cityH = mix(dot(vCityPos.xz, cityT), atan(cityRel.y, cityRel.x) * length(cityRel), uRadial);
          float cityY = vCityPos.y - 1.2;
          vec2 cityCell = floor(vec2(cityH / 2.6, cityY / 3.5));
          vec2 cityF = fract(vec2(cityH / 2.6, cityY / 3.5));
          float cityWin = step(0.2, cityF.x) * step(cityF.x, 0.8) * step(0.24, cityF.y) * step(cityF.y, 0.76);
          cityWin *= cityVertical * step(3.0, vCityPos.y) * step(vCityPos.y, vCityTop - 1.6);
          float cityFace = floor(dot(cityN, vec3(1.0, 3.0, 7.0)) + 8.5);
          float cityR = cityHash(cityCell + vec2(vCitySeed * 91.0, cityFace * 13.0));
          float cityR2 = cityHash(cityCell.yx + vec2(cityFace * 7.0, vCitySeed * 37.0));
          float cityLit = cityWin * step(cityR, mix(uWake, 1.0, uHighlight * 0.85));
          diffuseColor.rgb *= mix(0.3, 1.0, smoothstep(0.0, 9.0, vCityPos.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, uGlass, cityWin * (1.0 - cityLit));
          diffuseColor.rgb *= mix(1.0, 0.72, step(0.6, cityN.y));`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.3, cityWin);`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          vec3 cityWarm = vec3(1.0, 0.68, 0.38);
          vec3 cityViolet = vec3(0.6, 0.3, 0.95);
          vec3 cityCool = vec3(0.45, 0.55, 1.0);
          vec3 cityColor = cityR2 < 0.72 ? cityWarm : (cityR2 < 0.94 ? cityViolet : cityCool);
          float cityIntensity = (0.22 + cityR2 * 0.55) * mix(0.12, 1.0, uNight);
          totalEmissiveRadiance += cityLit * cityColor * cityIntensity;
          float cityCrown = uHighlight * smoothstep(vCityTop - 7.0, vCityTop, vCityPos.y) * cityVertical;
          totalEmissiveRadiance += cityCrown * uAccent * mix(0.7, 1.6, uNight);`,
        );
    };
    material.customProgramCacheKey = () => "systems-city-building";
    return track(material);
  }

  function glowMaterial(color: THREE.ColorRepresentation, intensity = 1) {
    const material = new THREE.MeshBasicMaterial({ color, toneMapped: true });
    material.color.multiplyScalar(intensity);
    material.userData = { base: material.color.clone() };
    return track(material);
  }

  function makeSprite(
    color: THREE.ColorRepresentation,
    size: number,
    fogged = true,
  ) {
    const material = track(
      new THREE.SpriteMaterial({
        map: glow,
        color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: fogged,
      }),
    );
    const sprite = new THREE.Sprite(material);
    sprite.scale.setScalar(size);
    return sprite;
  }

  /* Sky dome ---------------------------------------------------------- */

  const skyMaterial = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: colors.skyTop },
        uHorizon: { value: colors.skyHorizon },
        uGlow: { value: colors.skyGlow },
        uFog: { value: colors.fog },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uGlow;
        uniform vec3 uFog;
        varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 c = mix(uHorizon, uTop, smoothstep(-0.02, 0.5, h));
          float toward = max(dot(normalize(vec3(vDir.x, 0.0, vDir.z) + 1e-5), vec3(0.0, 0.0, -1.0)), 0.0);
          c += uGlow * pow(toward, 3.0) * (1.0 - smoothstep(0.0, 0.28, h)) * 0.55;
          c = mix(c, uFog, smoothstep(0.02, -0.06, h));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  const sky = new THREE.Mesh(
    track(new THREE.SphereGeometry(1400, 32, 16)),
    skyMaterial,
  );
  sky.renderOrder = -10;
  scene.add(sky);

  const starGeometry = track(new THREE.BufferGeometry());
  {
    const rand = mulberry32(7);
    const positions = new Float32Array(tier.stars * 3);
    for (let i = 0; i < tier.stars; i += 1) {
      const theta = rand() * Math.PI * 2;
      const y = 0.08 + rand() * 0.92;
      const r = Math.sqrt(1 - y * y);
      positions.set(
        [Math.cos(theta) * r * 1300, y * 1300, Math.sin(theta) * r * 1300],
        i * 3,
      );
    }
    starGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3),
    );
  }
  const starMaterial = track(
    new THREE.PointsMaterial({
      size: 1.6,
      sizeAttenuation: false,
      color: 0xe9ddff,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      fog: false,
    }),
  );
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  /* Ground, avenue and river ---------------------------------------- */

  const avenueUniforms = { uAvenue: { value: 0.3 }, uLitZ: { value: 40 } };
  const groundMaterial = track(
    new THREE.MeshStandardMaterial({
      color: colors.ground,
      roughness: 0.95,
      metalness: 0,
    }),
  );
  groundMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, avenueUniforms, {
      uGrid: { value: colors.grid },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vGroundPos;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uNight;
        uniform float uTime;
        uniform float uAvenue;
        uniform float uLitZ;
        uniform vec3 uGrid;
        uniform vec3 uAccent;
        varying vec3 vGroundPos;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec2 gp = vGroundPos.xz;
        vec2 gd = abs(fract(gp / 12.0 - 0.5) - 0.5) * 12.0;
        float gw = max(fwidth(gp.x), fwidth(gp.y)) * 1.2 + 0.06;
        float gridLine = 1.0 - smoothstep(0.0, gw, min(gd.x, gd.y));
        totalEmissiveRadiance += uGrid * gridLine * mix(0.05, 0.16, uNight);
        float lit = mix(0.18, 1.0, smoothstep(uLitZ - 40.0, uLitZ + 10.0, gp.y));
        float avenue = exp(-abs(gp.x) / 1.2) * 0.75 + exp(-abs(gp.x) / 5.0) * 0.12;
        float packet = step(0.8, fract(gp.y / 9.0 + uTime * 0.22)) * exp(-abs(gp.x) / 0.35);
        totalEmissiveRadiance += uAccent * (avenue + packet * 0.9) * uAvenue * lit * mix(0.35, 1.15, uNight);`,
      );
  };
  groundMaterial.customProgramCacheKey = () => "systems-city-ground";
  const ground = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1400, 1400)),
    groundMaterial,
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -200);
  world.add(ground);

  const riverMaterial = track(
    new THREE.MeshStandardMaterial({
      color: colors.river,
      roughness: 0.2,
      metalness: 0.65,
    }),
  );
  riverMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vRiverPos;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvRiverPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        uniform float uNight;
        uniform vec3 uAccent;
        varying vec3 vRiverPos;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec2 rp = vRiverPos.xz;
        // Sparse elongated glints, like city light broken on slow water.
        vec2 rc = floor(rp * vec2(0.28, 2.2) + vec2(uTime * 0.12, 0.0));
        float rh = fract(sin(dot(rc, vec2(12.9898, 78.233))) * 43758.5453);
        float twinkle = 0.5 + 0.5 * sin(uTime * 1.3 + rh * 40.0);
        float glint = step(0.975, rh) * twinkle;
        totalEmissiveRadiance += mix(vec3(1.0, 0.75, 0.5), uAccent, rh) * glint * 0.06 * uNight;`,
      );
  };
  riverMaterial.customProgramCacheKey = () => "systems-city-river";
  const river = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1400, RIVER.zStart - RIVER.zEnd)),
    riverMaterial,
  );
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, 0.06, (RIVER.zStart + RIVER.zEnd) / 2);
  world.add(river);

  /* Camera route (built early: the filler city is carved around it) - */

  const route = {
    position: new THREE.CatmullRomCurve3([]),
    target: new THREE.CatmullRomCurve3([]),
    fovs: [] as number[],
    /** Curve point index of each chapter pose (waypoints sit in between). */
    knots: [] as number[],
    portrait: false,
  };

  function poseFor(chapterIndex: number, portrait: boolean): CameraPose {
    const chapter = CHAPTERS[chapterIndex];
    return portrait ? chapter.mobile : chapter.camera;
  }

  function buildRoute(portrait: boolean) {
    const positions: THREE.Vector3[] = [];
    const targets: THREE.Vector3[] = [];
    route.knots = [];
    CHAPTERS.forEach((chapter, index) => {
      const vias =
        (portrait ? chapter.via?.mobile : null) ?? chapter.via?.camera ?? [];
      if (index > 0) {
        for (const via of vias) {
          positions.push(new THREE.Vector3(...via.position));
          targets.push(new THREE.Vector3(...via.target));
        }
      }
      const pose = poseFor(index, portrait);
      route.knots.push(positions.length);
      positions.push(new THREE.Vector3(...pose.position));
      targets.push(new THREE.Vector3(...pose.target));
    });
    route.position = new THREE.CatmullRomCurve3(
      positions,
      false,
      "centripetal",
      0.5,
    );
    route.target = new THREE.CatmullRomCurve3(
      targets,
      false,
      "centripetal",
      0.5,
    );
    route.fovs = CHAPTERS.map((_, index) => poseFor(index, portrait).fov);
    route.portrait = portrait;
  }

  const isPortrait = () =>
    window.innerWidth < 768 || window.innerHeight / window.innerWidth > 1.15;
  buildRoute(isPortrait());

  /* Landmark: foundation (about) ------------------------------------ */

  const accentGlow = glowMaterial(PALETTE.dark.accent, 2.2);
  const towerHighlights: {
    material: THREE.MeshStandardMaterial;
    ring: THREE.Mesh;
    roof: THREE.Sprite;
    value: number;
    target: number;
  }[] = [];

  {
    const foundation = new THREE.Group();
    foundation.name = "foundation";
    foundation.position.set(FOUNDATION.x, 0, FOUNDATION.z);
    const size = FOUNDATION.plinth;

    const plinth = new THREE.Mesh(
      track(new THREE.BoxGeometry(size, 1.2, size).translate(0, 0.6, 0)),
      buildingMaterial("#1b1722"),
    );
    foundation.add(plinth);

    const edge = track(new THREE.BoxGeometry(size, 0.14, 0.14));
    for (const [x, z, rot] of [
      [0, size / 2, 0],
      [0, -size / 2, 0],
      [size / 2, 0, Math.PI / 2],
      [-size / 2, 0, Math.PI / 2],
    ]) {
      const line = new THREE.Mesh(edge, accentGlow);
      line.position.set(x, 1.22, z);
      line.rotation.y = rot;
      foundation.add(line);
    }

    // Full stack: data (heavy, few lights), service, interface (bright).
    const layers = [
      { w: 16, h: 8, y: 1.2, color: "#120f17", boost: 0, metal: 0.05 },
      { w: 13, h: 9, y: 10.0, color: "#2a2433", boost: 0.25, metal: 0.45 },
      { w: 10, h: 7.5, y: 19.8, color: "#2b2238", boost: 0.75, metal: 0.2 },
    ];
    for (const layer of layers) {
      const mesh = new THREE.Mesh(
        track(
          new THREE.BoxGeometry(layer.w, layer.h, layer.w).translate(
            0,
            layer.h / 2,
            0,
          ),
        ),
        buildingMaterial(layer.color, {
          boost: layer.boost,
          top: layer.y + layer.h,
          metalness: layer.metal,
          roughness: 0.6,
        }),
      );
      mesh.position.y = layer.y;
      foundation.add(mesh);
    }
    for (const [w, y] of [
      [14.4, 9.6],
      [11.4, 19.4],
    ]) {
      const seam = new THREE.Mesh(
        track(new THREE.BoxGeometry(w, 0.32, w)),
        accentGlow,
      );
      seam.position.y = y;
      foundation.add(seam);
    }
    const crown = makeSprite(PALETTE.dark.accent, 16);
    crown.position.y = 29;
    foundation.add(crown);
    world.add(foundation);
  }

  /* Studio: the room inside the core tower (about) ------------------ */

  const studio = createStudio(
    track,
    renderer.capabilities.getMaxAnisotropy(),
    glow,
  );
  world.add(studio.group);
  studio.lights.forEach((light) => world.add(light));
  shared.uCutMin0.value.copy(studio.apertures[0].min);
  shared.uCutMax0.value.copy(studio.apertures[0].max);
  shared.uCutMin1.value.copy(studio.apertures[1].min);
  shared.uCutMax1.value.copy(studio.apertures[1].max);

  /* Landmark: project district -------------------------------------- */

  function towerGeometries(spec: TowerSpec): THREE.BufferGeometry[] {
    const { width: w, depth: d, height: h } = spec;
    const box = (bw: number, bh: number, bd: number, y = 0, x = 0, z = 0) =>
      new THREE.BoxGeometry(bw, bh, bd).translate(x, y + bh / 2, z);
    switch (spec.kind) {
      case "setback":
        return [
          box(w, h * 0.6, d),
          box(w * 0.76, h * 0.25, d * 0.76, h * 0.6),
          box(w * 0.5, h * 0.15, d * 0.5, h * 0.85),
        ];
      case "cylinder":
        return [
          new THREE.CylinderGeometry(w / 2, w / 2, h, 48).translate(
            0,
            h / 2,
            0,
          ),
          new THREE.CylinderGeometry(
            w / 2 + 0.6,
            w / 2 + 0.6,
            1.2,
            48,
          ).translate(0, h * 0.5, 0),
        ];
      case "stepped":
        return [0, 1, 2, 3].map((i) =>
          box(w * (1 - i * 0.2), h * 0.25, d * (1 - i * 0.2), h * 0.25 * i),
        );
      case "slab":
        return [box(w, h, d), box(1.2, h + 8, d * 0.6, 0, w / 2 + 0.6)];
      case "twin":
        return [
          box(w * 0.38, h, d, 0, -w * 0.31),
          box(w * 0.38, h * 0.86, d, 0, w * 0.31),
          box(w * 0.3, 3, d * 0.5, h * 0.62),
        ];
      case "tapered":
      default:
        return [
          new THREE.CylinderGeometry(w * 0.32, w * 0.6, h, 4, 1)
            .rotateY(Math.PI / 4)
            .translate(0, h / 2, 0),
        ];
    }
  }

  const ringGeometry = track(
    new THREE.RingGeometry(1, 1.08, 64).rotateX(-Math.PI / 2),
  );
  TOWERS.forEach((spec) => {
    const group = new THREE.Group();
    group.name = "tower:" + spec.project;
    group.position.set(spec.x, 0, spec.z);
    const material = buildingMaterial("#1a1621", {
      top: spec.height + (spec.kind === "slab" ? 8 : 0),
      radial: spec.kind === "cylinder",
      roughness: 0.7,
      metalness: 0.2,
    });
    towerGeometries(spec).forEach((geometry) => {
      group.add(new THREE.Mesh(track(geometry), material));
    });
    const ringMaterial = track(
      new THREE.MeshBasicMaterial({
        color: PALETTE.dark.accent,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.scale.setScalar(Math.max(spec.width, spec.depth) * 0.95);
    ring.position.y = 0.08;
    group.add(ring);
    const roof = makeSprite(PALETTE.dark.accent, 10);
    roof.position.y = spec.height + 2.5;
    group.add(roof);
    world.add(group);
    towerHighlights.push({ material, ring, roof, value: 0, target: 0 });
  });

  /* Landmark: experience bridge -------------------------------------- */

  const pylonLights: THREE.Sprite[] = [];
  {
    const bridge = new THREE.Group();
    bridge.name = "bridge";
    const length = BRIDGE.zStart - BRIDGE.zEnd;
    const zMid = (BRIDGE.zStart + BRIDGE.zEnd) / 2;
    const steel = buildingMaterial("#211c29", {
      roughness: 0.5,
      metalness: 0.6,
      top: 0,
    });

    const deck = new THREE.Mesh(
      track(new THREE.BoxGeometry(BRIDGE.width, 1.2, length)),
      steel,
    );
    deck.position.set(0, BRIDGE.deckY - 0.6, zMid);
    bridge.add(deck);
    const rail = track(new THREE.BoxGeometry(0.16, 1.1, length));
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(rail, steel);
      r.position.set(
        side * (BRIDGE.width / 2 - 0.1),
        BRIDGE.deckY + 0.55,
        zMid,
      );
      bridge.add(r);
    }
    for (const z of [BRIDGE.zStart + 4, BRIDGE.zEnd - 4]) {
      const abutment = new THREE.Mesh(
        track(
          new THREE.BoxGeometry(14, BRIDGE.deckY, 10).translate(
            0,
            BRIDGE.deckY / 2,
            0,
          ),
        ),
        buildingMaterial("#16121b", { top: 0 }),
      );
      abutment.position.set(0, 0, z);
      bridge.add(abutment);
    }

    // Edge lights every 4 m on both sides.
    const lightCount = Math.floor(length / 4) * 2;
    const deckLights = new THREE.InstancedMesh(
      track(new THREE.BoxGeometry(0.28, 0.28, 0.28)),
      glowMaterial("#e4c7ff", 2.4),
      lightCount,
    );
    const m = new THREE.Matrix4();
    for (let i = 0; i < lightCount; i += 1) {
      const side = i % 2 ? 1 : -1;
      const z = BRIDGE.zStart - 2 - Math.floor(i / 2) * 4;
      m.makeTranslation(side * (BRIDGE.width / 2 - 0.1), BRIDGE.deckY + 1.2, z);
      deckLights.setMatrixAt(i, m);
    }
    bridge.add(deckLights);

    // Continuous edge strips give the dark deck a readable silhouette.
    const strip = track(new THREE.BoxGeometry(0.12, 0.12, length));
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(strip, accentGlow);
      edge.position.set(side * (BRIDGE.width / 2), BRIDGE.deckY - 0.05, zMid);
      bridge.add(edge);
    }

    // One pylon per role, joined to the deck by cable fans.
    const roles = Math.max(1, options.roleCount);
    const spacing = Math.min(22, (length - 16) / roles);
    const legGeometry = track(new THREE.BoxGeometry(0.9, 1, 0.9));
    const pierGeometry = track(
      new THREE.BoxGeometry(2.2, BRIDGE.deckY, 2.2).translate(
        0,
        BRIDGE.deckY / 2,
        0,
      ),
    );
    const apexY = BRIDGE.deckY + 24;
    const cablePoints: number[] = [];
    for (let i = 0; i < roles; i += 1) {
      const z = zMid + ((roles - 1) / 2 - i) * spacing;
      for (const side of [-1, 1]) {
        const baseX = side * (BRIDGE.width / 2 + 0.2);
        const dx = -baseX;
        const dy = apexY - BRIDGE.deckY;
        const len = Math.hypot(dx, dy);
        const leg = new THREE.Mesh(legGeometry, steel);
        leg.scale.y = len;
        leg.position.set(baseX + dx / 2, BRIDGE.deckY + dy / 2, z);
        leg.rotation.z = Math.atan2(-dx, dy);
        bridge.add(leg);
        const pier = new THREE.Mesh(pierGeometry, steel);
        pier.position.set(side * 3, 0, z);
        bridge.add(pier);
        for (const k of [6, 11]) {
          for (const dir of [-1, 1]) {
            cablePoints.push(
              0,
              apexY,
              z,
              side * (BRIDGE.width / 2 - 0.2),
              BRIDGE.deckY + 0.6,
              z + dir * k,
            );
          }
        }
      }
      const light = makeSprite("#e4c7ff", 9);
      light.position.set(0, apexY + 1, z);
      bridge.add(light);
      pylonLights.push(light);
    }
    const cableGeometry = track(new THREE.BufferGeometry());
    cableGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(cablePoints, 3),
    );
    const cableMaterial = track(
      new THREE.LineBasicMaterial({
        color: "#8a6fae",
        transparent: true,
        opacity: 0.22,
      }),
    );
    bridge.add(new THREE.LineSegments(cableGeometry, cableMaterial));
    world.add(bridge);
  }

  /* Landmark: skills lattice ------------------------------------------ */

  const lattice = new THREE.Group();
  lattice.name = "lattice";
  lattice.position.set(LATTICE.x, LATTICE.y, LATTICE.z);
  const latticeNodeMaterial = glowMaterial("#ffffff", 1);
  const latticeStrutMaterial = track(
    new THREE.MeshStandardMaterial({
      color: "#2a2333",
      roughness: 0.45,
      metalness: 0.7,
      emissive: PALETTE.dark.accent,
      emissiveIntensity: 0.15,
    }),
  );
  {
    const n = LATTICE.nodes;
    const s = LATTICE.spacing;
    const half = ((n - 1) * s) / 2;
    const nodes = new THREE.InstancedMesh(
      track(new THREE.OctahedronGeometry(0.55)),
      latticeNodeMaterial,
      n * n * n,
    );
    const struts = new THREE.InstancedMesh(
      track(new THREE.BoxGeometry(1, 1, 1)),
      latticeStrutMaterial,
      3 * n * n * (n - 1),
    );
    const rand = mulberry32(21);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const tones = [
      new THREE.Color("#c98cf2"),
      new THREE.Color("#ffd9a8"),
      new THREE.Color("#f4eefc"),
      new THREE.Color("#8a9dff"),
    ];
    let node = 0;
    let strut = 0;
    for (let x = 0; x < n; x += 1) {
      for (let y = 0; y < n; y += 1) {
        for (let z = 0; z < n; z += 1) {
          pos.set(x * s - half, y * s - half, z * s - half);
          m.makeTranslation(pos.x, pos.y, pos.z);
          nodes.setMatrixAt(node, m);
          const tone = tones[Math.floor(rand() * tones.length)].clone();
          nodes.setColorAt(node, tone.multiplyScalar(rand() < 0.35 ? 0.18 : 1));
          node += 1;
          const axes: [number, number, number][] = [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ];
          for (const [ax, ay, az] of axes) {
            if (x + ax >= n || y + ay >= n || z + az >= n) continue;
            scale.set(ax ? s : 0.12, ay ? s : 0.12, az ? s : 0.12);
            m.compose(
              new THREE.Vector3(
                pos.x + (ax * s) / 2,
                pos.y + (ay * s) / 2,
                pos.z + (az * s) / 2,
              ),
              q,
              scale,
            );
            struts.setMatrixAt(strut, m);
            strut += 1;
          }
        }
      }
    }
    struts.count = strut;
    lattice.add(nodes, struts);
    world.add(lattice);

    const columnHeight = LATTICE.y - half - 0.6;
    const column = new THREE.Mesh(
      track(
        new THREE.BoxGeometry(1.6, columnHeight, 1.6).translate(
          0,
          columnHeight / 2,
          0,
        ),
      ),
      buildingMaterial("#1d1824", { top: 0, metalness: 0.5, roughness: 0.5 }),
    );
    column.position.set(LATTICE.x, 0, LATTICE.z);
    const pedestal = new THREE.Mesh(
      track(new THREE.BoxGeometry(12, 0.8, 12).translate(0, 0.4, 0)),
      buildingMaterial("#1b1722", { top: 0 }),
    );
    pedestal.position.set(LATTICE.x, 0, LATTICE.z);
    world.add(column, pedestal);
  }

  /* Landmark: contact beacon ------------------------------------------ */

  const beacon = new THREE.Group();
  beacon.name = "beacon";
  beacon.position.set(BEACON.x, 0, BEACON.z);
  const beaconCoreMaterial = glowMaterial("#f2e4ff", 3);
  const beamUniforms = {
    uIntensity: { value: 0.5 },
    uColor: { value: new THREE.Color("#c98cf2") },
  };
  const beaconInner = makeSprite("#e8d2ff", 16, false);
  const beaconOuter = makeSprite(PALETTE.dark.accent, 70, false);
  {
    const podium = new THREE.Mesh(
      track(new THREE.BoxGeometry(16, 4, 16).translate(0, 2, 0)),
      buildingMaterial("#1b1722", { top: 0 }),
    );
    beacon.add(podium);
    const shaftHeight = BEACON.height - 6;
    const shaft = new THREE.Mesh(
      track(
        new THREE.CylinderGeometry(1.4, 4.4, shaftHeight, 4, 1)
          .rotateY(Math.PI / 4)
          .translate(0, 4 + shaftHeight / 2, 0),
      ),
      // No windows: the spire reads as an instrument, not another tower.
      buildingMaterial("#1e1926", { top: 0, metalness: 0.55, roughness: 0.45 }),
    );
    beacon.add(shaft);
    for (let i = 1; i <= 5; i += 1) {
      const t = i / 6;
      const r = lerp(4.4, 1.4, t) + 0.25;
      const band = new THREE.Mesh(
        track(
          new THREE.CylinderGeometry(r, r, 0.35, 4, 1, true).rotateY(
            Math.PI / 4,
          ),
        ),
        accentGlow,
      );
      band.position.y = 4 + shaftHeight * t;
      beacon.add(band);
    }
    const topY = 4 + shaftHeight + 1.6;
    const core = new THREE.Mesh(
      track(new THREE.SphereGeometry(1.8, 24, 16)),
      beaconCoreMaterial,
    );
    core.position.y = topY;
    beaconInner.position.y = topY;
    beaconOuter.position.y = topY;
    beacon.add(core, beaconInner, beaconOuter);

    const beamMaterial = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: beamUniforms,
        vertexShader: `
          varying float vY;
          varying float vFacing;
          void main() {
            vY = uv.y;
            vec3 n = normalize(normalMatrix * normal);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vFacing = abs(dot(n, normalize(-mv.xyz)));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform float uIntensity;
          uniform vec3 uColor;
          varying float vY;
          varying float vFacing;
          void main() {
            float a = pow(1.0 - vY, 1.7) * pow(vFacing, 2.0) * uIntensity * 0.5;
            gl_FragColor = vec4(uColor * a, a);
            #include <colorspace_fragment>
          }`,
      }),
    );
    const beam = new THREE.Mesh(
      track(
        new THREE.CylinderGeometry(3.4, 1.0, 520, 24, 1, true).translate(
          0,
          260,
          0,
        ),
      ),
      beamMaterial,
    );
    beam.position.y = topY;
    beam.renderOrder = 5;
    beacon.add(beam);
  }
  world.add(beacon);

  /* Filler city: instanced blocks carved around the route ----------- */

  const roofLights: THREE.Matrix4[] = [];
  {
    const rand = mulberry32(1987);
    const routeSamples: THREE.Vector3[] = [];
    for (const portrait of [false, true]) {
      buildRoute(portrait);
      for (let i = 0; i <= 600; i += 1)
        routeSamples.push(route.position.getPoint(i / 600));
    }
    buildRoute(isPortrait());

    // Sight lines from every chapter camera to its target must stay clear.
    const sightLines = CHAPTERS.flatMap((_, index) =>
      [false, true].map((portrait) => {
        const pose = poseFor(index, portrait);
        return [
          new THREE.Vector3(...pose.position),
          new THREE.Vector3(...pose.target),
        ];
      }),
    );

    const excluded = (x: number, z: number, h: number, r: number) => {
      const ax = Math.abs(x);
      if (ax < 15 + r) return true;
      // Open approach: the hero looks over a clear foreground at the skyline.
      if (z > 55 || (z > -30 && ax < 90)) return true;
      if (
        x > FOUNDATION.x - FOUNDATION.plinth / 2 - 4 - r &&
        x < FOUNDATION.x + FOUNDATION.plinth / 2 + 4 + r &&
        z < FOUNDATION.z + 17 + r &&
        z > FOUNDATION.z - 17 - r
      )
        return true;
      if (z < -72 && z > -166 && ax < 38 + r) return true;
      if (z < RIVER.zStart + 4 + r && z > RIVER.zEnd - 4 - r) return true;
      if (z < -304 + r && z > -420 - r && ax < 62 + r) return true;
      for (const s of routeSamples) {
        if (s.y < h + 8 && Math.hypot(s.x - x, s.z - z) < r + 9) return true;
      }
      for (const [a, b] of sightLines) {
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const t = clamp(
          ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz),
          0,
          1,
        );
        const y = lerp(a.y, b.y, t);
        if (
          y < h + 3 &&
          Math.hypot(a.x + abx * t - x, a.z + abz * t - z) < r + 5
        )
          return true;
      }
      return false;
    };

    const candidates: number[][] = [];
    for (let z = 52; z > -560; z -= 15) {
      for (let x = -200; x <= 200; x += 15) {
        const px = x + (rand() - 0.5) * 6;
        const pz = z + (rand() - 0.5) * 6;
        const w = 6 + rand() * 8;
        const d = 6 + rand() * 8;
        const near = Math.abs(px) < 70 ? 1.15 : 0.8;
        let h = (5 + Math.pow(rand(), 2.2) * 44) * near;
        if (rand() < 0.04) h = 55 + rand() * 30;
        const r = Math.hypot(w, d) / 2;
        if (excluded(px, pz, h, r)) continue;
        candidates.push([px, pz, w, d, h, rand()]);
      }
    }
    candidates.sort((a, b) => a[5] - b[5]);
    const chosen = candidates.slice(0, tier.filler);

    const filler = new THREE.InstancedMesh(
      track(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
      buildingMaterial("#17131d"),
      chosen.length,
    );
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    chosen.forEach(([x, z, w, d, h], index) => {
      m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(w, h, d));
      filler.setMatrixAt(index, m);
      if (h > 42)
        roofLights.push(new THREE.Matrix4().makeTranslation(x, h + 0.6, z));
    });
    filler.name = "filler-city";
    world.add(filler);

    if (roofLights.length) {
      const warn = new THREE.InstancedMesh(
        track(new THREE.BoxGeometry(0.6, 0.6, 0.6)),
        glowMaterial("#ff5d8f", 2),
        roofLights.length,
      );
      roofLights.forEach((matrix, index) => warn.setMatrixAt(index, matrix));
      world.add(warn);
    }
  }

  /* Motes: camera-relative, recycled within a box ------------------- */

  const moteUniforms = {
    uCam: { value: new THREE.Vector3() },
    uTime: shared.uTime,
    uBox: { value: new THREE.Vector3(140, 60, 140) },
    uColor: { value: new THREE.Color("#e0c8ff") },
    uOpacity: { value: 0.55 },
    uPixelRatio: { value: dpr },
  };
  const moteGeometry = track(new THREE.BufferGeometry());
  {
    const rand = mulberry32(99);
    const positions = new Float32Array(tier.motes * 3);
    for (let i = 0; i < tier.motes; i += 1) {
      positions.set(
        [(rand() - 0.5) * 140, (rand() - 0.5) * 60, (rand() - 0.5) * 140],
        i * 3,
      );
    }
    moteGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3),
    );
  }
  const motes = new THREE.Points(
    moteGeometry,
    track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: moteUniforms,
        vertexShader: `
          uniform vec3 uCam;
          uniform float uTime;
          uniform vec3 uBox;
          uniform float uPixelRatio;
          varying float vFade;
          void main() {
            vec3 p = position + vec3(sin(uTime * 0.13 + position.y) * 1.6, uTime * 0.32, cos(uTime * 0.11 + position.x) * 1.6);
            p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
            vec4 mv = viewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = 0.28 * uPixelRatio * (300.0 / -mv.z);
            vFade = (1.0 - smoothstep(35.0, 68.0, -mv.z)) * smoothstep(1.5, 6.0, -mv.z);
          }`,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying float vFade;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.0, d) * uOpacity * vFade;
            gl_FragColor = vec4(uColor * a, a);
            #include <colorspace_fragment>
          }`,
      }),
    ),
  );
  motes.frustumCulled = false;
  scene.add(motes);

  /* Dev-only: warn when the camera route clips landmark geometry ---- */

  if (process.env.NODE_ENV !== "production") {
    const boxes: [string, THREE.Box3][] = [
      ...[
        [8.4, 0, 9.4],
        [6.9, 10, 19.4],
        [5.4, 19.8, 27.7],
      ].map(([half, y0, y1]): [string, THREE.Box3] => [
        "foundation",
        new THREE.Box3(
          new THREE.Vector3(FOUNDATION.x - half, y0, FOUNDATION.z - half),
          new THREE.Vector3(FOUNDATION.x + half, y1, FOUNDATION.z + half),
        ),
      ]),
      ...TOWERS.map((t): [string, THREE.Box3] => [
        t.project,
        new THREE.Box3(
          new THREE.Vector3(t.x - t.width / 2 - 2, 0, t.z - t.depth / 2 - 2),
          new THREE.Vector3(
            t.x + t.width / 2 + 2,
            t.height + 10,
            t.z + t.depth / 2 + 2,
          ),
        ),
      ]),
      [
        "bridge",
        new THREE.Box3(
          new THREE.Vector3(-7, 0, BRIDGE.zEnd),
          new THREE.Vector3(7, BRIDGE.deckY + 38, BRIDGE.zStart),
        ),
      ],
      [
        "lattice",
        new THREE.Box3(
          new THREE.Vector3(-14, 0, LATTICE.z - 14),
          new THREE.Vector3(14, LATTICE.y + 14, LATTICE.z + 14),
        ),
      ],
      [
        "beacon",
        new THREE.Box3(
          new THREE.Vector3(-10, 0, BEACON.z - 10),
          new THREE.Vector3(10, BEACON.height + 4, BEACON.z + 10),
        ),
      ],
    ];
    for (const portrait of [false, true]) {
      buildRoute(portrait);
      for (let i = 0; i <= 800; i += 1) {
        const p = route.position.getPoint(i / 800);
        // The route is meant to thread the studio's windows.
        if (studio.passage.some((box) => box.containsPoint(p))) continue;
        const hit = boxes.find(([, box]) => box.containsPoint(p));
        if (hit) {
          console.warn(
            `[systems-city] ${portrait ? "portrait" : "landscape"} route clips ${hit[0]} at u=${(i / 800).toFixed(3)}`,
            p.toArray().map((v) => v.toFixed(1)),
          );
          break;
        }
      }
    }
    buildRoute(isPortrait());
  }

  /* Runtime state ---------------------------------------------------- */

  const channels: WorldChannels = { ...CHAPTERS[0].world };
  const cameraPosition = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const allowParallax = () => !coarse && !reduce;
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function applyTheme() {
    (Object.keys(colors) as PaletteKey[]).forEach((k) => {
      colors[k].copy(lightColors[k]).lerp(darkColors[k], themeMix);
    });
    shared.uNight.value = themeMix;
    fog.color.copy(colors.fog);
    renderer.setClearColor(colors.fog);
    hemi.color.copy(colors.hemiSky);
    hemi.groundColor.copy(colors.hemiGround);
    hemi.intensity = lerp(SCALARS.light.hemi, SCALARS.dark.hemi, themeMix);
    key.color.copy(colors.key);
    key.intensity = lerp(SCALARS.light.key, SCALARS.dark.key, themeMix);
    starMaterial.opacity = lerp(
      SCALARS.light.stars,
      SCALARS.dark.stars,
      themeMix,
    );
    stars.visible = starMaterial.opacity > 0.01;
    moteUniforms.uOpacity.value = lerp(
      SCALARS.light.motes,
      SCALARS.dark.motes,
      themeMix,
    );
    accentGlow.color
      .copy(colors.accent)
      .multiplyScalar(lerp(1.2, 2.2, themeMix));
    groundMaterial.color.copy(colors.ground);
    riverMaterial.color.copy(colors.river);
    disposables.forEach((item) => {
      if (
        item instanceof THREE.MeshStandardMaterial &&
        item.userData.baseColor
      ) {
        // Light mode lifts every building towards the pale palette.
        const base = item.userData.baseColor as THREE.Color;
        item.color.copy(colors.building).lerp(base, themeMix);
      }
    });
  }
  applyTheme();

  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const portrait = isPortrait();
    if (portrait !== route.portrait) buildRoute(portrait);
    moteUniforms.uPixelRatio.value = dpr;
  }

  function resolveFrame(dt: number) {
    const state = conductor.getState();
    const last = CHAPTERS.length - 1;
    // Reduced motion snaps to the nearest composed chapter.
    const progress = reduce ? Math.round(state.exact) : state.smooth;
    const index = Math.min(Math.floor(progress), last - 1);
    const local = clamp(progress - index, 0, 1);
    // Ease inside each segment so the camera settles while a chapter is read.
    const eased = lerp(local, smoothstep(0, 1, local), 0.6);
    const knot = lerp(route.knots[index], route.knots[index + 1], eased);
    const u = knot / route.knots[last];

    route.position.getPoint(u, cameraPosition);
    route.target.getPoint(u, cameraTarget);
    camera.fov = lerp(route.fovs[index], route.fovs[index + 1], eased);

    const a = CHAPTERS[index].world;
    const b = CHAPTERS[index + 1].world;
    (Object.keys(channels) as (keyof WorldChannels)[]).forEach((k) => {
      channels[k] = lerp(a[k], b[k], eased);
    });

    // Restrained pointer parallax on fine pointers only.
    // Near and inside the studio the windows are tight: calm the parallax.
    const roomy = 1 - studio.proximity(cameraPosition) * 0.88;
    pointer.sx = damp(pointer.sx, allowParallax() ? pointer.x : 0, 3, dt);
    pointer.sy = damp(pointer.sy, allowParallax() ? pointer.y : 0, 3, dt);
    right.subVectors(cameraTarget, cameraPosition).cross(up).normalize();
    camera.position
      .copy(cameraPosition)
      .addScaledVector(right, pointer.sx * 1.6 * roomy)
      .addScaledVector(up, pointer.sy * 0.8 * roomy);
    cameraTarget.addScaledVector(right, pointer.sx * 0.6 * roomy);
    camera.lookAt(cameraTarget);
    camera.updateProjectionMatrix();

    shared.uWake.value = channels.wake;
    fog.density = channels.fog;
    renderer.toneMappingExposure = channels.exposure;
    avenueUniforms.uAvenue.value = channels.avenue;
    avenueUniforms.uLitZ.value = camera.position.z - 30;

    const pulse = reduce ? 1 : 0.86 + 0.14 * Math.sin(time * 1.7);
    const beaconLevel = channels.beacon * pulse;
    beamUniforms.uIntensity.value = beaconLevel * lerp(0.45, 1, themeMix);
    beaconInner.material.opacity = beaconLevel;
    beaconOuter.material.opacity = beaconLevel * lerp(0.3, 0.75, themeMix);
    beaconCoreMaterial.color
      .copy(beaconCoreMaterial.userData.base)
      .multiplyScalar(0.4 + beaconLevel * 0.8);

    latticeNodeMaterial.color.setScalar(
      0.25 + channels.lattice * 2.2 * lerp(0.6, 1, themeMix),
    );
    latticeStrutMaterial.emissiveIntensity = 0.06 + channels.lattice * 0.4;
    if (!reduce) lattice.rotation.y += dt * 0.06;

    pylonLights.forEach((light, i) => {
      light.material.opacity =
        0.15 + 0.85 * smoothstep(3.3 + i * 0.16, 3.55 + i * 0.16, progress);
    });

    let highlightMoving = false;
    towerHighlights.forEach((tower) => {
      tower.value = reduce
        ? tower.target
        : damp(tower.value, tower.target, 7, dt);
      if (Math.abs(tower.value - tower.target) > 0.002) highlightMoving = true;
      // District channel keeps project crowns distinct from the filler city.
      tower.material.userData.highlight.value = Math.max(
        tower.value,
        channels.district,
      );
      (tower.ring.material as THREE.MeshBasicMaterial).opacity =
        tower.value * 0.9;
      tower.roof.material.opacity = 0.3 + tower.value * 0.7;
      tower.roof.scale.setScalar(10 + tower.value * 8);
    });

    studio.update(time, dt, camera.position, reduce);
    moteUniforms.uCam.value.copy(camera.position);
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    return { state, highlightMoving };
  }

  /* Loop, governor, lifecycle ---------------------------------------- */

  let time = 0;
  let raf = 0;
  let lastNow = 0;
  let running = false;
  let firstFrameSent = false;
  let needsRender = true;
  let frameCount = 0;
  let slowWindow = 0;
  let slowFrames = 0;
  let statsClock = 0;
  let statsFrames = 0;

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const rawDt = lastNow ? (now - lastNow) / 1000 : 1 / 60;
    const dt = Math.min(rawDt, 1 / 30);
    lastNow = now;
    if (!reduce) time += dt;
    shared.uTime.value = time;

    const scrolled = conductor.update(dt);
    const themeMoving = Math.abs(themeMix - themeTarget) > 0.001;
    if (themeMoving) {
      themeMix = damp(themeMix, themeTarget, 6, dt);
      if (Math.abs(themeMix - themeTarget) < 0.002) themeMix = themeTarget;
      applyTheme();
    }

    const { state, highlightMoving } = resolveFrame(dt);
    // Reduced motion has no ambient loops: render only when something changed.
    if (reduce && !scrolled && !themeMoving && !highlightMoving && !needsRender)
      return;
    needsRender = false;
    renderer.render(scene, camera);

    frameCount += 1;
    // Frames over 250 ms are stalls or a throttled background window, not
    // evidence that the device is too slow; leave them out of the governor.
    if (frameCount > 90 && !reduce && rawDt < 0.25) {
      slowWindow += 1;
      if (rawDt > 0.022) slowFrames += 1;
      if (slowWindow >= 120) {
        if (slowFrames > 90 && dpr > 1) {
          dpr = Math.max(1, dpr - 0.35);
          renderer.setPixelRatio(dpr);
          resize();
        }
        slowWindow = 0;
        slowFrames = 0;
      }
    }

    if (options.onStats) {
      statsClock += dt;
      statsFrames += 1;
      if (statsClock > 0.5) {
        options.onStats({
          fps: Math.round(statsFrames / statsClock),
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          dpr,
          tier: tierName,
          exact: state.exact,
          smooth: state.smooth,
          chapter: CHAPTERS[state.index].id,
        });
        statsClock = 0;
        statsFrames = 0;
      }
    }
  }

  const onPointerMove = (event: PointerEvent) => {
    pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
    pointer.y = -(event.clientY / window.innerHeight - 0.5) * 2;
  };
  const onResize = () => {
    resize();
    needsRender = true;
  };
  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (running && !raf) {
      lastNow = 0;
      conductor.read();
      needsRender = true;
      raf = requestAnimationFrame(frame);
    }
  };
  const onContextLost = (event: Event) => {
    event.preventDefault();
    stop();
    options.onContextLost?.();
  };

  async function start() {
    resize();
    conductor.start();
    resolveFrame(1 / 60);
    try {
      await renderer.compileAsync(scene, camera);
    } catch {
      // Older drivers: the first render compiles instead.
    }
    if (disposed) return;
    renderer.render(scene, camera);
    running = true;
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("webglcontextlost", onContextLost);
    raf = requestAnimationFrame(frame);
    if (!firstFrameSent) {
      firstFrameSent = true;
      options.onFirstFrame?.();
    }
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    raf = 0;
    conductor.stop();
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("webglcontextlost", onContextLost);
  }

  let disposed = false;
  function destroy() {
    if (disposed) return;
    disposed = true;
    stop();
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
    });
    disposables.forEach((item) => item.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return {
    start,
    destroy,
    setTheme(dark: boolean) {
      themeTarget = dark ? 1 : 0;
      needsRender = true;
    },
    setReducedMotion(value: boolean) {
      reduce = value;
      conductor.setReducedMotion(value);
      needsRender = true;
    },
    /** Light one project tower; mirrors hover/focus on its DOM card. */
    highlightProject(index: number | null) {
      towerHighlights.forEach((tower, i) => {
        tower.target = i === index ? 1 : 0;
      });
      needsRender = true;
    },
  };
}

export type SystemsCity = ReturnType<typeof createSystemsCity>;
