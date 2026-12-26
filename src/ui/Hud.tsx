import type { RefObject } from "react";
import type { Game, Hud as H } from "../game/game";

function Gauge({ v, color, icon }: { v: number; color: string; icon: string }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative h-14 w-5 overflow-hidden border border-amber-100/60 bg-black/50 sm:h-16">
        <div className="absolute inset-x-0 bottom-0 transition-[height] duration-100" style={{ height: `${v}%`, background: v < 25 ? "#c5281c" : color }} />
      </div>
      <span className="text-xs">{icon}</span>
    </div>
  );
}

export function HudView({ h, map, touch }: { h: H; map: RefObject<HTMLCanvasElement | null>; touch: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 select-none text-amber-50 [text-shadow:0_2px_4px_#000]">
      {/* الهدف */}
      <div className="absolute right-4 top-4 max-w-[60vw] border-r-4 border-amber-500 bg-gradient-to-l from-black/65 to-transparent py-2 pl-10 pr-3">
        <div className="text-xs text-amber-300">{h.title}</div>
        <div className="text-sm font-bold sm:text-base">{h.objective}</div>
        {h.distance > 4 && <div className="text-xs text-amber-200/80">المسافة: {h.distance} م</div>}
      </div>

      {/* المال والوقت */}
      <div className="absolute left-4 top-4 text-left" dir="ltr">
        <div className="font-['Rye',serif] text-2xl text-emerald-200">${h.money}</div>
        <div className="text-sm">{h.clock} · {h.place}</div>
        <div className="mt-1 h-1.5 w-32 bg-gradient-to-r from-red-700 via-stone-300 to-sky-500">
          <div className="h-3 w-1 -translate-y-[3px] bg-white" style={{ marginLeft: `${h.honor}%` }} />
        </div>
        <div className="text-[10px]">السمعة</div>
        {h.wanted && <div className="mt-2 inline-block animate-pulse bg-red-800 px-3 py-1 text-sm font-bold">مطلوب</div>}
      </div>

      {/* الخريطة والعدادات */}
      <div className={`absolute left-4 flex items-end gap-3 ${touch ? "top-24 origin-top-left scale-75" : "bottom-4"}`} dir="ltr">
        <canvas ref={map} width={210} height={210} className={`rounded-lg border-2 border-amber-200/70 bg-[#8a6a48] shadow-2xl ${touch ? "h-28 w-28" : "h-32 w-32 sm:h-48 sm:w-48"}`} />
        <div className="flex gap-1.5">
          <Gauge v={h.health} color="#c94c3c" icon="❤️" />
          <Gauge v={h.stamina} color="#d9b650" icon="⚡" />
          <Gauge v={h.focus} color="#4fa7b8" icon="👁️" />
          {h.mounted && <Gauge v={h.horse} color="#a8744a" icon="🐎" />}
        </div>
      </div>

      {/* السلاح */}
      <div className="absolute bottom-4 right-4 text-right">
        <div className="text-sm text-amber-300">{h.weapon}{h.reloading && " — جارٍ التلقيم…"}</div>
        <div className="font-['Rye',serif] text-3xl" dir="ltr">{h.ammo}<span className="text-lg text-amber-100/60"> / {h.reserve}</span></div>
        <div className="text-xs">مقوّي [T]: {h.tonics}</div>
      </div>

      {/* المؤشر */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className={`rounded-full border ${h.aiming ? "h-3 w-3 border-red-300" : "h-1.5 w-1.5 border-white/80 bg-white/70"}`} />
        {h.hit > 0 && <div className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-3xl ${h.kill ? "text-red-500" : "text-white"}`}>✕</div>}
      </div>

      {h.prompt && (
        <div className="absolute left-1/2 top-[62%] -translate-x-1/2 whitespace-nowrap bg-black/60 px-4 py-2 text-sm">
          <kbd className="ml-2 border border-amber-200 px-2 font-sans">E</kbd>{h.prompt}
        </div>
      )}
      {h.toast && <div className="absolute left-1/2 top-[20%] -translate-x-1/2 whitespace-nowrap bg-black/60 px-4 py-1.5 text-sm">{h.toast}</div>}
      {h.subtitle && <div className="absolute bottom-24 left-1/2 w-[55vw] max-w-2xl -translate-x-1/2 text-center text-sm sm:bottom-10 sm:text-lg">{h.subtitle}</div>}
      {h.message && (
        <div key={h.message.id} className="banner absolute inset-x-0 top-[28%] text-center">
          <div className="bg-gradient-to-r from-transparent via-black/75 to-transparent py-4">
            <div className="text-3xl font-black text-amber-200 sm:text-5xl" style={{ fontFamily: "Amiri, serif" }}>{h.message.big}</div>
            <div className="mt-1 text-sm sm:text-lg">{h.message.small}</div>
          </div>
        </div>
      )}
      {!h.locked && <div className="absolute left-1/2 top-2 hidden -translate-x-1/2 text-[11px] text-white/70 lg:block">انقر لقفل الفأرة، أو اسحب للالتفات</div>}
    </div>
  );
}

export function TouchControls({ game }: { game: Game }) {
  const stick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    game.touch.x = Math.max(-1, Math.min(1, x));
    game.touch.y = Math.max(-1, Math.min(1, y));
  };
  const stop = () => { game.touch.x = game.touch.y = 0; };
  const Btn = ({ label, code, hold }: { label: string; code: string; hold?: boolean }) => (
    <button
      className="h-12 w-12 rounded-full border border-amber-200/60 bg-black/45 text-xs text-amber-50 active:bg-amber-700"
      onPointerDown={() => (hold ? game.setKey(code, true) : game.press(code))}
      onPointerUp={() => hold && game.setKey(code, false)}
      onPointerCancel={() => hold && game.setKey(code, false)}
    >
      {label}
    </button>
  );
  let last: { x: number; y: number } | null = null;
  return (
    <div className="absolute inset-0 touch-none select-none">
      <div
        className="absolute inset-y-0 right-0 w-1/2"
        onPointerDown={(e) => (last = { x: e.clientX, y: e.clientY })}
        onPointerMove={(e) => {
          if (!last) return;
          game.look((e.clientX - last.x) * 2.2, (e.clientY - last.y) * 2.2);
          last = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (last = null)}
      />
      <div
        className="absolute bottom-4 left-6 h-32 w-32 rounded-full border-2 border-white/40 bg-black/25"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); stick(e); }}
        onPointerMove={(e) => e.buttons && stick(e)}
        onPointerUp={stop}
        onPointerCancel={stop}
      />
      <div className="absolute bottom-24 right-3 grid grid-cols-3 gap-2" dir="ltr">
        <Btn label="⏸" code="Escape" />
        <Btn label="تلقيم" code="KeyR" />
        <Btn label="سلاح" code="Tab" />
        <Btn label="صفير" code="KeyH" />
        <Btn label="E" code="KeyE" />
        <Btn label="تركيز" code="KeyQ" />
        <Btn label="عدو" code="ShiftLeft" hold />
        <button className="h-12 w-12 rounded-full border border-white/60 bg-black/45 text-xs text-white" onPointerDown={() => game.setAim(true)} onPointerUp={() => game.setAim(false)}>صوّب</button>
        <Btn label="🔥" code="Enter" hold />
      </div>
    </div>
  );
}
