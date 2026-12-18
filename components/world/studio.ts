/*
 * The studio: a loft inside the foundation tower's service layer, where a
 * stylised Nobert sits coding. The camera enters through the front window
 * (About) and leaves through the back one (towards Projects).
 *
 * Everything is procedural: primitives, two canvas textures (code editor and
 * a browser preview) and a striped canvas for the sofa from his portrait.
 */
import * as THREE from "three";
import { STUDIO } from "./world-spec";

type Track = <T extends { dispose: () => void }>(item: T) => T;

export interface Studio {
  group: THREE.Group;
  /** Kept outside `group` so hiding the room never changes the light count. */
  lights: THREE.PointLight[];
  /** World-space boxes the building shader carves out (the two windows). */
  apertures: [THREE.Box3, THREE.Box3];
  /** Interior plus window tunnels: where the camera route may pass. */
  passage: THREE.Box3[];
  update(
    time: number,
    dt: number,
    camera: THREE.Vector3,
    reduce: boolean,
  ): void;
  /** 0 outside, 1 inside the loft: used to calm pointer parallax. */
  proximity(camera: THREE.Vector3): number;
}

const SKIN = "#6a4330";
const HAIR = "#141011";
const SHIRT = "#8a9490";
const DENIM = "#35507e";

/* Code shown on the main monitor: the portfolio's own scroll world. */
const CODE = [
  'import { useEffect, useRef } from "react";',
  'import { createScrollConductor } from "./scroll-conductor";',
  'import { createSystemsCity } from "./systems-city";',
  "",
  "// One persistent world; native scroll is the conductor.",
  "export default function ScrollWorld() {",
  "  const canvasRef = useRef<HTMLCanvasElement>(null);",
  "  const [ready, setReady] = useState(false);",
  "",
  "  useEffect(() => {",
  "    const canvas = canvasRef.current;",
  "    if (!canvas || !supportsWebGL2()) return;",
  "    const conductor = createScrollConductor({",
  '      sections: "#main-content > section",',
  "      damping: 4.6,",
  "    });",
  "",
  "    const boot = async () => {",
  "      await document.fonts.ready;",
  "      const city = createSystemsCity({",
  "        canvas,",
  "        conductor,",
  "        dark: isDark(),",
  "        reducedMotion: prefersReducedMotion(),",
  "        onFirstFrame: () => setReady(true),",
  "      });",
  "      await city.start();",
  "    };",
  "",
  "    requestIdleCallback(boot);",
  "    return () => conductor.destroy();",
  "  }, []);",
  "",
  "  return (",
  "    <canvas",
  "      ref={canvasRef}",
  '      aria-hidden="true"',
  '      className={cn("world-canvas", ready && "opacity-100")}',
  "    />",
  "  );",
  "}",
  "",
  "export async function getSupplier(id: string) {",
  "  const res = await fetch(`/api/suppliers/${id}`);",
  '  if (!res.ok) throw new Error("Supplier not found");',
  "  return (await res.json()) as Supplier;",
  "}",
  "",
  "interface Supplier {",
  "  id: string;",
  "  name: string;",
  '  status: "pending" | "approved";',
  "  documents: Attachment[];",
  "}",
  "",
];

const KEYWORDS =
  /^(import|from|export|default|function|const|let|return|await|async|if|throw|new|interface|type|as)$/;

function codeCanvas(lineCount: number) {
  const width = 1024;
  const height = 2048;
  const lineH = height / lineCount;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#15121c";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#0f0d14";
  ctx.fillRect(0, 0, 70, height);
  ctx.font = '19px ui-monospace, "Cascadia Code", Consolas, monospace';
  ctx.textBaseline = "middle";

  for (let i = 0; i < lineCount; i += 1) {
    const y = i * lineH + lineH / 2;
    const line = CODE[i % CODE.length];
    ctx.fillStyle = "#4d4762";
    ctx.textAlign = "right";
    ctx.fillText(String(i + 1), 54, y);
    ctx.textAlign = "left";
    let x = 92;
    const indent = line.match(/^ */)![0].length;
    x += indent * 11.4;
    const body = line.slice(indent);
    if (body.startsWith("//")) {
      ctx.fillStyle = "#6b6585";
      ctx.fillText(body, x, y);
      continue;
    }
    // Tiny tokenizer: strings, words, everything else.
    const tokens =
      body.match(/(".*?"|`.*?`|[A-Za-z_$][\w$]*|\d+(\.\d+)?|\s+|.)/g) ?? [];
    tokens.forEach((token, index) => {
      const next = tokens[index + 1];
      if (/^["`]/.test(token)) ctx.fillStyle = "#c3e88d";
      else if (KEYWORDS.test(token)) ctx.fillStyle = "#c792ea";
      else if (/^\d/.test(token)) ctx.fillStyle = "#f78c6c";
      else if (/^[A-Z]/.test(token)) ctx.fillStyle = "#ffcb6b";
      else if (next === "(") ctx.fillStyle = "#82aaff";
      else if (/^[{}()[\]<>/=;:,.|&!?]+$/.test(token))
        ctx.fillStyle = "#89ddff";
      else ctx.fillStyle = "#dcd6ea";
      ctx.fillText(token, x, y);
      x += ctx.measureText(token).width;
    });
  }
  return canvas;
}

/* Portrait side monitor: a browser preview of this very homepage. */
function previewCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 640;
  const ctx = canvas.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, 0, 640);
  bg.addColorStop(0, "#07060b");
  bg.addColorStop(0.55, "#1d1030");
  bg.addColorStop(1, "#3a1d5c");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 384, 640);
  ctx.fillStyle = "#1b1823";
  ctx.fillRect(0, 0, 384, 34);
  for (const [i, c] of ["#ff5f57", "#febc2e", "#28c840"].entries()) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(18 + i * 18, 17, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#2a2633";
  ctx.fillRect(80, 9, 270, 16);
  ctx.fillStyle = "#b76ae3";
  ctx.fillRect(24, 62, 26, 26);
  ctx.fillStyle = "#f4f0fa";
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.fillText("Nobert", 24, 190);
  ctx.fillText("Langat.", 24, 236);
  ctx.fillStyle = "#c98af0";
  ctx.fillText("Clear digital", 24, 290);
  ctx.fillText("products.", 24, 336);
  ctx.fillStyle = "#8f879f";
  for (let i = 0; i < 4; i += 1)
    ctx.fillRect(24, 372 + i * 18, 300 - i * 40, 8);
  ctx.fillStyle = "#b76ae3";
  ctx.fillRect(24, 470, 130, 38);
  ctx.strokeStyle = "#5a5268";
  ctx.strokeRect(166, 470, 110, 38);
  // Skyline silhouette, like the real hero.
  ctx.fillStyle = "#0a0810";
  let x = 0;
  while (x < 384) {
    const w = 18 + ((x * 37) % 23);
    const h = 40 + ((x * 53) % 70);
    ctx.fillRect(x, 640 - h, w - 3, h);
    x += w;
  }
  return canvas;
}

/* Red-and-white striped upholstery, as in the portrait. */
function stripeCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 8;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#c2283a";
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = "#efe3e3";
  for (let i = 0; i < 64; i += 16) ctx.fillRect(i + 8, 0, 5, 8);
  return canvas;
}

/* Blue panelled wall, as behind him in the portrait. */
function panelCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#1f3c95";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#16307c";
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, 208, 208);
  ctx.strokeStyle = "#2c4daa";
  ctx.lineWidth = 2;
  ctx.strokeRect(30, 30, 196, 196);
  return canvas;
}

export function createStudio(
  track: Track,
  maxAnisotropy: number,
  glow: THREE.Texture,
): Studio {
  const group = new THREE.Group();
  group.name = "studio";
  const [x0, y0, z0] = STUDIO.min;
  const [x1, y1, z1] = STUDIO.max;
  const win = STUDIO.window;
  const wx0 = win.x - win.width / 2;
  const wx1 = win.x + win.width / 2;
  const wy0 = win.y - win.height / 2;
  const wy1 = win.y + win.height / 2;

  const box = (w: number, h: number, d: number) =>
    track(new THREE.BoxGeometry(w, h, d));
  const std = (
    color: THREE.ColorRepresentation,
    roughness = 0.8,
    extra: THREE.MeshStandardMaterialParameters = {},
  ) =>
    track(
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness: 0.02,
        ...extra,
      }),
    );
  const canvasTexture = (canvas: HTMLCanvasElement) => {
    const texture = track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, maxAnisotropy);
    return texture;
  };
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = group,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  /* Shell: floor, ceiling, walls with window holes, window tunnels ---- */

  const wallMat = std("#4d4039", 0.92);
  const ceilingMat = std("#2e292c", 0.95);
  const panelTex = canvasTexture(panelCanvas());
  panelTex.wrapS = panelTex.wrapT = THREE.RepeatWrapping;
  panelTex.repeat.set((z1 - z0) / 1.6, (y1 - y0) / 1.6);
  const blueWall = std("#ffffff", 0.75, { map: panelTex });
  const floorMat = std("#6a4632", 0.6);
  const W = x1 - x0;
  const D = z1 - z0;
  const H = y1 - y0;

  const plane = (w: number, h: number, material: THREE.Material) =>
    new THREE.Mesh(track(new THREE.PlaneGeometry(w, h)), material);
  const floor = plane(W, D, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((x0 + x1) / 2, y0, (z0 + z1) / 2);
  const ceiling = plane(W, D, ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set((x0 + x1) / 2, y1, (z0 + z1) / 2);
  const left = plane(D, H, blueWall);
  left.rotation.y = Math.PI / 2;
  left.position.set(x0, (y0 + y1) / 2, (z0 + z1) / 2);
  const right = plane(D, H, wallMat);
  right.rotation.y = -Math.PI / 2;
  right.position.set(x1, (y0 + y1) / 2, (z0 + z1) / 2);
  group.add(floor, ceiling, left, right);

  // Floor planks: faint seams running towards the windows.
  {
    const count = Math.floor((x1 - x0) / 0.6);
    const seams = new THREE.InstancedMesh(
      track(new THREE.PlaneGeometry(0.02, D).rotateX(-Math.PI / 2)),
      std("#3a281e", 0.7),
      count,
    );
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i += 1) {
      m.makeTranslation(x0 + 0.6 * (i + 1), y0 + 0.002, (z0 + z1) / 2);
      seams.setMatrixAt(i, m);
    }
    group.add(seams);
  }

  // Front (z1, facing -Z) and back (z0, facing +Z) walls, each with a window.
  for (const [z, facing, face] of [
    [z1, Math.PI, STUDIO.frontFace],
    [z0, 0, STUDIO.backFace],
  ] as const) {
    const pieces: [number, number, number, number][] = [
      [x0, wx0, y0, y1],
      [wx1, x1, y0, y1],
      [wx0, wx1, y0, wy0],
      [wx0, wx1, wy1, y1],
    ];
    for (const [a, b, c, d] of pieces) {
      const piece = plane(b - a, d - c, wallMat);
      piece.rotation.y = facing;
      piece.position.set((a + b) / 2, (c + d) / 2, z);
      group.add(piece);
    }
    // Window tunnel through the wall thickness, plus a sill and a frame.
    const depth = Math.abs(face - z);
    const mid = (face + z) / 2;
    add(box(win.width, 0.06, depth), wallMat, win.x, wy0 - 0.03, mid);
    add(box(win.width, 0.06, depth), wallMat, win.x, wy1 + 0.03, mid);
    add(box(0.06, win.height, depth), wallMat, wx0 - 0.03, win.y, mid);
    add(box(0.06, win.height, depth), wallMat, wx1 + 0.03, win.y, mid);
    const sill = std("#3b3440", 0.5, { metalness: 0.4 });
    add(box(win.width + 0.3, 0.07, depth + 0.25), sill, win.x, wy0 - 0.04, mid);
  }

  /* Exterior window frames: thin warm-violet light lines -------------- */

  const frameMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#d9a6ff").multiplyScalar(1.6),
    }),
  );
  for (const face of [STUDIO.frontFace, STUDIO.backFace]) {
    const out = face + (face > -34 ? 0.03 : -0.03);
    add(box(win.width + 0.16, 0.08, 0.04), frameMat, win.x, wy0 - 0.04, out);
    add(box(win.width + 0.16, 0.08, 0.04), frameMat, win.x, wy1 + 0.04, out);
    add(box(0.08, win.height, 0.04), frameMat, wx0 - 0.04, win.y, out);
    add(box(0.08, win.height, 0.04), frameMat, wx1 + 0.04, win.y, out);
  }

  /* Desk and the developer ------------------------------------------- */

  // Local frame: origin under the chair, +Z = the way he faces (towards -X
  // in the world), +X = his left (towards the front window).
  const rig = new THREE.Group();
  rig.position.set(...STUDIO.seat);
  rig.rotation.y = -Math.PI / 2;
  group.add(rig);

  const walnut = std("#5b3b27", 0.55);
  const metalDark = std("#1c1b20", 0.4, { metalness: 0.7 });
  const plastic = std("#121116", 0.5);

  // Desk: top, two slab legs, cable tray.
  add(box(2.0, 0.045, 0.78), walnut, 0, 0.74, 0.74, rig);
  add(box(0.05, 0.72, 0.7), metalDark, -0.92, 0.36, 0.74, rig);
  add(box(0.05, 0.72, 0.7), metalDark, 0.92, 0.36, 0.74, rig);
  add(box(1.6, 0.05, 0.08), metalDark, 0, 0.6, 1.02, rig);

  // Main monitor (landscape) with the code editor.
  const lineCount = 80;
  const visibleLines = 22;
  const codeTex = canvasTexture(codeCanvas(lineCount));
  codeTex.wrapT = THREE.RepeatWrapping;
  codeTex.repeat.set(1, visibleLines / lineCount);
  codeTex.offset.y = 1 - visibleLines / lineCount;
  const screenMat = track(
    new THREE.MeshBasicMaterial({ map: codeTex, toneMapped: false }),
  );
  screenMat.color.setScalar(0.92);
  add(box(0.78, 0.47, 0.03), plastic, 0, 1.1, 0.98, rig);
  const screen = plane(0.74, 0.43, screenMat);
  screen.rotation.y = Math.PI;
  screen.position.set(0, 1.1, 0.963);
  rig.add(screen);
  add(box(0.06, 0.3, 0.04), metalDark, 0, 0.88, 1.01, rig);
  add(box(0.26, 0.015, 0.2), metalDark, 0, 0.77, 0.98, rig);

  // Current-line highlight and a caret that types along it.
  const lineMat = track(
    new THREE.MeshBasicMaterial({
      color: "#b76ae3",
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const lineH = 0.43 / visibleLines;
  const highlightY = 1.1 - 0.215 + lineH * 5.5;
  const highlight = plane(0.7, lineH, lineMat);
  highlight.rotation.y = Math.PI;
  highlight.position.set(0, highlightY, 0.961);
  rig.add(highlight);
  const caretMat = track(
    new THREE.MeshBasicMaterial({ color: "#f0e6ff", toneMapped: false }),
  );
  const caret = plane(0.004, lineH * 0.8, caretMat);
  caret.rotation.y = Math.PI;
  caret.position.set(0, highlightY, 0.96);
  rig.add(caret);
  const caretStart = 0.37 - (92 / 1024) * 0.74; // left edge of the code column

  // Side monitor (portrait) on his left, angled towards him.
  const previewTex = canvasTexture(previewCanvas());
  const previewMat = track(
    new THREE.MeshBasicMaterial({ map: previewTex, toneMapped: false }),
  );
  previewMat.color.setScalar(0.85);
  const side = new THREE.Group();
  side.position.set(0.74, 0, 0.84);
  side.rotation.y = 0.72; // screen normal points back at his head
  rig.add(side);
  add(box(0.36, 0.58, 0.03), plastic, 0, 1.12, 0.015, side);
  const sideScreen = plane(0.33, 0.55, previewMat);
  sideScreen.position.set(0, 1.12, -0.002);
  sideScreen.rotation.y = Math.PI;
  side.add(sideScreen);
  add(box(0.05, 0.3, 0.04), metalDark, 0, 0.88, 0.03, side);

  // Keyboard with a faint underglow, mouse, mug, notebook.
  add(box(0.44, 0.022, 0.14), plastic, -0.04, 0.773, 0.5, rig);
  const glowKeys = track(
    new THREE.MeshBasicMaterial({ color: "#7a3fb0", toneMapped: false }),
  );
  add(box(0.455, 0.004, 0.155), glowKeys, -0.04, 0.763, 0.5, rig);
  add(box(0.06, 0.03, 0.1), plastic, -0.38, 0.775, 0.52, rig);
  const mug = add(
    track(new THREE.CylinderGeometry(0.04, 0.036, 0.1, 16)),
    std("#e9e2d6", 0.4),
    0.5,
    0.81,
    0.45,
    rig,
  );
  mug.name = "mug";
  add(box(0.21, 0.015, 0.28), std("#8f2f3f", 0.8), 0.52, 0.77, 0.75, rig);

  // Desk lamp: base, arm, warm head.
  add(
    track(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 20)),
    metalDark,
    -0.78,
    0.77,
    0.9,
    rig,
  );
  const arm = add(box(0.02, 0.5, 0.02), metalDark, -0.78, 1.0, 0.82, rig);
  arm.rotation.x = -0.35;
  const lampHead = add(
    track(new THREE.ConeGeometry(0.07, 0.12, 20, 1, true)),
    std("#1c1b20", 0.4, { side: THREE.DoubleSide }),
    -0.78,
    1.22,
    0.68,
    rig,
  );
  lampHead.rotation.x = Math.PI * 0.82;
  const bulb = add(
    track(new THREE.SphereGeometry(0.03, 12, 8)),
    track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color("#ffd2a0").multiplyScalar(3),
      }),
    ),
    -0.78,
    1.19,
    0.66,
    rig,
  );
  bulb.name = "bulb";

  // Office chair.
  const chair = std("#18171c", 0.55);
  add(box(0.52, 0.08, 0.5), chair, 0, 0.47, -0.02, rig);
  const back = add(box(0.48, 0.62, 0.06), chair, 0, 0.86, -0.29, rig);
  back.rotation.x = -0.12;
  add(
    track(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 10)),
    metalDark,
    0,
    0.26,
    -0.02,
    rig,
  );
  for (let i = 0; i < 5; i += 1) {
    const leg = add(box(0.04, 0.03, 0.32), metalDark, 0, 0.07, -0.02, rig);
    leg.rotation.y = (i / 5) * Math.PI * 2;
    leg.translateZ(0.16);
  }

  /* The developer: stylised, built from capsules -------------------- */

  const skin = std(SKIN, 0.55);
  const hair = std(HAIR, 0.9);
  const shirt = std(SHIRT, 0.85);
  const denim = std(DENIM, 0.8);
  const shoe = std("#e8e4dc", 0.6);
  const frames = std("#0a0a0c", 0.3, { metalness: 0.3 });
  const lens = track(
    new THREE.MeshStandardMaterial({
      color: "#0c1222",
      roughness: 0.05,
      metalness: 0.9,
      transparent: true,
      opacity: 0.55,
    }),
  );
  const UP = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();

  /** Capsule from a to b, parented to `parent` (a and b in parent space). */
  function limb(
    a: THREE.Vector3,
    b: THREE.Vector3,
    radius: number,
    material: THREE.Material,
    parent: THREE.Object3D,
  ) {
    tmp.subVectors(b, a);
    const length = tmp.length();
    const mesh = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(radius, Math.max(0.001, length), 4, 10)),
      material,
    );
    mesh.position.copy(a).addScaledVector(tmp, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, tmp.normalize());
    parent.add(mesh);
    return mesh;
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const body = new THREE.Group();
  rig.add(body);

  // Legs: thighs on the seat, shins down to white sneakers.
  for (const s of [-1, 1]) {
    limb(v(s * 0.11, 0.57, -0.06), v(s * 0.12, 0.57, 0.36), 0.085, denim, body);
    limb(v(s * 0.12, 0.55, 0.38), v(s * 0.13, 0.12, 0.44), 0.066, denim, body);
    add(box(0.11, 0.08, 0.26), shoe, s * 0.13, 0.05, 0.5, body);
  }
  add(box(0.36, 0.17, 0.28), denim, 0, 0.6, -0.06, body);

  // Torso leans slightly towards the keyboard; it breathes.
  const torso = new THREE.Group();
  torso.position.set(0, 0.66, -0.06);
  torso.rotation.x = 0.16;
  body.add(torso);
  const chest = limb(v(0, 0.12, 0), v(0, 0.44, 0), 0.17, shirt, torso);
  chest.scale.set(1.18, 1, 0.78);
  // A dark tee print with a yellow mark, a nod to the portrait.
  add(box(0.2, 0.08, 0.01), std("#1b1d22", 0.9), 0, 0.36, 0.14, torso);
  add(box(0.05, 0.02, 0.012), std("#e7c43a", 0.6), 0, 0.36, 0.146, torso);
  limb(v(0, 0.54, 0), v(0, 0.64, 0.01), 0.052, skin, torso);

  const head = new THREE.Group();
  head.position.set(0, 0.76, 0.02);
  torso.add(head);
  const skull = add(
    track(new THREE.SphereGeometry(0.112, 24, 18)),
    skin,
    0,
    0,
    0,
    head,
  );
  skull.scale.set(0.9, 1.08, 1);
  const cap = add(
    track(
      new THREE.SphereGeometry(
        0.117,
        24,
        12,
        0,
        Math.PI * 2,
        0,
        Math.PI * 0.42,
      ),
    ),
    hair,
    0,
    0.012,
    -0.006,
    head,
  );
  cap.scale.set(0.92, 1.06, 1.02);
  for (const s of [-1, 1]) {
    add(
      track(new THREE.SphereGeometry(0.022, 10, 8)),
      skin,
      s * 0.1,
      -0.005,
      -0.005,
      head,
    );
    // Glasses: dark rectangular frames, tinted lenses, temples to the ears.
    add(box(0.07, 0.044, 0.008), frames, s * 0.043, 0.012, 0.106, head);
    add(box(0.058, 0.032, 0.004), lens, s * 0.043, 0.012, 0.111, head);
    add(box(0.006, 0.008, 0.11), frames, s * 0.082, 0.02, 0.05, head);
  }
  add(box(0.02, 0.006, 0.006), frames, 0, 0.018, 0.108, head);
  const nose = add(
    track(new THREE.ConeGeometry(0.016, 0.04, 8)),
    skin,
    0,
    -0.012,
    0.112,
    head,
  );
  nose.rotation.x = Math.PI / 2;

  // Arms: shoulder to elbow (sleeve over the top), forearm pivots at elbow.
  const forearms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const shoulder = v(s * 0.21, 0.42, 0);
    const elbow = v(s * 0.24, 0.16, 0.2);
    limb(shoulder, elbow, 0.05, skin, torso);
    limb(shoulder, shoulder.clone().lerp(elbow, 0.45), 0.068, shirt, torso);
    const fore = new THREE.Group();
    fore.position.copy(elbow);
    torso.add(fore);
    // Wrist sits just over the keyboard (computed in torso space).
    const wrist = v(s * 0.13, 0.22, 0.5);
    const local = wrist.clone().sub(elbow);
    limb(v(0, 0, 0), local, 0.043, skin, fore);
    const hand = add(
      box(0.075, 0.03, 0.1),
      skin,
      local.x,
      local.y - 0.01,
      local.z + 0.05,
      fore,
    );
    hand.rotation.x = 0.12;
    // Watch on the left wrist, beaded band on the right (from the portrait).
    const band = add(
      track(new THREE.TorusGeometry(0.047, 0.011, 6, 18)),
      s > 0 ? metalDark : std("#c62a3a", 0.5),
      local.x * 0.92,
      local.y * 0.92,
      local.z * 0.92,
      fore,
    );
    band.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      local.clone().normalize(),
    );
    forearms.push(fore);
  }

  /* Furniture: striped sofa, shelf, plant, rug, pendant lights ------- */

  const stripes = canvasTexture(stripeCanvas());
  stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
  stripes.repeat.set(6, 1);
  const upholstery = std("#ffffff", 0.9, { map: stripes });
  const sofa = new THREE.Group();
  sofa.position.set(x1 - 0.5, y0, -35.4);
  sofa.rotation.y = -Math.PI / 2; // facing into the room (-X)
  group.add(sofa);
  add(box(2.3, 0.42, 0.86), upholstery, 0, 0.21, 0, sofa);
  add(box(2.3, 0.5, 0.2), upholstery, 0, 0.6, -0.36, sofa);
  add(box(0.18, 0.62, 0.86), upholstery, -1.16, 0.31, 0, sofa);
  add(box(0.18, 0.62, 0.86), upholstery, 1.16, 0.31, 0, sofa);
  for (const [x, color] of [
    [-0.75, "#f07a2a"],
    [-0.35, "#d23ea0"],
    [0.75, "#5fb6a8"],
  ] as const) {
    const cushion = add(
      box(0.42, 0.38, 0.14),
      std(color, 0.95),
      x,
      0.62,
      -0.22,
      sofa,
    );
    cushion.rotation.x = -0.25;
  }

  const rug = add(
    box(3.2, 0.012, 2.4),
    std("#3a2240", 0.98),
    8.3,
    y0 + 0.006,
    -34.3,
  );
  rug.name = "rug";

  // Shelf on the back wall with books.
  const shelfMat = std("#3b2a20", 0.6);
  const bookColors = [
    "#b76ae3",
    "#e7c43a",
    "#3d8bd8",
    "#d25a3a",
    "#e9e2d6",
    "#5fb6a8",
  ];
  const books: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
  const bookQ = new THREE.Quaternion();
  const bookE = new THREE.Euler();
  for (let row = 0; row < 3; row += 1) {
    const y = y0 + 1.0 + row * 0.55;
    add(box(2.2, 0.04, 0.3), shelfMat, 15.6, y, z0 + 0.16);
    let x = 14.6;
    for (let i = 0; x < 16.6; i += 1) {
      const w = 0.05 + ((i * 7 + row * 3) % 5) * 0.012;
      const h = 0.26 + ((i * 5 + row) % 4) * 0.04;
      bookQ.setFromEuler(bookE.set(0, 0, i % 9 === 8 ? 0.2 : 0));
      books.push({
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(x + w / 2, y + 0.02 + h / 2, z0 + 0.16),
          bookQ,
          new THREE.Vector3(w, h, 0.22),
        ),
        color: new THREE.Color(bookColors[(i + row * 2) % bookColors.length]),
      });
      x += w + 0.008;
    }
  }

  {
    const shelfBooks = new THREE.InstancedMesh(
      box(1, 1, 1),
      std("#ffffff", 0.85),
      books.length,
    );
    books.forEach((book, i) => {
      shelfBooks.setMatrixAt(i, book.matrix);
      shelfBooks.setColorAt(i, book.color);
    });
    group.add(shelfBooks);
  }

  // Plant by the front window.
  add(
    track(new THREE.CylinderGeometry(0.2, 0.16, 0.42, 16)),
    std("#d9d2c6", 0.7),
    7.0,
    y0 + 0.21,
    z1 - 0.6,
  );
  const leaf = std("#2f6b3f", 0.8);
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    const blade = add(
      track(new THREE.ConeGeometry(0.07, 0.9, 6)),
      leaf,
      7.0 + Math.cos(a) * 0.08,
      y0 + 0.85,
      z1 - 0.6 + Math.sin(a) * 0.08,
    );
    blade.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
  }

  // Neon "</>" above the monitors on the blue wall.
  {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 96;
    const g = c.getContext("2d")!;
    g.font = "bold 72px ui-monospace, Consolas, monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "#c98af0";
    g.shadowBlur = 18;
    g.fillStyle = "#f3e2ff";
    g.fillText("</>", 128, 50);
    const neon = plane(
      0.9,
      0.34,
      track(
        new THREE.MeshBasicMaterial({
          map: canvasTexture(c),
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      ),
    );
    neon.rotation.y = Math.PI / 2;
    neon.position.set(x0 + 0.02, y0 + 2.05, STUDIO.seat[2]);
    group.add(neon);
  }

  // Pendant lights over the desk and the sofa.
  const shade = std("#141318", 0.5, { metalness: 0.5, side: THREE.DoubleSide });
  const warmGlow = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#ffc890").multiplyScalar(2.4),
    }),
  );
  for (const [x, z] of [
    [8.6, STUDIO.seat[2]],
    [16.2, -35.4],
  ]) {
    add(
      track(new THREE.CylinderGeometry(0.006, 0.006, 1.1, 4)),
      metalDark,
      x,
      y1 - 0.55,
      z,
    );
    add(
      track(new THREE.ConeGeometry(0.24, 0.22, 24, 1, true)),
      shade,
      x,
      y1 - 1.2,
      z,
    );
    add(
      track(new THREE.CircleGeometry(0.2, 20)),
      warmGlow,
      x,
      y1 - 1.31,
      z,
    ).rotation.x = Math.PI / 2;
  }

  /* Lights (added to the world, not the group) ---------------------- */

  const lamp = new THREE.PointLight("#ffb36e", 0, 9, 1.6);
  lamp.position.set(8.6, y1 - 1.45, STUDIO.seat[2]);
  const monitorLight = new THREE.PointLight("#8fa6ff", 0, 4, 1.6);
  monitorLight.position.set(STUDIO.seat[0] - 0.75, y0 + 1.2, STUDIO.seat[2]);
  const sofaLight = new THREE.PointLight("#ffb36e", 0, 7, 1.6);
  sofaLight.position.set(16.2, y1 - 1.45, -35.4);
  const fill = new THREE.PointLight("#ffcf9e", 0, 16, 1.2);
  fill.position.set(12, y1 - 0.4, (z0 + z1) / 2);
  const lights = [lamp, monitorLight, sofaLight, fill];
  const lightBase = [16, 3.2, 7, 5];

  // Warm glow just inside the front window: from the street it reads as
  // the one lit room in the core; it fades before the camera reaches it.
  const windowGlow = new THREE.Sprite(
    track(
      new THREE.SpriteMaterial({
        map: glow,
        color: "#ffb36e",
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  windowGlow.scale.set(7, 5, 1);
  windowGlow.position.set(win.x, win.y, z1 - 0.5);
  group.add(windowGlow);

  // Everything but the window glow lives in `room`, hidden from afar.
  const room = new THREE.Group();
  for (const child of [...group.children]) {
    if (child !== windowGlow) room.add(child);
  }
  group.add(room);

  /* Windows: what the building shader carves away ------------------- */

  const aperture = (face: number) =>
    new THREE.Box3(
      new THREE.Vector3(wx0, wy0, face - 0.45),
      new THREE.Vector3(wx1, wy1, face + 0.45),
    );
  const apertures: [THREE.Box3, THREE.Box3] = [
    aperture(STUDIO.frontFace),
    aperture(STUDIO.backFace),
  ];
  const interior = new THREE.Box3(
    new THREE.Vector3(...STUDIO.min),
    new THREE.Vector3(...STUDIO.max),
  );
  const passage = [
    interior,
    new THREE.Box3(
      new THREE.Vector3(wx0, wy0, STUDIO.backFace - 0.5),
      new THREE.Vector3(wx1, wy1, STUDIO.frontFace + 0.5),
    ),
  ];
  const center = interior.getCenter(new THREE.Vector3());

  /* Animation -------------------------------------------------------- */

  let scroll = codeTex.offset.y;
  let look = 0;
  let typing = 1;
  const lineV = 1 / lineCount;

  function update(
    time: number,
    dt: number,
    cam: THREE.Vector3,
    reduce: boolean,
  ) {
    const distance = cam.distanceTo(center);
    group.visible = distance < 190;
    const near = 1 - THREE.MathUtils.smoothstep(distance, 45, 70);
    room.visible = near > 0;
    lights.forEach((light, i) => {
      light.intensity = lightBase[i] * near;
    });
    windowGlow.material.opacity =
      0.85 *
      THREE.MathUtils.smoothstep(cam.distanceTo(windowGlow.position), 6, 22);
    if (!room.visible || reduce) return;

    // He types in bursts, then glances at the preview on his left.
    const cycle = 9;
    const phase = time % cycle;
    const typingNow = phase < 6.4 ? 1 : 0;
    typing += (typingNow - typing) * (1 - Math.exp(-6 * dt));
    look += (1 - typingNow - look) * (1 - Math.exp(-4 * dt));

    const linesPerBurst = 5;
    const step = 6.4 / linesPerBurst;
    const inBurst = Math.min(Math.floor(phase / step), linesPerBurst);
    const typed = Math.floor(time / cycle) * linesPerBurst + inBurst;
    const targetScroll = 1 - visibleLines * lineV - typed * lineV;
    scroll += (targetScroll - scroll) * (1 - Math.exp(-10 * dt));
    codeTex.offset.y = ((scroll % 1) + 1) % 1;
    const progress = typingNow ? (phase % step) / step : 1;
    const lineWidth = 0.18 + (((typed * 37) % 11) / 11) * 0.3;
    caret.position.x = caretStart - progress * lineWidth;
    caret.visible = typingNow ? true : Math.floor(time * 2) % 2 === 0;

    forearms.forEach((fore, i) => {
      const f = i ? 19 : 15.5;
      fore.rotation.x =
        -typing * (0.03 + 0.03 * Math.max(0, Math.sin(time * f + i * 1.7)));
      fore.rotation.y = typing * 0.03 * Math.sin(time * 2.3 + i);
    });
    head.rotation.y = look * 0.6 + Math.sin(time * 0.7) * 0.03;
    head.rotation.x = 0.16 * typing - 0.05 * look;
    torso.scale.y = 1 + Math.sin(time * 1.6) * 0.006;
  }

  function proximity(cam: THREE.Vector3) {
    const d = interior.distanceToPoint(cam);
    return 1 - THREE.MathUtils.smoothstep(d, 1, 10);
  }

  return { group, lights, apertures, passage, update, proximity };
}
