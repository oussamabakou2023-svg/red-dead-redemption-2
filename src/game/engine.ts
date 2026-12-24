import { sfx } from "./audio";
import { BOTTOM, BUILDINGS, CHAPTERS, Line, REGIONS, Step, TOP, W, WORLD, regionAt } from "./data";

export type NKind = "enemy" | "civil" | "story" | "law";
export interface Npc {
  kind: NKind;
  id: string;
  name: string;
  sprite: string;
  x: number;
  y: number;
  hp: number;
  face: number;
  cd: number;
  dead: number;
  tag: string;
  home: number;
  walk: number;
  flash: number;
  bounty?: number;
  looted?: boolean;
}
export type Species = "deer" | "bison" | "wolf" | "rabbit";
export interface Animal {
  sp: Species;
  x: number;
  y: number;
  hp: number;
  face: number;
  dead: number;
  looted: boolean;
  vx: number;
  t: number;
  angry: boolean;
  cd: number;
}
export interface Pickup {
  id: string;
  kind: "chest" | "herb";
  x: number;
  y: number;
  taken: number;
}
export interface MenuOption {
  label: string;
  sub?: string;
  disabled?: boolean;
  run: () => void;
}
export type Panel =
  | { kind: "menu"; title: string; build: () => { text: string; options: MenuOption[] } }
  | { kind: "blackjack" }
  | { kind: "fishing" }
  | { kind: "duel"; name: string; speed: number; done: (win: boolean) => void }
  | { kind: "map" }
  | { kind: "help" }
  | { kind: "card"; title: string; text: string; button: string; done?: () => void };

interface Fx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t: number;
}

const SAVE_KEY = "rdw-save-v1";
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dist = (ax: number, bx: number) => Math.abs(ax - bx);

export const freshSave = () => ({
  money: 12.5,
  chapter: 0,
  step: 0,
  free: false,
  honor: 0,
  wanted: 0,
  ammo: 36,
  clip: 6,
  food: 2,
  tonic: 1,
  meat: 0,
  pelts: 0,
  fish: 0,
  herbs: 0,
  gun: 1,
  saddle: 0,
  coat: false,
  hunted: 0,
  x: 600,
  hour: 22,
  stats: { kills: 0, bounties: 0, chests: 0, fish: 0, hunts: 0, races: 0, duels: 0, trains: 0 },
});
export type Save = ReturnType<typeof freshSave>;

export const hasSave = () => {
  try {
    return !!localStorage.getItem(SAVE_KEY);
  } catch {
    return false;
  }
};

export class Game {
  s: Save = freshSave();
  p = { x: 600, y: 470, face: 1, hp: 100, stamina: 100, eye: 100, walk: 0, moving: false, aim: 0, cd: 0, reload: 0, hurt: 0, safe: 0 };
  horse = { x: 520, y: 455, face: 1, coming: false };
  mounted = false;
  npcs: Npc[] = [];
  animals: Animal[] = [];
  pickups: Pickup[] = [];
  fx: Fx[] = [];
  cam = 0;
  keys = new Set<string>();
  deadEye = false;
  panel: Panel | null = null;
  dialog: Line[] = [];
  private dialogDone: (() => void) | null = null;
  toasts: { text: string; t: number; id: number }[] = [];
  private toastId = 0;
  private stepSpawned = "";
  train = { x: -9999, state: "away" as "away" | "coming" | "stopped" | "leaving", timer: 14, robbed: false };
  race: { time: number; target: number } | null = null;
  bounty: Npc | null = null;
  delivery: number | null = null;
  rain = 0;
  private rainTimer = 60;
  private lawTimer = 6;
  private evade = 0;
  private stepSound = 0;
  private saveTimer = 0;
  private eventTimer = 45;
  time = 0;
  shake = 0;
  onChange: () => void = () => {};

  constructor() {
    this.populate();
  }

  // ───────── إعداد العالم ─────────
  private mkNpc(kind: NKind, sprite: string, x: number, y: number, extra: Partial<Npc> = {}): Npc {
    const n: Npc = { kind, id: "", name: "", sprite, x, y, hp: 60, face: -1, cd: rnd(1, 2), dead: 0, tag: "", home: x, walk: 0, flash: 0, ...extra };
    this.npcs.push(n);
    return n;
  }

  populate() {
    this.npcs = [];
    this.mkNpc("story", "merchant", 760, 430, { id: "dan", name: "العم دان" });
    this.mkNpc("story", "sheriff", 6070, 418, { id: "sheriff", name: "الشريف هوك" });
    this.mkNpc("story", "woman", 1350, 425, { id: "cook", name: "مريم الطاهية" });
    const folk = ["woman", "merchant", "woman", "woman", "merchant", "woman"];
    folk.forEach((f, i) => this.mkNpc("civil", f, 5050 + i * 390, 405 + ((i * 37) % 100), { name: "أحد الأهالي" }));
    this.mkNpc("civil", "outlaw", 5480, 440, { id: "duelist", name: "جاك السريع" });
    this.animals = [];
    for (let i = 0; i < 16; i++) this.spawnAnimal(i);
    this.pickups = [
      ...[1900, 4300, 8100, 9500, 11800, 12250].map((x, i) => ({ id: "c" + i, kind: "chest" as const, x, y: 410 + ((i * 41) % 100), taken: 0 })),
      ...[1650, 2700, 3100, 3900, 4550, 7700, 8900, 10200, 11400].map((x, i) => ({ id: "h" + i, kind: "herb" as const, x, y: 405 + ((i * 53) % 110), taken: 0 })),
    ];
  }

  private spawnAnimal(i: number, far = false) {
    const zones: [Species, number, number][] = [
      ["deer", 2500, 4700],
      ["deer", 2500, 4700],
      ["rabbit", 1500, 4700],
      ["deer", 1500, 2400],
      ["bison", 7600, 9200],
      ["wolf", 9900, 12200],
      ["rabbit", 7500, 12000],
    ];
    const [sp, a, b] = zones[i % zones.length];
    let x = rnd(a, b);
    if (far && dist(x, this.p.x) < 800) x = x < (a + b) / 2 ? b : a;
    const hp = sp === "bison" ? 160 : sp === "wolf" ? 60 : sp === "deer" ? 40 : 10;
    this.animals.push({ sp, x, y: rnd(TOP + 6, BOTTOM - 4), hp, face: Math.random() < 0.5 ? 1 : -1, dead: 0, looted: false, vx: 0, t: rnd(0, 3), angry: false, cd: 0 });
  }

  // ───────── البداية والحفظ ─────────
  start(mode: "new" | "continue" | "free") {
    this.s = freshSave();
    if (mode === "continue") {
      try {
        const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
        if (d) this.s = { ...this.s, ...d, stats: { ...this.s.stats, ...d.stats } };
      } catch {
        /* حفظ تالف */
      }
    }
    if (mode === "free") Object.assign(this.s, { free: true, chapter: CHAPTERS.length, money: 120, x: 5300, hour: 16, food: 4, tonic: 2, ammo: 60 });
    this.populate();
    Object.assign(this.p, { x: this.s.x, y: 470, hp: 100, stamina: 100, eye: 100, face: 1, safe: 2 });
    Object.assign(this.horse, { x: this.s.x - 90, y: 455, coming: false, face: 1 });
    this.mounted = false;
    this.dialog = [];
    this.race = this.bounty = null;
    this.delivery = null;
    this.stepSpawned = "";
    this.train = { x: -9999, state: "away", timer: 14, robbed: false };
    this.cam = clamp(this.p.x - W / 2, 0, WORLD - W);
    this.panel = null;
    if (mode === "new") this.chapterCard();
    else if (mode === "free") this.panel = { kind: "card", title: "العالم المفتوح", text: "الغرب كله ملكك: اصطد، اصطد السمك، طارد المطلوبين، العب الورق، سابق بالخيل، انهب القطار.. اضغط J للدليل وM للخريطة.", button: "انطلق" };
    else this.toast("تم استرجاع رحلتك");
    this.changed();
  }

  save() {
    this.s.x = Math.round(this.p.x);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.s));
    } catch {
      /* التخزين غير متاح */
    }
  }

  changed() {
    this.onChange();
  }

  toast(text: string) {
    this.toasts.push({ text, t: 4, id: ++this.toastId });
    if (this.toasts.length > 4) this.toasts.shift();
    this.changed();
  }

  money(v: number) {
    this.s.money = Math.max(0, Math.round((this.s.money + v) * 100) / 100);
    if (v > 0) sfx.coin();
    this.changed();
  }

  open(panel: Panel | null) {
    this.panel = panel;
    this.keys.clear();
    this.changed();
  }

  say(lines: Line[], done?: () => void) {
    this.dialog = [...lines];
    this.dialogDone = done ?? null;
    this.keys.clear();
    this.changed();
  }

  nextLine() {
    this.dialog.shift();
    if (!this.dialog.length) {
      const d = this.dialogDone;
      this.dialogDone = null;
      d?.();
    }
    this.changed();
  }

  // ───────── القصة ─────────
  get step(): Step | null {
    return this.s.free ? null : (CHAPTERS[this.s.chapter]?.steps[this.s.step] ?? null);
  }

  private chapterCard() {
    const c = CHAPTERS[this.s.chapter];
    this.open({ kind: "card", title: c.title, text: c.intro, button: "ابدأ الفصل" });
  }

  completeStep() {
    const st = this.step;
    if (!st) return;
    const finish = () => {
      if (st.reward) {
        this.money(st.reward);
        this.toast(`حصلت على ${st.reward}$`);
      }
      this.s.step++;
      this.s.hunted = 0;
      if (this.s.step >= CHAPTERS[this.s.chapter].steps.length) {
        this.s.chapter++;
        this.s.step = 0;
        sfx.win();
        if (this.s.chapter >= CHAPTERS.length) {
          this.s.free = true;
          this.open({
            kind: "card",
            title: "النهاية.. وبداية جديدة",
            text: "أنقذ آرثر عائلته وأنهى حكم الأفعى. الآن انفتح العالم كله أمامك: المطلوبون، سباقات الخيل، الورق، المبارزات، الصيد، الكنوز، سطو القطار والبنك.. عِش حياة الغرب كما تشاء.",
            button: "تجوّل في العالم المفتوح",
          });
        } else this.chapterCard();
      }
      this.save();
      this.changed();
    };
    this.stepSpawned = "";
    if (st.after) this.say(st.after, finish);
    else finish();
  }

  private updateStory() {
    const st = this.step;
    if (!st) return;
    const key = `${this.s.chapter}.${this.s.step}`;
    if (this.stepSpawned !== key) {
      this.stepSpawned = key;
      this.npcs = this.npcs.filter((n) => n.kind !== "enemy" || n === this.bounty);
      if (st.spawn) this.spawnGang(st.spawn.x, st.spawn.n, st.spawn.hp, st.spawn.tag);
      if (st.cond.type === "talk" && st.cond.id === "victor") this.mkNpc("story", "bandit", 9300, 460, { id: "victor", name: "فيكتور الأفعى" });
      if (this.s.chapter === 3 && this.s.step > 1) Object.assign(this.train, { x: 11000, state: "stopped" });
      else if (this.s.chapter === 3 && this.s.step === 1 && this.train.state !== "coming") Object.assign(this.train, { x: 9500, state: "coming" });
    }
    const c = st.cond;
    if (c.type === "mount" && this.mounted) this.completeStep();
    else if (c.type === "reach" && this.p.x >= c.x) this.completeStep();
    else if (c.type === "kill" && !this.npcs.some((n) => n.tag === c.tag && !n.dead)) this.completeStep();
    else if (c.type === "hunt" && this.s.hunted >= c.count) this.completeStep();
    else if (c.type === "duel") {
      this.open({
        kind: "duel",
        name: "فيكتور الأفعى",
        speed: 750,
        done: (win) => {
          this.open(null);
          if (win) {
            const v = this.npcs.find((n) => n.id === "victor");
            if (v) v.dead = 0.01;
            this.s.stats.duels++;
            this.completeStep();
          } else {
            this.toast("كان أسرع منك.. حاول مجدداً");
            this.open({ kind: "card", title: "سقط آرثر", text: "انتظر كلمة «اسحب!» ثم أطلق بأسرع ما يمكن.", button: "إعادة المبارزة" });
          }
        },
      });
    }
  }

  spawnGang(x: number, n: number, hp: number, tag: string, sprite?: string) {
    for (let i = 0; i < n; i++)
      this.mkNpc("enemy", sprite ?? (i % 2 ? "outlaw" : "bandit"), x + i * 110 + rnd(-30, 30), rnd(TOP + 10, BOTTOM - 10), { hp, tag, name: "خارج عن القانون", cd: rnd(1.2, 3) });
  }

  // ───────── التفاعل ─────────
  interaction(): { label: string; run: () => void } | null {
    const x = this.p.x;
    const st = this.step;
    for (const a of this.animals)
      if (a.dead && !a.looted && dist(a.x, x) < 70)
        return { label: "اسلخ الفريسة", run: () => this.skin(a) };
    for (const n of this.npcs) {
      if (n.dead) {
        if (n.kind === "enemy" && !n.looted && dist(n.x, x) < 50)
          return {
            label: "فتّش الجثة",
            run: () => {
              n.looted = true;
              const m = Math.round(rnd(1, 9) * 4) / 4;
              this.money(m);
              this.s.ammo += 4;
              this.toast(`وجدت ${m}$ وذخيرة`);
            },
          };
        continue;
      }
      if (dist(n.x, x) > 80) continue;
      if (n.kind === "story") return { label: `تحدّث مع ${n.name}`, run: () => this.talk(n) };
      if (n.id === "duelist") return { label: "تحدَّ جاك السريع لمبارزة ($10)", run: () => this.startDuel(n) };
      if (n.kind === "civil" && !this.mounted)
        return {
          label: "ألقِ التحية",
          run: () => {
            const l = ["يوم جميل يا غريب!", "سمعت أن قطار الأخدود يحمل ذهباً..", "احذر الذئاب قرب الأخدود الأحمر.", "في الحانة لعبة ورق لمن يملك المال.", "يقولون إن هناك صناديق مدفونة في البرية."];
            this.say([{ who: n.name, text: l[Math.floor(Math.random() * l.length)] }]);
            this.s.honor = Math.min(100, this.s.honor + 1);
          },
        };
    }
    for (const k of this.pickups)
      if (!k.taken && dist(k.x, x) < 55)
        return {
          label: k.kind === "chest" ? "افتح صندوق الكنز" : "اقطف العشبة",
          run: () => {
            k.taken = this.time;
            if (k.kind === "chest") {
              const m = Math.round(rnd(20, 70));
              this.money(m);
              this.s.stats.chests++;
              this.toast(`كنز! ${m}$`);
            } else {
              this.s.herbs++;
              this.toast("جمعت عشبة طبية");
            }
          },
        };
    if (dist(x, 900) < 70) return { label: "نار المخيم (طبخ / نوم)", run: () => this.campMenu() };
    if (dist(x, 3300) < 90) return { label: "صيد السمك", run: () => this.open({ kind: "fishing" }) };
    if (dist(x, 10700) < 60) return { label: "اسحب ذراع الإشارة", run: () => this.pullLever() };
    if (this.train.state === "stopped" && dist(x, 10950) < 220) {
      if (st?.cond.type === "use" && st.cond.id === "train") return { label: "اقتحم القطار", run: () => this.completeStep() };
      if (this.s.free && !this.train.robbed && !this.npcs.some((n) => n.tag === "train" && !n.dead)) return { label: "انهب القطار", run: () => this.robTrain() };
    }
    if (this.delivery !== null && dist(x, this.delivery) < 90)
      return {
        label: "سلّم الطرد",
        run: () => {
          this.delivery = null;
          this.money(30);
          this.s.honor += 4;
          this.toast("تم التسليم: 30$");
        },
      };
    for (const b of BUILDINGS)
      if (dist(b.x, x) < 100) return { label: `ادخل ${b.label}`, run: () => this.building(b.id) };
    return null;
  }

  interact() {
    const i = this.interaction();
    if (i) i.run();
    this.changed();
  }

  private talk(n: Npc) {
    n.face = this.p.x < n.x ? -1 : 1;
    const st = this.step;
    if (st?.cond.type === "talk" && st.cond.id === n.id) return this.completeStep();
    if (n.id === "sheriff") return this.building("jail");
    const lines: Record<string, string> = {
      dan: this.s.free ? "استمتع بحريتك يا بني.. لكن عُد للعشاء." : "لا وقت للدردشة، أنجز مهمتك.",
      cook: "إن جلبت لي لحماً، اطبخه على النار.. سيعيد لك قوتك.",
      victor: "...",
    };
    this.say([{ who: n.name, text: lines[n.id] ?? "مرحباً." }]);
  }

  private skin(a: Animal) {
    a.looted = true;
    const meat = a.sp === "bison" ? 4 : a.sp === "rabbit" ? 1 : 2;
    this.s.meat += meat;
    this.s.pelts += a.sp === "rabbit" ? 0 : 1;
    this.s.stats.hunts++;
    if (a.sp === "deer") this.s.hunted++;
    this.toast(`+${meat} لحم${a.sp === "rabbit" ? "" : " +1 فرو"}`);
  }

  private menu(title: string, build: () => { text: string; options: MenuOption[] }) {
    this.open({ kind: "menu", title, build });
  }

  private buy(cost: number, run: () => void) {
    return () => {
      if (this.s.money < cost) return this.toast("لا تملك مالاً كافياً");
      this.money(-cost);
      sfx.coin();
      run();
      this.changed();
    };
  }

  campMenu() {
    const st = this.step;
    if (st?.cond.type === "use" && st.cond.id === "fire") {
      this.s.food += Math.max(2, this.s.meat);
      this.s.meat = 0;
      this.toast("طبخت وليمة للمخيم");
      return this.completeStep();
    }
    this.menu("نار المخيم", () => ({
      text: `اللحم: ${this.s.meat} | السمك: ${this.s.fish} | الأعشاب: ${this.s.herbs} | الوجبات: ${this.s.food}`,
      options: [
        {
          label: "اطبخ كل اللحم والسمك",
          disabled: !(this.s.meat + this.s.fish),
          run: () => {
            this.s.food += this.s.meat + this.s.fish;
            this.s.meat = this.s.fish = 0;
            this.toast("طعام شهي جاهز");
          },
        },
        {
          label: "اصنع دواءً (عشبتان)",
          disabled: this.s.herbs < 2,
          run: () => {
            this.s.herbs -= 2;
            this.s.tonic++;
            this.toast("صنعت دواءً");
          },
        },
        { label: "نَم حتى الصباح", run: () => this.sleep(8) },
        { label: "استرح حتى الليل", run: () => this.sleep(21) },
      ],
    }));
  }

  private sleep(h: number) {
    this.s.hour = h;
    this.p.hp = this.p.stamina = this.p.eye = 100;
    this.save();
    this.open(null);
    this.toast("استيقظت بنشاط. تم حفظ اللعبة.");
  }

  private building(id: string) {
    if (id === "store")
      this.menu("المتجر العام", () => ({
        text: `رصيدك ${this.s.money.toFixed(2)}$ — الذخيرة ${this.s.ammo}`,
        options: [
          { label: "ذخيرة ×24", sub: "4$", run: this.buy(4, () => (this.s.ammo += 24)) },
          { label: "وجبة معلّبة", sub: "2$", run: this.buy(2, () => this.s.food++) },
          { label: "دواء الحياة", sub: "6$", run: this.buy(6, () => this.s.tonic++) },
          { label: "مسدس محسّن (ضرر أعلى)", sub: this.s.gun > 1 ? "مملوك" : "85$", disabled: this.s.gun > 1, run: this.buy(85, () => (this.s.gun = 2)) },
          { label: "معطف جلدي (يقلل الضرر)", sub: this.s.coat ? "مملوك" : "60$", disabled: this.s.coat, run: this.buy(60, () => (this.s.coat = true)) },
          {
            label: "بِع اللحم والفرو والسمك",
            sub: `+${this.s.meat * 2 + this.s.pelts * 6 + this.s.fish * 3}$`,
            disabled: !(this.s.meat + this.s.pelts + this.s.fish),
            run: () => {
              this.money(this.s.meat * 2 + this.s.pelts * 6 + this.s.fish * 3);
              this.s.meat = this.s.pelts = this.s.fish = 0;
            },
          },
          {
            label: "وظيفة ساعي البريد",
            sub: "أجر 30$",
            disabled: this.delivery !== null,
            run: () => {
              this.delivery = [900, 3300, 8400, 11600][Math.floor(Math.random() * 4)];
              this.open(null);
              this.toast("سلّم الطرد إلى النقطة الصفراء على الخريطة");
            },
          },
        ],
      }));
    else if (id === "saloon")
      this.menu("الحانة", () => ({
        text: "بيانو قديم، دخان، ورجال يقامرون..",
        options: [
          { label: "لعبة البلاك جاك", run: () => this.open({ kind: "blackjack" }) },
          { label: "مشروب ساخن (يملأ عين الموت)", sub: "1$", run: this.buy(1, () => (this.p.eye = 100)) },
          { label: "طبق يخنة", sub: "3$", run: this.buy(3, () => (this.p.hp = this.p.stamina = 100)) },
          { label: "استأجر غرفة ونَم", sub: "5$", run: this.buy(5, () => this.sleep(8)) },
        ],
      }));
    else if (id === "jail")
      this.menu("مكتب الشريف", () => ({
        text: this.s.wanted > 0 ? `أنت مطلوب! الغرامة ${this.s.wanted}$` : `مطلوبون قبضت عليهم: ${this.s.stats.bounties}`,
        options: [
          {
            label: "خذ مهمة «مطلوب»",
            sub: this.s.free ? "مكافأة مجزية" : "بعد القصة",
            disabled: !this.s.free || !!this.bounty,
            run: () => this.takeBounty(),
          },
          {
            label: "ادفع الغرامة",
            sub: `${this.s.wanted}$`,
            disabled: !this.s.wanted,
            run: this.buy(this.s.wanted, () => {
              this.s.wanted = 0;
              this.npcs = this.npcs.filter((n) => n.kind !== "law");
            }),
          },
        ],
      }));
    else if (id === "bank")
      this.menu("البنك", () => ({
        text: "الصرّاف يبتسم لك بحذر..",
        options: [
          {
            label: "🔫 اسطُ على البنك",
            sub: this.s.free ? "خطر!" : "بعد القصة",
            disabled: !this.s.free,
            run: () => {
              this.money(Math.round(rnd(90, 180)));
              this.s.wanted += 80;
              this.s.honor -= 20;
              this.spawnGang(this.p.x + 350, 3, 60, "law-bank", "sheriff");
              this.open(null);
              this.toast("سطوت على البنك! رجال القانون قادمون");
            },
          },
          {
            label: "تبرّع للأيتام",
            sub: "20$",
            run: this.buy(20, () => {
              this.s.honor = Math.min(100, this.s.honor + 10);
              this.toast("ارتفع شرفك");
            }),
          },
        ],
      }));
    else
      this.menu("الإسطبل", () => ({
        text: "خيول أصيلة وسباقات.",
        options: [
          { label: "سرج سباق (حصان أسرع)", sub: this.s.saddle ? "مملوك" : "70$", disabled: !!this.s.saddle, run: this.buy(70, () => (this.s.saddle = 1)) },
          {
            label: "سباق الخيل إلى الأخدود",
            sub: "رسوم 10$ — الجائزة 45$",
            disabled: !!this.race,
            run: this.buy(10, () => {
              this.race = { time: 14, target: 11500 };
              this.mounted = true;
              this.p.x = 7060;
              this.open(null);
              this.toast("انطلق شرقاً! لديك 14 ثانية — استخدم Shift");
              this.p.stamina = 100;
            }),
          },
        ],
      }));
  }

  private takeBounty() {
    const names = ["بيلي ذو الندبة", "ريد الأعور", "سام المتوحش", "كلاي الثعلب", "موراي الجزار"];
    const i = this.s.stats.bounties % names.length;
    const x = [3600, 8300, 10400, 11900, 2000][Math.floor(Math.random() * 5)];
    this.spawnGang(x + 80, 2, 60, "gang");
    this.bounty = this.mkNpc("enemy", "bandit", x, 460, { hp: 140, name: names[i], tag: "bounty", bounty: 40 + i * 15 });
    this.open(null);
    this.say([{ who: "الشريف هوك", text: `المطلوب: ${names[i]} في ${regionAt(x).name}. المكافأة ${this.bounty.bounty}$. علامته على خريطتك.` }]);
  }

  private startDuel(n: Npc) {
    if (this.s.money < 10) return this.toast("تحتاج 10$ للرهان");
    this.open({
      kind: "duel",
      name: n.name,
      speed: Math.max(320, 520 - this.s.stats.duels * 25),
      done: (win) => {
        this.open(null);
        if (win) {
          this.s.stats.duels++;
          this.money(10);
          this.toast("فزت بالمبارزة! +10$");
        } else {
          this.money(-10);
          this.p.hp = Math.max(15, this.p.hp - 40);
          this.toast("خسرت المبارزة -10$");
        }
      },
    });
  }

  private pullLever() {
    const st = this.step;
    if (this.train.state !== "away") return this.toast("القطار هنا بالفعل");
    if (!this.s.free && !(st?.cond.type === "use" && st.cond.id === "lever")) return this.toast("ليس بعد.. لا داعي لإيقاف القطار الآن");
    Object.assign(this.train, { x: 9500, state: "coming", robbed: false });
    sfx.train();
    this.toast("الإشارة حمراء.. القطار قادم!");
    if (st?.cond.type === "use" && st.cond.id === "lever") this.completeStep();
  }

  private robTrain() {
    this.spawnGang(10650, 4, 60, "train", "sheriff");
    this.train.robbed = true;
    this.s.wanted += 40;
    this.s.honor -= 10;
    this.s.stats.trains++;
    const m = Math.round(rnd(100, 200));
    this.money(m);
    this.toast(`نهبت ${m}$! الحرس يهاجمون`);
  }

  // ───────── أوامر اللاعب ─────────
  toggleMount() {
    if (this.mounted) {
      this.mounted = false;
      this.horse.x = this.p.x - this.p.face * 20;
      this.horse.y = this.p.y - 8;
      this.horse.face = this.p.face;
    } else if (dist(this.horse.x, this.p.x) < 110) {
      this.mounted = true;
      this.p.y = this.horse.y;
      this.horse.coming = false;
    } else this.whistle();
    this.changed();
  }

  whistle() {
    if (this.mounted) return;
    sfx.whistle();
    if (dist(this.horse.x, this.p.x) > 900) this.horse.x = this.p.x - this.p.face * 600;
    this.horse.coming = true;
  }

  useFood() {
    if (!this.s.food) return this.toast("لا يوجد طعام");
    if (this.p.hp >= 100 && this.p.stamina >= 100) return;
    this.s.food--;
    this.p.hp = Math.min(100, this.p.hp + 40);
    this.p.stamina = 100;
    this.toast("أكلت وجبة");
  }

  useTonic() {
    if (!this.s.tonic) return this.toast("لا يوجد دواء");
    this.s.tonic--;
    this.p.hp = 100;
    this.p.eye = 100;
    this.toast("شربت الدواء");
  }

  toggleDeadEye() {
    this.deadEye = !this.deadEye && this.p.eye > 5;
    this.changed();
  }

  reload() {
    if (this.p.reload > 0 || this.s.clip >= 6 || !this.s.ammo) return;
    this.p.reload = 1.1;
    sfx.reload();
  }

  get gunPos() {
    return this.mounted ? { x: this.p.x + this.p.face * 30, y: this.p.y - 112 } : { x: this.p.x + this.p.face * 52, y: this.p.y - 100 };
  }

  shoot(at?: { x: number; y: number }) {
    const p = this.p;
    if (this.panel || this.dialog.length || p.cd > 0 || p.reload > 0) return;
    if (this.s.clip <= 0) {
      sfx.empty();
      if (!this.s.ammo) this.toast("نفدت الذخيرة! اشترِ من المتجر");
      this.reload();
      return;
    }
    type T = { n?: Npc; a?: Animal; x: number; y: number };
    const targets: T[] = [
      ...this.npcs.filter((n) => !n.dead).map((n) => ({ n, x: n.x, y: n.y - 70 })),
      ...this.animals.filter((a) => !a.dead).map((a) => ({ a, x: a.x, y: a.y - (a.sp === "rabbit" ? 20 : 55) })),
    ];
    let hit: T | undefined;
    if (at) {
      p.face = at.x >= p.x ? 1 : -1;
      hit = targets
        .filter((t) => Math.abs(t.x - at.x) < (t.a?.sp === "bison" ? 90 : t.a ? 55 : 32) && Math.abs(t.y - at.y) < (t.a ? 55 : 75))
        .sort((a, b) => Math.abs(a.x - at.x) - Math.abs(b.x - at.x))[0];
    } else {
      // تصويب تلقائي: الأعداء أولاً ثم الحيوانات، دون المدنيين
      const ahead = targets.filter((t) => (t.x - p.x) * p.face > 0 && dist(t.x, p.x) < 560 && (!t.n || t.n.kind === "enemy" || t.n.kind === "law"));
      ahead.sort((a, b) => (a.n ? 0 : 1000) + dist(a.x, p.x) - ((b.n ? 0 : 1000) + dist(b.x, p.x)));
      hit = ahead[0];
    }
    this.s.clip--;
    p.cd = 0.32;
    p.aim = 0.45;
    sfx.shot();
    this.shake = 4;
    const g = this.gunPos;
    const end = hit ? { x: hit.x, y: hit.y } : at ?? { x: g.x + p.face * 600, y: g.y };
    this.fx.push({ x1: g.x, y1: g.y, x2: end.x, y2: end.y, t: 0.12 });
    const dmg = (this.s.gun > 1 ? 55 : 34) * (this.deadEye ? 1.6 : 1);
    if (hit?.n) this.hurtNpc(hit.n, dmg);
    if (hit?.a) this.hurtAnimal(hit.a, dmg);
    // إطلاق النار يفزع الحيوانات
    for (const a of this.animals) if (!a.dead && dist(a.x, p.x) < 500 && (a.sp === "deer" || a.sp === "rabbit")) a.vx = Math.sign(a.x - p.x || 1) * (a.sp === "deer" ? 150 : 170);
    if (this.s.clip === 0) this.reload();
    this.changed();
  }

  private hurtNpc(n: Npc, dmg: number) {
    if (n.kind === "story") return this.toast("لن تقتل هذا الشخص!");
    n.hp -= dmg;
    n.flash = 0.15;
    if (n.kind === "civil") {
      this.s.wanted += n.hp <= 0 ? 50 : 15;
      this.s.honor -= 15;
      this.toast("جريمة! أصبحت مطلوباً");
    }
    if (n.hp <= 0) {
      n.dead = 0.01;
      if (n.kind === "enemy") this.s.stats.kills++;
      if (n.kind === "law") {
        this.s.wanted += 20;
        this.s.honor -= 5;
      }
      if (n === this.bounty) {
        this.money(n.bounty!);
        this.s.stats.bounties++;
        this.s.honor += 8;
        this.toast(`قُضي على ${n.name}! +${n.bounty}$`);
        sfx.win();
        this.bounty = null;
      }
    }
  }

  private hurtAnimal(a: Animal, dmg: number) {
    a.hp -= dmg;
    if (a.hp <= 0) {
      a.dead = 0.01;
      a.vx = 0;
      this.toast("أصبت الفريسة! اقترب واسلخها");
    } else if (a.sp === "bison" || a.sp === "wolf") a.angry = true;
    else a.vx = Math.sign(a.x - this.p.x || 1) * 150;
  }

  damage(v: number) {
    if (this.p.safe > 0) return;
    this.p.hp -= v * (this.s.coat ? 0.65 : 1);
    this.p.hurt = 0.3;
    this.shake = 7;
    sfx.hurt();
    if (this.p.hp <= 0) this.die();
  }

  private die() {
    const lost = Math.round(this.s.money * 0.1 * 100) / 100;
    this.p.hp = 0;
    this.open({
      kind: "card",
      title: "لقد متّ",
      text: `خسرت ${lost}$ على الطريق. ستعود من جديد.`,
      button: "انهض",
      done: () => {
        this.money(-lost);
        const st = this.step;
        const x = st?.spawn ? st.spawn.x - 520 : this.s.free ? (this.p.x > 4800 ? 5300 : 700) : Math.max(300, this.p.x - 600);
        Object.assign(this.p, { x, y: 470, hp: 100, eye: 100, stamina: 100, safe: 3 });
        this.horse.x = x - 80;
        this.mounted = false;
        this.stepSpawned = "";
        this.s.wanted = 0;
        this.npcs = this.npcs.filter((n) => n.kind !== "law" && n.kind !== "enemy");
        this.bounty = this.race = null;
        this.animals.forEach((a) => (a.angry = false));
        this.cam = clamp(x - W / 2, 0, WORLD - W);
      },
    });
  }

  travel(x: number) {
    if (this.npcs.some((n) => n.kind === "enemy" && !n.dead && dist(n.x, this.p.x) < 600)) return this.toast("لا يمكنك السفر أثناء القتال");
    this.p.x = x;
    this.horse.x = x - 80;
    this.cam = clamp(x - W / 2, 0, WORLD - W);
    this.s.hour = (this.s.hour + 3) % 24;
    this.race = null;
    this.open(null);
    this.toast(`وصلت إلى ${regionAt(x).name}`);
  }

  // ───────── التحديث ─────────
  update(rawDt: number) {
    for (const t of this.toasts) t.t -= rawDt;
    if (this.toasts.length && this.toasts[0].t <= 0) {
      this.toasts.shift();
      this.changed();
    }
    if (this.panel || this.dialog.length) return;
    const p = this.p;
    if (this.deadEye) {
      p.eye -= rawDt * 22;
      if (p.eye <= 0) {
        p.eye = 0;
        this.deadEye = false;
      }
    }
    const dt = this.deadEye ? rawDt * 0.3 : rawDt;
    this.time += dt;
    this.s.hour = (this.s.hour + dt / 25) % 24;
    this.shake = Math.max(0, this.shake - rawDt * 20);
    p.cd -= rawDt;
    p.aim -= dt;
    p.hurt -= dt;
    p.safe -= dt;
    if (p.reload > 0) {
      p.reload -= rawDt;
      if (p.reload <= 0) {
        const n = Math.min(6 - this.s.clip, this.s.ammo);
        this.s.clip += n;
        this.s.ammo -= n;
      }
    }
    const k = (c: string[]) => c.some((x) => this.keys.has(x));
    let dx = (k(["KeyD", "ArrowRight"]) ? 1 : 0) - (k(["KeyA", "ArrowLeft"]) ? 1 : 0);
    const dy = (k(["KeyS", "ArrowDown"]) ? 1 : 0) - (k(["KeyW", "ArrowUp"]) ? 1 : 0);
    const sprint = k(["ShiftLeft", "ShiftRight"]) && p.stamina > 1 && (dx || dy);
    const speed = this.mounted ? (sprint ? 560 : 350) * (this.s.saddle ? 1.18 : 1) : sprint ? 260 : 150;
    p.stamina = clamp(p.stamina + rawDt * (sprint ? (this.mounted ? -9 : -18) : 14), 0, 100);
    p.moving = !!(dx || dy);
    if (dx) p.face = dx;
    p.x = clamp(p.x + dx * speed * rawDt * (this.deadEye ? 0.5 : 1), 60, WORLD - 60);
    p.y = clamp(p.y + dy * 90 * rawDt, TOP, BOTTOM);
    if (p.moving) {
      p.walk += rawDt * (this.mounted ? (sprint ? 12 : 8) : sprint ? 11 : 7);
      this.stepSound -= rawDt;
      if (this.stepSound <= 0) {
        if (this.mounted) sfx.hoof();
        else sfx.step();
        this.stepSound = this.mounted ? (sprint ? 0.14 : 0.22) : sprint ? 0.25 : 0.4;
      }
    } else p.walk = 0;

    if (this.mounted) Object.assign(this.horse, { x: p.x, y: p.y, face: p.face });
    else if (this.horse.coming) {
      const d = p.x - this.horse.x;
      this.horse.face = Math.sign(d) || 1;
      if (Math.abs(d) < 70) this.horse.coming = false;
      else {
        this.horse.x += Math.sign(d) * 500 * dt;
        this.horse.y += (p.y - 8 - this.horse.y) * dt * 3;
      }
    }

    if (p.hp < 100 && p.hurt < -4) p.hp = Math.min(100, p.hp + dt * 4);
    if (!this.deadEye) p.eye = Math.min(100, p.eye + dt * 2.5);

    this.updateNpcs(dt);
    if (this.panel) return;
    this.updateAnimals(dt);
    this.updateWorld(dt);
    this.updateStory();

    this.cam += (clamp(p.x - W / 2 + p.face * 110, 0, WORLD - W) - this.cam) * Math.min(1, rawDt * 4);
    this.fx = this.fx.filter((f) => (f.t -= rawDt) > 0);
  }

  private updateNpcs(dt: number) {
    const p = this.p;
    for (const n of this.npcs) {
      n.flash -= dt;
      if (n.dead) {
        n.dead += dt;
        continue;
      }
      const d = p.x - n.x;
      if (n.kind === "enemy" || n.kind === "law") {
        if (Math.abs(d) > 700) continue;
        n.face = Math.sign(d) || 1;
        const want = 300;
        let mv = 0;
        if (Math.abs(d) > want + 80) mv = n.face;
        else if (Math.abs(d) < 130) mv = -n.face;
        n.x += mv * 70 * dt;
        n.y += clamp(p.y - n.y, -1, 1) * 18 * dt;
        n.walk = mv ? n.walk + dt * 7 : 0;
        n.cd -= dt;
        if (n.cd <= 0 && Math.abs(d) < 520) {
          n.cd = rnd(1.6, 3.2);
          const chance = (p.moving ? 0.28 : 0.5) * (this.mounted ? 0.7 : 1);
          const hit = Math.random() < chance;
          this.fx.push({ x1: n.x + n.face * 45, y1: n.y - 95, x2: p.x + (hit ? 0 : -n.face * 200), y2: p.y - (hit ? 70 : rnd(30, 180)), t: 0.14 });
          sfx.enemyShot();
          if (hit) this.damage(n.tag === "bounty" ? 14 : 9);
          if (this.panel) return;
        }
      } else if (n.kind === "civil" && !n.id) {
        const t = Math.sin(this.time * 0.25 + n.home);
        const mv = Math.abs(t) > 0.55 ? Math.sign(t) : 0;
        n.x += mv * 30 * dt;
        if (mv) n.face = mv;
        n.walk = mv ? n.walk + dt * 5 : 0;
      } else if (Math.abs(d) < 200) n.face = Math.sign(d) || 1;
    }
    // إزالة الجثث القديمة
    this.npcs = this.npcs.filter((n) => !n.dead || n.dead < 30 || n.kind === "story");
    this.npcs.forEach((n) => {
      if (n.kind === "civil" && n.dead > 29) {
        n.dead = 0;
        n.hp = 60;
      }
    });
  }

  private updateAnimals(dt: number) {
    const p = this.p;
    for (const a of this.animals) {
      if (a.dead) {
        a.dead += dt;
        continue;
      }
      const d = p.x - a.x;
      a.t -= dt;
      a.cd -= dt;
      if (a.sp === "wolf" && Math.abs(d) < 260 && this.p.safe <= 0) a.angry = true;
      if (a.angry) {
        a.vx = Math.abs(d) > 40 ? Math.sign(d) * (a.sp === "wolf" ? 170 : 130) : 0;
        a.y += clamp(p.y - a.y, -1, 1) * 40 * dt;
        if (Math.abs(d) < 60 && a.cd <= 0) {
          a.cd = 1.3;
          this.damage(a.sp === "wolf" ? 10 : 18);
        }
        if (Math.abs(d) > 700) a.angry = false;
      } else if ((a.sp === "deer" || a.sp === "rabbit") && Math.abs(d) < (this.mounted || this.keys.has("ShiftLeft") ? 260 : 150) && p.moving) {
        a.vx = -Math.sign(d) * (a.sp === "deer" ? 140 : 165);
        a.t = 2;
      } else if (a.t <= 0) {
        a.t = rnd(2, 5);
        a.vx = Math.random() < 0.5 ? 0 : rnd(-30, 30);
      }
      a.x += a.vx * dt;
      if (a.x < 1200 || a.x > WORLD - 100) a.vx *= -1;
      a.x = clamp(a.x, 1200, WORLD - 100);
      if (a.x > 4750 && a.x < 7450) a.vx = a.x < 6100 ? -60 : 60;
      if (a.vx) a.face = Math.sign(a.vx);
    }
    const before = this.animals.length;
    this.animals = this.animals.filter((a) => !(a.dead && (a.dead > 40 || (a.looted && dist(a.x, p.x) > 500))));
    for (let i = this.animals.length; i < before; i++) this.spawnAnimal(Math.floor(rnd(0, 7)), true);
  }

  private updateWorld(dt: number) {
    const p = this.p;
    const t = this.train;
    const storyTrain = !this.s.free && this.s.chapter === 3 && this.s.step > 0;
    if (t.state === "away") {
      t.timer -= dt;
      if (t.timer <= 0 && !(this.step?.cond.type === "use" && this.step.cond.id === "lever")) {
        t.x = 6800;
        t.state = "leaving";
        t.timer = 45;
        if (dist(p.x, 9500) < 1800) sfx.train();
      }
    } else if (t.state === "coming") {
      t.x += Math.max(50, Math.min(420, (11000 - t.x) * 0.9)) * dt;
      if (t.x >= 10990) {
        t.state = "stopped";
        t.timer = 40;
      }
    } else if (t.state === "stopped") {
      if (!storyTrain) t.timer -= dt;
      if (t.timer <= 0) t.state = "leaving";
    } else {
      t.x += 320 * dt;
      if (t.x > WORLD + 1800) Object.assign(t, { state: "away", x: -9999, timer: 35 });
    }

    if (this.race) {
      this.race.time -= dt;
      if (p.x >= this.race.target && this.mounted) {
        this.race = null;
        this.s.stats.races++;
        this.money(45);
        sfx.win();
        this.toast("فزت بالسباق! +45$");
      } else if (this.race.time <= 0) {
        this.race = null;
        this.toast("خسرت السباق..");
      }
    }

    // رجال القانون
    if (this.s.wanted > 0) {
      this.lawTimer -= dt;
      const law = this.npcs.filter((n) => (n.kind === "law" || (n.sprite === "sheriff" && n.kind === "enemy")) && !n.dead && dist(n.x, p.x) < 900);
      if (this.lawTimer <= 0 && law.length < 2 && p.x > 4000) {
        this.lawTimer = 9;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.mkNpc("law", "sheriff", p.x + side * 620, rnd(TOP + 10, BOTTOM - 10), { hp: 60, name: "رجل القانون" });
      }
      this.evade = law.length === 0 ? this.evade + dt : 0;
      if (this.evade > 25 || (p.x < 2400 && this.evade > 6)) {
        this.s.wanted = 0;
        this.npcs = this.npcs.filter((n) => n.kind !== "law");
        this.toast("أفلتَّ من القانون");
      }
    } else if (this.npcs.some((n) => n.kind === "law" && !n.dead)) this.npcs = this.npcs.filter((n) => n.kind !== "law" || !!n.dead);

    // أحداث عشوائية في العالم المفتوح
    if (this.s.free) {
      this.eventTimer -= dt;
      if (this.eventTimer <= 0) {
        this.eventTimer = rnd(60, 100);
        const away = regionAt(p.x).bg !== "town" && !this.npcs.some((n) => n.kind === "enemy" && !n.dead);
        if (away) {
          this.spawnGang(clamp(p.x + p.face * 650, 200, WORLD - 400), 2 + Math.floor(rnd(0, 2)), 55, "ambush");
          this.toast("⚠ كمين من قطاع الطرق!");
        }
      }
    }
    for (const k of this.pickups) if (k.taken && this.time - k.taken > 150 && dist(k.x, p.x) > 1000) k.taken = 0;

    this.rainTimer -= dt;
    if (this.rainTimer <= 0) {
      this.rain = this.rain ? 0 : 1;
      this.rainTimer = this.rain ? 30 : rnd(90, 180);
    }
    this.saveTimer += dt;
    if (this.saveTimer > 10) {
      this.saveTimer = 0;
      if (!this.npcs.some((n) => n.kind === "enemy" && !n.dead && dist(n.x, p.x) < 600)) this.save();
    }
  }

  get objective(): { text: string; x: number } | null {
    if (this.race) return { text: `السباق: ${Math.ceil(this.race.time)} ث`, x: this.race.target };
    if (this.bounty) return { text: `اقضِ على ${this.bounty.name}`, x: this.bounty.x };
    if (this.delivery !== null) return { text: "سلّم الطرد", x: this.delivery };
    const st = this.step;
    if (!st) return null;
    let text = st.text;
    if (st.cond.type === "hunt") text += ` (${this.s.hunted}/${st.cond.count})`;
    if (st.cond.type === "kill") {
      const tag = st.cond.tag;
      const left = this.npcs.filter((n) => n.tag === tag && !n.dead).length;
      text += ` — بقي ${left}`;
    }
    return { text, x: st.x };
  }

  get regionName() {
    return REGIONS.find((r) => this.p.x < r.to)?.name ?? "";
  }
}
