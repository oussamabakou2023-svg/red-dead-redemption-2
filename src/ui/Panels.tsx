import { useEffect, useRef, useState, type ReactNode } from "react";
import { sfx } from "../game/audio";
import { CHAPTERS, REGIONS, WORLD } from "../game/data";
import type { Game, Panel } from "../game/engine";

export function Btn({ children, onClick, disabled, className = "" }: { children: ReactNode; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      disabled={disabled}
      onClick={(e) => {
        e.currentTarget.blur();
        onClick();
      }}
      className={`rounded-md border-2 border-[#c99a5b] bg-[#4a2418] px-4 py-2 font-bold text-[#f8e3b4] shadow-[0_3px_0_#1d0d08] transition hover:bg-[#7a3a22] active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#4a2418] ${className}`}
    >
      {children}
    </button>
  );
}

function Frame({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
      <div className={`max-h-[510px] overflow-y-auto rounded-lg border-4 border-[#8a5a32] bg-[#241310]/95 p-5 text-[#f3ddb0] shadow-2xl ${wide ? "w-[780px]" : "w-[520px]"}`}>
        <h2 className="mb-3 border-b-2 border-[#8a5a32] pb-2 text-center text-2xl font-black text-[#ffc86b]">{title}</h2>
        {children}
      </div>
    </div>
  );
}

// ───────── بلاك جاك ─────────
const draw = () => Math.min(13, 1 + Math.floor(Math.random() * 13));
const total = (h: number[]) => {
  let t = h.reduce((a, c) => a + Math.min(10, c), 0);
  if (h.includes(1) && t + 10 <= 21) t += 10;
  return t;
};
const face = (c: number) => ({ 1: "A", 11: "J", 12: "Q", 13: "K" })[c] ?? String(c);
const Cards = ({ h, hide }: { h: number[]; hide?: boolean }) => (
  <div dir="ltr" className="flex min-h-20 justify-center gap-2">
    {h.map((c, i) => (
      <div key={i} className={`flex h-20 w-14 items-center justify-center rounded-md border-2 text-2xl font-black ${hide && i === 1 ? "border-[#c99a5b] bg-[#7a2a22] text-[#f8e3b4]" : "border-stone-400 bg-[#f6ecd4] text-stone-900"}`}>
        {hide && i === 1 ? "?" : face(c)}
      </div>
    ))}
  </div>
);

function Blackjack({ g }: { g: Game }) {
  const [bet, setBet] = useState(5);
  const [me, setMe] = useState<number[]>([]);
  const [dealer, setDealer] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState("ضع رهانك");

  const finish = (mine: number[], theirs: number[]) => {
    const d = [...theirs];
    while (total(d) < 17) d.push(draw());
    setDealer(d);
    setPlaying(false);
    const a = total(mine);
    const b = total(d);
    if (a > 21) setMsg(`تجاوزت 21! خسرت ${bet}$`);
    else if (b > 21 || a > b) {
      g.money(bet * 2);
      setMsg(`فزت! +${bet}$`);
    } else if (a === b) {
      g.money(bet);
      setMsg("تعادل");
    } else setMsg(`الموزّع يفوز. خسرت ${bet}$`);
  };
  const deal = () => {
    if (g.s.money < bet) return setMsg("لا تملك ما يكفي");
    g.money(-bet);
    setMe([draw(), draw()]);
    setDealer([draw(), draw()]);
    setPlaying(true);
    setMsg("اسحب أو توقّف");
  };
  const hit = () => {
    const h = [...me, draw()];
    setMe(h);
    if (total(h) >= 21) finish(h, dealer);
  };
  return (
    <Frame title="♠ بلاك جاك ♥">
      <p className="text-center text-sm">الموزّع {dealer.length && !playing ? total(dealer) : ""}</p>
      <Cards h={dealer} hide={playing} />
      <p className="my-2 text-center text-lg font-bold text-[#ffd27a]">{msg}</p>
      <Cards h={me} />
      <p className="text-center text-sm">أنت {me.length ? total(me) : ""} — رصيدك {g.s.money.toFixed(2)}$</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {playing ? (
          <>
            <Btn onClick={hit}>اسحب ورقة</Btn>
            <Btn onClick={() => finish(me, dealer)}>توقّف</Btn>
          </>
        ) : (
          <>
            {[1, 5, 20].map((v) => (
              <Btn key={v} onClick={() => setBet(v)} className={bet === v ? "!bg-[#9a5a22]" : ""}>{v}$</Btn>
            ))}
            <Btn onClick={deal}>وزّع</Btn>
            <Btn onClick={() => g.open(null)}>غادر</Btn>
          </>
        )}
      </div>
    </Frame>
  );
}

// ───────── صيد السمك ─────────
function Fishing({ g }: { g: Game }) {
  const [phase, setPhase] = useState<"idle" | "wait" | "reel">("idle");
  const [hits, setHits] = useState(0);
  const [zone, setZone] = useState(40);
  const [msg, setMsg] = useState("ارمِ الصنارة");
  const marker = useRef<HTMLDivElement>(null);
  const pos = useRef(0);

  useEffect(() => {
    if (phase === "wait") {
      const t = setTimeout(() => {
        sfx.splash();
        setPhase("reel");
        setMsg("سمكة! اسحب عندما يكون المؤشر في الأخضر");
      }, 1200 + Math.random() * 2500);
      return () => clearTimeout(t);
    }
    if (phase === "reel") {
      let raf = 0;
      const loop = (t: number) => {
        pos.current = 50 + Math.sin(t / (320 - hits * 50)) * 50;
        if (marker.current) marker.current.style.left = `${pos.current}%`;
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(raf);
    }
  }, [phase, hits]);

  const act = () => {
    if (phase === "idle") {
      sfx.splash();
      setHits(0);
      setPhase("wait");
      setMsg("انتظر...");
    } else if (phase === "reel") {
      if (pos.current >= zone && pos.current <= zone + 22) {
        if (hits >= 2) {
          g.s.fish++;
          g.s.stats.fish++;
          sfx.win();
          setPhase("idle");
          setMsg(`اصطدت سمكة! لديك ${g.s.fish}`);
          g.changed();
        } else {
          setHits(hits + 1);
          setZone(5 + Math.random() * 70);
          sfx.reload();
        }
      } else {
        setPhase("idle");
        setMsg("أفلتت السمكة..");
      }
    }
  };
  const actRef = useRef(act);
  actRef.current = act;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat) actRef.current();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <Frame title="🎣 صيد السمك">
      <p className="mb-4 text-center font-bold">{msg}</p>
      <div dir="ltr" className="relative h-8 overflow-hidden rounded bg-[#2c5670]">
        {phase === "reel" && (
          <>
            <div className="absolute inset-y-0 bg-green-500/80" style={{ left: `${zone}%`, width: "22%" }} />
            <div ref={marker} className="absolute inset-y-0 w-1.5 bg-white" />
          </>
        )}
      </div>
      <p className="mt-2 text-center">{"🐟".repeat(hits)}</p>
      <div className="mt-3 flex justify-center gap-3">
        <Btn onClick={act} disabled={phase === "wait"}>{phase === "reel" ? "اسحب! (مسافة)" : "ارمِ الصنارة (مسافة)"}</Btn>
        <Btn onClick={() => g.open(null)}>إنهاء</Btn>
      </div>
    </Frame>
  );
}

// ───────── المبارزة ─────────
function Duel({ panel }: { panel: Extract<Panel, { kind: "duel" }> }) {
  const [phase, setPhase] = useState<"ready" | "wait" | "draw" | "end">("ready");
  const [msg, setMsg] = useState("عندما تظهر كلمة «اسحب!» أطلق فوراً. لا تتسرّع.");
  const win = useRef(false);
  const timers = useRef<number[]>([]);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const end = (w: boolean, m: string) => {
    timers.current.forEach(clearTimeout);
    phaseRef.current = "end";
    win.current = w;
    setPhase("end");
    setMsg(m);
    sfx.shot();
  };
  const fire = () => {
    if (phaseRef.current === "wait") end(false, "تسرّعت! تعثّر مسدسك.");
    else if (phaseRef.current === "draw") end(true, "أصبته! كنت الأسرع.");
  };
  const begin = () => {
    phaseRef.current = "wait";
    setPhase("wait");
    setMsg("...");
    timers.current.push(
      window.setTimeout(() => {
        phaseRef.current = "draw";
        setPhase("draw");
        setMsg("اسحب!");
        timers.current.push(window.setTimeout(() => end(false, "كان أسرع منك!"), panel.speed));
      }, 1500 + Math.random() * 2500),
    );
  };
  const fireRef = useRef(fire);
  fireRef.current = fire;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat) fireRef.current();
    };
    window.addEventListener("keydown", h);
    const t = timers.current;
    return () => {
      window.removeEventListener("keydown", h);
      t.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-between bg-gradient-to-b from-black/80 via-orange-950/30 to-black/80 py-8 text-center text-[#f8e3b4]" onPointerDown={fire}>
      <h2 className="text-3xl font-black">مبارزة ضد {panel.name}</h2>
      <p className={phase === "draw" ? "text-8xl font-black text-yellow-300 drop-shadow-[0_5px_0_#7a1a10]" : "text-2xl font-bold"}>{msg}</p>
      <div onPointerDown={(e) => e.stopPropagation()}>
        {phase === "ready" && <Btn onClick={begin}>أنا مستعد</Btn>}
        {phase === "end" && <Btn onClick={() => panel.done(win.current)}>متابعة</Btn>}
        {(phase === "wait" || phase === "draw") && <p>اضغط مسافة أو المس الشاشة</p>}
      </div>
    </div>
  );
}

function MapPanel({ g }: { g: Game }) {
  const spots: [string, number][] = [["المخيم", 700], ["وادي الجبال", 3200], ["البلدة", 5300], ["سهول الغروب", 8000], ["الأخدود", 10500]];
  const o = g.objective;
  const colors = ["#2f4432", "#5d7a48", "#a5663f", "#b04a32", "#7c3327"];
  const at = (x: number) => ({ right: `${(x / WORLD) * 100}%` });
  return (
    <Frame title="🗺 خريطة الغرب" wide>
      <div dir="ltr" className="relative mb-2 h-32 overflow-hidden rounded border-2 border-[#c99a5b]">
        <div className="flex h-full">
          {REGIONS.map((r, i) => (
            <div key={r.name} dir="rtl" className="flex items-end justify-center pb-2 text-center text-sm font-bold" style={{ width: `${((r.to - r.from) / WORLD) * 100}%`, background: colors[i] }}>
              {r.name}
            </div>
          ))}
        </div>
        <span className="absolute top-3 -translate-x-1/2 text-xl" style={{ left: `${(g.p.x / WORLD) * 100}%` }}>🤠</span>
        <span className="absolute top-12 -translate-x-1/2" style={{ left: `${(g.horse.x / WORLD) * 100}%` }}>🐴</span>
        {o && <span className="absolute top-3 -translate-x-1/2 animate-bounce text-2xl text-yellow-300" style={{ left: `${(o.x / WORLD) * 100}%` }}>★</span>}
        {g.pickups.filter((k) => !k.taken && k.kind === "chest").map((k) => (
          <span key={k.id} className="absolute top-16 -translate-x-1/2 text-xs" style={{ left: `${100 - parseFloat(at(k.x).right)}%` }}>💰</span>
        ))}
      </div>
      <p className="mb-2 text-center text-sm">السفر السريع:</p>
      <div dir="ltr" className="flex justify-center gap-2">
        {spots.map(([n, x]) => (
          <Btn key={n} onClick={() => g.travel(x)} className="text-sm">{n}</Btn>
        ))}
      </div>
      <div className="mt-4 text-center"><Btn onClick={() => g.open(null)}>إغلاق</Btn></div>
    </Frame>
  );
}

export function Help({ g, onClose }: { g?: Game; onClose: () => void }) {
  const keys = [
    ["WASD / الأسهم", "الحركة"], ["Shift", "الجري / العَدْو"], ["مسافة / نقر", "إطلاق النار"], ["R", "تلقيم المسدس"],
    ["E", "تفاعل"], ["F", "ركوب / نزول الحصان"], ["H", "صفير للحصان"], ["Q", "عين الموت (إبطاء الزمن)"],
    ["1 / 2", "طعام / دواء"], ["M", "الخريطة"], ["J / Esc", "الدليل / إغلاق"], ["N", "كتم الصوت"],
  ];
  const s = g?.s;
  return (
    <Frame title="دليل المغامر" wide>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        {keys.map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-white/10 py-0.5">
            <b dir="ltr" className="text-[#ffc86b]">{k}</b>
            <span>{v}</span>
          </div>
        ))}
      </div>
      {s && (
        <div className="mt-3 rounded bg-black/30 p-3 text-center text-sm leading-7">
          <p>{s.free ? "العالم المفتوح — كل الأنشطة متاحة" : CHAPTERS[s.chapter]?.title}</p>
          <p>الشرف: {s.honor} | الغرامة: {s.wanted}$ | طعام: {s.food} | دواء: {s.tonic} | لحم: {s.meat} | فرو: {s.pelts} | سمك: {s.fish} | أعشاب: {s.herbs}</p>
          <p>أعداء: {s.stats.kills} | مطلوبون: {s.stats.bounties} | كنوز: {s.stats.chests} | أسماك: {s.stats.fish} | صيد: {s.stats.hunts} | سباقات: {s.stats.races} | مبارزات: {s.stats.duels} | قطارات: {s.stats.trains}</p>
        </div>
      )}
      <p className="mt-2 text-center text-sm text-[#d9b97f]">الأنشطة: الصيد البري وصيد السمك، مهمات المطلوبين، البلاك جاك، المبارزات، سباق الخيل، البريد، الكنوز والأعشاب، سطو القطار والبنك، الكمائن.</p>
      <div className="mt-3 text-center"><Btn onClick={onClose}>إغلاق</Btn></div>
    </Frame>
  );
}

export function PanelView({ g, panel }: { g: Game; panel: Panel }) {
  if (panel.kind === "blackjack") return <Blackjack g={g} />;
  if (panel.kind === "fishing") return <Fishing g={g} />;
  if (panel.kind === "duel") return <Duel key={panel.name} panel={panel} />;
  if (panel.kind === "map") return <MapPanel g={g} />;
  if (panel.kind === "help") return <Help g={g} onClose={() => g.open(null)} />;
  if (panel.kind === "card")
    return (
      <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/85 px-28 text-center text-[#f3ddb0]">
        <h2 className="mb-5 text-4xl font-black text-[#ffc86b]">{panel.title}</h2>
        <p className="mb-8 max-w-[640px] text-xl leading-10">{panel.text}</p>
        <Btn
          className="text-xl"
          onClick={() => {
            g.open(null);
            panel.done?.();
            g.changed();
          }}
        >
          {panel.button}
        </Btn>
      </div>
    );
  const m = panel.build();
  return (
    <Frame title={panel.title}>
      <p className="mb-3 text-center text-sm">{m.text}</p>
      <div className="flex flex-col gap-2">
        {m.options.map((o) => (
          <Btn
            key={o.label}
            disabled={o.disabled}
            onClick={() => {
              o.run();
              g.changed();
            }}
            className="flex justify-between"
          >
            <span>{o.label}</span>
            <span className="text-[#ffd27a]">{o.sub}</span>
          </Btn>
        ))}
        <Btn onClick={() => g.open(null)} className="mt-1">خروج</Btn>
      </div>
    </Frame>
  );
}
