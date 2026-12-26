import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { tex } from "./assets";

export const SIZE = 900;
const SEG = 300;
const CELL = SIZE / SEG;

export const PLACES = {
  town: { x: 0, z: 0, name: "وادي النحاس" },
  camp: { x: 215, z: -185, name: "مخيم الذئاب الحمر" },
  forest: { x: -210, z: -210, name: "غابة الصنوبر" },
  ranch: { x: -160, z: 80, name: "مزرعة العجوز" },
  lake: { x: -110, z: 225, name: "بحيرة المرآة" },
  fort: { x: 205, z: 235, name: "حصن القرمزي" },
};
export const TRACK_Z = -72;

// ---------- ضوضاء ----------
let seed = 1337;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const vnoise = (x: number, y: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x: number, y: number) => vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.15;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const FLATS = [
  { x: 0, z: 0, r: 85, h: 0 },
  { x: PLACES.camp.x, z: PLACES.camp.z, r: 30, h: 2 },
  { x: PLACES.ranch.x, z: PLACES.ranch.z, r: 35, h: 1 },
  { x: PLACES.fort.x, z: PLACES.fort.z, r: 42, h: 3 },
];
const MESAS = [
  [120, -330, 55, 45], [-330, -40, 60, 55], [330, 40, 70, 60], [60, 340, 50, 38], [-300, 290, 65, 50],
  [300, -310, 60, 52], [95, -150, 22, 20], [-120, -130, 16, 15], [130, 90, 18, 26], [260, 120, 25, 30],
];

function rawHeight(x: number, z: number) {
  let h = (fbm(x * 0.012 + 3, z * 0.012 + 7) - 0.45) * 16 + (vnoise(x * 0.06, z * 0.06) - 0.5) * 1.2;
  for (const [mx, mz, r, mh] of MESAS) {
    const d = Math.hypot(x - mx, z - mz) + (fbm(x * 0.05, z * 0.05) - 0.5) * r * 0.7;
    if (d < r) h += mh * (smooth(r, r * 0.72, d) * 0.85 + smooth(r * 0.6, r * 0.5, d) * 0.15);
  }
  for (const f of FLATS) {
    const t = smooth(f.r * 1.9, f.r, Math.hypot(x - f.x, z - f.z));
    h = h * (1 - t) + f.h * t;
  }
  const tr = smooth(26, 8, Math.abs(z - TRACK_Z));
  h = h * (1 - tr);
  const ld = Math.hypot(x - PLACES.lake.x, z - PLACES.lake.z) + (vnoise(x * 0.05, z * 0.05) - 0.5) * 20;
  const lt = smooth(70, 35, ld);
  h = h * (1 - lt) - 5 * lt;
  const edge = smooth(360, 440, Math.max(Math.abs(x), Math.abs(z)) + (fbm(x * 0.02, z * 0.02) - 0.5) * 70);
  h += edge * (45 + fbm(x * 0.03, z * 0.03) * 40);
  return h;
}

const grid = new Float32Array((SEG + 1) * (SEG + 1));
for (let j = 0; j <= SEG; j++)
  for (let i = 0; i <= SEG; i++) grid[j * (SEG + 1) + i] = rawHeight(i * CELL - SIZE / 2, j * CELL - SIZE / 2);

/** ارتفاع مطابق تمامًا لمثلثات الأرض */
export function heightAt(x: number, z: number) {
  const gx = Math.min(SEG - 0.001, Math.max(0, (x + SIZE / 2) / CELL));
  const gz = Math.min(SEG - 0.001, Math.max(0, (z + SIZE / 2) / CELL));
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  const a = grid[j * (SEG + 1) + i], b = grid[j * (SEG + 1) + i + 1];
  const c = grid[(j + 1) * (SEG + 1) + i], d = grid[(j + 1) * (SEG + 1) + i + 1];
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

// ---------- التصادمات ----------
export interface Box { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }
export interface Circle { x: number; z: number; r: number; h: number }
export const boxes: Box[] = [];
export const circles: Circle[] = [];
const circleGrid = new Map<string, Circle[]>();
function addCircle(c: Circle) {
  circles.push(c);
  const k = `${Math.floor(c.x / 16)},${Math.floor(c.z / 16)}`;
  if (!circleGrid.has(k)) circleGrid.set(k, []);
  circleGrid.get(k)!.push(c);
}
export function collide(p: THREE.Vector3, r: number) {
  for (const b of boxes) {
    if (p.y > b.y1 || p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
    const l = p.x - (b.x0 - r), rr = b.x1 + r - p.x, u = p.z - (b.z0 - r), d = b.z1 + r - p.z;
    const m = Math.min(l, rr, u, d);
    if (m === l) p.x = b.x0 - r;
    else if (m === rr) p.x = b.x1 + r;
    else if (m === u) p.z = b.z0 - r;
    else p.z = b.z1 + r;
  }
  const cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const c of circleGrid.get(`${cx + i},${cz + j}`) || []) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = r + c.r;
        if (d < m && d > 0.001) {
          p.x = c.x + (dx / d) * m;
          p.z = c.z + (dz / d) * m;
        }
      }
  p.x = Math.max(-385, Math.min(385, p.x));
  p.z = Math.max(-385, Math.min(385, p.z));
}

/** أقرب مسافة يصطدم عندها شعاع بالمباني أو الأرض */
export function rayWorld(o: THREE.Vector3, d: THREE.Vector3, max: number) {
  let best = max;
  for (const b of boxes) {
    let t0 = 0, t1 = best;
    const mins = [b.x0, b.y0, b.z0], maxs = [b.x1, b.y1, b.z1];
    for (let a = 0; a < 3; a++) {
      const inv = 1 / (d.getComponent(a) || 1e-9);
      let n = (mins[a] - o.getComponent(a)) * inv, f = (maxs[a] - o.getComponent(a)) * inv;
      if (n > f) [n, f] = [f, n];
      t0 = Math.max(t0, n);
      t1 = Math.min(t1, f);
      if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 > 0) best = Math.min(best, t0);
  }
  for (let t = 1; t < best; t += 1.2) {
    if (o.y + d.y * t < heightAt(o.x + d.x * t, o.z + d.z * t)) return t;
  }
  return best;
}

// ---------- أدوات بناء ----------
type Bucket = Map<THREE.Material, THREE.BufferGeometry[]>;
function put(b: Bucket, mat: THREE.Material, g: THREE.BufferGeometry) {
  if (!b.has(mat)) b.set(mat, []);
  b.get(mat)!.push(g.index ? g.toNonIndexed() : g);
}
function boxGeo(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rz = 0, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / 3, (uv.getY(i) * dims[f][1]) / 3);
    }
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}
function cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 8) {
  const g = new THREE.CylinderGeometry(r0, r1, h, seg);
  g.translate(x, y, z);
  return g;
}
function flush(b: Bucket, parent: THREE.Object3D, shadows = true) {
  b.forEach((geos, mat) => {
    const m = new THREE.Mesh(mergeGeometries(geos, false)!, mat);
    m.castShadow = shadows;
    m.receiveShadow = true;
    parent.add(m);
  });
}

function signTexture(text: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2a190e";
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = "#c9a15c";
  g.lineWidth = 8;
  g.strokeRect(10, 10, 492, 108);
  g.fillStyle = "#ecd9ad";
  g.font = "bold 68px serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.direction = "rtl";
  g.fillText(text, 256, 68, 460);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- العالم ----------
export interface World {
  group: THREE.Group;
  update(dt: number, time: number, hour: number, focus: THREE.Vector3): { night: number };
  sun: THREE.DirectionalLight;
  fires: THREE.Vector3[];
  trainX: () => number;
}

export function buildWorld(scene: THREE.Scene): World {
  boxes.length = 0;
  circles.length = 0;
  circleGrid.clear();
  seed = 1337;
  const group = new THREE.Group();
  scene.add(group);
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...p });

  // الأرض: خلط ثلاث خامات حسب المكان والانحدار
  const terr = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  terr.rotateX(-Math.PI / 2);
  const pos = terr.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, grid[i]);
  terr.computeVertexNormals();
  const nor = terr.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const mix = new Float32Array(pos.count * 2);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const steep = smooth(0.12, 0.35, 1 - nor.getY(i));
    const n = fbm(x * 0.02 + 11, z * 0.02);
    c.set("#e2c29a").lerp(new THREE.Color("#c4a176"), smooth(0.35, 0.7, n));
    const forest = smooth(150, 70, Math.hypot(x - PLACES.forest.x, z - PLACES.forest.z));
    const grass = Math.max(forest, smooth(120, 65, Math.hypot(x - PLACES.lake.x, z - PLACES.lake.z)), smooth(0.62, 0.78, fbm(x * 0.009, z * 0.009 + 40)) * 0.8);
    c.lerp(new THREE.Color("#8d8a4c"), grass);
    const road = Math.max(
      smooth(9, 5, Math.abs(z)) * smooth(110, 80, Math.abs(x)),
      smooth(4, 1.5, Math.abs(z - (x * -0.86 + Math.sin(x * 0.05) * 6))) * (x > 70 && x < 215 ? 1 : 0),
      smooth(4, 1.5, Math.abs(z - (-x * 0.5 + Math.sin(x * 0.04) * 8))) * (x < -70 && x > -160 ? 1 : 0),
    );
    c.lerp(new THREE.Color("#b08a66"), road);
    if (y > 8) {
      const band = Math.sin(y * 0.55) * 0.5 + 0.5;
      c.lerp(new THREE.Color(band > 0.5 ? "#c2704a" : "#a65a3c"), Math.max(steep, smooth(10, 30, y) * 0.6));
    }
    col.set([c.r, c.g, c.b], i * 3);
    mix[i * 2] = steep;
    mix[i * 2 + 1] = Math.max(grass * 0.9, road * 0.6);
  }
  terr.setAttribute("color", new THREE.BufferAttribute(col, 3));
  terr.setAttribute("mixw", new THREE.BufferAttribute(mix, 2));
  const tm = std({ map: tex.sand, vertexColors: true, normalMap: tex.sandN, normalScale: new THREE.Vector2(0.7, 0.7) });
  tm.onBeforeCompile = (s) => {
    s.uniforms.tRock = { value: tex.rock };
    s.uniforms.tRocky = { value: tex.rocky };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 mixw; varying vec2 vMix; varying vec3 vW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMix = mixw; vW = position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tRock; uniform sampler2D tRocky; varying vec2 vMix; varying vec3 vW;")
      .replace(
        "#include <map_fragment>",
        `vec3 sa = texture2D(map, vW.xz*0.12).rgb;
         float lum = dot(sa, vec3(.333));
         vec3 sandC = mix(vec3(1.0), sa / max(dot(texture2D(map, vW.xz*0.12, 9.0).rgb, vec3(.333)), .05), .55);
         vec3 ry = texture2D(tRocky, vW.xz*0.16).rgb * 2.2;
         vec3 rk = (texture2D(tRock, vec2(vW.x+vW.z, vW.y*1.6)*0.05).rgb) * 2.3;
         vec3 g = mix(sandC, ry, vMix.y);
         g = mix(g, rk, vMix.x);
         float macro = texture2D(tRocky, vW.xz*0.009).r;
         diffuseColor.rgb *= g * (0.75 + macro*0.9);`,
      );
  };
  tm.map!.repeat.set(1, 1);
  const terrain = new THREE.Mesh(terr, tm);
  terrain.receiveShadow = true;
  group.add(terrain);

  // ماء
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(80, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#2f5d63", roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.86 }),
  );
  water.position.set(PLACES.lake.x, -1.6, PLACES.lake.z);
  const ripple = tex.sandN.clone();
  ripple.repeat.set(14, 14);
  (water.material as THREE.MeshStandardMaterial).normalMap = ripple;
  group.add(water);

  // مواد
  const wood = std({ map: tex.planks, color: "#cfb59a" });
  const wood2 = std({ map: tex.planks2, color: "#e0c2a0" });
  const dark = std({ map: tex.planks, color: "#6d5646" });
  const red = std({ map: tex.planks, color: "#b8614a" });
  const teal = std({ map: tex.planks, color: "#6f9a93" });
  const cream = std({ map: tex.planks, color: "#e8d9b8" });
  const roof = std({ map: tex.iron, color: "#a58d7c", metalness: 0.35, roughness: 0.7 });
  const glass = std({ color: "#1d1a16", emissive: "#ffb04a", emissiveIntensity: 0, roughness: 0.2 });
  const stone = std({ map: tex.rock, color: "#cbb7a0", flatShading: true });
  const metal = std({ color: "#3a3330", metalness: 0.8, roughness: 0.45 });
  const canvasM = std({ color: "#cdb48a", side: THREE.DoubleSide });
  const b: Bucket = new Map();

  function building(x: number, z: number, w: number, d: number, h: number, face: 1 | -1, mat: THREE.Material, name: string, two = false) {
    const y = heightAt(x, z);
    put(b, mat, boxGeo(w, h, d, x, y + h / 2, z));
    boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: y - 1, y1: y + h + 1 });
    const fz = z + (face * d) / 2;
    // واجهة مزيفة
    put(b, mat, boxGeo(w + 0.3, 1.6, 0.35, x, y + h + 0.8, fz));
    put(b, mat, boxGeo(w * 0.5, 0.7, 0.35, x, y + h + 1.9, fz));
    put(b, dark, boxGeo(w + 0.6, 0.2, 0.55, x, y + h + 1.65, fz));
    put(b, roof, boxGeo(w + 0.4, 0.15, d + 0.2, x, y + h + 0.1, z));
    // رواق
    put(b, wood2, boxGeo(w, 0.18, 2.8, x, y + 0.09, fz + face * 1.4));
    put(b, two ? dark : roof, boxGeo(w + 0.2, 0.12, 3, x, y + 3.2, fz + face * 1.45, 0, 0, face * 0.09));
    for (let px = -w / 2 + 0.2; px <= w / 2; px += (w - 0.4) / 3) {
      put(b, dark, boxGeo(0.18, 3.2, 0.18, x + px, y + 1.6, fz + face * 2.7));
      addCircle({ x: x + px, z: fz + face * 2.7, r: 0.15, h: 3 });
    }
    if (two) {
      for (let px = -w / 2 + 0.2; px <= w / 2; px += (w - 0.4) / 10) put(b, cream, boxGeo(0.08, 0.9, 0.08, x + px, y + 3.75, fz + face * 2.8));
      put(b, cream, boxGeo(w, 0.1, 0.12, x, y + 4.2, fz + face * 2.8));
    }
    // باب ونوافذ
    put(b, dark, boxGeo(1.6, 2.5, 0.12, x, y + 1.25, fz + face * 0.04));
    put(b, cream, boxGeo(1.9, 0.16, 0.2, x, y + 2.6, fz + face * 0.06));
    const win = (wx: number, wy: number) => {
      put(b, cream, boxGeo(1.5, 1.6, 0.08, x + wx, y + wy, fz + face * 0.03));
      put(b, glass, boxGeo(1.25, 1.35, 0.08, x + wx, y + wy, fz + face * 0.07));
      put(b, dark, boxGeo(0.07, 1.35, 0.06, x + wx, y + wy, fz + face * 0.13));
      put(b, dark, boxGeo(1.25, 0.07, 0.06, x + wx, y + wy, fz + face * 0.13));
    };
    win(-w * 0.3, 1.7);
    win(w * 0.3, 1.7);
    if (h > 5) [-w * 0.3, 0, w * 0.3].forEach((wx) => win(wx, 4.7));
    for (const side of [-1, 1]) {
      put(b, glass, boxGeo(0.08, 1.2, 1.1, x + (side * w) / 2 + side * 0.04, y + 1.8, z));
      put(b, dark, boxGeo(0.25, h, 0.25, x + (side * w) / 2, y + h / 2, fz));
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w - 0.6, 6), Math.min(w - 0.6, 6) / 4), std({ map: signTexture(name) }));
    sign.position.set(x, y + h + 0.75, fz + face * 0.2);
    if (face < 0) sign.rotation.y = Math.PI;
    group.add(sign);
  }

  building(-38, -15, 11, 9, 4.6, 1, teal, "مكتب الشريف");
  building(-22, -15, 14, 11, 7, 1, red, "صالون الغروب", true);
  building(-4, -15, 10, 9, 5, 1, wood, "المتجر العام");
  building(12, -15, 9, 8, 4.5, 1, cream, "المصرف");
  building(28, -15, 12, 10, 6.8, 1, wood2, "فندق المسافر", true);
  building(-34, 15, 10, 9, 4.2, -1, wood2, "الحدّاد");
  building(-19, 15, 9, 8, 5, -1, cream, "الطبيب");
  building(-4, 15, 11, 9, 4.4, -1, wood, "إسطبل");
  building(14, 15, 10, 10, 6.5, -1, teal, "البريد", true);
  building(30, 15, 9, 8, 4.4, -1, red, "الحلّاق");

  // كنيسة
  put(b, cream, boxGeo(9, 6, 12, 52, 3, 0));
  put(b, roof, boxGeo(6.2, 0.2, 12.6, 49.8, 7.3, 0, 0, 0.62));
  put(b, roof, boxGeo(6.2, 0.2, 12.6, 54.2, 7.3, 0, 0, -0.62));
  put(b, cream, boxGeo(3, 5, 3, 49, 8.5, 0));
  put(b, dark, new THREE.ConeGeometry(2.6, 4.5, 4).rotateY(Math.PI / 4).translate(49, 13.2, 0));
  put(b, dark, boxGeo(0.2, 1.6, 0.2, 49, 16, 0));
  put(b, dark, boxGeo(0.2, 0.2, 0.9, 49, 16.3, 0));
  put(b, dark, boxGeo(0.15, 3, 2, 47.45, 1.5, 0));
  for (const zz of [-3.5, 3.5]) put(b, glass, boxGeo(0.1, 2, 1, 47.45, 2.6, zz));
  boxes.push({ x0: 47.5, x1: 56.5, z0: -6, z1: 6, y0: -1, y1: 12 });

  // برج الماء
  const tower = (x: number, z: number) => {
    const y = heightAt(x, z);
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      put(b, dark, boxGeo(0.3, 8, 0.3, x + dx, y + 4, z + dz));
      addCircle({ x: x + dx, z: z + dz, r: 0.25, h: 8 });
    }
    put(b, dark, boxGeo(5.8, 0.15, 0.15, x, y + 4, z - 2, 0, 0.8));
    put(b, dark, boxGeo(5.8, 0.15, 0.15, x, y + 4, z + 2, 0, -0.8));
    put(b, wood2, cyl(3, 3, 4, x, y + 10, z, 14));
    put(b, roof, new THREE.ConeGeometry(3.3, 1.6, 14).translate(x, y + 12.8, z));
    for (const hh of [8.6, 10, 11.4]) put(b, metal, new THREE.TorusGeometry(3.02, 0.06, 4, 20).rotateX(Math.PI / 2).translate(x, y + hh, z));
  };
  tower(-58, -20);

  // براميل وصناديق وعربات
  const barrel = (x: number, z: number) => {
    const y = heightAt(x, z);
    put(b, wood, cyl(0.42, 0.42, 1.1, x, y + 0.55, z, 10));
    put(b, metal, cyl(0.45, 0.45, 0.07, x, y + 0.3, z, 10));
    put(b, metal, cyl(0.45, 0.45, 0.07, x, y + 0.85, z, 10));
    addCircle({ x, z, r: 0.45, h: 1.1 });
  };
  const crate = (x: number, z: number, s = 0.9) => {
    const y = heightAt(x, z);
    const ry = rnd() * 2;
    put(b, wood2, boxGeo(s, s, s, x, y + s / 2, z, ry));
    put(b, dark, boxGeo(s * 1.03, s * 0.12, s * 1.03, x, y + s / 2, z, ry));
    addCircle({ x, z, r: s * 0.6, h: s });
  };
  const wagon = (x: number, z: number) => {
    const y = heightAt(x, z);
    put(b, wood, boxGeo(3.4, 0.2, 1.7, x, y + 1, z));
    for (const s of [-0.85, 0.85]) put(b, wood, boxGeo(3.4, 0.6, 0.12, x, y + 1.35, z + s));
    for (const dx of [-1.2, 1.2])
      for (const s of [-1, 1]) {
        put(b, dark, new THREE.TorusGeometry(0.65, 0.09, 6, 16).translate(x + dx, y + 0.72, z + s));
        for (let a = 0; a < 3; a++) put(b, dark, boxGeo(1.25, 0.06, 0.06, x + dx, y + 0.72, z + s, 0, (a * Math.PI) / 3));
      }
    boxes.push({ x0: x - 1.9, x1: x + 1.9, z0: z - 1.1, z1: z + 1.1, y0: y - 1, y1: y + 1.6 });
  };
  [[-29, -8.5], [-28, -9.3], [4, -9], [21, 9], [-12, 9.5], [-42, 9]].forEach(([x, z]) => barrel(x, z));
  [[5.5, -9], [22.5, 9.2], [22, 8.2], [-26, 9]].forEach(([x, z]) => crate(x, z));
  wagon(38, -6);
  wagon(-48, 7);
  // مرابط الخيل
  for (const [x, z] of [[-22, -7.5], [-4, 7.5], [28, -7.5]]) {
    put(b, dark, boxGeo(4, 0.14, 0.14, x, 1.05, z));
    for (const s of [-2, 2]) put(b, dark, boxGeo(0.18, 1.1, 0.18, x + s, 0.55, z));
  }
  // أعمدة إنارة
  const lampPos = [[-30, -8], [-12, 8], [6, -8], [22, 8], [40, -8]];
  for (const [x, z] of lampPos) {
    put(b, dark, boxGeo(0.16, 3.4, 0.16, x, 1.7, z));
    put(b, glass, boxGeo(0.35, 0.45, 0.35, x, 3.55, z));
    put(b, metal, boxGeo(0.5, 0.1, 0.5, x, 3.85, z));
    addCircle({ x, z, r: 0.15, h: 3.5 });
  }

  // أسوار المزرعة
  const fence = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 2.5);
    const ang = -Math.atan2(z1 - z0, x1 - x0);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n, y = heightAt(x, z);
      put(b, dark, boxGeo(0.18, 1.3, 0.18, x, y + 0.65, z));
      addCircle({ x, z, r: 0.2, h: 1.3 });
      if (i < n) {
        const mx = x + (x1 - x0) / n / 2, mz = z + (z1 - z0) / n / 2;
        for (const hh of [0.6, 1.1]) put(b, wood, boxGeo(len / n, 0.11, 0.08, mx, heightAt(mx, mz) + hh, mz, ang));
      }
    }
  };
  const R = PLACES.ranch;
  fence(R.x - 20, R.z - 16, R.x + 20, R.z - 16);
  fence(R.x + 20, R.z - 16, R.x + 20, R.z + 16);
  fence(R.x + 20, R.z + 16, R.x - 20, R.z + 16);
  fence(R.x - 20, R.z + 16, R.x - 20, R.z + 4);
  building(R.x - 32, R.z - 4, 10, 8, 4.2, 1, red, "المزرعة");

  // طاحونة هواء
  const mill = new THREE.Group();
  const millY = heightAt(R.x + 28, R.z - 22);
  for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]])
    put(b, dark, boxGeo(0.2, 10.2, 0.2, R.x + 28 + dx * 0.55, millY + 5, R.z - 22 + dz * 0.55, 0, dx * 0.07, -dz * 0.07));
  for (let i = 0; i < 12; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.1, 0.05).translate(0, 1.5, 0), roof);
    blade.rotation.z = (i / 12) * Math.PI * 2;
    mill.add(blade);
  }
  mill.position.set(R.x + 28, millY + 10.3, R.z - 21.2);
  group.add(mill);

  // ---------- المخيم والحصن ----------
  const fires: THREE.Vector3[] = [];
  const campfire = (x: number, z: number) => {
    const y = heightAt(x, z);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      put(b, stone, new THREE.DodecahedronGeometry(0.22).translate(x + Math.cos(a) * 0.8, y + 0.12, z + Math.sin(a) * 0.8));
    }
    for (let i = 0; i < 4; i++) put(b, dark, boxGeo(1.2, 0.16, 0.16, x, y + 0.2, z, i * 0.8, 0.25));
    fires.push(new THREE.Vector3(x, y + 0.35, z));
    addCircle({ x, z, r: 0.9, h: 0.4 });
  };
  const tent = (x: number, z: number, ry: number) => {
    const y = heightAt(x, z);
    const g = new THREE.CylinderGeometry(2, 2, 3.6, 3, 1, true).rotateX(-Math.PI / 2).translate(0, 1, 0).rotateY(ry).translate(x, y, z);
    put(b, canvasM, g);
    addCircle({ x, z, r: 1.7, h: 2.5 });
  };
  const K = PLACES.camp;
  campfire(K.x, K.z);
  tent(K.x - 10, K.z - 6, 0.6);
  tent(K.x + 9, K.z - 9, -0.5);
  tent(K.x + 11, K.z + 6, 1.6);
  wagon(K.x - 9, K.z + 9);
  [[5, 3], [-6, 2], [3, -7], [-3, -11], [8, 11]].forEach(([x, z]) => crate(K.x + x, K.z + z, 1.1));
  const F = PLACES.fort;
  for (let a = 0; a < Math.PI * 2; a += 0.035) {
    if (a > 3.6 && a < 4.2) continue; // البوابة
    const x = F.x + Math.cos(a) * 36, z = F.z + Math.sin(a) * 36, y = heightAt(x, z), h = 3.6 + rnd() * 0.8;
    put(b, wood, cyl(0.55, 0.65, h, x, y + h / 2, z, 6));
    put(b, wood, new THREE.ConeGeometry(0.55, 0.8, 6).translate(x, y + h + 0.4, z));
    addCircle({ x, z, r: 0.7, h });
  }
  campfire(F.x - 8, F.z - 6);
  campfire(F.x + 10, F.z + 8);
  building(F.x + 4, F.z + 20, 14, 9, 5.5, -1, dark, "الوكر");
  [[-12, 4], [-10, 6], [6, -10], [14, -4], [-3, 9], [0, -16], [-18, -8]].forEach(([x, z]) => crate(F.x + x, F.z + z, 1.3));
  tent(F.x - 18, F.z + 10, 2.2);
  tent(F.x + 20, F.z - 10, 0.9);

  // ---------- سكة الحديد والقطار ----------
  for (let x = -384; x < 384; x += 1.3) put(b, dark, boxGeo(0.35, 0.12, 2.6, x, 0.07, TRACK_Z));
  for (const s of [-0.75, 0.75]) put(b, metal, boxGeo(770, 0.14, 0.1, 0, 0.19, TRACK_Z + s));
  flush(b, group);

  const train = new THREE.Group();
  const tb: Bucket = new Map();
  const black = std({ color: "#171412", metalness: 0.6, roughness: 0.45 });
  const brass = std({ color: "#b98a3a", metalness: 0.9, roughness: 0.3 });
  const carRed = std({ map: tex.planks, color: "#8f3b2c" });
  const wheel = (x: number, r = 0.6) => {
    for (const s of [-0.8, 0.8]) put(tb, black, new THREE.CylinderGeometry(r, r, 0.15, 16).rotateX(Math.PI / 2).translate(x, r + 0.2, s));
  };
  put(tb, black, new THREE.CylinderGeometry(1, 1, 4.6, 18).rotateZ(Math.PI / 2).translate(1, 2.2, 0));
  put(tb, black, boxGeo(2.4, 2.8, 2.4, -2.4, 2.6, 0));
  put(tb, carRed, boxGeo(2.8, 0.2, 2.7, -2.4, 4.1, 0));
  put(tb, glass, boxGeo(1.4, 0.9, 2.45, -2.4, 3.2, 0));
  put(tb, black, cyl(0.55, 0.3, 1.5, 2.6, 3.8, 0, 12));
  put(tb, brass, new THREE.SphereGeometry(0.5, 12, 8).translate(0.6, 3.1, 0));
  put(tb, carRed, new THREE.ConeGeometry(1.4, 1.6, 4).rotateZ(-Math.PI / 2).translate(4, 0.9, 0));
  for (const xx of [-0.6, 0.8, 2.2]) put(tb, brass, new THREE.TorusGeometry(1.02, 0.05, 6, 20).rotateY(Math.PI / 2).translate(xx, 2.2, 0));
  [-2.6, -0.8, 1.2, 2.7].forEach((x) => wheel(x));
  for (let i = 0; i < 4; i++) {
    const ox = -7.8 - i * 7.6;
    put(tb, i === 0 ? black : carRed, boxGeo(6.8, i === 0 ? 1.6 : 2.6, 2.5, ox, i === 0 ? 2 : 2.5, 0));
    if (i === 0) for (let k = 0; k < 14; k++) put(tb, stone, new THREE.DodecahedronGeometry(0.5).translate(ox - 2.6 + (k % 7) * 0.85, 2.9, k < 7 ? -0.5 : 0.5));
    else {
      put(tb, roof, boxGeo(7.1, 0.2, 2.8, ox, 3.9, 0));
      for (let k = -2; k <= 2; k++) put(tb, glass, boxGeo(0.8, 1, 2.55, ox + k * 1.25, 2.9, 0));
    }
    wheel(ox - 2.2, 0.45);
    wheel(ox + 2.2, 0.45);
  }
  flush(tb, train);
  train.position.set(-380, 0, TRACK_Z);
  group.add(train);
  const trainBox: Box = { x0: 0, x1: 0, z0: TRACK_Z - 1.4, z1: TRACK_Z + 1.4, y0: -1, y1: 4 };
  boxes.push(trainBox);

  // ---------- الطبيعة ----------
  const free = (x: number, z: number) =>
    Math.hypot(x, z * 1.4) > 75 && Math.abs(z - TRACK_Z) > 6 && heightAt(x, z) > -1 &&
    Math.hypot(x - K.x, z - K.z) > 26 && Math.hypot(x - F.x, z - F.z) > 46 && Math.hypot(x - R.x, z - R.z) > 42;
  const slope = (x: number, z: number) => Math.abs(heightAt(x + 2, z) - heightAt(x - 2, z)) + Math.abs(heightAt(x, z + 2) - heightAt(x, z - 2));
  const scatter = (
    geo: THREE.BufferGeometry, mat: THREE.Material, n: number,
    at: () => [number, number], scale: () => number, rad: number, shadows = true, sink = 0,
  ) => {
    // نقسّم النسخ إلى مربعات حتى لا يُرسم ما خلف الكاميرا
    const d = new THREE.Object3D();
    const cells = new Map<string, { m: THREE.Matrix4; c: number }[]>();
    let k = 0;
    for (let t = 0; t < n * 4 && k < n; t++) {
      const [x, z] = at();
      if (Math.abs(x) > 390 || Math.abs(z) > 390 || !free(x, z) || slope(x, z) > 2.5) continue;
      const s = scale();
      d.position.set(x, heightAt(x, z) - sink * s, z);
      d.rotation.set(0, rnd() * 6.28, 0);
      d.scale.setScalar(s);
      d.updateMatrix();
      const key = `${Math.floor(x / 130)},${Math.floor(z / 130)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push({ m: d.matrix.clone(), c: 0.8 + rnd() * 0.4 });
      if (rad) addCircle({ x, z, r: rad * s, h: 3 * s });
      k++;
    }
    const tint = new THREE.Color();
    cells.forEach((list) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((it, i) => {
        m.setMatrixAt(i, it.m);
        m.setColorAt(i, tint.setScalar(it.c));
      });
      m.computeBoundingSphere();
      m.castShadow = shadows;
      m.receiveShadow = true;
      group.add(m);
    });
  };
  const anywhere = (): [number, number] => [(rnd() - 0.5) * 760, (rnd() - 0.5) * 760];
  const near = (p: { x: number; z: number }, r: number) => (): [number, number] => {
    const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r;
    return [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d];
  };
  const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!;

  // صبّار
  const arm = (side: number, y: number) =>
    [cyl(0.2, 0.2, 0.9, 0, 0, 0).rotateZ(Math.PI / 2).translate(side * 0.6, y, 0), cyl(0.18, 0.2, 1.3, side * 1, y + 0.65, 0), new THREE.SphereGeometry(0.18, 8, 6).translate(side * 1, y + 1.3, 0), new THREE.SphereGeometry(0.2, 8, 6).translate(side * 1, y, 0)];
  const cactus = merge([cyl(0.33, 0.4, 3.6, 0, 1.8, 0, 10), new THREE.SphereGeometry(0.33, 10, 8).translate(0, 3.6, 0), ...arm(1, 1.7), ...arm(-1, 2.3)]);
  const cactusM = std({ color: "#5d7a45", flatShading: true });
  scatter(cactus, cactusM, 260, anywhere, () => 0.6 + rnd() * 0.8, 0.4);
  // صخور
  const rockG = new THREE.DodecahedronGeometry(1, 1);
  const rp = rockG.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(rp, i);
    v.multiplyScalar(0.7 + hash(Math.round(v.x * 9), Math.round(v.y * 9 + v.z * 31)) * 0.6);
    rp.setXYZ(i, v.x, v.y * 0.75, v.z);
  }
  rockG.computeVertexNormals();
  const rockM = std({ map: tex.rock, color: "#e0a884", flatShading: true });
  scatter(rockG, rockM, 500, anywhere, () => 0.2 + Math.pow(rnd(), 3) * 2.2, 0.85, true, 0.15);
  // صنوبر
  const trunk = cyl(0.18, 0.3, 2.4, 0, 1.2, 0, 7);
  const leaves = merge([0, 1, 2, 3].map((i) => new THREE.ConeGeometry(2 - i * 0.38, 2.3, 8, 1).translate(0, 2.4 + i * 1.15, 0)));
  const barkM = std({ map: tex.planks, color: "#7a5b45" });
  const leafM = std({ color: "#3f5732", flatShading: true });
  const forestSeed = seed;
  const pines = (mat: THREE.Material, geo: THREE.BufferGeometry, rad: number) => {
    seed = forestSeed;
    scatter(geo, mat, 420, near(PLACES.forest, 130), () => 0.8 + rnd() * 0.9, rad);
    scatter(geo, mat, 140, near(PLACES.lake, 110), () => 0.7 + rnd() * 0.7, rad);
    scatter(geo, mat, 90, anywhere, () => 0.6 + rnd() * 0.7, rad);
  };
  pines(barkM, trunk, 0.3);
  pines(leafM, leaves, 0);
  // أشجار ميتة
  const dead = merge([
    cyl(0.12, 0.28, 3, 0, 1.5, 0, 6),
    cyl(0.04, 0.1, 1.8, 0, 0.9, 0, 5).rotateZ(0.8).translate(0, 2, 0),
    cyl(0.03, 0.09, 1.5, 0, 0.75, 0, 5).rotateZ(-0.9).translate(0, 2.5, 0),
    cyl(0.03, 0.07, 1.2, 0, 0.6, 0, 5).rotateX(0.7).translate(0, 2.8, 0),
  ]);
  scatter(dead, barkM, 90, anywhere, () => 0.7 + rnd() * 0.7, 0.25);
  // شجيرات
  const bush = merge([0, 1, 2, 3, 4].map((i) => new THREE.IcosahedronGeometry(0.45, 0).translate(Math.cos(i * 1.9) * 0.4, 0.3 + (i % 2) * 0.2, Math.sin(i * 1.9) * 0.4)));
  scatter(bush, std({ color: "#7d7f4e", flatShading: true }), 900, anywhere, () => 0.4 + rnd() * 0.9, 0, false, 0.1);

  // عشب متمايل
  const blades: number[] = [], bcol: number[] = [];
  for (let i = 0; i < 14; i++) {
    const a = rnd() * 6.28, r = rnd() * 0.45, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.25 + rnd() * 0.4, lean = (rnd() - 0.5) * 0.3;
    blades.push(x - 0.025, 0, z, x + 0.025, 0, z, x + lean, h, z + lean * 0.5);
    bcol.push(0.16, 0.14, 0.05, 0.16, 0.14, 0.05, 0.62, 0.5, 0.2);
  }
  const grassG = new THREE.BufferGeometry();
  grassG.setAttribute("position", new THREE.Float32BufferAttribute(blades, 3));
  grassG.setAttribute("color", new THREE.Float32BufferAttribute(bcol, 3));
  grassG.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from({ length: blades.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const grassM = std({ vertexColors: true, side: THREE.DoubleSide });
  const windU = { value: 0 };
  grassM.onBeforeCompile = (s) => {
    s.uniforms.uT = windU;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uT;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat ph = instanceMatrix[3].x*.3 + instanceMatrix[3].z*.2; transformed.x += sin(uT*1.8+ph)*position.y*position.y*.5;");
  };
  scatter(grassG, grassM, 2600, near(PLACES.forest, 150), () => 0.8 + rnd(), 0, false);
  scatter(grassG, grassM, 1600, near(PLACES.lake, 120), () => 0.8 + rnd(), 0, false);
  scatter(grassG, grassM, 5200, anywhere, () => 0.6 + rnd() * 0.8, 0, false);
  scatter(grassG, grassM, 1200, near(PLACES.town, 170), () => 0.6 + rnd() * 0.8, 0, false);

  // ---------- السماء ----------
  const skyU = {
    uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3() }, uNight: { value: 0 }, uT: windU,
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        uniform vec3 uTop,uHor,uSunC,uSun; uniform float uNight,uT; varying vec3 vD;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
        float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.03; a*=.5;} return v; }
        void main(){
          vec3 d = normalize(vD);
          float y = max(d.y,0.);
          vec3 c = mix(uHor,uTop,pow(y,.55));
          float s = max(dot(d,uSun),0.);
          c += uSunC*(pow(s,900.)*14.*(1.-uNight*.7) + pow(s,40.)*.45 + pow(s,6.)*.18);
          vec2 uv = d.xz/(y+.12)*1.4 + vec2(uT*.006,0.);
          float cl = smoothstep(.48,.82,fbm(uv)) * smoothstep(0.,.12,d.y);
          vec3 cc = mix(uHor*1.15, uSunC*1.1, pow(s,3.)*.7 + .2) * (1.-uNight*.75);
          c = mix(c, cc*(1.1-fbm(uv*2.3)*.5), cl*.8);
          vec3 sc = floor(d*260.);
          float st = step(.9975, h(sc.xy+sc.z*17.));
          c += st*uNight*(1.-cl)*smoothstep(0.,.2,d.y)*(.6+.4*sin(uT*2.+h(sc.xz)*30.));
          gl_FragColor = vec4(c,1.);
        }`,
    }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  group.add(sky);

  const sun = new THREE.DirectionalLight("#fff", 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -55;
  sc.right = sc.top = 55;
  sc.far = 260;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  group.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight("#bcd", "#964", 1);
  group.add(hemi);
  scene.fog = new THREE.FogExp2("#caa", 0.0019);

  // أضواء ثابتة العدد
  const lamps = [[-22, -8.5], [6, -8], [22, 8]].map(([x, z]) => {
    const l = new THREE.PointLight("#ffa24a", 0, 22, 1.6);
    l.position.set(x, 3.5, z);
    group.add(l);
    return l;
  });
  const fireLight = new THREE.PointLight("#ff7a28", 30, 40, 1.5);
  group.add(fireLight);

  // [ساعة, أعلى السماء, الأفق, لون الشمس, شدة الشمس, شدة المحيط]
  const KEYS: [number, string, string, string, number, number][] = [
    [0, "#0a1230", "#243152", "#9fb6f0", 1.15, 0.8],
    [4.8, "#0b1230", "#2b2742", "#8894c8", 0.45, 0.55],
    [6.3, "#4a6a9c", "#f0a374", "#ffb36b", 2.2, 0.8],
    [9, "#4a86c5", "#cfd8d6", "#fff0d8", 3.2, 1.15],
    [13, "#3c7cc4", "#c8d6dc", "#fff6e8", 3.4, 1.2],
    [16.5, "#4f82bc", "#e0cdb0", "#ffe4bc", 3.3, 1.15],
    [18.2, "#3f4579", "#ee8a4c", "#ff8f3c", 2.6, 0.85],
    [19.6, "#1b1d44", "#8a4456", "#c56a70", 0.9, 0.65],
    [21, "#0a1230", "#243152", "#9fb6f0", 1.15, 0.8],
    [24, "#0a1230", "#243152", "#9fb6f0", 1.15, 0.8],
  ];
  const ca = new THREE.Color();
  let trainX = -380;

  return {
    group,
    sun,
    fires,
    trainX: () => trainX,
    update(dt, time, hour, focus) {
      windU.value = time;
      let i = 0;
      while (KEYS[i + 1][0] < hour) i++;
      const A = KEYS[i], B = KEYS[i + 1], t = (hour - A[0]) / (B[0] - A[0]);
      const lerpC = (target: THREE.Color, idx: 1 | 2 | 3) => target.set(A[idx]).lerp(ca.set(B[idx]), t);
      lerpC(skyU.uTop.value, 1);
      lerpC(skyU.uHor.value, 2);
      lerpC(skyU.uSunC.value, 3);
      const night = hour < 12 ? 1 - smooth(4.8, 6.6, hour) : smooth(18.8, 20.6, hour);
      skyU.uNight.value = night;
      const day = ((hour - 6) / 13.6) * Math.PI;
      const isDay = hour > 5.6 && hour < 19.8;
      const dir = skyU.uSun.value;
      if (isDay) dir.set(Math.cos(day), Math.max(0.09, Math.sin(day) * 0.85), -0.45).normalize();
      else dir.set(-0.3, 0.7, 0.5).normalize();
      sun.color.copy(skyU.uSunC.value);
      sun.intensity = A[4] + (B[4] - A[4]) * t;
      sun.position.copy(focus).addScaledVector(dir, 120);
      sun.target.position.copy(focus);
      hemi.color.copy(skyU.uTop.value).lerp(ca.set("#ffffff"), 0.45);
      hemi.groundColor.set("#a88468").multiplyScalar(1 - night * 0.7);
      hemi.intensity = (A[5] + (B[5] - A[5]) * t) * (1.45 + night * 0.9);
      (scene.fog as THREE.FogExp2).color.copy(skyU.uHor.value);
      sky.position.copy(focus);
      glass.emissiveIntensity = night * 2.6;
      lamps.forEach((l) => (l.intensity = night * 28));
      let fb = fires[0], bd = 1e9;
      for (const f of fires) {
        const d = f.distanceToSquared(focus);
        if (d < bd) { bd = d; fb = f; }
      }
      fireLight.position.copy(fb).y += 0.8;
      fireLight.intensity = 22 + Math.sin(time * 13) * 4 + Math.sin(time * 31) * 3;
      mill.rotation.z += dt * 1.3;
      ripple.offset.set(time * 0.006, time * 0.004);
      trainX += dt * 17;
      if (trainX > 620) trainX = -520;
      train.position.x = trainX;
      train.visible = trainX > -384 && trainX < 415;
      trainBox.x0 = train.visible ? trainX - 34 : 9999;
      trainBox.x1 = train.visible ? trainX + 4.5 : 9999;
      return { night };
    },
  };
}
