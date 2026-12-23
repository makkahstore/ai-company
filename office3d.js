/* The 3D office: a walkable model of the company.

   - One figure per employee. It sits and types while it has work, raises a hand
     when a delivery waits for the manager, and when free it strolls, or goes to
     the lounge or the games room.
   - The manager has a figure too. In walk mode the keyboard (or the on-screen
     stick) moves it through the rooms, and standing next to an employee shows
     what that employee is doing.

   Used by app.js through window.Office3D. */
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";

const WOMEN = new Set(["social", "content", "email_crm", "influencer", "cro", "growth", "account_manager", "designer"]);
const SKIN = [0xe8b98f, 0xd9a273, 0xc68a5c, 0xf0c8a0];
const HAIR = [0x2a1d14, 0x1b1b1f, 0x4a2f1b, 0x3b2a20];
const SCREEN = { working: 0x2563eb, review: 0xd97706, queued: 0x8a8f99, idle: 0x2b303b };
const LABEL = { working: "شغال", review: "سلّم ومستني مراجعتك", queued: "في الطابور", idle: "فاضي" };
const CENTER_X = 5; // the building runs from x = -12 to x = 22

// x runs left to right, z runs from the back wall (negative) to the viewer.
const ROOMS = {
  execution: { label: "قاعة التنفيذ والتشغيل", x0: -12, x1: 12, z0: -8, z1: -1, floor: 0xefe4cf,
    deskZ: -5.2, doorIn: [0, -1.9], doorOut: [0, -0.45], aisle: [-11, 11, -3.6, -2.1], plate: [0, 1.95, -8] },
  data: { label: "البيانات والنمو والتقنية", x0: -12, x1: -2, z0: 1, z1: 8, floor: 0xdbe6ec,
    deskZ: 5.7, doorIn: [-7, 1.9], doorOut: [-7, 0.45], aisle: [-11, -3, 1.9, 3.3], plate: [-7, 0.1, 8.7] },
  leadership: { label: "الإدارة والتخطيط", x0: -2, x1: 6, z0: 1, z1: 8, floor: 0xe3def0,
    deskZ: 5.7, doorIn: [2, 1.9], doorOut: [2, 0.45], aisle: [-1, 5, 1.9, 3.3], plate: [2, 0.1, 8.7] },
  support: { label: "الأدوار المساندة", x0: 6, x1: 12, z0: 1, z1: 8, floor: 0xe2eddb,
    deskZ: 5.7, doorIn: [9, 1.9], doorOut: [9, 0.45], aisle: [7, 11, 1.9, 3.3], plate: [9, 0.1, 8.7] },
};
const PLATES = [
  { label: "الاستراحة والكافيه", pos: [17, 1.95, -8] },
  { label: "الترفيه والألعاب", pos: [17, 0.1, 8.7] },
];

// Places a free employee can go to. `via` is the way in from the wing entrance.
const SPOTS = [
  { x: 20.95, z: -4.8, yaw: -Math.PI / 2, pose: "sofa", via: [[20.3, -1.5], [20.3, -4.8]] },
  { x: 20.95, z: -3.2, yaw: -Math.PI / 2, pose: "sofa", via: [[20.3, -1.5], [20.3, -3.2]] },
  { x: 17.85, z: -4.8, yaw: Math.PI / 2, pose: "sofa", via: [[18.45, -1.5], [18.45, -4.8]] },
  { x: 17.85, z: -3.2, yaw: Math.PI / 2, pose: "sofa", via: [[18.45, -1.5], [18.45, -3.2]] },
  { x: 17.2, z: -6.8, yaw: Math.PI, pose: "drink", via: [[16.3, -1.5], [16.3, -6.6]] },
  { x: 19.6, z: -6.8, yaw: Math.PI, pose: "drink", via: [[16.3, -1.5], [16.3, -6.4], [19.6, -6.4]] },
  { x: 15.5, z: 2.65, yaw: 0, pose: "pong", key: "pongA", via: [[14.3, 1.3]] },
  { x: 15.5, z: 6.35, yaw: Math.PI, pose: "pong", key: "pongB", via: [[14.2, 1.3], [14.2, 6.35]] },
  { x: 19.5, z: 1.5, yaw: 0, pose: "foos", via: [[14.2, 1.1], [18.3, 1.1]] },
  { x: 19.5, z: 3.3, yaw: Math.PI, pose: "foos", via: [[14.2, 1.1], [17.6, 1.1], [17.6, 3.3]] },
  { x: 20.2, z: 5.3, yaw: Math.PI / 2, pose: "bean", via: [[14.2, 1.1], [17.6, 1.1], [17.6, 5.3]] },
  { x: 20.2, z: 6.8, yaw: Math.PI / 2, pose: "bean", via: [[14.2, 1.1], [17.6, 1.1], [17.6, 6.8]] },
  { x: 13, z: 6.45, yaw: 0, pose: "play", via: [[13.2, 1.3]] },
];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const glow = (color, intensity = 1) => new THREE.MeshStandardMaterial({ color: 0x111418, emissive: color, emissiveIntensity: intensity, roughness: 0.3 });

let ctx = null;
let blocks = []; // rectangles the manager cannot walk through

function box(w, h, d, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
const block = (x0, x1, z0, z1) => blocks.push({ x0, x1, z0, z1 });

/* ---------- the building ---------- */

function buildOffice(scene) {
  scene.add(box(36, 0.5, 19.4, mat(0x2b3140), CENTER_X, -0.3, 0.2, false));
  scene.add(box(34, 0.06, 16, mat(0xcfc8ba), CENTER_X, -0.02, 0, false));
  for (const r of Object.values(ROOMS)) {
    scene.add(box(r.x1 - r.x0 - 0.1, 0.06, r.z1 - r.z0 - 0.1, mat(r.floor), (r.x0 + r.x1) / 2, 0.01, (r.z0 + r.z1) / 2, false));
  }
  scene.add(box(9.9, 0.06, 7.9, mat(0xe7d3b4), 17, 0.01, -4, false)); // lounge: warm wood
  scene.add(box(9.9, 0.06, 7.9, mat(0x39485e), 17, 0.01, 4, false));  // games: dark carpet

  const solid = mat(0xfaf6ec);
  const glass = new THREE.MeshStandardMaterial({ color: 0xa9d3e0, transparent: true, opacity: 0.26, roughness: 0.15, depthWrite: false });
  const frame = mat(0x2b3140);
  const led = glow(0x2dd4bf, 0.75);
  const wall = (x1, z1, x2, z2, kind) => {
    const len = Math.hypot(x2 - x1, z2 - z1), cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
    const size = (thick, h) => [alongX ? len : thick, h, alongX ? thick : len];
    if (kind === "solid") scene.add(box(...size(0.18, 1.7), solid, cx, 0.85, cz));
    else if (kind === "glass") {
      const g = box(...size(0.06, 1.25), glass, cx, 0.66, cz, false);
      g.receiveShadow = false; scene.add(g);
      scene.add(box(...size(0.05, 0.035), led, cx, 1.3, cz, false)); // a light strip along the top
      scene.add(box(...size(0.1, 0.08), frame, cx, 0.07, cz, false));
    } else scene.add(box(...size(0.14, 0.22), frame, cx, 0.11, cz, false)); // low curb where the model is cut open
    block(Math.min(x1, x2) - 0.1, Math.max(x1, x2) + 0.1, Math.min(z1, z2) - 0.1, Math.max(z1, z2) + 0.1);
  };
  wall(-12, -8, 22, -8, "solid"); wall(-12, -8, -12, 8, "solid"); wall(22, -8, 22, 8, "solid");
  wall(-12, 8, 22, 8, "curb");
  // glass partitions, with gaps where the doors are
  wall(-12, -1, -1.2, -1, "glass"); wall(1.2, -1, 12, -1, "glass");
  wall(-12, 1, -8, 1, "glass"); wall(-6, 1, 1, 1, "glass"); wall(3, 1, 8, 1, "glass"); wall(10, 1, 12, 1, "glass");
  wall(-2, 1, -2, 8, "glass"); wall(6, 1, 6, 8, "glass");
  wall(12, -8, 12, -1.2, "glass"); wall(12, 1.2, 12, 8, "glass");
  wall(16.6, 0, 22, 0, "glass");

  // whiteboard and clock in the main hall
  scene.add(box(5, 1.0, 0.05, mat(0xffffff), -6, 1.05, -7.88, false));
  scene.add(box(5.2, 1.2, 0.04, frame, -6, 1.05, -7.9, false));
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 24), mat(0xffffff));
  clock.rotation.x = Math.PI / 2; clock.position.set(0, 1.3, -7.88); scene.add(clock);

  const plant = (x, z, s = 1) => {
    const p = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.4, 12), mat(0xf4f1ea));
    pot.position.y = 0.2; pot.castShadow = true; p.add(pot);
    for (const [dx, dy, dz, r] of [[0, 0.85, 0, 0.38], [0.18, 0.62, 0.1, 0.26], [-0.16, 0.68, -0.08, 0.28]]) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(0x3f7d4e, { flatShading: true }));
      leaf.position.set(dx, dy, dz); leaf.castShadow = true; p.add(leaf);
    }
    p.position.set(x, 0, z); p.scale.setScalar(s); scene.add(p);
    block(x - 0.25, x + 0.25, z - 0.25, z + 0.25);
  };
  plant(-11.3, -7.3, 1.2); plant(11.3, -7.3, 1.2); plant(11.3, 7.2);
  plant(-2.7, 7.2, 0.9); plant(5.3, 7.2, 0.9); plant(12.7, -7.3, 1.1); plant(21.3, -1, 1.1); plant(21.3, 0.9);

  // server rack with status lights in the data room
  scene.add(box(0.7, 1.6, 0.6, mat(0x1f2430), -11.45, 0.8, 7.3)); block(-11.9, -11, 6.9, 7.7);
  for (let i = 0; i < 5; i++) scene.add(box(0.5, 0.04, 0.02, glow(i % 2 ? 0x22c55e : 0x38bdf8, 1.6), -11.45, 0.35 + i * 0.27, 6.99, false));

  // rugs in the walking areas
  for (const [x, w, c] of [[-7, 5, 0x9fb7c4], [2, 4, 0xa79bc2], [9, 3, 0xa3b890]]) scene.add(box(w, 0.02, 1.1, mat(c), x, 0.05, 2.6, false));
  scene.add(box(14, 0.02, 1.2, mat(0xc9a86a), 0, 0.05, -2.85, false));

  buildLounge(scene);
  buildGames(scene);
}

function buildLounge(scene) {
  const dark = mat(0x2b3140), white = mat(0xf7f5f0), fabric = mat(0x0f766e), wood = mat(0xb98a55);
  // coffee bar along the back wall
  scene.add(box(5.2, 0.9, 0.6, dark, 18.4, 0.45, -7.55)); scene.add(box(5.3, 0.06, 0.7, white, 18.4, 0.93, -7.55));
  block(15.7, 21.1, -8, -7.15);
  scene.add(box(0.5, 0.55, 0.4, mat(0x9aa3b2, { roughness: 0.4 }), 17.2, 1.23, -7.6)); // coffee machine
  scene.add(box(0.1, 0.05, 0.02, glow(0x22c55e, 2), 17.2, 1.38, -7.39, false));
  for (const x of [18.2, 18.45, 18.7]) { // cups
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.12, 10), mat(0xc2410c)); cup.position.set(x, 1.02, -7.5); scene.add(cup);
  }
  scene.add(box(0.85, 1.75, 0.7, mat(0xd9dde3, { roughness: 0.35 }), 21.45, 0.875, -7.5)); block(21, 22, -8, -7.1); // fridge
  scene.add(box(0.4, 0.9, 0.4, white, 14.9, 0.45, -7.6)); block(14.6, 15.2, -8, -7.3); // water cooler
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.4, 14),
    new THREE.MeshStandardMaterial({ color: 0x7cc4e8, transparent: true, opacity: 0.7, roughness: 0.2 }));
  bottle.position.set(14.9, 1.1, -7.6); scene.add(bottle);

  // two sofas facing each other over a low table
  scene.add(box(4.8, 0.02, 4, mat(0xd7c3a0), 19.4, 0.05, -4, false));
  for (const [x, back] of [[21.2, 0.38], [17.6, -0.38]]) {
    scene.add(box(0.95, 0.42, 3.2, fabric, x, 0.24, -4));
    scene.add(box(0.22, 0.62, 3.2, fabric, x + back, 0.62, -4));
    for (const z of [-5.7, -2.3]) scene.add(box(0.95, 0.56, 0.2, fabric, x, 0.3, z));
    block(x - 0.55, x + 0.55, -5.8, -2.2);
  }
  scene.add(box(1.2, 0.34, 0.8, wood, 19.4, 0.2, -4)); block(18.8, 20, -4.4, -3.6);
  scene.add(box(0.3, 0.03, 0.4, white, 19.4, 0.39, -4, false));
  // pendant lamp over the table
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), glow(0xfde68a, 1.4)); lamp.position.set(19.4, 2.5, -4); scene.add(lamp);
}

function buildGames(scene) {
  const dark = mat(0x1f2430), white = mat(0xf7f5f0);
  // table tennis
  scene.add(box(1.5, 0.07, 2.7, mat(0x1e5aa8), 15.5, 0.76, 4.5));
  scene.add(box(0.03, 0.005, 2.7, white, 15.5, 0.8, 4.5, false));
  scene.add(box(1.6, 0.14, 0.03, white, 15.5, 0.87, 4.5, false));
  for (const [dx, dz] of [[-0.6, -1.1], [0.6, -1.1], [-0.6, 1.1], [0.6, 1.1]]) scene.add(box(0.07, 0.74, 0.07, dark, 15.5 + dx, 0.37, 4.5 + dz));
  block(14.75, 16.25, 3.15, 5.85);
  // table football
  scene.add(box(1.4, 0.3, 0.8, mat(0x7c4a21), 19.5, 0.82, 2.4)); scene.add(box(1.25, 0.02, 0.65, mat(0x2f9e57), 19.5, 0.98, 2.4, false));
  for (const dx of [-0.42, -0.14, 0.14, 0.42]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 6), mat(0xc0c5ce, { roughness: 0.3 }));
    rod.rotation.x = Math.PI / 2; rod.position.set(19.5 + dx, 1.03, 2.4); scene.add(rod);
  }
  for (const [dx, dz] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) scene.add(box(0.07, 0.68, 0.07, dark, 19.5 + dx, 0.34, 2.4 + dz));
  block(18.8, 20.2, 2, 2.8);
  // console corner: a screen on the wall and two bean bags
  scene.add(box(0.06, 1.0, 1.8, dark, 21.86, 1.25, 6.05, false));
  scene.add(box(0.03, 0.88, 1.66, glow(0x6366f1, 1.2), 21.82, 1.25, 6.05, false));
  for (const [z, c] of [[5.3, 0xf59e0b], [6.8, 0xef4444]]) {
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.48, 14, 10), mat(c));
    bag.scale.y = 0.55; bag.position.set(20.05, 0.25, z); bag.castShadow = true; scene.add(bag);
    block(19.7, 20.5, z - 0.4, z + 0.4);
  }
  // arcade cabinet
  scene.add(box(0.75, 1.7, 0.7, mat(0x7c3aed), 13, 0.85, 7.4));
  scene.add(box(0.55, 0.42, 0.03, glow(0x22d3ee, 1.5), 13, 1.25, 7.04, false));
  scene.add(box(0.6, 0.06, 0.25, dark, 13, 0.92, 6.95, false));
  block(12.55, 13.45, 7, 7.9);
}

// The status board: a wall screen that shows the live counts.
function makeBoard(scene) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 256;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const add = (w, h, x, y, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
  };
  add(3.6, 1.0, 6, 1.05, -7.88, 0);                 // main hall
  add(2.6, 0.95, -11.88, 1.05, 0, Math.PI / 2);     // end of the corridor
  return (counts) => {
    const c = canvas.getContext("2d");
    c.fillStyle = "#101522"; c.fillRect(0, 0, 512, 256);
    c.fillStyle = "#2dd4bf"; c.fillRect(0, 0, 512, 6);
    c.direction = "rtl"; c.textAlign = "center";
    c.fillStyle = "#cbd5e1"; c.font = "600 30px 'IBM Plex Sans Arabic', sans-serif";
    c.fillText("حالة الفريق الآن", 256, 52);
    const cells = [["شغالين", counts.working + counts.queued, "#60a5fa"], ["بانتظار مراجعتك", counts.review, "#fbbf24"], ["فاضيين", counts.idle, "#94a3b8"]];
    cells.forEach(([label, n, color], i) => {
      const x = 426 - i * 170;
      c.fillStyle = color; c.font = "700 92px 'IBM Plex Sans Arabic', sans-serif"; c.fillText(String(n), x, 160);
      c.fillStyle = "#e2e8f0"; c.font = "500 24px 'IBM Plex Sans Arabic', sans-serif"; c.fillText(label, x, 212);
    });
    texture.needsUpdate = true;
  };
}

function buildDesk(x, z) {
  const g = new THREE.Group();
  const top = mat(0xf2efe8, { roughness: 0.5 }), metal = mat(0x2b3140);
  g.add(box(1.7, 0.07, 0.85, top, 0, 0.74, 0));
  for (const [dx, dz] of [[-0.78, -0.36], [0.78, -0.36], [-0.78, 0.36], [0.78, 0.36]]) g.add(box(0.06, 0.72, 0.06, metal, dx, 0.36, dz));
  // monitor: lit so its state reads from any angle
  const screenMat = glow(SCREEN.idle, 0.5);
  g.add(box(0.86, 0.48, 0.05, metal, 0, 1.15, 0.22));
  g.add(box(0.8, 0.42, 0.07, screenMat, 0, 1.15, 0.22, false));
  g.add(box(0.08, 0.18, 0.06, metal, 0, 0.86, 0.22));
  g.add(box(0.3, 0.03, 0.2, metal, 0, 0.79, 0.22));
  g.add(box(0.46, 0.025, 0.16, mat(0x3b4252), 0, 0.79, -0.18, false));
  g.add(box(0.24, 0.02, 0.32, mat(0xffffff), 0.55, 0.785, -0.05, false));
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 10), mat(0xc2410c));
  mug.position.set(-0.6, 0.83, 0.05); g.add(mug);
  const fabric = mat(0x475069);
  g.add(box(0.5, 0.08, 0.5, fabric, 0, 0.5, -0.95));
  g.add(box(0.5, 0.55, 0.08, fabric, 0, 0.82, -1.2));
  g.add(box(0.08, 0.46, 0.08, metal, 0, 0.24, -0.95));
  g.add(box(0.5, 0.05, 0.5, metal, 0, 0.03, -0.95));
  g.position.set(x, 0, z);
  block(x - 0.95, x + 0.95, z - 1.35, z + 0.5);
  return { group: g, screenMat };
}

/* ---------- the people ---------- */

function buildPerson(color, index, woman) {
  const g = new THREE.Group();
  const skin = mat(SKIN[index % SKIN.length], { roughness: 0.7 });
  const shirt = mat(new THREE.Color(color), { roughness: 0.75 });
  const pants = mat(0x2f3542), hair = mat(HAIR[index % HAIR.length]);

  const hips = new THREE.Group(); hips.position.y = 0.52; g.add(hips);
  const limb = (x, y, material, len, w) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    pivot.add(box(w, len, w, material, 0, -len / 2, 0));
    hips.add(pivot); return pivot;
  };
  const legL = limb(-0.1, 0, pants, 0.52, 0.15), legR = limb(0.1, 0, pants, 0.52, 0.15);
  hips.add(box(0.42, 0.52, 0.25, shirt, 0, 0.27, 0));
  const armL = limb(-0.27, 0.5, shirt, 0.44, 0.11), armR = limb(0.27, 0.5, shirt, 0.44, 0.11);
  for (const a of [armL, armR]) a.add(box(0.1, 0.1, 0.1, skin, 0, -0.47, 0));

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 20, 16), skin);
  head.position.y = 0.74; head.castShadow = true; hips.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.186, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hair);
  cap.position.y = 0.75; cap.rotation.x = -0.25; hips.add(cap);
  if (woman) hips.add(box(0.34, 0.34, 0.12, hair, 0, 0.64, -0.13));
  const eye = mat(0x1f2430);
  for (const dx of [-0.065, 0.065]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), eye);
    s.position.set(dx, 0.76, 0.165); hips.add(s);
  }
  // the sheet of paper held up when a delivery is waiting
  const sheet = box(0.3, 0.38, 0.02, new THREE.MeshStandardMaterial({ color: 0xfff7e0, emissive: 0xd97706, emissiveIntensity: 0.45 }), 0, 1.75, 0, false);
  sheet.visible = false; g.add(sheet);

  g.scale.setScalar(1.18);
  return { group: g, hips, legL, legR, armL, armR, sheet };
}

function planTrip(c) {
  const R = ROOMS[c.room], P = (p, wait = 0) => ({ x: p[0], z: p[1], wait });
  const inRect = (a) => [rand(a[0], a[1]), rand(a[2], a[3])];
  const leave = c.exit.map((p) => P(p));
  const home = [...[...c.exit].reverse().map((p) => P(p)), P([c.seat.x, c.seat.z])];

  const free = SPOTS.filter((s) => !s.taken);
  if (free.length && Math.random() < 0.6) { // a break in the lounge or the games room
    const s = pick(free); s.taken = c.id;
    const way = [[11.3, 0], [13.5, 0], ...s.via];
    return [...leave, P(R.doorIn), P(R.doorOut), ...way.map((p) => P(p)),
      { x: s.x, z: s.z, wait: rand(10, 22), pose: s.pose, yaw: s.yaw, spot: s },
      ...[...way].reverse().map((p) => P(p)), P(R.doorOut), P(R.doorIn), ...home];
  }
  const path = [...leave, P(inRect(R.aisle), rand(0.5, 2.5))]; // a stroll
  if (Math.random() < 0.7) {
    path.push(P(R.doorIn), P(R.doorOut), P([rand(-10.5, 10.5), rand(-0.5, 0.5)], rand(1, 4)));
    if (Math.random() < 0.45) { // drop in on another room
      const O = ROOMS[pick(Object.keys(ROOMS).filter((k) => k !== c.room))];
      path.push(P(O.doorOut), P(O.doorIn), P(inRect(O.aisle), rand(2, 5)), P(O.doorIn), P(O.doorOut));
    }
    path.push(P(R.doorOut), P(R.doorIn));
  }
  return [...path, ...home];
}

function turn(g, want, dt) {
  let diff = want - g.rotation.y;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  g.rotation.y += diff * Math.min(1, dt * 10);
}

// me: the manager's position while walking around, or null
function stepPerson(c, dt, t, still, me) {
  const p = c.parts, g = p.group;
  let pose = null;
  if (c.mode === "sit") {
    c.timer -= dt;
    if (c.state === "idle" && c.timer <= 0 && !still) { c.path = planTrip(c); c.mode = "walk"; c.hurry = false; c.wait = 0; }
  }
  if (c.mode === "walk") {
    c.moving = false;
    if (c.at?.spot && (c.wait <= 0 || c.hurry)) { c.at.spot.taken = null; c.at = null; }
    const resting = c.at?.pose && c.wait > 0 && !c.hurry;
    const nearMe = me && !c.hurry && !resting && Math.hypot(me.x - g.position.x, me.z - g.position.z) < 1.7;
    if (nearMe) turn(g, Math.atan2(me.x - g.position.x, me.z - g.position.z), dt); // stop and face the manager
    else if (c.wait > 0 && !c.hurry) {
      c.wait -= dt;
      if (resting) { pose = c.at.pose; turn(g, c.at.yaw, dt); if (c.at.spot) c.at.spot.usedAt = t; }
    } else {
      const target = c.path[0];
      const dx = target.x - g.position.x, dz = target.z - g.position.z, dist = Math.hypot(dx, dz);
      const speed = (c.hurry ? 3.4 : 1.35) * dt;
      if (dist <= speed) {
        g.position.x = target.x; g.position.z = target.z;
        c.wait = target.wait; c.at = target; c.path.shift();
        if (!c.path.length) { c.mode = "sit"; c.timer = rand(8, 24); c.wait = 0; c.at = null; }
      } else {
        g.position.x += (dx / dist) * speed; g.position.z += (dz / dist) * speed;
        turn(g, Math.atan2(dx, dz), dt);
        c.moving = true;
      }
    }
  }

  const k = Math.min(1, dt * 12), ease = (obj, axis, v) => { obj.rotation[axis] += (v - obj.rotation[axis]) * k; };
  const hipsTo = (y) => { p.hips.position.y += (y - p.hips.position.y) * k; };
  const legs = (a, b = a) => { ease(p.legL, "x", a); ease(p.legR, "x", b); };
  const arms = (a, b = a, z = 0) => { ease(p.armL, "x", a); ease(p.armR, "x", b); ease(p.armR, "z", z); };
  p.sheet.visible = c.state === "review" && c.mode === "sit";

  if (c.mode === "sit") {
    g.position.set(c.seat.x, 0, c.seat.z);
    turn(g, 0, dt); hipsTo(0.5); legs(-Math.PI / 2);
    if (c.state === "working") arms(-1.15 + Math.sin(t * 13 + c.phase) * 0.09, -1.15 + Math.cos(t * 11 + c.phase) * 0.09);
    else if (c.state === "review") {
      arms(-0.5, 0, 2.55 + Math.sin(t * 5 + c.phase) * 0.22);
      p.sheet.position.y = 1.78 + Math.sin(t * 2.4 + c.phase) * 0.06;
      p.sheet.rotation.y = t * 1.4;
    } else arms(-0.55);
  } else if (pose === "sofa") { hipsTo(0.46); legs(-Math.PI / 2); arms(-0.45); }
  else if (pose === "bean") { hipsTo(0.36); legs(-1.75); arms(-1.0 + Math.sin(t * 9 + c.phase) * 0.06); }
  else if (pose === "drink") { hipsTo(0.52); legs(0); arms(0, -1.55 - Math.max(0, Math.sin(t * 1.3 + c.phase)) * 0.7); }
  else if (pose === "pong") { hipsTo(0.52 + Math.abs(Math.sin(t * 4 + c.phase)) * 0.03); legs(0.12, -0.12); arms(-0.2, -1.1 + Math.sin(t * 4 + c.phase) * 0.7); }
  else if (pose === "foos" || pose === "play") { hipsTo(0.52); legs(0); arms(-0.95 + Math.sin(t * 10 + c.phase) * 0.14, -0.95 + Math.cos(t * 8 + c.phase) * 0.14); }
  else {
    const swing = c.moving ? Math.sin(t * (c.hurry ? 14 : 8) + c.phase) : 0;
    hipsTo(0.52 + Math.abs(swing) * 0.025); legs(swing * 0.65, -swing * 0.65); arms(-swing * 0.5, swing * 0.5);
  }
  if (c.screenMat) {
    c.screenMat.emissive.setHex(SCREEN[c.state] ?? SCREEN.idle);
    c.screenMat.emissiveIntensity = c.state === "working" ? 1.1 + Math.sin(t * 4 + c.phase) * 0.45 : c.state === "idle" ? 0.4 : 0.95;
  }
}

/* ---------- the manager ---------- */

const blocked = (x, z) => blocks.some((b) => x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3);

function stepManager(dt, t) {
  const me = ctx.me, k = ctx.keys, p = me.parts;
  const turnBy = (k.left ? 1 : 0) - (k.right ? 1 : 0) - ctx.joy.x;
  const go = Math.max(-1, Math.min(1, (k.up ? 1 : 0) - (k.down ? 1 : 0) - ctx.joy.y));
  me.yaw += turnBy * 2.3 * dt;
  const step = go * (go > 0 ? 3.6 : 2) * dt;
  const nx = me.x + Math.sin(me.yaw) * step, nz = me.z + Math.cos(me.yaw) * step;
  if (!blocked(nx, me.z)) me.x = nx;
  if (!blocked(me.x, nz)) me.z = nz;
  p.group.position.set(me.x, 0, me.z);
  p.group.rotation.y = me.yaw;
  const swing = Math.abs(go) > 0.05 ? Math.sin(t * 11) : 0, e = Math.min(1, dt * 12);
  for (const [limb, v] of [[p.legL, swing * 0.7], [p.legR, -swing * 0.7], [p.armL, -swing * 0.5], [p.armR, swing * 0.5]]) limb.rotation.x += (v - limb.rotation.x) * e;

  // the camera follows a few steps behind
  const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw);
  const want = new THREE.Vector3(me.x - fx * 5.6, 4.3, me.z - fz * 5.6);
  ctx.camera.position.lerp(want, ctx.snap ? 1 : 1 - Math.exp(-6 * dt));
  ctx.look.lerp(new THREE.Vector3(me.x + fx * 3.2, 0.9, me.z + fz * 3.2), ctx.snap ? 1 : 1 - Math.exp(-8 * dt));
  ctx.camera.lookAt(ctx.look);
  ctx.snap = false;

  // who is standing next to me?
  let near = null, best = 2.3;
  for (const c of ctx.people) {
    const d = Math.hypot(c.parts.group.position.x - me.x, c.parts.group.position.z - me.z);
    if (d < best) { best = d; near = c; }
  }
  if (near !== ctx.near || (near && near.text !== ctx.nearText)) showNear(near);
}

function showNear(c) {
  ctx.near = c; ctx.nearText = c?.text;
  const el = ctx.ui.near;
  el.hidden = !c;
  if (!c) return;
  el.dataset.state = c.state;
  ctx.ui.nearName.textContent = c.name; ctx.ui.nearRole.textContent = c.title;
  ctx.ui.nearState.textContent = c.text || LABEL[c.state];
}

function setWalk(on) {
  ctx.walk = on;
  ctx.container.classList.toggle("walking", on);
  ctx.controls.enabled = !on;
  ctx.me.parts.group.visible = on;
  ctx.me.tag.hidden = !on;
  ctx.ui.toggle.textContent = on ? "نظرة من فوق" : "اتمشى في المكتب";
  ctx.ui.hint.textContent = on ? "الأسهم أو WASD للحركة، واسحب للالتفات. قرّب من أي موظف واضغط E." : "اسحب للتدوير والعجلة للتكبير. اضغط على أي موظف لتكلفه.";
  if (on) ctx.snap = true;
  else { showNear(null); ctx.framed = false; ctx.fit(); }
  try { localStorage.setItem("officeWalk", on ? "1" : "0"); } catch { /* private mode */ }
}

/* ---------- public ---------- */

function mount(container, employees, onPick) {
  unmount();
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch { return false; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const el = (tag, cls, text, parent) => {
    const n = document.createElement(tag);
    n.className = cls; if (text) n.textContent = text;
    if (tag === "button") n.type = "button";
    (parent ?? container).appendChild(n); return n;
  };
  const tags = el("div", "tags3d");
  const hud = el("div", "hud3d");
  const ui = {
    toggle: el("button", "walk-toggle", "", hud),
    counts: el("div", "counts3d", "", hud),
    hint: el("div", "hint3d", "", hud),
    near: el("div", "near3d", "", hud),
    joy: el("div", "joy3d", "", hud),
  };
  ui.knob = el("span", "", "", ui.joy);
  ui.nearName = el("strong", "", "", ui.near);
  ui.nearRole = el("span", "role", "", ui.near);
  ui.nearState = el("span", "", "", ui.near);
  ui.nearOpen = el("button", "btn small", "افتح بطاقته وكلّفه (E)", ui.near);
  ui.near.hidden = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.3, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9ad94, 1.15));
  const sun = new THREE.DirectionalLight(0xfff3dd, 1.9);
  sun.position.set(-4, 20, 12); sun.target.position.set(CENTER_X, 0, 0); scene.add(sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 15, bottom: -15, near: 1, far: 60 });
  sun.shadow.bias = -0.0004; sun.shadow.radius = 4;
  scene.add(sun);

  blocks = [];
  for (const s of SPOTS) { s.taken = null; s.usedAt = -9; }
  buildOffice(scene);
  const drawBoard = makeBoard(scene);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mat(0xffffff));
  ball.visible = false; scene.add(ball);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(CENTER_X, 0.4, 0.9);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.32;
  controls.minDistance = 9; controls.maxDistance = 80;
  controls.minAzimuthAngle = -1.15; controls.maxAzimuthAngle = 1.15;

  const people = [], pickables = [];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const plates = [...Object.values(ROOMS).map((r) => ({ label: r.label, pos: r.plate })), ...PLATES]
    .map((r) => ({ el: el("div", "plate3d", r.label, tags), pos: new THREE.Vector3(...r.pos) }));

  for (const [key, R] of Object.entries(ROOMS)) {
    const staff = employees.filter((e) => e.department === key);
    staff.forEach((e, i) => {
      const x = R.x0 + (R.x1 - R.x0) * (i + 0.5) / staff.length;
      const desk = buildDesk(x, R.deskZ);
      desk.group.userData.id = e.id; scene.add(desk.group); pickables.push(desk.group);
      const parts = buildPerson(e.color, people.length, WOMEN.has(e.id));
      const seat = { x, z: R.deskZ - 0.95 };
      const side = x + 1.25;
      const exit = key === "execution" ? [[side, seat.z], [side, -3.9]] : [[side - 0.3, seat.z], [side - 0.3, 3.5]];
      parts.group.position.set(seat.x, 0, seat.z);
      parts.group.userData.id = e.id; scene.add(parts.group); pickables.push(parts.group);
      const tag = el("button", "tag3d", "", tags);
      el("span", "", e.name, tag); el("span", "st en", e.title_en, tag).dir = "ltr"; const st = el("span", "st", "", tag);
      tag.addEventListener("click", () => onPick(e.id));
      people.push({ id: e.id, name: e.name, title: `${e.title_ar} · ${e.title_en}`, room: key, parts, seat, exit, screenMat: desk.screenMat,
        state: "idle", text: "", mode: "sit", timer: rand(1, 14), path: [], wait: 0, hurry: false, moving: false,
        phase: rand(0, 6), tag, st, anchor: new THREE.Vector3() });
    });
  }

  // the manager: dark suit, standing on a gold ring
  const meParts = buildPerson("#111827", 1, false);
  meParts.group.scale.setScalar(1.26);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 28), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; meParts.group.add(ring);
  scene.add(meParts.group);
  const me = { x: 10.6, z: 0, yaw: -Math.PI / 2, parts: meParts, tag: el("div", "tag3d me", "أنت · المدير", tags), anchor: new THREE.Vector3() };

  const fit = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (!ctx?.framed && !ctx?.walk) {
      // back away until every corner of the model is inside the frame
      const corners = [[-13, 0, 9.9], [23, 0, 9.9], [-12, 1.8, -8], [22, 1.8, -8], [CENTER_X, 3, -8]];
      const v = new THREE.Vector3();
      for (let dist = 18; dist < 110; dist += 0.75) {
        const up = camera.aspect < 1.1 ? 0.82 : 0.62; // look from higher up on tall phone screens
        camera.position.set(CENTER_X, dist * up, dist * Math.sqrt(1 - up * up) + controls.target.z);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld();
        if (corners.every((c) => { v.set(...c).project(camera); return Math.abs(v.x) < 0.95 && v.y < 0.8 && v.y > -0.9; })) break;
      }
      controls.update();
      if (ctx) ctx.framed = true;
    }
  };

  // a click (not a drag) on a figure or a desk opens that employee; a drag in walk mode turns the manager
  const ray = new THREE.Raycaster(), down = { x: 0, y: 0, lastX: 0, on: false };
  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", (ev) => { down.x = down.lastX = ev.clientX; down.y = ev.clientY; down.on = true; });
  canvas.addEventListener("pointermove", (ev) => {
    if (down.on && ctx?.walk) { me.yaw -= (ev.clientX - down.lastX) * 0.006; down.lastX = ev.clientX; }
  });
  canvas.addEventListener("pointerup", (ev) => {
    down.on = false;
    if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(pickables, true)[0];
    for (let o = hit?.object; o; o = o.parent) if (o.userData.id) return onPick(o.userData.id);
  });

  // keyboard: arrows or WASD (by key position, so it works on an Arabic layout too)
  const KEY = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
  const typing = (ev) => /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.target.isContentEditable;
  const onKey = (ev) => {
    if (!ctx?.walk || typing(ev) || !container.isConnected) return;
    const pressed = ev.type === "keydown";
    if (KEY[ev.code]) { ctx.keys[KEY[ev.code]] = pressed; ev.preventDefault(); }
    else if (pressed && (ev.code === "KeyE" || ev.code === "Enter") && ctx.near) onPick(ctx.near.id);
  };
  const onBlur = () => { if (ctx) ctx.keys = {}; };
  addEventListener("keydown", onKey); addEventListener("keyup", onKey); addEventListener("blur", onBlur);

  // on-screen stick for touch
  const joy = { x: 0, y: 0 };
  const stick = (ev) => {
    const r = ui.joy.getBoundingClientRect();
    let dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy), max = r.width / 2 - 14;
    if (len > max) { dx *= max / len; dy *= max / len; }
    joy.x = dx / max; joy.y = dy / max;
    ui.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const release = () => { joy.x = joy.y = 0; ui.knob.style.transform = ""; };
  ui.joy.addEventListener("pointerdown", (ev) => { ui.joy.setPointerCapture(ev.pointerId); stick(ev); });
  ui.joy.addEventListener("pointermove", (ev) => { if (ui.joy.hasPointerCapture(ev.pointerId)) stick(ev); });
  ui.joy.addEventListener("pointerup", release); ui.joy.addEventListener("pointercancel", release);
  ui.toggle.addEventListener("click", () => setWalk(!ctx.walk));
  ui.nearOpen.addEventListener("click", () => ctx.near && onPick(ctx.near.id));

  const place = (node, v) => {
    v.project(camera);
    const w = container.clientWidth, h = container.clientHeight;
    node.style.display = v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2 ? "none" : "";
    node.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px)`;
  };

  const clock = new THREE.Clock();
  const [pongA, pongB] = [SPOTS.find((s) => s.key === "pongA"), SPOTS.find((s) => s.key === "pongB")];
  const draw = (t) => {
    ball.visible = t - pongA.usedAt < 0.3 && t - pongB.usedAt < 0.3;
    if (ball.visible) ball.position.set(15.5 + Math.sin(t * 1.7) * 0.35, 0.95 + Math.abs(Math.sin(t * 7)) * 0.3, 4.5 + Math.sin(t * 3.5) * 1.5);
    renderer.render(scene, camera);
    for (const c of people) {
      c.anchor.copy(c.parts.group.position); c.anchor.y = c.state === "review" && c.mode === "sit" ? 2.45 : 2.0;
      // while walking, only people close to the manager carry their full label
      c.tag.classList.toggle("close", ctx.walk && Math.hypot(c.parts.group.position.x - me.x, c.parts.group.position.z - me.z) < 6.5);
      place(c.tag, c.anchor);
    }
    if (ctx.walk) { me.anchor.set(me.x, 2.15, me.z); place(me.tag, me.anchor); }
    for (const p of plates) place(p.el, p.pos.clone());
  };
  const frame = () => {
    ctx.raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    ctx.simTime += dt;
    for (const c of people) stepPerson(c, dt, ctx.simTime, still, ctx.walk ? me : null);
    if (ctx.walk) stepManager(dt, ctx.simTime); else controls.update();
    draw(ctx.simTime);
  };

  const observer = new ResizeObserver(fit);
  ctx = { container, renderer, scene, camera, people, observer, controls, tags, hud, ui, me, joy, keys: {}, fit, drawBoard, draw,
    look: new THREE.Vector3(), near: null, walk: false, snap: true, raf: 0, framed: false, simTime: 0,
    dispose: () => { removeEventListener("keydown", onKey); removeEventListener("keyup", onKey); removeEventListener("blur", onBlur); } };
  observer.observe(container);
  let walk = true;
  try { walk = localStorage.getItem("officeWalk") !== "0"; } catch { /* private mode */ }
  setWalk(walk);
  fit();
  document.fonts?.ready.then(() => ctx && ctx.lastCounts && drawBoard(ctx.lastCounts));
  frame();
  return true;
}

// states: { employeeId: [state, text] } where state is working | review | queued | idle
function update(states) {
  if (!ctx) return;
  const counts = { working: 0, review: 0, queued: 0, idle: 0 };
  for (const c of ctx.people) {
    const [state, text] = states[c.id] ?? ["idle", ""];
    c.state = state; c.text = text;
    counts[state] = (counts[state] ?? 0) + 1;
    c.tag.dataset.state = state;
    c.tag.title = text;
    c.st.textContent = LABEL[state] ?? "";
    if (state !== "idle" && c.mode === "walk") c.hurry = true; // work arrived: back to the desk
  }
  ctx.lastCounts = counts;
  ctx.ui.counts.textContent = `شغالين ${counts.working + counts.queued} · بانتظار مراجعتك ${counts.review} · فاضيين ${counts.idle}`;
  ctx.drawBoard(counts);
}

function unmount() {
  if (!ctx) return;
  cancelAnimationFrame(ctx.raf);
  ctx.dispose();
  ctx.observer.disconnect();
  ctx.controls.dispose();
  ctx.scene.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
  ctx.renderer.dispose();
  ctx.renderer.domElement.remove();
  ctx.tags.remove(); ctx.hud.remove();
  ctx.container.classList.remove("walking");
  ctx = null;
}

// Runs the simulation without waiting for animation frames, for checks in a hidden tab.
function debugAdvance(seconds, input = {}) {
  if (!ctx) return null;
  Object.assign(ctx.keys, input);
  for (let i = 0; i < seconds * 30; i++) {
    ctx.simTime += 1 / 30;
    for (const c of ctx.people) stepPerson(c, 1 / 30, ctx.simTime, false, ctx.walk ? ctx.me : null);
    if (ctx.walk) stepManager(1 / 30, ctx.simTime);
  }
  ctx.draw(ctx.simTime);
  return {
    me: { x: +ctx.me.x.toFixed(2), z: +ctx.me.z.toFixed(2), near: ctx.near?.id ?? null },
    people: ctx.people.map((c) => ({ id: c.id, mode: c.mode, state: c.state, pose: c.at?.pose && c.wait > 0 ? c.at.pose : null,
      x: +c.parts.group.position.x.toFixed(2), z: +c.parts.group.position.z.toFixed(2) })),
  };
}

window.Office3D = { mount, update, unmount, mounted: () => !!ctx, debugAdvance, setWalk: (on) => ctx && setWalk(on) };
window.dispatchEvent(new Event("office3d-ready"));
