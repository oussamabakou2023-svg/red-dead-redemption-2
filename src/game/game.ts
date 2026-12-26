import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { Actor, Human, addHat, addPoncho, makeGun } from "./actors";
import { audio } from "./audio";
import { GradeShader, Particles } from "./fx";
import { Weather } from "./weather";
import { PLACES, TRACK_Z, buildWorld, circles, collide, heightAt, rayWorld, type World } from "./world";

export type Mode = "idle" | "cinematic" | "menu" | "play" | "paused" | "dead" | "shop";

export interface Settings { quality: "high" | "medium" | "low"; sens: number; master: number; music: number }

export interface Hud {
  health: number; stamina: number; focus: number; horse: number;
  weapon: string; ammo: number; reserve: number; reloading: boolean;
  money: number; honor: number; tonics: number; wanted: boolean;
  objective: string; title: string; prompt: string; distance: number;
  message: { id: number; big: string; small: string } | null;
  toast: string; subtitle: string;
  clock: string; place: string; aiming: boolean; hit: number; kill: boolean;
  mounted: boolean; locked: boolean; focusOn: boolean;
}

type Kind = "bandit" | "townsfolk" | "law" | "deer" | "cow" | "wolf" | "horse" | "sheriff" | "keeper";
interface Npc {
  kind: Kind; actor: Actor; human?: Human; gun?: THREE.Group;
  hp: number; maxHp: number; home: THREE.Vector3; goal: THREE.Vector3; yaw: number;
  state: "idle" | "move" | "alert" | "flee" | "dead"; t: number; shoot: number; aimT: number;
  group?: string; boss?: boolean; marked?: boolean; skinned?: boolean; dieT: number; name?: string;
}

const V = () => new THREE.Vector3();
const angLerp = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, t);
const SAVE = "sundown-oath-save";

const BANDIT_TINT = { Green: "#2b2320", LightGreen: "#7a1c14", Grey: "#3a332d", Brown: "#1c1512", Brown2: "#2a1e18", Red: "#8e1b14", Beige: "#4a4038", LightBlue: "#3d3530" };
const HERO_TINT = { Green: "#6b4a30", LightGreen: "#c9b48a", Grey: "#3b342e", Brown: "#3a2417", Brown2: "#4f321f" };

const MISSIONS = [
  { title: "الفصل الأول: غريب في البلدة", obj: "تحدّث مع الشريف هاريس أمام مكتبه", reward: 0 },
  { title: "الفصل الثاني: الذئاب الحمر", obj: "اقضِ على عصابة المخيم شمال شرق البلدة", reward: 60 },
  { title: "الفصل الثالث: لحم الشتاء", obj: "اصطد غزالين في غابة الصنوبر واسلخهما (E)", reward: 35 },
  { title: "الفصل الرابع: ليلة النار", obj: "دافع عن وادي النحاس من هجوم العصابة", reward: 120 },
  { title: "الفصل الأخير: الحساب", obj: "اقتحم الحصن واقضِ على ماكس القرمزي", reward: 400 },
  { title: "عالم مفتوح", obj: "تجوّل بحرية — خذ مكافآت المطلوبين من الشريف", reward: 0 },
];

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.15, 1600);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private world!: World;
  private weather!: Weather;
  private duel: { t: number; drawAt: number; opp: number; npc: Npc; drawn: boolean } | null = null;
  private fishing: { t: number; bite: number } | null = null;
  private bobber!: THREE.Mesh;
  private fps = { t: 0, n: 0, bad: 0 };
  private wheelAt = 0;
  private smoke = new Particles(700, false);
  private glow = new Particles(600, true);
  private tracers: { line: THREE.Line; t: number }[] = [];
  private flash = new THREE.PointLight("#ffc066", 0, 14, 1.8);
  private clock = new THREE.Timer();
  private raf = 0;
  private time = 0;
  hour = 16.4;
  mode: Mode = "idle";
  private cineT = 0;

  private keys = new Set<string>();
  private mouse = { left: false, right: false, moved: 0 };
  private camYaw = 1.57;
  private camPitch = -0.05;
  private camDist = 4.6;
  private zoomLevel = 0;
  private cinematicCam = false;
  private shake = 0;
  touch = { x: 0, y: 0, active: false };

  private player!: Human;
  private horse!: Actor;
  private guns!: THREE.Group[];
  private pos = V();
  private horsePos = V();
  private yaw = 1.57;
  private horseYaw = 0;
  private horseSpeed = 0;
  private vy = 0;
  private mounted = false;
  private horseCalled = false;
  private hp = 100;
  private stamina = 100;
  private horseStam = 100;
  private focus = 100;
  private focusOn = false;
  private weapon = 0;
  private clip = [6, 8];
  private reserve = [48, 24];
  private cooldown = 0;
  private reload = 0;
  private shootPose = 0;
  private hurt = 0;
  private lastHit = 99;
  private hitMark = 0;
  private killMark = false;
  private stepT = 0;
  private money = 25;
  private honor = 50;
  private tonics = 2;
  private wanted = 0;
  private npcs: Npc[] = [];
  private mission = 0;
  private hunted = 0;
  private wave = 0;
  private bounty = false;
  private nearInteract: { label: string; run: () => void } | null = null;
  private msg: Hud["message"] = null;
  private msgT = 0;
  private toastS = "";
  private toastT = 0;
  private sub = "";
  private subT = 0;
  private subQueue: string[] = [];
  private hudT = 0;
  private hbT = 0;
  private trainSnd = 0;
  settings: Settings = { quality: "high", sens: 1, master: 0.8, music: 0.6 };
  minimap: HTMLCanvasElement | null = null;
  private mapBase: HTMLCanvasElement | null = null;
  onHud: (h: Hud) => void = () => {};
  onMode: (m: Mode) => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.35, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.bind();
  }

  // ================= الإعداد =================
  build() {
    this.world = buildWorld(this.scene);
    this.weather = new Weather(this.scene);
    this.bobber = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshStandardMaterial({ color: "#d8321f" }));
    this.bobber.visible = false;
    this.scene.add(this.bobber);
    this.scene.add(this.smoke.points, this.glow.points, this.flash);
    this.player = new Human("hero", HERO_TINT);
    addHat(this.player, "#6d675e", "#1d5f60");
    addPoncho(this.player);
    const pack = this.player.model.getObjectByName("Backpack");
    if (pack) pack.visible = false;
    this.horse = new Actor("horse", 2.5, { Main: "#b98a4f", Main_Dark: "#2a1a10", Hair: "#140d09", Main_Light: "#d8b47c" });
    this.guns = [makeGun(false), makeGun(true)];
    this.scene.add(this.player.root, this.horse.root, ...this.guns);
    // سرج
    const saddle = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ color: "#4a2616", roughness: 0.6 });
    const blanket = new THREE.MeshStandardMaterial({ color: "#8c2f22", roughness: 1 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const x = new THREE.Mesh(g, m);
      x.castShadow = true;
      saddle.add(x);
    };
    add(new THREE.BoxGeometry(0.6, 0.04, 0.68), blanket);
    add(new THREE.BoxGeometry(0.4, 0.09, 0.5).translate(0, 0.05, 0), leather);
    add(new THREE.CylinderGeometry(0.035, 0.06, 0.16, 8).translate(0, 0.14, 0.24), leather);
    add(new THREE.BoxGeometry(0.34, 0.09, 0.07).translate(0, 0.12, -0.25), leather);
    saddle.name = "saddle";
    this.horse.root.add(saddle);
    this.reset(false);
    this.resize();
    this.applySettings(this.settings);
    this.renderer.compile(this.scene, this.camera);
    this.loop();
  }

  private spawn(kind: Kind, x: number, z: number, group?: string, boss = false): Npc {
    let actor: Actor, human: Human | undefined, hp = 100, name: string | undefined;
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    if (kind === "bandit") {
      human = new Human(boss ? "hero" : pick(["farmer", "hero"] as const), boss ? { ...BANDIT_TINT, Green: "#8e1b14" } : BANDIT_TINT, boss ? 2.15 : 1.86);
      addHat(human, boss ? "#3b0a08" : "#17120f", boss ? "#d9a93a" : "#8e1b14");
      hp = boss ? 650 : 90;
      if (boss) name = "ماكس القرمزي";
    } else if (kind === "law") {
      human = new Human("suit", { Suit: "#2a3550", Tie: "#c9a13b" });
      addHat(human, "#1c2236", "#c9a13b");
      hp = 130;
    } else if (kind === "sheriff") {
      human = new Human("suit", { Suit: "#4a3526", White: "#cfc2a4", Tie: "#7a1c14", Hair: "#b8b2a8", Eyebrows: "#9a948a" }, 1.95);
      addHat(human, "#d8c8a6");
      hp = 400;
      name = "الشريف هاريس";
    } else if (kind === "keeper") {
      human = new Human("worker", { Worker_Yellow: "#8a5a34", Worker_Vest: "#4a3b2c" });
      hp = 100;
      name = "البائع";
    } else if (kind === "townsfolk") {
      const f = Math.random() < 0.4;
      human = new Human(f ? "woman" : pick(["farmer", "casual", "suit"] as const), {
        LightBlue: pick(["#7d93a0", "#a9906c", "#8a5b48"]), Orange: pick(["#94513f", "#4f6b5c", "#6b4a70"]), White: "#d8cbb0",
        Red_Dark: pick(["#6a3328", "#3d5446"]), Suit: pick(["#3d342c", "#59624a", "#4c4050"]),
      });
      if (!f) addHat(human, pick(["#5b4a38", "#8a7555", "#2e2a26", "#a5906a"]));
      hp = 70;
    }
    if (human) actor = human;
    else if (kind === "deer") { actor = new Actor("stag", 2.1); hp = 60; }
    else if (kind === "wolf") { actor = new Actor("wolf", 1.15); hp = 55; }
    else if (kind === "cow") {
      const k = pick(["cow", "cow", "bull", "donkey"] as const);
      actor = new Actor(k, k === "donkey" ? 1.7 : 1.9);
      hp = 140;
    } else {
      actor = new Actor("horse", 2.35, { Main: pick(["#5a3a26", "#d9d2c4", "#2b211c", "#9a5a34"]) });
      hp = 150;
    }
    const p = new THREE.Vector3(x, heightAt(x, z), z);
    const n: Npc = {
      kind, actor, human, hp, maxHp: hp, home: p.clone(), goal: p.clone(), yaw: Math.random() * 6.28,
      state: "idle", t: Math.random() * 4, shoot: 1 + Math.random(), aimT: 0, group, boss, dieT: 0, name,
    };
    actor.root.position.copy(p);
    actor.root.rotation.y = n.yaw;
    this.scene.add(actor.root);
    if (kind === "bandit" || kind === "law") {
      n.gun = makeGun(boss);
      n.gun.visible = false;
      this.scene.add(n.gun);
    }
    this.npcs.push(n);
    return n;
  }

  private remove(n: Npc) {
    this.scene.remove(n.actor.root);
    if (n.gun) this.scene.remove(n.gun);
    this.npcs.splice(this.npcs.indexOf(n), 1);
  }

  private populate() {
    [...this.npcs].forEach((n) => this.remove(n));
    const s = this.spawn("sheriff", -38, -7.6);
    s.yaw = 0;
    this.spawn("keeper", -4, -8.8).yaw = 0;
    for (let i = 0; i < 9; i++) this.spawn("townsfolk", -40 + i * 9.5, (i % 2 ? 1 : -1) * (2 + Math.random() * 4));
    const R = PLACES.ranch;
    for (let i = 0; i < 7; i++) this.spawn("cow", R.x - 14 + Math.random() * 28, R.z - 11 + Math.random() * 22);
    for (let i = 0; i < 9; i++) this.spawn("deer", PLACES.forest.x + (Math.random() - 0.5) * 120, PLACES.forest.z + (Math.random() - 0.5) * 120);
    for (let i = 0; i < 3; i++) this.spawn("deer", PLACES.lake.x + 75 + Math.random() * 20, PLACES.lake.z - 30 + i * 14);
    for (let i = 0; i < 3; i++) this.spawn("wolf", -270 + i * 7, -150 + i * 4);
    for (let i = 0; i < 5; i++) this.spawn("horse", 70 + Math.random() * 40, 110 + Math.random() * 40);
  }

  private spawnGroup(group: string, cx: number, cz: number, n: number, r: number) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + 0.4;
      this.spawn("bandit", cx + Math.cos(a) * r * (0.5 + Math.random() * 0.6), cz + Math.sin(a) * r * (0.5 + Math.random() * 0.6), group);
    }
  }

  private setupMission() {
    this.npcs.filter((n) => n.group).forEach((n) => this.remove(n));
    this.hunted = 0;
    this.wave = 0;
    if (this.mission === 5) {
      this.spawnGroup("wild", PLACES.camp.x, PLACES.camp.z, 5, 11);
      this.spawnGroup("wild", PLACES.fort.x, PLACES.fort.z, 6, 20);
    }
    if (this.mission === 1) this.spawnGroup("camp", PLACES.camp.x, PLACES.camp.z, 6, 11);
    if (this.mission === 3) {
      this.hour = 20.4;
      this.nextWave();
    }
    if (this.mission === 4) {
      this.spawnGroup("fort", PLACES.fort.x, PLACES.fort.z, 10, 24);
      this.spawn("bandit", PLACES.fort.x + 4, PLACES.fort.z + 9, "fort", true);
    }
  }

  private nextWave() {
    this.wave++;
    const side = this.wave % 2 ? 1 : -1;
    for (let i = 0; i < 2 + this.wave; i++) {
      const n = this.spawn("bandit", side * (75 + i * 4), (Math.random() - 0.5) * 10, "raid");
      n.state = "alert";
    }
    this.banner(`الموجة ${this.wave} من 3`, side > 0 ? "العصابة قادمة من الشرق!" : "العصابة قادمة من الغرب!");
    audio.play("yip", 0.9);
  }

  reset(load: boolean) {
    let s: Record<string, number> = {};
    if (load) try { s = JSON.parse(localStorage.getItem(SAVE) || "{}"); } catch { /* حفظ تالف */ }
    this.mission = s.mission ?? 0;
    this.money = s.money ?? 25;
    this.honor = s.honor ?? 50;
    this.tonics = s.tonics ?? 2;
    this.reserve = [s.r0 ?? 48, s.r1 ?? 24];
    this.clip = [6, 8];
    this.hour = 16.4;
    this.respawn();
    this.populate();
    this.setupMission();
  }

  private respawn() {
    this.duel = null;
    this.fishing = null;
    if (this.bobber) this.bobber.visible = false;
    this.hp = this.stamina = this.horseStam = this.focus = 100;
    this.wanted = 0;
    this.mounted = false;
    this.horseSpeed = 0;
    this.focusOn = false;
    this.pos.set(-56, 0, 0);
    this.horsePos.set(-52, 0, 4);
    this.horseYaw = 1.3;
    this.yaw = this.camYaw = Math.PI / 2;
    this.camPitch = -0.08;
    this.player?.play("Idle");
  }

  static hasSave() {
    return !!localStorage.getItem(SAVE);
  }
  private save() {
    localStorage.setItem(SAVE, JSON.stringify({ mission: this.mission, money: this.money, honor: this.honor, tonics: this.tonics, r0: this.reserve[0], r1: this.reserve[1] }));
  }

  // ================= الأوضاع =================
  setMode(m: Mode) {
    if (this.mode === "cinematic" && m !== "cinematic") {
      this.player?.unride();
      this.player?.root.position.copy(this.pos);
    }
    this.mode = m;
    this.cineT = m === "cinematic" ? 0 : this.cineT;
    if (m !== "play") {
      this.keys.clear();
      this.mouse.left = this.mouse.right = false;
      if (document.pointerLockElement) document.exitPointerLock();
    }
    audio.theme(m === "cinematic" || m === "menu" || m === "paused");
    this.onMode(m);
  }

  start(kind: "new" | "continue" | "free") {
    this.reset(kind === "continue");
    if (kind === "free") {
      this.mission = 5;
      this.money = 200;
      this.setupMission();
    }
    this.setMode("play");
    this.lock();
    const m = MISSIONS[this.mission];
    this.banner(m.title, m.obj);
    if (kind === "new") {
      this.say("إلياس: وادي النحاس... يقولون إن الغريب هنا إما يُدفن أو يصير أسطورة.", "إلياس: عليّ أن أجد الشريف.");
    }
  }

  lock() {
    if (this.touch.active) return;
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      r?.catch?.(() => {});
    } catch { /* قد يكون ممنوعًا داخل إطار */ }
  }

  applySettings(s: Settings) {
    this.settings = s;
    audio.setVolumes(s.master, s.music);
    const pr = s.quality === "high" ? Math.min(devicePixelRatio, 1.5) : s.quality === "medium" ? 1 : 0.7;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.bloom.enabled = s.quality !== "low";
    if (this.world) this.world.sun.castShadow = s.quality !== "low";
    this.resize();
  }

  resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  // ================= الإدخال =================
  private bind() {
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", (e) => {
      if (this.mode !== "play") {
        if (this.mode === "paused" && (e.code === "Escape" || e.code === "KeyP")) { this.setMode("play"); this.lock(); }
        return;
      }
      if (["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat) this.press(e.code);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.canvas.addEventListener("mousedown", (e) => {
      if (this.mode !== "play") return;
      if (e.button === 0) {
        this.mouse.left = true;
        this.mouse.moved = 0;
        if (document.pointerLockElement) this.fire();
        else this.lock();
      }
      if (e.button === 2) this.mouse.right = true;
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) {
        // بدون قفل المؤشر: النقرة دون سحب تطلق النار
        if (this.mouse.left && !document.pointerLockElement && this.mouse.moved < 6 && this.mode === "play") this.fire();
        this.mouse.left = false;
      }
      if (e.button === 2) this.mouse.right = false;
    });
    window.addEventListener("mousemove", (e) => {
      if (this.mode !== "play") return;
      const locked = !!document.pointerLockElement;
      if (!locked && !this.mouse.left && !this.mouse.right) return;
      this.mouse.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      this.look(e.movementX, e.movementY);
    });
    window.addEventListener("wheel", () => {
      if (this.mode !== "play" || performance.now() - this.wheelAt < 350) return;
      this.wheelAt = performance.now();
      this.press("Tab");
    }, { passive: true });
    document.addEventListener("pointerlockchange", () => {
      if (!document.pointerLockElement && this.mode === "play" && this.hadLock) this.setMode("paused");
      this.hadLock = !!document.pointerLockElement;
    });
  }
  private hadLock = false;

  look(dx: number, dy: number) {
    const s = 0.0023 * this.settings.sens * (this.mouse.right ? 0.55 : 1);
    this.camYaw -= dx * s;
    this.camPitch = Math.max(-0.9, Math.min(0.7, this.camPitch - dy * s));
  }

  setKey(code: string, on: boolean) {
    if (on) {
      this.keys.add(code);
      this.press(code);
    } else this.keys.delete(code);
  }
  setAim(on: boolean) {
    this.mouse.right = on;
  }

  press(code: string) {
    if (this.mode !== "play") return;
    if (code === "Escape" || code === "KeyP") this.setMode("paused");
    else if (code === "KeyE") this.nearInteract?.run();
    else if (code === "KeyR") this.startReload();
    else if (code === "Tab" || code === "Digit1" || code === "Digit2") {
      const w = code === "Digit1" ? 0 : code === "Digit2" ? 1 : 1 - this.weapon;
      if (w !== this.weapon) { this.weapon = w; this.reload = 0; this.cooldown = 0.35; audio.click(0.4); }
    } else if (code === "KeyQ") {
      if (this.focusOn) this.focusOn = false;
      else if (this.focus > 15) { this.focusOn = true; audio.heartbeat(); }
    } else if (code === "KeyH") {
      audio.play("whistle", 0.35, 1.9);
      this.horseCalled = true;
      if (this.horsePos.distanceTo(this.pos) > 90) {
        this.horsePos.set(this.pos.x - Math.sin(this.camYaw) * 25, 0, this.pos.z - Math.cos(this.camYaw) * 25);
      }
      setTimeout(() => audio.play("whinny1", 0.5), 500);
    } else if (code === "KeyT") {
      if (this.tonics > 0 && this.hp < 100) { this.tonics--; this.hp = Math.min(100, this.hp + 55); this.focus = 100; this.toast("شربت المقوّي: استعدت صحتك"); }
      else this.toast(this.tonics ? "صحتك كاملة" : "لا يوجد مقوّي — اشترِ من المتجر");
    } else if (code === "KeyC") this.zoomLevel = (this.zoomLevel + 1) % 3;
    else if (code === "KeyV") this.cinematicCam = !this.cinematicCam;
    else if (code === "Space" && !this.mounted && this.pos.y - heightAt(this.pos.x, this.pos.z) < 0.05) this.vy = 6.2;
    else if (code === "KeyF" && !this.mounted) this.punch();
  }

  // ================= القتال =================
  private startReload() {
    const w = this.weapon;
    if (this.reload > 0 || this.clip[w] === (w ? 8 : 6) || this.reserve[w] <= 0) return;
    this.reload = w ? 2.2 : 1.6;
    audio.click(0.4);
  }

  private punch() {
    if (this.cooldown > 0) return;
    this.cooldown = 0.6;
    const f = V().set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
    this.yaw = this.camYaw;
    for (const n of this.npcs) {
      const d = n.actor.root.position.clone().sub(this.pos);
      if (n.state !== "dead" && d.length() < 2.4 && d.normalize().dot(f) > 0.3) {
        audio.thud();
        this.damage(n, 35);
        break;
      }
    }
  }

  private aimRay() {
    const o = this.camera.position.clone();
    const d = this.camera.getWorldDirection(V());
    // ابدأ الشعاع أمام اللاعب
    const skip = Math.max(0, this.pos.clone().setY(this.pos.y + 1.5).sub(o).dot(d));
    o.addScaledVector(d, skip);
    return { o, d };
  }

  private rayNpc(n: Npc, o: THREE.Vector3, d: THREE.Vector3): { t: number; head: boolean } | null {
    const p = n.actor.root.position;
    const sphere = (cx: number, cy: number, cz: number, r: number) => {
      const lx = cx - o.x, ly = cy - o.y, lz = cz - o.z;
      const tc = lx * d.x + ly * d.y + lz * d.z;
      if (tc < 0) return null;
      const q = lx * lx + ly * ly + lz * lz - tc * tc;
      return q < r * r ? tc - Math.sqrt(r * r - q) : null;
    };
    if (n.human) {
      const k = n.boss ? 1.12 : 1;
      const head = sphere(p.x, p.y + 1.62 * k, p.z, 0.3);
      if (head !== null) return { t: head, head: true };
      for (const y of [0.45, 0.8, 1.15]) {
        const t = sphere(p.x, p.y + y * k, p.z, 0.4);
        if (t !== null) return { t, head: false };
      }
      return null;
    }
    const big = n.kind === "wolf" ? 0.55 : 0.75;
    const t = sphere(p.x, p.y + (n.kind === "wolf" ? 0.55 : 1), p.z, big);
    if (t !== null) return { t, head: false };
    const h = sphere(p.x + Math.sin(n.yaw) * 0.85, p.y + (n.kind === "wolf" ? 0.8 : 1.6), p.z + Math.cos(n.yaw) * 0.85, 0.32);
    return h !== null ? { t: h, head: true } : null;
  }

  private fire() {
    if (this.duel) return this.duelShot();
    const w = this.weapon;
    if (this.cooldown > 0 || this.reload > 0 || this.mode !== "play") return;
    if (this.clip[w] <= 0) {
      audio.click(0.5);
      if (this.reserve[w] > 0) this.startReload();
      else this.toast("نفدت الذخيرة!");
      return;
    }
    this.clip[w]--;
    this.cooldown = w ? 0.9 : this.focusOn ? 0.18 : 0.36;
    this.shootPose = 0.9;
    this.yaw = this.camYaw;
    const { o, d } = this.aimRay();
    const spread = this.mouse.right || this.focusOn ? 0.002 : this.mounted ? 0.025 : 0.012;
    d.x += (Math.random() - 0.5) * spread;
    d.y += (Math.random() - 0.5) * spread;
    d.z += (Math.random() - 0.5) * spread;
    d.normalize();
    let best = rayWorld(o, d, 250), target: Npc | null = null, head = false;
    for (const n of this.npcs) {
      if (n.state === "dead") continue;
      const r = this.rayNpc(n, o, d);
      if (r && r.t < best) { best = r.t; target = n; head = r.head; }
    }
    const end = o.clone().addScaledVector(d, best);
    this.muzzle(this.player, this.guns[w], end);
    audio.play(w ? "gun1" : "gun0", 0.85, w ? 0.85 : 1.1);
    if (w) audio.play("boom0", 0.25, 1.8);
    this.shake = w ? 0.22 : 0.12;
    this.camPitch += w ? 0.025 : 0.012;
    if (target) {
      const base = w ? 110 : 40;
      this.damage(target, head ? base * 3.2 : base);
      this.hitMark = 0.25;
      this.killMark = target.hp <= 0;
      for (let i = 0; i < 10; i++)
        this.smoke.emit(end, [(Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2], "#7a1a10", 0.12, 0.5, 0.8, 1, 5);
      if (head && this.killMark) this.toast("إصابة قاتلة في الرأس!");
    } else if (best < 250) {
      for (let i = 0; i < 8; i++)
        this.smoke.emit(end, [(Math.random() - 0.5) * 2 - d.x, Math.random() * 1.8, (Math.random() - 0.5) * 2 - d.z], "#c9a57c", 0.25, 0.8, 0.6, 3, 1.5);
      if (Math.random() < 0.5) audio.play("ricochet", Math.max(0.05, 0.5 - best / 200));
    }
    this.alarm(this.pos, 75);
    if (this.clip[w] === 0 && this.reserve[w] > 0) setTimeout(() => this.startReload(), 300);
  }

  private muzzle(owner: Human, gun: THREE.Group, end: THREE.Vector3) {
    const h = owner.hand(V());
    const dir = end.clone().sub(h).normalize();
    const m = h.clone().addScaledVector(dir, gun === this.guns?.[1] ? 0.85 : 0.35);
    for (let i = 0; i < 6; i++) this.glow.emit(m, [dir.x * (2 + i), dir.y * (2 + i), dir.z * (2 + i)], i < 3 ? "#ffe4a0" : "#ff7a20", 0.3, 0.08, 1, 0.5);
    for (let i = 0; i < 6; i++) this.smoke.emit(m, [dir.x * 1.2, 0.4 + Math.random() * 0.4, dir.z * 1.2], "#b8ada0", 0.07, 0.8, 0.22, 3);
    this.flash.position.copy(m);
    this.flash.intensity = 16;
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([m, end]),
      new THREE.LineBasicMaterial({ color: "#ffe2a8", transparent: true, opacity: 0.8 }),
    );
    this.scene.add(line);
    this.tracers.push({ line, t: 0.07 });
  }

  private alarm(at: THREE.Vector3, range: number) {
    for (const n of this.npcs) {
      if (n.state === "dead") continue;
      const d = n.actor.root.position.distanceTo(at);
      if (d > range) continue;
      if (n.kind === "bandit" || (n.kind === "law" && this.wanted > 0)) n.state = "alert";
      else if (n.kind === "townsfolk" && d < 35) { n.state = "flee"; n.t = 6; }
      else if (n.kind === "deer" || n.kind === "horse" || (n.kind === "cow" && d < 25)) { n.state = "flee"; n.t = 7; }
    }
  }

  private damage(n: Npc, amount: number) {
    if (n.state === "dead") return;
    n.hp -= amount;
    const innocent = n.kind === "townsfolk" || n.kind === "law" || n.kind === "sheriff" || n.kind === "keeper";
    if (innocent) {
      if (n.kind === "sheriff" || n.kind === "keeper") n.hp = Math.max(n.hp, 1);
      this.honor = Math.max(0, this.honor - 8);
      if (this.wanted <= 0) {
        this.banner("أنت مطلوب!", "رجال القانون يطاردونك — ابتعد حتى ينسوا");
        audio.play("bell", 0.9);
        for (let i = 0; i < 3; i++) this.spawn("law", -70 + i * 3, 2 + i, "law").state = "alert";
      }
      this.wanted = 45;
    }
    if (n.kind === "bandit") n.state = "alert";
    else if (n.kind === "deer" || n.kind === "horse" || n.kind === "cow") { n.state = "flee"; n.t = 8; }
    if (n.kind === "cow") audio.play("moo0", 0.7);
    if (n.hp <= 0) this.kill(n);
    else if (n.human) n.actor.play("HitRecieve", true);
  }

  private kill(n: Npc) {
    n.state = "dead";
    n.dieT = 0;
    n.actor.current = "";
    n.actor.play("Death", true);
    if (n.gun) n.gun.visible = false;
    if (n.human) audio.play(Math.random() < 0.5 ? "scream0" : "scream1", 0.45);
    audio.play("fall", 0.5);
    this.focus = Math.min(100, this.focus + 14);
    if (n.kind === "bandit") {
      const loot = n.boss ? 100 : 3 + Math.floor(Math.random() * 8);
      this.money += loot;
      this.reserve[0] += 4;
      this.reserve[1] += 2;
      this.honor = Math.min(100, this.honor + 1);
      this.toast(`+${loot}$  وذخيرة`);
    }
    if (n.group && n.group !== "law") this.checkGroup(n.group);
  }

  private checkGroup(group: string) {
    if (this.npcs.some((n) => n.group === group && n.state !== "dead")) return;
    if (group === "camp" && this.mission === 1) this.complete();
    else if (group === "fort" && this.mission === 4) this.complete();
    else if (group === "raid" && this.mission === 3) {
      if (this.wave < 3) setTimeout(() => this.mission === 3 && this.nextWave(), 2500);
      else this.complete();
    } else if (group === "bounty" && this.bounty) {
      this.bounty = false;
      this.money += 75;
      this.honor = Math.min(100, this.honor + 5);
      this.banner("تمت المكافأة", "+75$");
      audio.play("cheer", 0.6);
      this.save();
    }
  }

  private complete() {
    const m = MISSIONS[this.mission];
    this.money += m.reward;
    this.honor = Math.min(100, this.honor + 8);
    const finale = this.mission === 4;
    this.mission++;
    this.save();
    audio.play("cheer", 0.6);
    this.banner(finale ? "عهد الغروب قد وُفِّي" : "اكتملت المهمة", m.reward ? `المكافأة: ${m.reward}$` : "");
    if (finale) this.say("إلياس: انتهى الأمر... الوادي حر.", "الشريف: اسمك سيُروى حول كل نار من هنا حتى المحيط.");
    const next = this.mission;
    setTimeout(() => {
      if (this.mission !== next) return;
      this.setupMission();
      this.banner(MISSIONS[next].title, MISSIONS[next].obj);
    }, 4500);
  }

  private hurtPlayer(a: number) {
    this.hp -= a;
    this.hurt = Math.min(1, this.hurt + 0.6);
    this.lastHit = 0;
    this.shake = 0.15;
    audio.thud();
    if (this.hp <= 0 && this.mode === "play") {
      this.hp = 0;
      this.mounted = false;
      this.player.unride();
      this.player.current = "";
      this.player.play("Death", true);
      this.money = Math.floor(this.money * 0.85);
      this.setMode("dead");
    }
  }

  retry() {
    this.respawn();
    this.npcs.filter((n) => n.group).forEach((n) => this.remove(n));
    this.bounty = false;
    this.setupMission();
    this.reserve = [Math.max(this.reserve[0], 36), Math.max(this.reserve[1], 16)];
    this.clip = [6, 8];
    this.setMode("play");
    this.lock();
  }

  buy(item: "revolver" | "rifle" | "tonic" | "sleep") {
    const price = { revolver: 5, rifle: 8, tonic: 10, sleep: 4 }[item];
    if (this.money < price) return this.toast("لا تملك مالًا كافيًا");
    this.money -= price;
    if (item === "revolver") this.reserve[0] += 24;
    if (item === "rifle") this.reserve[1] += 16;
    if (item === "tonic") this.tonics++;
    if (item === "sleep") { this.hour = (this.hour + 8) % 24; this.hp = this.stamina = this.focus = 100; }
    audio.play("bell", 0.3, 1.6);
    this.save();
    this.emitHud();
  }
  closeShop() {
    this.setMode("play");
    this.lock();
  }

  // ================= النصوص =================
  private banner(big: string, small: string) {
    this.msg = { id: Math.random(), big, small };
    this.msgT = 4.2;
  }
  private toast(t: string) {
    this.toastS = t;
    this.toastT = 2.6;
  }
  private say(...lines: string[]) {
    this.subQueue = lines;
    this.subT = 0;
  }

  // ================= التحديث =================
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.clock.update();
    const real = Math.min(0.05, this.clock.getDelta());
    if (this.mode === "idle") return;
    const paused = this.mode === "paused" || this.mode === "shop";
    const slow = this.focusOn && this.mode === "play" ? 0.3 : 1;
    const dt = paused ? 0 : real * slow;
    this.time += dt;
    if (this.mode === "play") this.hour = (this.hour + dt / 45) % 24;

    if (this.mode === "cinematic" || this.mode === "menu") this.updateCinematic(real);
    else if (!paused) {
      this.updatePlayer(dt, real);
      this.updateCamera(real);
    }
    if (!paused) {
      this.updateNpcs(dt);
      this.updateAmbientFx(dt);
    }
    const focus = this.mode === "cinematic" || this.mode === "menu" ? this.camera.position : this.pos;
    const { night } = this.world.update(dt, this.time, this.hour, focus);
    this.weather.update(dt, this.time, this.camera.position);
    const rain = this.weather.rain;
    (this.scene.fog as THREE.FogExp2).density = 0.0019 + rain * 0.006;
    (this.scene.fog as THREE.FogExp2).color.lerp(new THREE.Color("#4a5260"), rain * 0.7 * (1 - night * 0.7));
    this.world.sun.intensity *= 1 - rain * 0.7;
    if (this.weather.thunderIn > 0 && (this.weather.thunderIn -= dt) <= 0) audio.play("boom0", 0.8, 0.35);
    audio.rain(this.mode === "play" ? rain : 0);
    this.autoQuality(real);
    this.smoke.update(dt);
    this.glow.update(dt);
    this.flash.intensity *= Math.exp(-real * 30);
    this.tracers = this.tracers.filter((t) => {
      t.t -= real;
      if (t.t > 0) return true;
      this.scene.remove(t.line);
      t.line.geometry.dispose();
      (t.line.material as THREE.Material).dispose();
      return false;
    });
    this.renderer.toneMappingExposure = 1.12 + night * 0.2 - rain * 0.25 + this.weather.flash * 0.9;

    const playing = this.mode === "play";
    const saloonD = Math.hypot(this.camera.position.x + 22, this.camera.position.z + 12);
    const combat = playing && this.npcs.some((n) => n.state === "alert" && n.actor.root.position.distanceTo(this.pos) < 60);
    audio.ambient(real, playing ? Math.max(0, 1 - saloonD / 40) * 0.55 : 0, 0.14 + Math.abs(this.horseSpeed) * 0.012, night, combat ? 1 : 0);

    const u = this.grade.uniforms;
    u.uTime.value = this.time;
    u.uFocus.value += ((this.focusOn && playing ? 1 : 0) - u.uFocus.value) * Math.min(1, real * 8);
    u.uHurt.value = playing || this.mode === "dead" ? Math.max(this.hurt, this.hp < 30 ? 0.45 : 0) : 0;
    u.uBars.value = this.mode === "cinematic" || (playing && this.cinematicCam) ? 1 : 0;
    this.composer.render();

    this.hudT -= real;
    this.msgT -= real;
    this.toastT -= real;
    if (playing) {
      this.subT -= real;
      if (this.subT <= 0) { this.sub = this.subQueue.shift() || ""; this.subT = this.sub ? 4.5 : 0; }
    }
    if (this.hudT <= 0 && (playing || this.mode === "shop" || this.mode === "dead")) {
      this.hudT = 0.07;
      this.emitHud();
      this.drawMap();
    }
  };

  private updateCinematic(dt: number) {
    this.cineT += dt;
    const c = this.camera;
    c.fov = 55;
    c.updateProjectionMatrix();
    const shots: [number[], number[], number[], number[], number][] = [
      // من, إلى, نظر من, نظر إلى, ساعة
      [[-260, 70, 160], [-160, 42, 90], [0, 0, 0], [0, 5, -20], 18.1],
      [[-75, 3, 3], [-30, 4.5, 1], [0, 4, 0], [30, 4, -6], 18.4],
      [[60, 8, TRACK_Z + 26], [-20, 6, TRACK_Z + 20], [0, 3, TRACK_Z], [-40, 3, TRACK_Z], 17.6],
      [[175, 16, -140], [200, 7, -165], [215, 2, -185], [215, 2, -185], 20.3],
      [[-60, 6, 190], [-85, 12, 165], [-130, 0, 240], [-110, 0, 225], 6.4],
    ];
    shots.unshift([[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], 18.0]);
    const len = 6.5;
    const i = Math.floor(this.cineT / len) % shots.length;
    const k = (this.cineT % len) / len;
    const [a, b, la, lb, hr] = shots[i];
    this.hour = hr;
    if (i === 0 || i === 2) {
      // لقطة الفارس
      const t = k * len;
      const x = i === 0 ? -150 + t * 13 : 90 - t * 13, z = i === 0 ? 45 - t * 3 : 3 + Math.sin(t * 0.4);
      const yaw = i === 0 ? Math.atan2(13, -3) : -Math.PI / 2;
      this.rideAt(x, z, yaw, dt);
      if (i === 0) {
        const side = 6.5 - k * 2;
        c.position.set(x + 4 - k * 9, heightAt(x, z) + 1.4 + k * 1.2, z + side);
        c.lookAt(x + 1, heightAt(x, z) + 1.9, z);
        return;
      }
    }
    c.position.set(a[0], a[1], a[2]).lerp(V().set(b[0], b[1], b[2]), k);
    c.position.y = Math.max(c.position.y, heightAt(c.position.x, c.position.z) + 2.5);
    c.lookAt(V().set(la[0], la[1], la[2]).lerp(V().set(lb[0], lb[1], lb[2]), k));
  }

  private rideAt(x: number, z: number, yaw: number, dt: number) {
    const y = heightAt(x, z);
    this.horse.root.position.set(x, y, z);
    this.horse.root.rotation.y = yaw;
    this.horse.play("Gallop", false, 1.1);
    this.horse.mixer.update(dt);
    this.horse.root.updateMatrixWorld(true);
    const back = this.horse.bone("Torso");
    const by = back ? back.getWorldPosition(V()).y + 0.3 : y + 1.45;
    this.horse.root.getObjectByName("saddle")!.position.set(0, by - y, -0.05);
    const P = this.player;
    P.play("Idle");
    P.mixer.update(dt);
    P.root.position.set(x, by - 0.82, z);
    P.root.rotation.y = yaw;
    P.ride(yaw);
    this.guns.forEach((g) => (g.visible = false));
    if (Math.random() < dt * 14) this.smoke.emit(V().set(x, y + 0.2, z), [(Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2], "#d0a880", 0.6, 1.4, 0.4, 3, 0.4, 0.8);
    this.stepT -= dt * 4;
    if (this.stepT <= 0) { this.stepT = 1; audio.hoof(0.2); }
  }

  private updatePlayer(dt: number, real: number) {
    const dead = this.mode === "dead";
    const K = this.keys;
    let ix = (K.has("KeyD") ? 1 : 0) - (K.has("KeyA") ? 1 : 0) + this.touch.x;
    let iz = (K.has("KeyW") ? 1 : 0) - (K.has("KeyS") ? 1 : 0) - this.touch.y;
    if (dead || this.duel) ix = iz = 0;
    this.updateDuel(dt);
    this.updateFishing(dt);
    if (K.has("ArrowLeft")) this.camYaw += real * 2;
    if (K.has("ArrowRight")) this.camYaw -= real * 2;
    if (K.has("ArrowUp")) this.camPitch = Math.min(0.7, this.camPitch + real);
    if (K.has("ArrowDown")) this.camPitch = Math.max(-0.9, this.camPitch - real);
    if (K.has("Enter") && this.cooldown <= 0) this.fire();
    const moving = Math.hypot(ix, iz) > 0.15;
    const fwd = V().set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
    const right = V().set(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    const want = fwd.multiplyScalar(iz).addScaledVector(right, ix);
    const sprint = K.has("ShiftLeft") || K.has("ShiftRight");
    const aiming = (this.mouse.right || this.focusOn || this.shootPose > 0) && !dead;
    this.cooldown -= real;
    this.shootPose -= real;
    if (this.reload > 0) {
      this.reload -= real;
      if (this.reload <= 0) {
        const w = this.weapon, n = Math.min((w ? 8 : 6) - this.clip[w], this.reserve[w]);
        this.clip[w] += n;
        this.reserve[w] -= n;
        audio.click(0.6);
      }
    }
    if (this.focusOn) {
      this.focus -= real * 14;
      this.hbT -= real;
      if (this.hbT <= 0) { this.hbT = 1; audio.heartbeat(); }
      if (this.focus <= 0) this.focusOn = false;
    } else this.focus = Math.min(100, this.focus + real * 3);
    this.lastHit += dt;
    if (this.lastHit > 6 && this.hp > 0) this.hp = Math.min(100, this.hp + dt * 4);
    this.hurt = Math.max(0, this.hurt - real * 1.2);
    this.hitMark -= real;
    if (this.wanted > 0) {
      const lawNear = this.npcs.some((n) => n.kind === "law" && n.state !== "dead" && n.actor.root.position.distanceTo(this.pos) < 70);
      this.wanted -= dt * (lawNear ? 0.3 : 4);
      if (this.wanted <= 0) {
        this.toast("توقفت مطاردتك");
        this.npcs.filter((n) => n.group === "law").forEach((n) => this.remove(n));
      }
    }

    // ----- الحصان -----
    const hp = this.horsePos;
    if (this.mounted) {
      const gallop = sprint && this.horseStam > 1;
      const target = moving ? (gallop ? 15.5 : 7) : 0;
      this.horseSpeed += (target - this.horseSpeed) * Math.min(1, dt * (target > this.horseSpeed ? 1.6 : 3));
      if (moving) this.horseYaw = angLerp(this.horseYaw, Math.atan2(want.x, want.z), dt * 3.2);
      this.horseStam = Math.max(0, Math.min(100, this.horseStam + (gallop && moving ? -dt * 6 : dt * 9)));
      hp.x += Math.sin(this.horseYaw) * this.horseSpeed * dt;
      hp.z += Math.cos(this.horseYaw) * this.horseSpeed * dt;
    } else {
      const d = Math.hypot(this.pos.x - hp.x, this.pos.z - hp.z);
      if (this.horseCalled && d > 3.5) {
        this.horseYaw = angLerp(this.horseYaw, Math.atan2(this.pos.x - hp.x, this.pos.z - hp.z), dt * 5);
        this.horseSpeed = Math.min(12, d * 1.4);
        hp.x += Math.sin(this.horseYaw) * this.horseSpeed * dt;
        hp.z += Math.cos(this.horseYaw) * this.horseSpeed * dt;
      } else { this.horseCalled = false; this.horseSpeed = 0; }
    }
    const sp0 = this.horseSpeed;
    hp.y = 0;
    const before = hp.clone();
    collide(hp.setY(heightAt(hp.x, hp.z)), 0.8);
    if (this.mounted && hp.distanceTo(before) > 0.1) this.horseSpeed *= 0.9;
    if (heightAt(hp.x, hp.z) < -2.2) {
      const away = V().set(hp.x - PLACES.lake.x, 0, hp.z - PLACES.lake.z).normalize();
      hp.addScaledVector(away, Math.max(0.05, sp0 * dt * 1.2));
    }
    hp.y = heightAt(hp.x, hp.z);
    this.horse.root.position.copy(hp);
    this.horse.root.rotation.set(0, this.horseYaw, 0);
    const sp = this.horseSpeed;
    if (sp > 9) this.horse.play("Gallop", false, sp / 12);
    else if (sp > 0.5) this.horse.play("Walk", false, sp / 3);
    else this.horse.play("Idle");
    this.horse.mixer.update(dt);
    if (sp > 0.5) {
      this.stepT -= dt * (sp > 9 ? sp / 3.2 : sp / 1.8);
      if (this.stepT <= 0) {
        this.stepT = 1;
        audio.hoof(this.mounted ? 0.35 : 0.15);
        if (sp > 9) setTimeout(() => audio.hoof(0.25), 90);
        for (let i = 0; i < (sp > 9 ? 4 : 1); i++)
          this.smoke.emit(hp.clone().setY(hp.y + 0.2), [(Math.random() - 0.5) * 1.5, 0.6 + Math.random(), (Math.random() - 0.5) * 1.5], "#c49a72", 0.5, 1.3, 0.4, 3, 0.4, 0.8);
      }
    }
    // موضع السرج فوق ظهر الحصان
    const back = this.horse.bone("Torso");
    const saddleW = V().copy(hp).setY(hp.y + 1.45);
    if (back) {
      this.horse.root.updateMatrixWorld(true);
      const bw = back.getWorldPosition(V());
      saddleW.set(hp.x - Math.sin(this.horseYaw) * 0.05, bw.y + 0.3, hp.z - Math.cos(this.horseYaw) * 0.05);
    }
    const saddle = this.horse.root.getObjectByName("saddle")!;
    saddle.position.copy(this.horse.root.worldToLocal(saddleW.clone()));

    // ----- اللاعب -----
    const P = this.player;
    if (this.mounted) {
      this.pos.copy(saddleW);
      this.pos.y -= 0.82;
      this.yaw = aiming ? this.camYaw : this.horseYaw;
      P.play("Idle");
      P.mixer.update(dt);
      P.root.position.copy(this.pos);
      P.root.rotation.y = this.yaw;
      P.ride(this.horseYaw);
    } else {
      let speed = 0;
      if (moving && !dead) {
        const run = sprint && this.stamina > 1 && !aiming;
        speed = aiming ? 2.2 : run ? 8 : K.has("AltLeft") ? 1.8 : 4.6;
        if (run) this.stamina -= dt * 10;
        const len = Math.min(1, want.length());
        want.normalize().multiplyScalar(len);
        this.pos.addScaledVector(want, speed * dt);
        if (!aiming) this.yaw = angLerp(this.yaw, Math.atan2(want.x, want.z), dt * 12);
        this.horseCalled = this.horseCalled && this.pos.distanceTo(hp) > 3.5;
      }
      if (!(sprint && moving)) this.stamina = Math.min(100, this.stamina + dt * 16);
      if (aiming) this.yaw = angLerp(this.yaw, this.camYaw, real * 20);
      this.vy -= 18 * dt;
      this.pos.y += this.vy * dt;
      collide(this.pos, 0.4);
      // لا تغص في أعماق البحيرة
      if (heightAt(this.pos.x, this.pos.z) < -2.2) this.pos.lerp(V().set(this.pos.x * 2 - PLACES.lake.x, this.pos.y, this.pos.z * 2 - PLACES.lake.z), 0.004 + dt * 0.08);
      // لا تمشِ عبر الحصان
      const dx = this.pos.x - hp.x, dz = this.pos.z - hp.z, d = Math.hypot(dx, dz);
      if (d < 0.9 && d > 0.01) { this.pos.x = hp.x + (dx / d) * 0.9; this.pos.z = hp.z + (dz / d) * 0.9; }
      const g = heightAt(this.pos.x, this.pos.z);
      if (this.pos.y <= g || (this.vy <= 0 && this.pos.y - g < 0.35)) { this.pos.y = g; this.vy = 0; }
      if (!dead) {
        if (speed > 6) P.play("Run", false, 1.15);
        else if (speed > 3) P.play("Run", false, 0.75);
        else if (speed > 0) P.play(aiming && iz < 0 ? "Run_Back" : "Walk", false, aiming && iz < 0 ? 0.55 : 1.1);
        else P.play("Idle");
      }
      P.mixer.update(dead ? real : dt);
      P.root.position.copy(this.pos);
      P.root.rotation.y = this.yaw;
      if (speed > 0 && this.pos.y === g) {
        this.stepT -= dt * speed * 0.55;
        if (this.stepT <= 0) {
          this.stepT = 1;
          audio.step(0.14);
          if (speed > 4) this.smoke.emit(this.pos, [0, 0.5, 0], "#c49a72", 0.35, 0.8, 0.3, 2);
        }
      }
    }
    // السلاح
    const gun = this.guns[this.weapon];
    this.guns[1 - this.weapon].visible = false;
    gun.visible = !dead && (aiming || this.reload > 0);
    if (aiming && !dead) {
      const { o, d } = this.aimRay();
      const tgt = o.addScaledVector(d, 40);
      const shoulder = this.pos.clone().setY(this.pos.y + 1.4);
      const dir = tgt.sub(shoulder).normalize();
      P.aimArm(dir);
      P.hand(gun.position);
      gun.lookAt(gun.position.clone().add(dir));
    } else if (gun.visible) {
      P.hand(gun.position);
      gun.rotation.set(0.8 + Math.sin(this.time * 14) * 0.3, this.yaw, 0);
    }
    this.updateInteract();
  }

  private updateCamera(dt: number) {
    const aim = this.mouse.right || this.focusOn;
    const base = [4.6, 3.1, 7.5][this.zoomLevel] + (this.mounted ? 1.8 : 0);
    const dist = aim ? (this.mounted ? 3.6 : 2.1) : base;
    this.camDist += (dist - this.camDist) * Math.min(1, dt * 9);
    this.camera.fov += ((aim ? (this.weapon ? 34 : 46) : this.horseSpeed > 9 && this.mounted ? 72 : 62) - this.camera.fov) * Math.min(1, dt * 7);
    this.camera.updateProjectionMatrix();
    const cy = Math.cos(this.camPitch);
    const dir = V().set(Math.sin(this.camYaw) * cy, Math.sin(this.camPitch), Math.cos(this.camYaw) * cy);
    const right = V().set(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    const pivot = this.pos.clone();
    pivot.y += this.mounted ? 2.2 : 1.75;
    pivot.addScaledVector(right, aim ? 0.65 : 0.5);
    if (this.cinematicCam && this.mounted) {
      const side = pivot.clone().addScaledVector(right, 7).addScaledVector(dir, 2);
      side.y = Math.max(heightAt(side.x, side.z) + 0.8, pivot.y - 0.5);
      this.camera.position.lerp(side, Math.min(1, dt * 3));
      this.camera.lookAt(pivot);
      return;
    }
    const back = dir.clone().negate();
    let d = Math.min(this.camDist, rayWorld(pivot, back, this.camDist) - 0.25);
    d = Math.max(0.7, d);
    const c = pivot.clone().addScaledVector(back, d);
    c.y = Math.max(c.y, heightAt(c.x, c.z) + 0.3);
    this.shake = Math.max(0, this.shake - dt * 0.8);
    c.x += (Math.random() - 0.5) * this.shake * 0.25;
    c.y += (Math.random() - 0.5) * this.shake * 0.25;
    this.camera.position.copy(c);
    this.camera.lookAt(c.clone().add(dir));
  }

  private updateInteract() {
    this.nearInteract = null;
    if (this.mode !== "play") return;
    if (this.mounted) {
      this.nearInteract = {
        label: "انزل عن الحصان",
        run: () => {
          this.mounted = false;
          this.player.unride();
          this.pos.set(this.horsePos.x + Math.cos(this.horseYaw) * 1.2, 0, this.horsePos.z - Math.sin(this.horseYaw) * 1.2);
          this.pos.y = heightAt(this.pos.x, this.pos.z);
          this.horseSpeed = 0;
        },
      };
      return;
    }
    const near = (x: number, z: number, r: number) => Math.hypot(this.pos.x - x, this.pos.z - z) < r;
    if (this.duel) return;
    if (near(-22, -7, 3) && !this.wanted) {
      this.nearInteract = { label: "مبارزة بالمسدس (رهان 10$)", run: () => this.startDuel() };
      return;
    }
    for (const n of this.npcs) {
      const p = n.actor.root.position;
      if (!near(p.x, p.z, 3)) continue;
      if (n.kind === "sheriff") this.nearInteract = { label: "تحدّث مع الشريف", run: () => this.talkSheriff() };
      else if (n.kind === "keeper") this.nearInteract = { label: "تسوّق من المتجر", run: () => this.setMode("shop") };
      else if (n.state === "dead" && n.kind === "deer" && !n.skinned)
        this.nearInteract = {
          label: "اسلخ الغزال",
          run: () => {
            n.skinned = true;
            this.money += 8;
            this.toast("+8$ جلد ولحم");
            audio.play("whip", 0.3, 0.6);
            this.remove(n);
            if (this.mission === 2 && ++this.hunted >= 2) this.complete();
          },
        };
      else if (n.kind === "townsfolk" && n.state !== "dead" && n.state !== "flee")
        this.nearInteract = {
          label: "ألقِ التحية",
          run: () => {
            const lines = ["مساء الخير يا غريب.", "سمعت أن الذئاب الحمر قرب الوادي الشرقي...", "القطار تأخر مرة أخرى.", "في الغابة غزلان... وذئاب أيضًا.", "حصانك جميل!"];
            this.say(`أحد الأهالي: ${lines[Math.floor(Math.random() * lines.length)]}`);
            this.honor = Math.min(100, this.honor + 0.5);
          },
        };
      if (this.nearInteract) return;
    }
    if (this.fishing) {
      this.nearInteract = { label: this.fishing.bite > 0 ? "اسحب السنارة الآن!" : "اترك الصيد", run: () => this.reel() };
      return;
    }
    const lakeD = Math.hypot(this.pos.x - PLACES.lake.x, this.pos.z - PLACES.lake.z);
    if (lakeD < 80 && this.pos.y < -0.7) this.nearInteract = { label: "اصطد سمكًا", run: () => this.cast() };
    else if (near(this.horsePos.x, this.horsePos.z, 2.6))
      this.nearInteract = {
        label: "اركب الحصان",
        run: () => {
          this.mounted = true;
          this.horseCalled = false;
          this.horseSpeed = 0;
          audio.play("snort0", 0.6);
        },
      };
    else if (near(28, -8.5, 3)) this.nearInteract = { label: "استرح في الفندق (4$)", run: () => { this.buy("sleep"); this.toast("استيقظت بعد ثماني ساعات"); } };
  }

  private talkSheriff() {
    if (this.wanted > 0) return this.say("الشريف: أنت مطلوب! لا كلام بيننا الآن.");
    if (this.mission === 0) {
      this.say("الشريف: وجه جديد. تبدو كرجل يعرف استعمال المسدس.", "الشريف: عصابة الذئاب الحمر خيّمت شمال شرق البلدة.", "الشريف: خلّصنا منهم ولك ستون دولارًا.");
      this.complete();
    } else if (this.mission === 5) {
      if (this.bounty) return this.say("الشريف: المطلوب ما زال حيًا. انظر الخريطة.");
      this.bounty = true;
      const spots = [PLACES.camp, PLACES.lake, PLACES.forest, { x: 140, z: 150 }];
      const s = spots[Math.floor(Math.random() * spots.length)];
      const off = s === PLACES.lake ? 80 : 0;
      this.spawnGroup("bounty", s.x + off, s.z, 4, 8);
      this.say("الشريف: لدي ورقة مطلوبين جديدة. 75 دولارًا.");
    } else this.say(`الشريف: ${MISSIONS[this.mission].obj}.`);
  }

  // ----- المبارزة -----
  private startDuel() {
    if (this.money < 10) return this.toast("لا تملك رهان المبارزة");
    this.pos.set(-30, 0, 0);
    this.yaw = this.camYaw = Math.PI / 2;
    this.camPitch = -0.02;
    const npc = this.spawn("townsfolk", -18, 0, "duel");
    npc.yaw = -Math.PI / 2;
    const gun = makeGun(false);
    npc.gun = gun;
    this.scene.add(gun);
    this.duel = { t: 0, drawAt: 3 + Math.random() * 3, opp: 0.45 + Math.random() * 0.35, npc, drawn: false };
    this.banner("مبارزة!", "انتظر الإشارة ثم أطلق النار (انقر أو Enter)");
  }

  private duelShot() {
    const d = this.duel;
    if (!d || this.mode !== "play") return;
    if (!d.drawn) {
      if (d.t < 0.6) return;
      return this.endDuel(false, "أطلقت قبل الإشارة!");
    }
    const react = d.t - d.drawAt;
    this.endDuel(react <= d.opp, `زمن ردّك ${react.toFixed(2)} ث — خصمك ${d.opp.toFixed(2)} ث`);
  }

  private endDuel(win: boolean, detail: string) {
    const d = this.duel!;
    this.duel = null;
    this.cooldown = 0.6;
    this.shootPose = 1;
    const n = d.npc, p = n.actor.root.position;
    if (win) {
      this.muzzle(this.player, this.guns[0], p.clone().setY(p.y + 1.3));
      audio.play("gun0", 1);
      n.hp = 0;
      this.kill(n);
      this.money += 25;
      this.banner("فزت بالمبارزة", `+25$ · ${detail}`);
      audio.play("cheer", 0.5);
    } else {
      this.muzzle(n.human!, n.gun!, this.pos.clone().setY(this.pos.y + 1.3));
      audio.play("gun1", 1);
      this.money -= 10;
      this.banner("خسرت المبارزة", detail);
      this.hurtPlayer(35);
      setTimeout(() => this.npcs.includes(n) && this.remove(n), 3000);
    }
  }

  private updateDuel(dt: number) {
    const d = this.duel;
    if (!d) return;
    d.t += dt;
    d.npc.state = "idle";
    d.npc.t = 5;
    d.npc.goal.copy(d.npc.actor.root.position);
    d.npc.yaw = -Math.PI / 2;
    if (!d.drawn && d.t >= d.drawAt) {
      d.drawn = true;
      audio.play("bell", 1.3, 1.3);
      this.banner("اسحب!", "");
    }
    if (d.drawn && d.t > d.drawAt + d.opp) this.endDuel(false, "كان خصمك أسرع منك");
  }

  // ----- صيد السمك -----
  private cast() {
    const a = Math.atan2(PLACES.lake.x - this.pos.x, PLACES.lake.z - this.pos.z);
    this.yaw = this.camYaw = a;
    this.bobber.position.set(this.pos.x + Math.sin(a) * 9, -1.55, this.pos.z + Math.cos(a) * 9);
    this.bobber.visible = true;
    this.fishing = { t: 3 + Math.random() * 6, bite: 0 };
    audio.play("whip", 0.4, 1.4);
    this.toast("انتظر حتى تهتز العوامة...");
  }

  private reel() {
    const f = this.fishing!;
    this.fishing = null;
    this.bobber.visible = false;
    if (f.bite <= 0) return this.toast("سحبت السنارة");
    const [name, price] = [["سلمون", 9], ["شبّوط", 4], ["قرموط ضخم", 16], ["فرخ", 6]][Math.floor(Math.random() * 4)] as [string, number];
    this.money += price;
    this.banner(`اصطدت: ${name}`, `+${price}$`);
    audio.play("cheer", 0.25, 1.3);
    this.save();
  }

  private updateFishing(dt: number) {
    const f = this.fishing;
    if (!f) return;
    this.bobber.position.y = -1.55 + Math.sin(this.time * 2) * 0.03;
    if (f.bite > 0) {
      f.bite -= dt;
      this.bobber.position.y -= 0.15 + Math.sin(this.time * 25) * 0.1;
      if (f.bite <= 0) { this.toast("أفلتت السمكة!"); f.t = 3 + Math.random() * 5; }
    } else {
      f.t -= dt;
      if (f.t <= 0) { f.bite = 1.3; audio.click(0.7); this.toast("عضّت! اضغط E"); }
    }
    if (this.lastHit < 0.1 || ["KeyW", "KeyA", "KeyS", "KeyD"].some((k) => this.keys.has(k))) {
      this.fishing = null;
      this.bobber.visible = false;
    }
  }

  private autoQuality(real: number) {
    if (this.mode !== "play" || document.hidden) return;
    this.fps.t += real;
    this.fps.n++;
    if (this.fps.t < 3) return;
    this.fps.bad = this.fps.n / this.fps.t < 28 ? this.fps.bad + 1 : 0;
    this.fps.t = this.fps.n = 0;
    if (this.fps.bad >= 2 && this.settings.quality !== "low") {
      this.fps.bad = 0;
      this.applySettings({ ...this.settings, quality: this.settings.quality === "high" ? "medium" : "low" });
      this.toast("خُفّضت جودة الرسوميات لتحسين السلاسة");
    }
  }

  private updateNpcs(dt: number) {
    const combatPlayer = this.mode === "play";
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      const a = n.actor, p = a.root.position;
      const distCam = p.distanceTo(this.camera.position);
      a.root.visible = distCam < 280;
      if (n.state === "dead") {
        n.dieT += dt;
        if (n.dieT < 3) a.mixer.update(dt);
        const keep = n.group ? 40 : 60;
        if (n.dieT > keep && distCam > 40) {
          const kind = n.kind, home = n.home;
          this.remove(n);
          if (kind === "deer" || kind === "wolf" || kind === "townsfolk") this.spawn(kind, home.x, home.z);
        }
        continue;
      }
      const toP = combatPlayer ? Math.hypot(this.pos.x - p.x, this.pos.z - p.z) : 1e9;
      let speed = 0, face: number | null = null;
      n.t -= dt;

      if (n.kind === "bandit" || n.kind === "law") {
        if (n.state !== "alert" && toP < (n.kind === "law" ? 80 : 42)) {
          n.state = "alert";
          this.alarm(p, 25);
          if (n.boss) this.say("ماكس القرمزي: كرو! ظننتك ميتًا... سأصحح هذا الخطأ الآن!");
        }
        if (n.state === "alert" && combatPlayer) {
          if (toP > 130 && n.group !== "raid") n.state = "idle";
          face = Math.atan2(this.pos.x - p.x, this.pos.z - p.z);
          if (n.t <= 0) {
            n.t = 1.5 + Math.random() * 2;
            const side = (Math.random() - 0.5) * 14;
            n.goal.set(p.x + Math.cos(face) * side, 0, p.z - Math.sin(face) * side);
            if (toP > 22) n.goal.addScaledVector(V().set(Math.sin(face), 0, Math.cos(face)), Math.min(12, toP - 16));
          }
          const gd = Math.hypot(n.goal.x - p.x, n.goal.z - p.z);
          if (gd > 0.8 && n.aimT <= 0) speed = toP > 35 ? 5 : 2.8;
          n.shoot -= dt;
          if (n.shoot <= 0 && toP < 55) {
            n.shoot = (n.boss ? 0.6 : 1.7) + Math.random() * (n.boss ? 0.5 : 1.6);
            n.aimT = 0.7;
            const from = p.clone().setY(p.y + 1.5);
            const to = this.pos.clone().setY(this.pos.y + (this.mounted ? 1.2 : 1.2));
            const dir = to.clone().sub(from);
            const len = dir.length();
            dir.normalize();
            const wall = rayWorld(from, dir, len);
            const moving = this.mounted ? this.horseSpeed / 15 : this.keys.has("ShiftLeft") ? 0.6 : 0;
            const chance = Math.max(0.08, 0.7 - toP / 75 - moving * 0.35);
            const hit = wall >= len - 0.5 && Math.random() < chance;
            const end = wall < len - 0.5 ? from.clone().addScaledVector(dir, wall) : to.clone().add(V().set(hit ? 0 : (Math.random() - 0.5) * 3, hit ? 0 : (Math.random() - 0.3) * 1.5, hit ? 0 : (Math.random() - 0.5) * 3));
            n.human!.aimArm(dir);
            this.muzzle(n.human!, n.gun!, end);
            audio.play(n.boss ? "gun1" : "gun0", Math.max(0.08, 0.65 - toP / 110), n.boss ? 0.8 : 1);
            if (hit) this.hurtPlayer(n.boss ? 17 : 8 + Math.random() * 4);
            else if (Math.random() < 0.35) audio.play("ricochet", 0.25);
          }
        } else if (n.state === "idle" && n.t <= 0) {
          n.t = 3 + Math.random() * 5;
          n.goal.set(n.home.x + (Math.random() - 0.5) * 8, 0, n.home.z + (Math.random() - 0.5) * 8);
        }
        if (n.state === "idle" && Math.hypot(n.goal.x - p.x, n.goal.z - p.z) > 1) speed = 1.3;
      } else if (n.kind === "sheriff" || n.kind === "keeper") {
        if (toP < 8) face = Math.atan2(this.pos.x - p.x, this.pos.z - p.z);
        else face = 0;
      } else if (n.state === "flee") {
        if (n.t <= 0) n.state = "idle";
        const from = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
        n.goal.set(p.x + Math.sin(from) * 8, 0, p.z + Math.cos(from) * 8);
        speed = n.kind === "townsfolk" ? 5.5 : n.kind === "cow" ? 4 : 10;
      } else {
        if (n.kind === "wolf" && toP < 32) {
          n.goal.copy(this.pos);
          speed = toP > 1.8 ? 7.5 : 0;
          face = Math.atan2(this.pos.x - p.x, this.pos.z - p.z);
          n.shoot -= dt;
          if (toP < 2.3 && n.shoot <= 0) { n.shoot = 1.2; this.hurtPlayer(9); }
        } else {
          if (n.kind === "deer" && toP < (this.keys.has("AltLeft") ? 10 : 18)) { n.state = "flee"; n.t = 4; }
          if (n.t <= 0) {
            n.t = 4 + Math.random() * 8;
            const r = n.kind === "townsfolk" ? 22 : n.kind === "cow" ? 6 : 16;
            n.goal.set(n.home.x + (Math.random() - 0.5) * r * 2, 0, n.home.z + (Math.random() - 0.5) * (n.kind === "townsfolk" ? 8 : r * 2));
          }
          if (Math.hypot(n.goal.x - p.x, n.goal.z - p.z) > 1.2) speed = n.kind === "townsfolk" ? 1.5 : 1.3;
        }
      }

      if (speed > 0) {
        const want = Math.atan2(n.goal.x - p.x, n.goal.z - p.z);
        n.yaw = angLerp(n.yaw, face ?? want, dt * 6);
        const mv = n.kind === "bandit" || n.kind === "law" ? want : n.yaw;
        p.x += Math.sin(mv) * speed * dt;
        p.z += Math.cos(mv) * speed * dt;
        collide(p, n.human ? 0.4 : 0.6);
      } else if (face !== null) n.yaw = angLerp(n.yaw, face, dt * 6);
      p.y = heightAt(p.x, p.z);
      a.root.rotation.y = n.yaw;
      if (!a.root.visible) continue;

      n.aimT -= dt;
      const hitting = a.current === "HitRecieve" && (n.t % 1 > 0.6);
      if (!hitting) {
        if (n.human) {
          if (speed > 2.5) a.play("Run", false, speed / 6);
          else if (speed > 0) a.play("Walk", false, speed / 1.3);
          else a.play("Idle");
        } else {
          if (speed > 3) a.play("Gallop", false, speed / 8);
          else if (speed > 0) a.play(n.kind === "wolf" ? "Gallop" : "Walk", false, n.kind === "wolf" ? 0.4 : 1);
          else a.play(n.kind !== "wolf" && n.t % 7 > 3.5 ? "Eating" : "Idle");
        }
      }
      a.mixer.update(distCam < 120 ? dt : 0);
      if (n.gun && n.human) {
        const armed = n.state === "alert";
        n.gun.visible = armed && a.root.visible;
        if (armed && distCam < 120) {
          const dir = this.pos.clone().setY(this.pos.y + 1.1).sub(p.clone().setY(p.y + 1.45)).normalize();
          n.human.aimArm(dir);
          n.human.hand(n.gun.position);
          n.gun.lookAt(n.gun.position.clone().add(dir));
        }
      }
    }
  }

  private updateAmbientFx(dt: number) {
    for (const f of this.world.fires) {
      if (f.distanceTo(this.camera.position) > 120) continue;
      if (Math.random() < dt * 40) this.glow.emit(f, [(Math.random() - 0.5) * 0.3, 1 + Math.random(), (Math.random() - 0.5) * 0.3], Math.random() < 0.5 ? "#ff5a10" : "#ffb030", 0.55, 0.7, 0.8, -0.6, 0, 0.5);
      if (Math.random() < dt * 4) this.glow.emit(f, [(Math.random() - 0.5), 2.5, (Math.random() - 0.5)], "#ffcc60", 0.06, 1.6, 1, 0, 0, 0.4);
      if (Math.random() < dt * 5) this.smoke.emit(f.clone().setY(f.y + 1.2), [0.4, 1.4, 0.2], "#4a4440", 0.7, 3.5, 0.28, 4);
    }
    const tx = this.world.trainX();
    if (tx > -384 && tx < 415) {
      const stack = V().set(tx + 2.6, 4.8, TRACK_Z);
      if (Math.random() < dt * 18) this.smoke.emit(stack, [-2, 3, 0.4], "#6b625a", 1.6, 4, 0.55, 4);
      const d = Math.hypot(this.camera.position.x - tx, this.camera.position.z - TRACK_Z);
      this.trainSnd -= dt;
      if (this.trainSnd <= 0 && d < 160) { this.trainSnd = 14; audio.play("whistle", (1 - d / 160) * 0.7, 0.8); }
    }
    // غبار متطاير
    if (Math.random() < dt * 6) {
      const c = this.camera.position;
      const p = V().set(c.x + (Math.random() - 0.5) * 50, 0, c.z + (Math.random() - 0.5) * 50);
      p.y = heightAt(p.x, p.z) + Math.random() * 2;
      this.smoke.emit(p, [2.5, 0.2, 0.6], "#e0bd90", 1.2, 4, 0.14, 2);
    }
    // تنبيه الأفعى
    if (this.mode === "play" && Math.random() < dt * 0.008 && circles.length) audio.play("rattle", 0.15);
  }

  // ================= الخريطة والواجهة =================
  private objectivePoint(): { x: number; z: number } | null {
    const dead = (g: string) => this.npcs.find((n) => n.group === g && n.state !== "dead")?.actor.root.position;
    if (this.mission === 0) return { x: -38, z: -7.6 };
    if (this.mission === 1) return dead("camp") || PLACES.camp;
    if (this.mission === 2) {
      const carcass = this.npcs.find((n) => n.kind === "deer" && n.state === "dead" && !n.skinned);
      return carcass?.actor.root.position || PLACES.forest;
    }
    if (this.mission === 3) return dead("raid") || PLACES.town;
    if (this.mission === 4) return dead("fort") || PLACES.fort;
    return this.bounty ? dead("bounty") || null : { x: -38, z: -7.6 };
  }

  drawBigMap(c: HTMLCanvasElement) {
    const g = c.getContext("2d")!;
    const base = this.baseMap();
    g.drawImage(base, 0, 0, c.width, c.height);
    const to = (x: number, z: number): [number, number] => [((x + 400) / 800) * c.width, ((z + 400) / 800) * c.height];
    g.font = "bold 17px serif";
    g.textAlign = "center";
    g.fillStyle = "#2a1608";
    Object.values(PLACES).forEach((p) => {
      const [x, y] = to(p.x, p.z);
      g.fillText(p.name, x, y - 10);
      g.beginPath();
      g.arc(x, y, 3, 0, 7);
      g.fill();
    });
    const dot = (x: number, z: number, col: string, r: number) => {
      const [a, b] = to(x, z);
      g.fillStyle = col;
      g.beginPath();
      g.arc(a, b, r, 0, 7);
      g.fill();
    };
    const o = this.objectivePoint();
    if (o) dot(o.x, o.z, "#d9a400", 8);
    dot(this.horsePos.x, this.horsePos.z, "#6b3f1d", 5);
    dot(this.pos.x, this.pos.z, "#0d6b67", 7);
  }

  private baseMap() {
    if (this.mapBase) return this.mapBase;
    const c = document.createElement("canvas");
    c.width = c.height = 400;
    const g = c.getContext("2d")!;
    const img = g.createImageData(400, 400);
    for (let j = 0; j < 400; j++)
      for (let i = 0; i < 400; i++) {
        const x = i * 2 - 400, z = j * 2 - 400, h = heightAt(x, z);
        const shade = (h - heightAt(x - 3, z - 3)) * 14;
        let [r, gg, b] = h < -1.7 && Math.hypot(x - PLACES.lake.x, z - PLACES.lake.z) < 85 ? [96, 135, 140] : h > 8 ? [150, 100, 70] : [200, 170, 125];
        if (Math.hypot(x - PLACES.forest.x, z - PLACES.forest.z) < 120 && h >= -1.7) [r, gg, b] = [140, 145, 95];
        if (Math.abs(z - TRACK_Z) < 2.5) [r, gg, b] = [70, 50, 40];
        if (Math.abs(z) < 5 && Math.abs(x) < 90) [r, gg, b] = [120, 85, 60];
        img.data.set([r + shade, gg + shade, b + shade, 255], (j * 400 + i) * 4);
      }
    g.putImageData(img, 0, 0);
    return (this.mapBase = c);
  }

  private drawMap() {
    const c = this.minimap;
    if (!c) return;
    const g = c.getContext("2d")!;
    const W = c.width, scale = 1.35;
    g.save();
    g.clearRect(0, 0, W, W);
    g.translate(W / 2, W / 2);
    g.rotate(this.camYaw - Math.PI);
    g.scale(scale, scale);
    g.drawImage(this.baseMap(), -this.pos.x - 400, -this.pos.z - 400, 800, 800);
    const dot = (x: number, z: number, col: string, r: number) => {
      g.fillStyle = col;
      g.beginPath();
      g.arc(x - this.pos.x, z - this.pos.z, r / scale, 0, 7);
      g.fill();
    };
    for (const n of this.npcs) {
      const p = n.actor.root.position;
      if (n.state === "dead") continue;
      if (n.kind === "bandit") dot(p.x, p.z, "#b01b10", 4);
      else if (n.kind === "law") dot(p.x, p.z, "#1d3b8f", 4);
      else if (n.kind === "sheriff" || n.kind === "keeper") dot(p.x, p.z, "#fff3c4", 4);
      else if (n.kind === "deer") dot(p.x, p.z, "#5a3a1a", 2.5);
      else if (n.kind === "wolf") dot(p.x, p.z, "#777", 3);
    }
    dot(this.horsePos.x, this.horsePos.z, "#3b2211", 5);
    const o = this.objectivePoint();
    if (o) {
      let dx = o.x - this.pos.x, dz = o.z - this.pos.z;
      const d = Math.hypot(dx, dz), max = (W / 2 - 12) / scale;
      if (d > max) { dx *= max / d; dz *= max / d; }
      g.fillStyle = "#ffc400";
      g.strokeStyle = "#3a2500";
      g.beginPath();
      g.arc(dx, dz, 6 / scale, 0, 7);
      g.fill();
      g.stroke();
    }
    g.restore();
    g.save();
    g.translate(W / 2, W / 2);
    g.rotate(this.camYaw - this.yaw);
    g.fillStyle = "#fff";
    g.strokeStyle = "#000";
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(6, 7);
    g.lineTo(0, 3);
    g.lineTo(-6, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }

  private emitHud() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour % 1) * 60);
    const o = this.objectivePoint();
    const place = Object.values(PLACES).find((p) => Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 75)?.name || "البراري";
    const M = MISSIONS[this.mission];
    let obj = this.bounty ? "اقضِ على المطلوبين" : M.obj;
    if (this.mission === 2) obj += ` — ${this.hunted}/2`;
    const alive = this.npcs.filter((n) => n.group && n.group !== "law" && n.group !== "duel" && n.state !== "dead").length;
    if (alive && (this.mission === 1 || this.mission === 3 || this.mission === 4 || this.bounty)) obj += ` — متبقٍ ${alive}`;
    this.onHud({
      health: this.hp, stamina: this.stamina, focus: this.focus, horse: this.horseStam,
      weapon: this.weapon ? "بندقية" : "مسدس", ammo: this.clip[this.weapon], reserve: this.reserve[this.weapon], reloading: this.reload > 0,
      money: this.money, honor: this.honor, tonics: this.tonics, wanted: this.wanted > 0,
      objective: obj, title: M.title, prompt: this.nearInteract?.label || "",
      distance: o ? Math.round(Math.hypot(o.x - this.pos.x, o.z - this.pos.z)) : 0,
      message: this.msgT > 0 ? this.msg : null, toast: this.toastT > 0 ? this.toastS : "", subtitle: this.sub,
      clock: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, place,
      aiming: this.mouse.right || this.focusOn, hit: this.hitMark > 0 ? 1 : 0, kill: this.killMark,
      mounted: this.mounted, locked: !!document.pointerLockElement, focusOn: this.focusOn,
    });
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
