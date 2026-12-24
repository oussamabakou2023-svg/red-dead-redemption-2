import { useEffect, useReducer, useRef, useState } from "react";
import { loadAssets } from "./game/assets";
import { initAudio, muted, toggleMute } from "./game/audio";
import { H, W } from "./game/data";
import { Game, hasSave } from "./game/engine";
import { render, renderTitle } from "./game/render";
import { Btn, Help, PanelView } from "./ui/Panels";

const isTouch = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);

export default function App() {
  const [game] = useState(() => new Game());
  const [screen, setScreen] = useState<"loading" | "title" | "play">("loading");
  const [help, setHelp] = useState(false);
  const [scale, setScale] = useState(1);
  const [, force] = useReducer((x: number) => x + 1, 0);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    void Promise.all([loadAssets(), document.fonts.load("38px VT323"), document.fonts.load("700 14px Cairo", "عربي")]).finally(() => setScreen("title"));
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    game.onChange = force;
    const c = canvas.current!.getContext("2d")!;
    let raf = 0;
    let last = performance.now();
    let key = "";
    let uiTimer = 0;
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      if (screen === "play") {
        game.update(dt);
        render(c, game);
        uiTimer += dt;
        if (uiTimer > 0.15) {
          uiTimer = 0;
          const k = `${game.interaction()?.label}|${game.objective?.text}|${game.regionName}|${game.deadEye}|${game.mounted}`;
          if (k !== key) {
            key = k;
            force();
          }
        }
      } else if (screen === "title") renderTitle(c, t / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game, screen]);

  useEffect(() => {
    if (screen !== "play") return;
    const down = (e: KeyboardEvent) => {
      // نستخدم e.code ليعمل التحكم حتى مع لوحة المفاتيح العربية
      const code = e.code;
      if (code.startsWith("Arrow") || code === "Space") e.preventDefault();
      initAudio();
      if (code === "KeyN") {
        toggleMute();
        return force();
      }
      if (game.dialog.length) {
        if (!e.repeat && ["Space", "Enter", "KeyE"].includes(code)) game.nextLine();
        return;
      }
      if (game.panel) {
        if (code === "Escape" && ["menu", "map", "help", "fishing"].includes(game.panel.kind)) game.open(null);
        return;
      }
      game.keys.add(code);
      if (e.repeat) {
        if (code === "Space") game.shoot();
        return;
      }
      if (code === "Space") game.shoot();
      else if (code === "KeyE" || code === "Enter") game.interact();
      else if (code === "KeyF") game.toggleMount();
      else if (code === "KeyH") game.whistle();
      else if (code === "KeyR") game.reload();
      else if (code === "KeyQ") game.toggleDeadEye();
      else if (code === "Digit1") game.useFood();
      else if (code === "Digit2") game.useTonic();
      else if (code === "KeyM") game.open({ kind: "map" });
      else if (code === "KeyJ" || code === "Escape") game.open({ kind: "help" });
    };
    const up = (e: KeyboardEvent) => game.keys.delete(e.code);
    const blur = () => game.keys.clear();
    const save = () => game.save();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    window.addEventListener("beforeunload", save);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("beforeunload", save);
    };
  }, [game, screen]);

  const start = (mode: "new" | "continue" | "free") => {
    initAudio();
    game.start(mode);
    setScreen("play");
  };

  const hold = (code: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      game.keys.add(code);
    },
    onPointerUp: () => game.keys.delete(code),
    onPointerCancel: () => game.keys.delete(code),
  });
  const tap = (fn: () => void) => ({
    onPointerDown: () => {
      fn();
      force();
    },
  });
  const pad = "flex h-14 w-14 select-none items-center justify-center rounded-full border-2 border-[#e8c88a]/80 bg-black/45 text-xl font-bold text-white active:bg-[#a0522d]/80";

  const inter = screen === "play" && !game.panel && !game.dialog.length ? game.interaction() : null;
  const objective = game.objective;
  const line = game.dialog[0];

  return (
    <div className="fixed inset-0 touch-none overflow-hidden bg-[#140a08] select-none" onContextMenu={(e) => e.preventDefault()}>
      <div dir="rtl" className="absolute top-1/2 left-1/2" style={{ width: W, height: H, transform: `translate(-50%,-50%) scale(${scale})`, fontFamily: "Cairo, sans-serif" }}>
        <canvas
          ref={canvas}
          width={W}
          height={H}
          className="block h-full w-full cursor-crosshair [image-rendering:pixelated]"
          onPointerDown={(e) => {
            if (screen !== "play") return;
            initAudio();
            const r = e.currentTarget.getBoundingClientRect();
            game.shoot({ x: ((e.clientX - r.left) / r.width) * W + game.cam, y: ((e.clientY - r.top) / r.height) * H });
          }}
        />

        {screen === "loading" && <div className="absolute inset-0 flex items-center justify-center text-2xl font-bold text-[#f3ddb0]">جارٍ تجهيز الغرب...</div>}

        {screen === "title" && (
          <div className="absolute inset-0">
            <div className="absolute top-8 right-12 w-[420px] text-center">
              <h1 className="text-6xl leading-[1.35] font-black text-[#fff1cf] drop-shadow-[0_5px_0_#5a1c14]">غروب الخارجين</h1>
              <p className="mb-5 text-lg font-bold text-[#3a120c]">ملحمة الغرب المتوحش</p>
              <div className="mx-auto flex w-64 flex-col gap-3">
                {hasSave() && <Btn onClick={() => start("continue")} className="text-lg">متابعة الرحلة</Btn>}
                <Btn onClick={() => start("new")} className="text-lg">قصة جديدة</Btn>
                <Btn onClick={() => start("free")} className="text-lg">العالم المفتوح مباشرة</Btn>
                <Btn onClick={() => setHelp(true)}>طريقة اللعب</Btn>
              </div>
            </div>
            {help && <Help onClose={() => setHelp(false)} />}
          </div>
        )}

        {screen === "play" && (
          <>
            <div className="pointer-events-none absolute top-2 left-1/2 flex w-[480px] -translate-x-1/2 flex-col items-center gap-1 text-center">
              {objective && <div className="rounded bg-black/60 px-4 py-1 text-sm font-bold text-[#ffe2a0]">★ {objective.text}</div>}
              <div className="text-xs font-bold text-white [text-shadow:0_1px_3px_#000]">
                {game.regionName} · {String(Math.floor(game.s.hour)).padStart(2, "0")}:00{game.s.wanted > 0 && <span className="mr-2 rounded bg-red-700 px-2">مطلوب {game.s.wanted}$</span>}
              </div>
              {game.toasts.map((t) => (
                <div key={t.id} className="rounded border border-[#c99a5b] bg-[#241310]/90 px-3 py-0.5 text-sm text-[#f8e3b4]">{t.text}</div>
              ))}
            </div>

            <div className="absolute top-20 right-3 flex flex-col gap-1.5">
              {[
                ["🗺", () => game.open({ kind: "map" })],
                ["📖", () => game.open({ kind: "help" })],
                [muted ? "🔇" : "🔊", () => { toggleMute(); force(); }],
                [`🍖${game.s.food}`, () => game.useFood()],
                [`🧪${game.s.tonic}`, () => game.useTonic()],
              ].map(([icon, fn], i) => (
                <button key={i} onClick={(e) => { e.currentTarget.blur(); (fn as () => void)(); force(); }} className="h-9 w-11 rounded border-2 border-[#c99a5b] bg-black/50 text-sm text-white hover:bg-[#7a3a22]">
                  {icon as string}
                </button>
              ))}
            </div>

            {inter && !isTouch && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md border-2 border-[#c99a5b] bg-black/70 px-4 py-1 font-bold whitespace-nowrap text-[#f8e3b4]">
                <kbd className="ml-2 rounded bg-[#f3ddb0] px-2 text-black">E</kbd>
                {inter.label}
              </div>
            )}

            {isTouch && !game.panel && !line && (
              <>
                <div dir="ltr" className="absolute bottom-3 left-3 grid grid-cols-3 gap-1">
                  <span /><div className={pad} {...hold("ArrowUp")}>▲</div><span />
                  <div className={pad} {...hold("ArrowLeft")}>◀</div>
                  <div className={pad} {...hold("ShiftLeft")}>⚡</div>
                  <div className={pad} {...hold("ArrowRight")}>▶</div>
                  <span /><div className={pad} {...hold("ArrowDown")}>▼</div><span />
                </div>
                <div className="absolute right-3 bottom-3 grid grid-cols-3 gap-2" dir="ltr">
                  <div className={pad} {...tap(() => game.toggleDeadEye())}>👁</div>
                  <div className={pad} {...tap(() => game.reload())}>↻</div>
                  <div className={pad} {...tap(() => game.toggleMount())}>🐴</div>
                  <span />
                  {inter ? <div className={`${pad} !border-yellow-300`} {...tap(() => game.interact())}>✋</div> : <span />}
                  <div className={`${pad} !bg-red-900/70`} {...tap(() => game.shoot())}>🔫</div>
                </div>
                {inter && <div className="pointer-events-none absolute bottom-52 left-1/2 -translate-x-1/2 rounded bg-black/70 px-3 py-1 text-sm font-bold text-white">✋ {inter.label}</div>}
              </>
            )}

            {line && (
              <div className="absolute inset-0 z-20 flex items-end justify-center p-4" onClick={() => game.nextLine()}>
                <div className="w-[760px] cursor-pointer rounded-lg border-4 border-[#8a5a32] bg-[#241310]/95 px-6 py-3 text-[#f8e3b4]">
                  <div className="text-lg font-black text-[#ffc86b]">{line.who}</div>
                  <p className="text-lg leading-8">{line.text}</p>
                  <div className="text-left text-xs opacity-60">اضغط للمتابعة (مسافة) ◀</div>
                </div>
              </div>
            )}

            {game.panel && <PanelView g={game} panel={game.panel} />}
          </>
        )}
      </div>
    </div>
  );
}
