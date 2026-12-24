import { img } from "./assets";
import { BOTTOM, BUILDINGS, H, REGIONS, W, WORLD, regionAt } from "./data";
import type { Game } from "./engine";

type C = CanvasRenderingContext2D;
const GROUND = 384;
const RAIL = 386;

const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

export const darkness = (hour: number) => {
  if (hour >= 20 || hour < 5) return 1;
  if (hour < 7) return 1 - (hour - 5) / 2;
  if (hour > 18) return (hour - 18) / 2;
  return 0;
};

function sprite(c: C, name: string, x: number, y: number, face = 1, scale = 1, rot = 0, alpha = 1) {
  const im = img[name];
  if (!im?.width) return;
  const w = im.width * scale;
  const h = im.height * scale;
  c.save();
  c.globalAlpha = alpha;
  c.translate(Math.round(x), Math.round(y));
  if (rot) {
    c.translate(0, -w * 0.3);
    c.rotate(rot);
    c.translate(0, h / 2);
  }
  c.scale(face, 1);
  c.drawImage(im, -w / 2, -h, w, h);
  c.restore();
}

function shadow(c: C, x: number, y: number, r: number) {
  c.fillStyle = "rgba(20,8,10,.32)";
  c.beginPath();
  c.ellipse(x, y - 2, r, r * 0.17, 0, 0, Math.PI * 2);
  c.fill();
}

const BG: Record<string, { h: number; y: number }> = {
  night: { h: 500, y: 0 },
  mountain: { h: 540, y: -6 },
  town: { h: 610, y: 0 },
  sunset: { h: 478, y: 0 },
  canyon: { h: 480, y: 0 },
};

function drawBg(c: C, key: string, cam: number, alpha: number) {
  const im = img["bg_" + key];
  if (!im?.width) return;
  const { h, y } = BG[key];
  const w = Math.round((im.width * h) / im.height);
  const off = cam * 0.25;
  const first = Math.floor(off / w);
  c.globalAlpha = alpha;
  for (let i = first; i * w - off < W; i++) {
    const x = Math.round(i * w - off);
    if (i % 2) {
      // تبديل معكوس لإخفاء حدود التكرار
      c.save();
      c.translate(x + w, 0);
      c.scale(-1, 1);
      c.drawImage(im, 0, y, w + 1, h);
      c.restore();
    } else c.drawImage(im, x, y, w + 1, h);
  }
  c.globalAlpha = 1;
}

const bgKey = (bg: string, hour: number) => (bg === "night" && darkness(hour) < 0.5 ? "mountain" : bg);

export function drawBackground(c: C, cam: number, hour: number) {
  const mid = cam + W / 2;
  let i = REGIONS.findIndex((r) => mid < r.to);
  if (i < 0) i = REGIONS.length - 1;
  const r = REGIONS[i];
  const F = 350;
  drawBg(c, bgKey(r.bg, hour), cam, 1);
  if (i > 0 && mid - r.from < F) drawBg(c, bgKey(REGIONS[i - 1].bg, hour), cam, 0.5 - (mid - r.from) / F / 2);
  if (i < REGIONS.length - 1 && r.to - mid < F) drawBg(c, bgKey(REGIONS[i + 1].bg, hour), cam, 0.5 - (r.to - mid) / F / 2);
}

function drawGround(c: C, cam: number) {
  const size = 24;
  const start = Math.floor(cam / size) - 1;
  for (let i = start; i < start + W / size + 3; i++) {
    const wx = i * size;
    const x = Math.round(wx - cam);
    // مزج تدريجي بين المناطق
    const reg = regionAt(wx + (hash(i) - 0.5) * 240);
    const g = c.createLinearGradient(0, GROUND, 0, H);
    g.addColorStop(0, reg.ground[0]);
    g.addColorStop(1, reg.ground[1]);
    c.fillStyle = g;
    const top = GROUND + Math.floor(hash(i * 3.3) * 3) * 3;
    c.fillRect(x, top, size + 1, H - top);
    for (let k = 0; k < 12; k++) {
      const px = x + Math.floor(hash(i * 13 + k) * 8) * 3;
      const py = GROUND + 6 + Math.floor(hash(i * 31 + k * 7) * 50) * 3;
      c.fillStyle = k % 3 ? reg.ground[2] : "rgba(0,0,0,.22)";
      c.globalAlpha = 0.55;
      c.fillRect(px, py, k % 4 ? 3 : 6, 3);
      c.globalAlpha = 1;
    }
    if (hash(i * 5.7) > (reg.bg === "town" ? 0.93 : 0.6)) {
      c.fillStyle = reg.ground[2];
      const ty = hash(i) > 0.5 ? GROUND + 4 : BOTTOM + 8;
      [0, 4, 8, 12].forEach((o, j) => c.fillRect(x + o, ty - (j % 2 ? 10 : 6), 3, j % 2 ? 10 : 6));
    }
  }
}

function drawRails(c: C, cam: number) {
  const a = Math.max(7400 - cam, 0);
  if (a >= W) return;
  c.fillStyle = "#3b2620";
  for (let x = Math.floor((cam + a) / 22) * 22 - cam; x < W; x += 22) c.fillRect(x, RAIL - 4, 10, 10);
  c.fillStyle = "#8d8690";
  c.fillRect(a, RAIL - 5, W - a, 3);
}

function drawBridge(c: C, cam: number) {
  const x0 = 10100 - cam;
  const x1 = 12400 - cam;
  if (x1 < 0 || x0 > W) return;
  c.strokeStyle = "#3a1f1c";
  c.lineWidth = 7;
  c.fillStyle = "#3a1f1c";
  c.fillRect(x0, RAIL - 2, x1 - x0, 12);
  for (let x = x0; x < x1; x += 460) {
    c.beginPath();
    c.moveTo(x, GROUND + 4);
    c.quadraticCurveTo(x + 230, 250, x + 460, GROUND + 4);
    c.stroke();
    for (let k = 1; k < 8; k++) {
      const t = k / 8;
      const y = (1 - t) * (1 - t) * (GROUND + 4) + 2 * (1 - t) * t * 250 + t * t * (GROUND + 4);
      c.fillRect(x + t * 460 - 2, y, 4, GROUND - y);
    }
  }
}

function drawTrain(c: C, g: Game) {
  const t = g.train;
  if (t.state === "away") return;
  const x = t.x - g.cam;
  const loco = img.loco;
  const wagon = img.wagon;
  if (!loco?.width || x < -500 || x - 2400 > W) return;
  sprite(c, "loco", x, RAIL + 2);
  let wx = x - loco.width / 2 - wagon.width / 2 + 12;
  for (let i = 0; i < 2; i++) {
    sprite(c, "wagon", wx, RAIL + 4);
    wx -= wagon.width - 16;
  }
  // الدخان
  for (let i = 0; i < 12; i++) {
    const life = (g.time * 0.7 + i / 12) % 1;
    const moving = t.state !== "stopped";
    c.fillStyle = `rgba(110,85,95,${0.55 * (1 - life)})`;
    c.beginPath();
    c.arc(x + loco.width * 0.37 - life * (moving ? 300 : 60), RAIL - loco.height - life * 90, 10 + life * 34, 0, Math.PI * 2);
    c.fill();
  }
}

const PROPS: [string, number, number][] = [];
for (let x = 100, i = 0; x < WORLD; x += 190, i++) {
  const bg = regionAt(x).bg;
  const h = hash(i + 7);
  if (bg === "town") continue;
  if (bg === "night" || bg === "mountain") {
    if (x > 350 && x < 1500) continue;
    if (h > 0.45) PROPS.push([h > 0.75 ? "pine" : "pine2", x + hash(i) * 80, GROUND + 10]);
    else if (h > 0.25) PROPS.push([h > 0.35 ? "bush" : "rocks", x, GROUND + 14]);
  } else if (x > 9900) {
    if (h > 0.6) PROPS.push(["bush", x, GROUND + 14]);
  } else if (h > 0.55) PROPS.push(["cactus", x + hash(i) * 80, GROUND + 10]);
  else if (h > 0.3) PROPS.push([h > 0.42 ? "rocks" : "bush", x, GROUND + 14]);
}

function label(c: C, text: string, x: number, y: number) {
  c.font = "700 14px Cairo, sans-serif";
  c.textAlign = "center";
  c.direction = "rtl";
  const w = c.measureText(text).width + 16;
  c.fillStyle = "rgba(30,14,12,.75)";
  c.fillRect(x - w / 2, y - 16, w, 22);
  c.fillStyle = "#f6dfb0";
  c.fillText(text, x, y);
}

export function render(c: C, g: Game) {
  const cam = Math.round(g.cam);
  const p = g.p;
  c.imageSmoothingEnabled = false;
  c.save();
  if (g.shake > 0) c.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
  drawBackground(c, cam, g.s.hour);
  drawGround(c, cam);
  drawBridge(c, cam);
  drawRails(c, cam);
  drawTrain(c, g);

  const vis = (x: number, m = 320) => x - cam > -m && x - cam < W + m;
  for (const b of BUILDINGS) if (vis(b.x)) sprite(c, b.sprite, b.x - cam, b.id === "stable" ? 402 : 400);
  if (vis(4860)) sprite(c, "tower", 4880 - cam, 398);
  for (const [n, x, y] of PROPS) if (vis(x)) sprite(c, n, x - cam, y);

  // المخيم
  if (vis(900, 800)) {
    sprite(c, "tent", 1130 - cam, 408);
    sprite(c, "tent", 330 - cam, 404, -1);
    sprite(c, "barrel", 1240 - cam, 420);
    sprite(c, "sitter", 830 - cam, 462);
    sprite(c, "sitter", 975 - cam, 462, -1);
  }
  // رصيف الصيد وإشارة القطار
  if (vis(3300)) {
    const x = 3300 - cam;
    c.fillStyle = "#4d86a8";
    c.beginPath();
    c.ellipse(x, 395, 140, 13, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#b9d7e6";
    for (let i = 0; i < 8; i++) c.fillRect(x - 100 + ((i * 47 + g.time * 14) % 200), 390 + (i % 3) * 4, 10, 2);
    c.fillStyle = "#6b4428";
    c.fillRect(x - 20, 392, 40, 20);
    label(c, "🎣 مكان الصيد", x, 350);
  }
  if (vis(10700)) {
    const x = 10700 - cam;
    c.fillStyle = "#2b1a18";
    c.fillRect(x - 4, 330, 8, 80);
    c.fillStyle = g.train.state === "away" ? "#5fbf6a" : "#e23b2e";
    c.fillRect(x - 10, 318, 20, 20);
    label(c, "إشارة القطار", x, 308);
  }
  for (const b of BUILDINGS) if (Math.abs(b.x - p.x) < 140) label(c, b.label, b.x - cam, 108 + (b.id === "stable" ? 0 : 0));
  if (g.delivery !== null) label(c, "📦 التسليم هنا", g.delivery - cam, 320);

  // الكيانات مرتبة حسب العمق
  const draws: [number, () => void][] = [];
  const depth = (y: number) => 0.92 + ((y - 396) / 130) * 0.14;
  if (vis(900)) draws.push([466, () => sprite(c, "fire", 900 - cam, 468, Math.floor(g.time * 7) % 2 ? 1 : -1, 1 + Math.sin(g.time * 13) * 0.04)]);
  for (const k of g.pickups)
    if (!k.taken && vis(k.x))
      draws.push([
        k.y,
        () => {
          if (k.kind === "chest") sprite(c, "chest", k.x - cam, k.y);
          else {
            sprite(c, "bush", k.x - cam, k.y, 1, 0.55);
            c.fillStyle = "#ffe36e";
            const t = Math.sin(g.time * 4 + k.x) * 3;
            c.fillRect(k.x - cam - 8, k.y - 30 + t, 5, 5);
            c.fillRect(k.x - cam + 6, k.y - 24 - t, 5, 5);
          }
        },
      ]);

  for (const n of g.npcs) {
    if (!vis(n.x)) continue;
    draws.push([
      n.y,
      () => {
        const x = n.x - cam;
        const s = depth(n.y);
        if (n.dead) {
          sprite(c, n.sprite, x, n.y, n.face, s, -n.face * Math.min(1, n.dead * 4) * (Math.PI / 2), n.dead > 25 ? 0.4 : 1);
          return;
        }
        shadow(c, x, n.y, 28);
        const bob = n.walk ? Math.abs(Math.sin(n.walk)) * 4 : Math.sin(g.time * 2 + n.home) * 0.8;
        if (n.flash > 0) c.filter = "brightness(2.5)";
        sprite(c, n.sprite, x, n.y - bob, n.face, s);
        c.filter = "none";
        if ((n.kind === "enemy" || n.kind === "law") && Math.abs(n.x - p.x) < 600) {
          c.fillStyle = "#2a0d0d";
          c.fillRect(x - 22, n.y - 145 * s, 44, 6);
          c.fillStyle = "#e0342c";
          c.fillRect(x - 21, n.y - 145 * s + 1, (42 * Math.max(0, n.hp)) / (n.tag === "bounty" ? 140 : 60), 4);
          if (n.tag === "bounty") label(c, n.name, x, n.y - 155 * s);
          if (n.cd < 0.45) {
            c.fillStyle = "#ffd34d";
            c.font = "700 22px Cairo";
            c.textAlign = "center";
            c.fillText("!", x, n.y - 155 * s);
          }
        } else if (n.kind === "story" || n.id === "duelist") {
          if (Math.abs(n.x - p.x) < 260) label(c, n.name, x, n.y - 140 * s);
          const st = g.step;
          if (st?.cond.type === "talk" && st.cond.id === n.id) {
            c.fillStyle = "#ffd34d";
            const y = n.y - 165 - Math.abs(Math.sin(g.time * 4)) * 8;
            c.beginPath();
            c.moveTo(x - 9, y);
            c.lineTo(x + 9, y);
            c.lineTo(x, y + 13);
            c.fill();
          }
        }
      },
    ]);
  }

  for (const a of g.animals) {
    if (!vis(a.x)) continue;
    draws.push([
      a.y,
      () => {
        const x = a.x - cam;
        const s = depth(a.y);
        if (a.dead) {
          sprite(c, a.sp, x, a.y + 4, a.face, s, a.face * Math.min(1, a.dead * 4) * (Math.PI / 2), a.looted ? 0.35 : 1);
          if (!a.looted) label(c, "✦", x, a.y - 60);
          return;
        }
        shadow(c, x, a.y, a.sp === "rabbit" ? 16 : 45);
        const run = Math.abs(a.vx) > 0 ? Math.abs(Math.sin(g.time * Math.abs(a.vx) * 0.08 + a.y)) * (a.sp === "rabbit" ? 14 : 6) : 0;
        sprite(c, a.sp, x, a.y - run, a.face, s);
      },
    ]);
  }

  if (!g.mounted) {
    const h = g.horse;
    if (vis(h.x))
      draws.push([
        h.y,
        () => {
          shadow(c, h.x - cam, h.y, 60);
          sprite(c, "horse", h.x - cam, h.y - (h.coming ? Math.abs(Math.sin(g.time * 14)) * 10 : 0), h.face, depth(h.y));
        },
      ]);
  }

  draws.push([
    p.y + 0.5,
    () => {
      const x = p.x - cam;
      const s = depth(p.y);
      shadow(c, x, p.y, g.mounted ? 70 : 30);
      if (p.hurt > 0) c.filter = "brightness(1.8) saturate(2)";
      if (g.mounted) {
        const f = p.moving ? ["gallop1", "gallop2", "gallop3", "gallop2"][Math.floor(p.walk) % 4] : "ride";
        sprite(c, f, x, p.y - (p.moving ? Math.abs(Math.sin(p.walk * 1.57)) * 7 : 0), p.face, s);
      } else {
        const aiming = p.aim > 0;
        const f = aiming ? "hero_aim" : p.moving ? ["hero_w1", "hero_w2", "hero_idle", "hero_w3", "hero_idle"][Math.floor(p.walk) % 5] : "hero_idle";
        // إزاحة صورة التصويب لإبقاء الجسم في مكانه
        sprite(c, f, x + (aiming ? p.face * 20 * s : 0), p.y - (p.moving && !aiming ? Math.abs(Math.sin(p.walk * 1.6)) * 3 : Math.sin(g.time * 2) * 0.6), p.face, s);
      }
      c.filter = "none";
      if (p.reload > 0) label(c, "تلقيم...", x, p.y - 170);
    },
  ]);
  draws.sort((a, b) => a[0] - b[0]).forEach((d) => d[1]());

  // الرصاص
  for (const f of g.fx) {
    c.strokeStyle = "rgba(255,214,120,.85)";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(f.x1 - cam, f.y1);
    c.lineTo(f.x2 - cam, f.y2);
    c.stroke();
    const x = f.x1 - cam;
    c.fillStyle = "#fff3b0";
    c.beginPath();
    for (let i = 0; i < 14; i++) {
      const r = i % 2 ? 7 : 22;
      const a = (i / 14) * Math.PI * 2;
      c.lineTo(x + Math.cos(a) * r, f.y1 + Math.sin(a) * r * 0.7);
    }
    c.fill();
  }

  // الليل والإضاءة
  const d = darkness(g.s.hour);
  if (d > 0) {
    const nightArt = regionAt(p.x).bg === "night" && d >= 0.5;
    c.fillStyle = `rgba(14,18,62,${d * (nightArt ? 0.18 : 0.52)})`;
    c.fillRect(0, 0, W, H);
  }
  if (g.s.hour > 16.5 && g.s.hour < 19.5) {
    c.fillStyle = "rgba(255,110,40,.12)";
    c.fillRect(0, 0, W, H);
  }
  c.globalCompositeOperation = "lighter";
  const glow = (x: number, y: number, r: number, a: number) => {
    const gr = c.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,140,50,${a})`);
    gr.addColorStop(1, "rgba(255,100,20,0)");
    c.fillStyle = gr;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  if (vis(900)) {
    glow(900 - cam, 440, 210 + Math.sin(g.time * 9) * 8, 0.18 + d * 0.22);
    c.fillStyle = "#ffb347";
    for (let i = 0; i < 14; i++) {
      const l = (g.time * 0.5 + i / 14) % 1;
      c.globalAlpha = 1 - l;
      c.fillRect(900 - cam + Math.sin(i * 9 + l * 6) * 20, 440 - l * 120, 3, 3);
    }
    c.globalAlpha = 1;
  }
  if (d > 0.3) for (const b of BUILDINGS) if (vis(b.x)) glow(b.x - cam, 345, 110, 0.14 * d);
  c.globalCompositeOperation = "source-over";

  if (g.rain) {
    c.strokeStyle = "rgba(190,200,240,.4)";
    c.lineWidth = 1.5;
    c.beginPath();
    for (let i = 0; i < 160; i++) {
      const x = (hash(i) * W * 1.3 - g.time * 180) % (W * 1.3);
      const y = (hash(i + 99) * H + g.time * 700) % H;
      c.moveTo((x + W * 1.3) % (W * 1.3), y);
      c.lineTo(((x + W * 1.3) % (W * 1.3)) - 5, y + 16);
    }
    c.stroke();
  }
  // طيور
  c.fillStyle = "rgba(40,20,30,.8)";
  if (d < 0.5)
    for (let i = 0; i < 3; i++) {
      const x = ((g.time * 30 + i * 60) % (W + 400)) - 200;
      const y = 120 + i * 17 + Math.sin(g.time + i) * 12;
      const w = Math.sin(g.time * 7 + i) * 5;
      c.fillRect(x - 8, y - w, 7, 3);
      c.fillRect(x - 1, y, 4, 3);
      c.fillRect(x + 3, y - w, 7, 3);
    }
  if (g.deadEye) {
    c.fillStyle = "rgba(160,80,20,.28)";
    c.fillRect(0, 0, W, H);
  }
  if (p.hurt > 0 || p.hp < 25) {
    const v = c.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 560);
    v.addColorStop(0, "rgba(150,0,0,0)");
    v.addColorStop(1, "rgba(150,0,0,.55)");
    c.fillStyle = v;
    c.fillRect(0, 0, W, H);
  }
  c.restore();
  hud(c, g);
}

function bar(c: C, y: number, v: number, color: string, back: string) {
  c.fillStyle = "#1d1012";
  c.beginPath();
  c.roundRect(104, y, 122, 17, 8);
  c.fill();
  c.fillStyle = back;
  c.fillRect(108, y + 3, 114, 11);
  c.fillStyle = color;
  c.fillRect(108, y + 3, (114 * Math.max(0, v)) / 100, 11);
  c.fillStyle = "rgba(255,255,255,.25)";
  c.fillRect(108, y + 3, (114 * Math.max(0, v)) / 100, 3);
}

function badge(c: C, x: number, y: number, icon: string) {
  c.fillStyle = "#1d1012";
  c.beginPath();
  c.arc(x, y, 12, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#d9c6a0";
  c.font = "13px sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(icon, x, y + 1);
  c.textBaseline = "alphabetic";
}

function hud(c: C, g: Game) {
  const p = g.p;
  bar(c, 14, p.hp, "#c62a2a", "#4a1c1e");
  bar(c, 40, g.deadEye ? p.eye : p.stamina, g.deadEye ? "#ffb03a" : "#f1ece6", "#5a4648");
  // مقياس عين الموت
  c.fillStyle = "#ffb03a";
  c.fillRect(108, 59, (114 * p.eye) / 100, 3);

  const cx = 66;
  const cy = 68;
  const R = 52;
  c.save();
  c.beginPath();
  c.arc(cx, cy, R, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = "#cbb894";
  c.fillRect(cx - R, cy - R, R * 2, R * 2);
  const off = p.x / 14;
  for (let i = -3; i < 30; i++) {
    const k = Math.floor(off / 12) + i - 6;
    const x = cx - off + k * 12;
    for (let j = 0; j < 4; j++) {
      c.fillStyle = hash(k * 7 + j) > 0.5 ? "rgba(110,125,85,.45)" : "rgba(150,110,80,.35)";
      c.fillRect(x + hash(k + j * 9) * 14, cy - R + hash(k * 3 + j) * R * 2, 8 + hash(j + k) * 10, 6 + hash(k) * 8);
    }
  }
  c.fillStyle = "rgba(250,240,215,.8)";
  c.fillRect(cx - R, cy - 2, R * 2, 4);
  const dot = (wx: number, wy: number, color: string, s = 4, edge = false) => {
    let dx = (wx - p.x) / 14;
    if (edge) dx = Math.max(-R + 8, Math.min(R - 8, dx));
    const dy = (wy - p.y) / 4;
    c.fillStyle = "#24120f";
    c.fillRect(cx + dx - s / 2 - 1, cy + dy - s / 2 - 1, s + 2, s + 2);
    c.fillStyle = color;
    c.fillRect(cx + dx - s / 2, cy + dy - s / 2, s, s);
  };
  for (const b of BUILDINGS) dot(b.x, p.y - 50, "#7a4a2e", 7);
  for (const n of g.npcs) if (!n.dead) dot(n.x, n.y, n.kind === "enemy" || n.kind === "law" ? "#e2231a" : n.kind === "story" ? "#3f74c9" : "#eee");
  for (const a of g.animals) if (!a.dead) dot(a.x, a.y, "#8a5a32", 3);
  for (const k of g.pickups) if (!k.taken && k.kind === "chest") dot(k.x, k.y, "#e8a91c", 4);
  if (!g.mounted) dot(g.horse.x, g.horse.y, "#5a2f14", 6, true);
  const o = g.objective;
  if (o) dot(o.x, p.y, "#ffd21f", 7, true);
  c.fillStyle = "#c92c20";
  c.strokeStyle = "#fff";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(cx + p.face * 8, cy);
  c.lineTo(cx - p.face * 5, cy - 6);
  c.lineTo(cx - p.face * 5, cy + 6);
  c.closePath();
  c.stroke();
  c.fill();
  c.restore();
  c.strokeStyle = "#2a1a18";
  c.lineWidth = 6;
  c.beginPath();
  c.arc(cx, cy, R, 0, Math.PI * 2);
  c.stroke();
  c.strokeStyle = "#a89478";
  c.lineWidth = 2;
  c.stroke();
  badge(c, 22, 22, "★");
  badge(c, 108, 48, "◎");

  c.direction = "ltr";
  c.textAlign = "right";
  c.font = "38px VT323, monospace";
  const money = `$${g.s.money.toFixed(2)}`;
  c.lineWidth = 6;
  c.lineJoin = "round";
  c.strokeStyle = "#1d1012";
  c.strokeText(money, W - 18, 40);
  c.fillStyle = "#fff";
  c.fillText(money, W - 18, 40);
  // الذخيرة
  for (let i = 0; i < 6; i++) {
    c.fillStyle = "#1d1012";
    c.fillRect(W - 28 - i * 12, 50, 10, 20);
    c.fillStyle = i < g.s.clip ? "#e9b54a" : "#55403c";
    c.fillRect(W - 26 - i * 12, 52, 6, 16);
  }
  c.font = "22px VT323, monospace";
  c.lineWidth = 4;
  c.strokeText(`${g.s.ammo}`, W - 96, 68);
  c.fillStyle = "#fff";
  c.fillText(`${g.s.ammo}`, W - 96, 68);

  // سهم الهدف على حافة الشاشة
  if (o && Math.abs(o.x - p.x) > 500) {
    const dir = o.x > p.x ? 1 : -1;
    const x = dir > 0 ? W - 34 : 34;
    const y = 250;
    c.fillStyle = "#ffd21f";
    c.strokeStyle = "#1d1012";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(x + dir * 16, y);
    c.lineTo(x - dir * 8, y - 15);
    c.lineTo(x - dir * 8, y + 15);
    c.closePath();
    c.stroke();
    c.fill();
    c.font = "22px VT323, monospace";
    c.textAlign = "center";
    c.fillStyle = "#fff";
    const t = `${Math.round(Math.abs(o.x - p.x) / 8)}m`;
    c.strokeText(t, x, y + 36);
    c.fillText(t, x, y + 36);
  }
}

export function renderTitle(c: C, t: number) {
  c.imageSmoothingEnabled = false;
  const bg = img.bg_sunset;
  if (bg?.width) {
    const h = H + 30;
    const w = (bg.width * h) / bg.height;
    c.drawImage(bg, (W - w) / 2 + Math.sin(t * 0.1) * 40, -10, w, h);
  }
  c.filter = "brightness(0.22) saturate(1.4)";
  sprite(c, "ride", 250, 505 + Math.sin(t * 1.5), 1, 1.45);
  c.filter = "none";
}
