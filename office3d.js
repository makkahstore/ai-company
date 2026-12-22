/* The 3D office: a maquette of the company. Rooms, desks, and one figure per
   employee. A figure sits and types while it has work, raises a hand when a
   delivery waits for the manager, and strolls around the office when free.

   Used by app.js through window.Office3D = { mount, update, unmount }. */
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";

const WOMEN = new Set(["social", "content", "email_crm", "influencer", "cro", "growth", "account_manager"]);
const SKIN = [0xe8b98f, 0xd9a273, 0xc68a5c, 0xf0c8a0];
const HAIR = [0x2a1d14, 0x1b1b1f, 0x4a2f1b, 0x3b2a20];
const SCREEN = { working: 0x2563eb, review: 0xd97706, queued: 0x8a8f99, idle: 0x2b303b };

// x runs left to right, z runs from the back wall (negative) to the viewer.
const ROOMS = {
  execution: { label: "قاعة التنفيذ والتشغيل", x0: -12, x1: 12, z0: -8, z1: -1, floor: 0xf2e6cf,
    deskZ: -5.2, doorIn: [0, -1.9], doorOut: [0, -0.45], aisle: [-11, 11, -3.6, -2.1], plate: [0, 1.9, -8] },
  data: { label: "البيانات والنمو والتقنية", x0: -12, x1: -2, z0: 1, z1: 8, floor: 0xdfe9ee,
    deskZ: 5.7, doorIn: [-7, 1.9], doorOut: [-7, 0.45], aisle: [-11, -3, 1.9, 3.3], plate: [-7, 0.1, 8.7] },
  leadership: { label: "الإدارة والتخطيط", x0: -2, x1: 6, z0: 1, z1: 8, floor: 0xe6e1ef,
    deskZ: 5.7, doorIn: [2, 1.9], doorOut: [2, 0.45], aisle: [-1, 5, 1.9, 3.3], plate: [2, 0.1, 8.7] },
  support: { label: "الأدوار المساندة", x0: 6, x1: 12, z0: 1, z1: 8, floor: 0xe5eedd,
    deskZ: 5.7, doorIn: [9, 1.9], doorOut: [9, 0.45], aisle: [7, 11, 1.9, 3.3], plate: [9, 0.1, 8.7] },
};

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

let ctx = null;

function box(w, h, d, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}

/* ---------- the building ---------- */

function buildOffice(scene) {
  // the plinth the model stands on
  scene.add(box(26, 0.5, 19.4, mat(0x3b4252), 0, -0.3, 0.2, false));
  const corridor = box(24, 0.06, 16, mat(0xd6cebd), 0, -0.02, 0, false);
  scene.add(corridor);
  for (const r of Object.values(ROOMS)) {
    scene.add(box(r.x1 - r.x0 - 0.1, 0.06, r.z1 - r.z0 - 0.1, mat(r.floor), (r.x0 + r.x1) / 2, 0.01, (r.z0 + r.z1) / 2, false));
  }

  const solid = mat(0xfaf6ec);
  const glass = new THREE.MeshStandardMaterial({ color: 0xa9d3e0, transparent: true, opacity: 0.28, roughness: 0.15, depthWrite: false });
  const frame = mat(0x3b4252);
  const wall = (x1, z1, x2, z2, kind) => {
    const len = Math.hypot(x2 - x1, z2 - z1), cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
    if (kind === "solid") {
      scene.add(box(alongX ? len : 0.18, 1.7, alongX ? 0.18 : len, solid, cx, 0.85, cz));
    } else if (kind === "glass") {
      const g = box(alongX ? len : 0.06, 1.25, alongX ? 0.06 : len, glass, cx, 0.66, cz, false);
      g.receiveShadow = false;
      scene.add(g);
      scene.add(box(alongX ? len : 0.1, 0.06, alongX ? 0.1 : len, frame, cx, 1.31, cz, false));
      scene.add(box(alongX ? len : 0.1, 0.08, alongX ? 0.1 : len, frame, cx, 0.07, cz, false));
    } else { // a low curb where the model is cut open toward the viewer
      scene.add(box(alongX ? len : 0.14, 0.22, alongX ? 0.14 : len, frame, cx, 0.11, cz, false));
    }
  };
  wall(-12, -8, 12, -8, "solid"); wall(-12, -8, -12, 8, "solid"); wall(12, -8, 12, 8, "solid");
  wall(-12, 8, 12, 8, "curb");
  // glass partitions, with gaps where the doors are
  wall(-12, -1, -1.2, -1, "glass"); wall(1.2, -1, 12, -1, "glass");
  wall(-12, 1, -8, 1, "glass"); wall(-6, 1, 1, 1, "glass"); wall(3, 1, 8, 1, "glass"); wall(10, 1, 12, 1, "glass");
  wall(-2, 1, -2, 8, "glass"); wall(6, 1, 6, 8, "glass");

  // a whiteboard and a clock on the back wall
  scene.add(box(5, 1.0, 0.05, mat(0xffffff), -6, 1.05, -7.88, false));
  scene.add(box(5.2, 1.2, 0.04, frame, -6, 1.05, -7.9, false));
  scene.add(box(3.4, 0.9, 0.05, mat(0x0f766e), 6, 1.05, -7.88, false));
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 24), mat(0xffffff));
  clock.rotation.x = Math.PI / 2; clock.position.set(0, 1.3, -7.88); scene.add(clock);

  const plant = (x, z, s = 1) => {
    const p = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.4, 12), mat(0xb4623a));
    pot.position.y = 0.2; pot.castShadow = true; p.add(pot);
    for (const [dx, dy, dz, r] of [[0, 0.85, 0, 0.38], [0.18, 0.62, 0.1, 0.26], [-0.16, 0.68, -0.08, 0.28]]) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(0x3f7d4e, { flatShading: true }));
      leaf.position.set(dx, dy, dz); leaf.castShadow = true; p.add(leaf);
    }
    p.position.set(x, 0, z); p.scale.setScalar(s); scene.add(p);
  };
  plant(-11.3, -7.3, 1.2); plant(11.3, -7.3, 1.2); plant(-11.3, 7.2); plant(11.3, 7.2);
  plant(-2.7, 7.2, 0.9); plant(5.3, 7.2, 0.9); plant(11.4, 0, 1.1);

  // water cooler at the end of the corridor
  scene.add(box(0.4, 0.9, 0.4, mat(0xf4f4f4), -11.5, 0.45, 0));
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.4, 14),
    new THREE.MeshStandardMaterial({ color: 0x7cc4e8, transparent: true, opacity: 0.7, roughness: 0.2 }));
  bottle.position.set(-11.5, 1.1, 0); scene.add(bottle);

  // a rug in each front room's walking area
  for (const [x, w, c] of [[-7, 5, 0x9fb7c4], [2, 4, 0xa79bc2], [9, 3, 0xa3b890]]) {
    scene.add(box(w, 0.02, 1.1, mat(c), x, 0.05, 2.6, false));
  }
  scene.add(box(14, 0.02, 1.2, mat(0xc9a86a), 0, 0.05, -2.85, false));
}

function buildDesk(x, z) {
  const g = new THREE.Group();
  const wood = mat(0xc89b63), metal = mat(0x4b5263);
  g.add(box(1.7, 0.07, 0.85, wood, 0, 0.74, 0));
  for (const [dx, dz] of [[-0.78, -0.36], [0.78, -0.36], [-0.78, 0.36], [0.78, 0.36]]) g.add(box(0.06, 0.72, 0.06, metal, dx, 0.36, dz));
  // monitor: lit on both faces so its state reads from any angle
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x111418, emissive: SCREEN.idle, emissiveIntensity: 0.5, roughness: 0.3 });
  g.add(box(0.72, 0.44, 0.05, metal, 0, 1.13, 0.22));
  g.add(box(0.66, 0.38, 0.07, screenMat, 0, 1.13, 0.22, false));
  g.add(box(0.08, 0.18, 0.06, metal, 0, 0.86, 0.22));
  g.add(box(0.3, 0.03, 0.2, metal, 0, 0.79, 0.22));
  g.add(box(0.46, 0.025, 0.16, mat(0xe9e9ec), 0, 0.79, -0.18, false));
  g.add(box(0.24, 0.02, 0.32, mat(0xffffff), 0.55, 0.785, -0.05, false));
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 10), mat(0xc2410c));
  mug.position.set(-0.6, 0.83, 0.05); g.add(mug);
  // chair, behind the desk
  const fabric = mat(0x596275);
  g.add(box(0.5, 0.08, 0.5, fabric, 0, 0.5, -0.95));
  g.add(box(0.5, 0.55, 0.08, fabric, 0, 0.82, -1.2));
  g.add(box(0.08, 0.46, 0.08, metal, 0, 0.24, -0.95));
  g.add(box(0.5, 0.05, 0.5, metal, 0, 0.03, -0.95));
  g.position.set(x, 0, z);
  return { group: g, screenMat };
}

/* ---------- the people ---------- */

function buildPerson(e, index) {
  const g = new THREE.Group();
  const skin = mat(SKIN[index % SKIN.length], { roughness: 0.7 });
  const shirt = mat(new THREE.Color(e.color), { roughness: 0.75 });
  const pants = mat(0x2f3542), hair = mat(HAIR[index % HAIR.length]);
  const woman = WOMEN.has(e.id);

  const hips = new THREE.Group(); hips.position.y = 0.52; g.add(hips);
  const limb = (x, y, material, len, w) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const m = box(w, len, w, material, 0, -len / 2, 0); pivot.add(m);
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
  const path = c.exit.map((p) => P(p));
  path.push(P(inRect(R.aisle), rand(0.5, 2.5)));
  if (Math.random() < 0.7) {
    path.push(P(R.doorIn), P(R.doorOut), P([rand(-10.5, 10.5), rand(-0.5, 0.5)], rand(1, 4)));
    if (Math.random() < 0.45) { // drop in on another room
      const O = ROOMS[pick(Object.keys(ROOMS).filter((k) => k !== c.room))];
      path.push(P(O.doorOut), P(O.doorIn), P(inRect(O.aisle), rand(2, 5)), P(O.doorIn), P(O.doorOut));
    }
    path.push(P(R.doorOut), P(R.doorIn));
  }
  for (const p of [...c.exit].reverse()) path.push(P(p));
  path.push(P([c.seat.x, c.seat.z]));
  return path;
}

function stepPerson(c, dt, t, still) {
  const p = c.parts, g = p.group;
  if (c.mode === "sit") {
    c.timer -= dt;
    if (c.state === "idle" && c.timer <= 0 && !still) { c.path = planTrip(c); c.mode = "walk"; c.hurry = false; }
  }
  if (c.mode === "walk") {
    const target = c.path[0];
    const dx = target.x - g.position.x, dz = target.z - g.position.z, dist = Math.hypot(dx, dz);
    const speed = (c.hurry ? 3.2 : 1.35) * dt;
    if (c.wait > 0 && !c.hurry) { c.wait -= dt; c.moving = false; }
    else if (dist <= speed) {
      g.position.x = target.x; g.position.z = target.z;
      c.wait = target.wait; c.path.shift();
      if (!c.path.length) { c.mode = "sit"; c.timer = rand(8, 24); c.wait = 0; }
    } else {
      g.position.x += (dx / dist) * speed; g.position.z += (dz / dist) * speed;
      const want = Math.atan2(dx, dz);
      let diff = want - g.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      g.rotation.y += diff * Math.min(1, dt * 10);
      c.moving = true;
    }
  }

  // pose
  const k = Math.min(1, dt * 12), ease = (obj, axis, v) => { obj.rotation[axis] += (v - obj.rotation[axis]) * k; };
  p.sheet.visible = c.state === "review" && c.mode === "sit";
  if (c.mode === "sit") {
    g.position.set(c.seat.x, 0, c.seat.z);
    let d = -g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * k;
    p.hips.position.y += (0.5 - p.hips.position.y) * k;
    ease(p.legL, "x", -Math.PI / 2); ease(p.legR, "x", -Math.PI / 2);
    if (c.state === "working") {
      ease(p.armL, "x", -1.15 + Math.sin(t * 13 + c.phase) * 0.09);
      ease(p.armR, "x", -1.15 + Math.cos(t * 11 + c.phase) * 0.09);
      ease(p.armR, "z", 0);
    } else if (c.state === "review") {
      ease(p.armL, "x", -0.5);
      ease(p.armR, "x", 0); ease(p.armR, "z", 2.55 + Math.sin(t * 5 + c.phase) * 0.22);
      p.sheet.position.y = 1.78 + Math.sin(t * 2.4 + c.phase) * 0.06;
      p.sheet.rotation.y = t * 1.4;
    } else {
      ease(p.armL, "x", -0.55); ease(p.armR, "x", -0.55); ease(p.armR, "z", 0);
    }
  } else {
    const swing = c.moving ? Math.sin(t * (c.hurry ? 14 : 8) + c.phase) : 0;
    p.hips.position.y += (0.52 + Math.abs(swing) * 0.025 - p.hips.position.y) * k;
    ease(p.legL, "x", swing * 0.65); ease(p.legR, "x", -swing * 0.65);
    ease(p.armL, "x", -swing * 0.5); ease(p.armR, "x", swing * 0.5); ease(p.armR, "z", 0);
  }
  // the monitor glows with the task state
  c.screenMat.emissive.setHex(SCREEN[c.state] ?? SCREEN.idle);
  c.screenMat.emissiveIntensity = c.state === "working" ? 1.1 + Math.sin(t * 4 + c.phase) * 0.45 : c.state === "idle" ? 0.4 : 0.95;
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
  const tags = document.createElement("div");
  tags.className = "tags3d";
  container.appendChild(tags);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9ad94, 1.15));
  const sun = new THREE.DirectionalLight(0xfff3dd, 1.9);
  sun.position.set(-9, 20, 12); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 14, bottom: -14, near: 1, far: 60 });
  sun.shadow.bias = -0.0004; sun.shadow.radius = 4;
  scene.add(sun);

  buildOffice(scene);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.4, 0.9);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.32;
  controls.minDistance = 9; controls.maxDistance = 70;
  controls.minAzimuthAngle = -1.15; controls.maxAzimuthAngle = 1.15;

  const people = [], pickables = [];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const makeTag = (cls, text, id) => {
    const el = document.createElement(id ? "button" : "div");
    el.className = cls; el.textContent = text;
    if (id) { el.dataset.action = "open-employee"; el.dataset.id = id; el.type = "button"; }
    tags.appendChild(el); return el;
  };
  const plates = Object.values(ROOMS).map((r) => ({ el: makeTag("plate3d", r.label), pos: new THREE.Vector3(...r.plate) }));

  for (const [key, R] of Object.entries(ROOMS)) {
    const staff = employees.filter((e) => e.department === key);
    staff.forEach((e, i) => {
      const x = R.x0 + (R.x1 - R.x0) * (i + 0.5) / staff.length;
      const desk = buildDesk(x, R.deskZ);
      desk.group.userData.id = e.id; scene.add(desk.group); pickables.push(desk.group);
      const parts = buildPerson(e, people.length);
      const seat = { x, z: R.deskZ - 0.95 };
      const side = x + 1.25;
      const exit = key === "execution" ? [[side, seat.z], [side, -3.9]] : [[side - 0.3, seat.z], [side - 0.3, 3.5]];
      parts.group.position.set(seat.x, 0, seat.z);
      parts.group.userData.id = e.id; scene.add(parts.group); pickables.push(parts.group);
      people.push({ id: e.id, room: key, parts, seat, exit, screenMat: desk.screenMat, state: "idle", mode: "sit",
        timer: rand(1, 14), path: [], wait: 0, hurry: false, moving: false, phase: rand(0, 6),
        tag: makeTag("tag3d", e.name, e.id), anchor: new THREE.Vector3() });
    });
  }

  const fit = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (!ctx?.framed) {
      // back away until every corner of the model is inside the frame
      const corners = [[-13, 0, 9.9], [13, 0, 9.9], [-12, 1.8, -8], [12, 1.8, -8], [0, 3, -8]];
      const v = new THREE.Vector3();
      for (let dist = 18; dist < 90; dist += 0.75) {
        // look from higher up on tall phone screens, where width is the limit
        const up = camera.aspect < 1.1 ? 0.82 : 0.62;
        camera.position.set(0, dist * up, dist * Math.sqrt(1 - up * up) + controls.target.z);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld();
        if (corners.every((c) => { v.set(...c).project(camera); return Math.abs(v.x) < 0.95 && v.y < 0.8 && v.y > -0.9; })) break;
      }
      controls.update();
      if (ctx) ctx.framed = true;
    }
  };

  // click (not drag) on a figure or a desk opens that employee
  const ray = new THREE.Raycaster(), down = { x: 0, y: 0 };
  renderer.domElement.addEventListener("pointerdown", (ev) => { down.x = ev.clientX; down.y = ev.clientY; });
  renderer.domElement.addEventListener("pointerup", (ev) => {
    if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(pickables, true)[0];
    for (let o = hit?.object; o; o = o.parent) if (o.userData.id) return onPick(o.userData.id);
  });

  const place = (el, v) => {
    v.project(camera);
    const w = container.clientWidth, h = container.clientHeight;
    el.style.display = v.z > 1 ? "none" : "";
    el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px)`;
  };

  const clock = new THREE.Clock();
  const frame = () => {
    ctx.raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    for (const c of people) stepPerson(c, dt, t, still);
    controls.update();
    renderer.render(scene, camera);
    for (const c of people) {
      c.anchor.copy(c.parts.group.position); c.anchor.y = c.state === "review" && c.mode === "sit" ? 2.45 : 2.0;
      place(c.tag, c.anchor);
    }
    for (const p of plates) place(p.el, p.pos.clone());
  };

  const observer = new ResizeObserver(fit);
  ctx = { container, renderer, scene, people, observer, controls, tags, raf: 0, framed: false };
  observer.observe(container);
  fit();
  frame();
  return true;
}

// states: { employeeId: [state, text] } where state is working | review | queued | idle
function update(states) {
  if (!ctx) return;
  for (const c of ctx.people) {
    const [state, text] = states[c.id] ?? ["idle", ""];
    c.state = state;
    c.tag.dataset.state = state;
    c.tag.title = text;
    if (state !== "idle" && c.mode === "walk") c.hurry = true; // work arrived: back to the desk
  }
}

function unmount() {
  if (!ctx) return;
  cancelAnimationFrame(ctx.raf);
  ctx.observer.disconnect();
  ctx.controls.dispose();
  ctx.scene.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
  ctx.renderer.dispose();
  ctx.renderer.domElement.remove();
  ctx.tags.remove();
  ctx = null;
}

function debugAdvance(seconds) {
  if (!ctx) return null;
  ctx.simTime = ctx.simTime ?? 0;
  for (let i = 0; i < seconds * 30; i++) { ctx.simTime += 1 / 30; for (const c of ctx.people) stepPerson(c, 1 / 30, ctx.simTime, false); }
  return ctx.people.map((c) => ({ id: c.id, mode: c.mode, state: c.state, x: +c.parts.group.position.x.toFixed(2), z: +c.parts.group.position.z.toFixed(2) }));
}

window.Office3D = { mount, update, unmount, mounted: () => !!ctx, debugAdvance };
window.dispatchEvent(new Event("office3d-ready"));
