import { useCallback, useEffect, useRef, useState } from "react";
import { art1, art2, art3, artMenu, loadAssets } from "./game/assets";
import { audio } from "./game/audio";
import { Game, type Hud, type Mode, type Settings } from "./game/game";
import { HudView, TouchControls } from "./ui/Hud";

type Screen = "boot" | "press" | "studio" | "trailer" | "menu" | "loading" | "game";
type Panel = "" | "settings" | "controls" | "credits" | "new";

const TIPS = [
  "صفّر لحصانك بزر H وسيأتيك أينما كنت قريبًا.",
  "فعّل «عين الصقر» بزر Q فيتباطأ الزمن ويصبح تصويبك أدق.",
  "إصابة الرأس تُسقط الخصم من طلقة واحدة.",
  "امشِ بهدوء (Alt) كي لا تفزع الغزلان.",
  "قف أمام الصالون لتخوض مبارزة، وعند بحيرة المرآة يمكنك صيد السمك.",
  "إيذاء الأبرياء يُنقص سمعتك ويجعلك مطلوبًا.",
  "المتجر العام يبيع الذخيرة والمقوّي.",
];

const TRAILER = [
  "سنة ١٨٩١…",
  "الحدود تُطوى، والقانون لم يصل بعد.",
  "وادي النحاس… آخر بلدة قبل المجهول.",
  "الذئاب الحمر تحكم التلال بالنار والرصاص.",
  "رجل واحد عاد ليفي بعهده.",
];

const CONTROLS: [string, string][] = [
  ["W A S D", "الحركة / قيادة الحصان"], ["الفأرة", "الالتفات"], ["زر أيسر / Enter", "إطلاق النار"], ["زر أيمن", "التصويب"],
  ["Shift", "الركض / العدو"], ["Alt", "المشي بهدوء"], ["E", "تفاعل / ركوب / نزول"], ["H", "صفير للحصان"],
  ["Q", "عين الصقر (إبطاء الزمن)"], ["R", "إعادة التلقيم"], ["1 / 2 / Tab", "تبديل السلاح"], ["T", "شرب المقوّي"],
  ["F", "لكمة"], ["Space", "قفز"], ["C", "تغيير بعد الكاميرا"], ["V", "كاميرا سينمائية على الحصان"], ["Esc / P", "الإيقاف والخريطة"],
];

const loadSettings = (): Settings => {
  try {
    return { quality: "high", sens: 1, master: 0.8, music: 0.6, ...JSON.parse(localStorage.getItem("sundown-settings") || "{}") };
  } catch {
    return { quality: "high", sens: 1, master: 0.8, music: 0.6 };
  }
};

function Btn({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      disabled={disabled}
      onClick={() => { audio.click(); onClick(); }}
      onMouseEnter={() => audio.click(0.08)}
      className="group block w-full border-r-4 border-transparent py-1.5 pr-4 text-right text-xl text-stone-200 transition-all hover:border-amber-400 hover:bg-gradient-to-l hover:from-amber-700/50 hover:to-transparent hover:pr-7 hover:text-amber-100 disabled:pointer-events-none disabled:opacity-30 sm:text-3xl"
    >
      {children}
    </button>
  );
}

function Logo({ small }: { small?: boolean }) {
  return (
    <div className="select-none">
      <div className={`title-ar font-black leading-tight text-amber-100 ${small ? "text-4xl" : "text-5xl sm:text-7xl"}`}>عهد الغروب</div>
      <div className="flex items-center gap-3" dir="ltr">
        <span className="h-px flex-1 bg-amber-500/70" />
        <span className="whitespace-nowrap font-['Rye',serif] text-sm tracking-[0.2em] text-amber-400 sm:text-xl">SUNDOWN OATH</span>
        <span className="h-px flex-1 bg-amber-500/70" />
      </div>
    </div>
  );
}

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  const bigMap = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [screen, setScreen] = useState<Screen>("boot");
  const [mode, setMode] = useState<Mode>("idle");
  const [progress, setProgress] = useState(0);
  const [hud, setHud] = useState<Hud | null>(null);
  const [panel, setPanel] = useState<Panel>("");
  const [line, setLine] = useState(0);
  const [slide, setSlide] = useState(0);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [error, setError] = useState("");
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const game = gameRef.current;

  useEffect(() => {
    let dead = false;
    let g: Game;
    try {
      g = new Game(canvas.current!);
    } catch {
      setError("متصفحك لا يدعم WebGL2 أو أن تسريع الرسوميات معطّل.");
      return;
    }
    gameRef.current = g;
    g.onHud = setHud;

    g.onMode = setMode;
    g.settings = loadSettings();
    g.touch.active = window.matchMedia("(pointer: coarse)").matches;
    loadAssets((p) => !dead && setProgress(p))
      .then(() => {
        if (dead) return;
        g.build();
        setScreen("press");
      })
      .catch((e) => { console.error(e); setError("تعذّر تحميل ملفات اللعبة. أعد تحميل الصفحة."); });
    return () => { dead = true; g.dispose(); };
  }, []);

  useEffect(() => { if (game) game.minimap = map.current; });
  useEffect(() => { if (mode === "play") setPanel(""); }, [mode]);
  useEffect(() => {
    if (mode === "paused" && bigMap.current) game?.drawBigMap(bigMap.current);
  }, [mode, panel, game]);

  useEffect(() => {
    const t = setInterval(() => setSlide((s) => s + 1), 4500);
    return () => clearInterval(t);
  }, []);

  const toMenu = useCallback(() => {
    setPanel("");
    setScreen("menu");
    gameRef.current?.setMode("menu");
  }, []);

  const enter = useCallback(async () => {
    setScreen("studio");
    await Promise.race([audio.init(), new Promise((r) => setTimeout(r, 2500))]);
    const g = gameRef.current!;
    g.applySettings(g.settings);
    audio.theme(true);
  }, []);

  useEffect(() => {
    if (screen === "studio") {
      const t = setTimeout(() => {
        setLine(0);
        setScreen("trailer");
        gameRef.current?.setMode("cinematic");
      }, 3800);
      return () => clearTimeout(t);
    }
    if (screen === "trailer") {
      const t = setInterval(() => setLine((l) => l + 1), 6500);
      return () => clearInterval(t);
    }
  }, [screen]);

  useEffect(() => {
    if (screen === "trailer" && line > TRAILER.length) toMenu();
  }, [line, screen, toMenu]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (screen === "press" && (e.code === "Enter" || e.code === "Space")) { e.preventDefault(); enter(); }
      else if (screen === "trailer" && ["Enter", "Space", "Escape"].includes(e.code)) { e.preventDefault(); toMenu(); }
      else if (screen === "menu" && e.code === "Escape") setPanel("");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [screen, enter, toMenu]);

  const begin = (kind: "new" | "continue" | "free") => {
    setPanel("");
    setScreen("loading");
    gameRef.current!.setMode("idle");
    audio.theme(true);
    setTimeout(() => {
      setScreen("game");
      gameRef.current!.start(kind);
    }, 3600);
  };

  useEffect(() => {
    if (mode === "paused" && gameRef.current) setSettings(gameRef.current.settings);
  }, [mode]);

  const change = (p: Partial<Settings>) => {
    const s = { ...settings, ...p };
    setSettings(s);
    localStorage.setItem("sundown-settings", JSON.stringify(s));
    game?.applySettings(s);
  };

  const panelView = panel && (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
      <div className="max-h-full w-full max-w-xl overflow-auto border border-amber-700/60 bg-[#1a120c]/95 p-6 text-stone-200 shadow-2xl">
        {panel === "settings" && (
          <div className="space-y-5">
            <h2 className="text-2xl font-bold text-amber-300">الإعدادات</h2>
            <div className="flex items-center gap-2">
              <span className="flex-1">جودة الرسوميات</span>
              {(["low", "medium", "high"] as const).map((q) => (
                <button key={q} onClick={() => change({ quality: q })} className={`border px-3 py-1 ${settings.quality === q ? "border-amber-400 bg-amber-700" : "border-stone-600"}`}>
                  {{ low: "منخفضة", medium: "متوسطة", high: "عالية" }[q]}
                </button>
              ))}
            </div>
            {([["sens", "حساسية الفأرة", 0.3, 2.5], ["master", "الصوت العام", 0, 1], ["music", "الموسيقى", 0, 1]] as const).map(([k, label, min, max]) => (
              <label key={k} className="flex items-center gap-4">
                <span className="w-32">{label}</span>
                <input type="range" min={min} max={max} step={0.05} value={settings[k]} onChange={(e) => change({ [k]: +e.target.value })} className="flex-1 accent-amber-600" />
              </label>
            ))}
          </div>
        )}
        {panel === "controls" && (
          <div>
            <h2 className="mb-4 text-2xl font-bold text-amber-300">أزرار التحكم</h2>
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              {CONTROLS.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2 border-b border-stone-700 py-1.5 text-sm">
                  <span>{v}</span><b className="text-amber-200" dir="auto">{k}</b>
                </div>
              ))}
            </div>
          </div>
        )}
        {panel === "credits" && (
          <div className="space-y-3 text-sm leading-7">
            <h2 className="text-2xl font-bold text-amber-300">المصادر والتراخيص</h2>
            <p>«عهد الغروب» لعبة أصلية: قصتها وشخصياتها ولحن قائمتها صُنعت خصيصًا لها.</p>
            <p>المجسمات المتحركة: <b>Quaternius</b> — ملكية عامة CC0.</p>
            <p>الخامات: <b>Poly Haven</b> — CC0.</p>
            <p dir="ltr" className="text-left">Music: “Still Pickin” by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0 — http://creativecommons.org/licenses/by/4.0/ (excerpt, re-encoded).</p>
            <p dir="ltr" className="text-left">“Sour Wood Mountains” (1925), Fiddlin’ Powers & Family — public domain in the US.</p>
            <p>المؤثرات الصوتية: تسجيلات CC0 من أرشيف الإنترنت.</p>
            <p>المحرك: three.js · الرسوم الفنية: مولّدة بالذكاء الاصطناعي.</p>
          </div>
        )}
        {panel === "new" && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-amber-300">بدء قصة جديدة؟</h2>
            <p>سيُستبدل تقدمك المحفوظ عند أول حفظ.</p>
            <Btn onClick={() => { localStorage.removeItem("sundown-oath-save"); begin("new"); }}>نعم، ابدأ</Btn>
          </div>
        )}
        <button onClick={() => setPanel("")} className="mt-6 border border-amber-600 px-5 py-2 text-amber-200 hover:bg-amber-700">رجوع</button>
      </div>
    </div>
  );

  const arts = [art1, art2, art3];

  return (
    <div dir="rtl" className="fixed inset-0 overflow-hidden bg-black" style={{ fontFamily: "Cairo, 'Segoe UI', Tahoma, sans-serif" }}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />

      {(screen === "boot" || screen === "loading") && (
        <div className="absolute inset-0 overflow-hidden bg-black">
          {arts.map((a, i) => (
            <img key={i} src={a} alt="" className={`kenburns absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${slide % 3 === i ? "opacity-70" : "opacity-0"}`} />
          ))}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/60" />
          <div className="absolute bottom-8 right-6 left-6 flex flex-col gap-3 sm:right-14 sm:left-14">
            <Logo small />
            <p className="text-stone-200">💡 {TIPS[slide % TIPS.length]}</p>
            <div className="h-1 bg-stone-700">
              {screen === "boot" ? <div className="h-full bg-amber-500 transition-all" style={{ width: `${progress * 100}%` }} /> : <div className="loadbar h-full bg-amber-500" />}
            </div>
            <p className="text-sm text-amber-300">{error || "جارٍ التحميل…"}</p>
          </div>
        </div>
      )}

      {screen === "press" && (
        <button onClick={enter} className="absolute inset-0 flex w-full cursor-pointer flex-col items-center justify-center gap-10 bg-black text-center">
          <Logo />
          <span className="animate-pulse text-lg text-stone-300">اضغط للدخول · Press Enter</span>
          <span className="absolute bottom-6 text-xs text-stone-500">🎧 يُنصح باستخدام سماعات الرأس</span>
        </button>
      )}

      {screen === "studio" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black">
          <div className="studio text-center text-stone-200">
            <div className="text-6xl">🌵</div>
            <div className="mt-3 text-3xl font-bold tracking-widest">استوديو السراب</div>
            <div className="mt-2 text-sm text-stone-400">يُقدّم</div>
          </div>
        </div>
      )}

      {screen === "trailer" && (
        <div className="absolute inset-0" onClick={toMenu}>
          <div key={line} className="trailer pointer-events-none absolute inset-x-4 bottom-[16%] text-center">
            {line < TRAILER.length ? (
              <p className="title-ar text-2xl text-amber-50 sm:text-4xl">{TRAILER[line]}</p>
            ) : (
              <div className="mx-auto inline-block"><Logo /></div>
            )}
          </div>
          <span className="absolute bottom-3 left-5 text-xs text-stone-400">انقر أو اضغط Enter للتخطي</span>
        </div>
      )}

      {screen === "menu" && (
        <div className="absolute inset-0 overflow-hidden">
          <img src={artMenu} alt="" className="kenburns absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/45 to-transparent" />
          <div className="embers absolute inset-0" />
          <div className="relative mr-auto flex h-full w-full max-w-lg flex-col justify-center gap-6 overflow-auto p-6 sm:pr-20 sm:pl-10">
            <Logo />
            <nav>
              {Game.hasSave() && <Btn onClick={() => begin("continue")}>متابعة</Btn>}
              <Btn onClick={() => (Game.hasSave() ? setPanel("new") : begin("new"))}>القصة</Btn>
              <Btn onClick={() => begin("free")}>التجوّل الحر</Btn>
              <Btn onClick={() => setPanel("settings")}>الإعدادات</Btn>
              <Btn onClick={() => setPanel("controls")}>التحكم</Btn>
              <Btn onClick={() => setPanel("credits")}>المصادر</Btn>
              <Btn onClick={() => { setScreen("trailer"); setLine(0); game?.setMode("cinematic"); }}>شاهد المقدمة</Btn>
            </nav>
          </div>
        </div>
      )}

      {screen === "game" && hud && (
        <>
          {touch && mode === "play" && game && <TouchControls game={game} />}
          <HudView h={hud} map={map} touch={touch} />
        </>
      )}

      {screen === "game" && mode === "paused" && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 overflow-auto bg-black/70 p-4 md:flex-row md:gap-12">
          <div className="w-64">
            <Logo small />
            <div className="mt-4">
              <Btn onClick={() => { game?.setMode("play"); game?.lock(); }}>استئناف</Btn>
              <Btn onClick={() => setPanel("settings")}>الإعدادات</Btn>
              <Btn onClick={() => setPanel("controls")}>التحكم</Btn>
              <Btn onClick={toMenu}>القائمة الرئيسية</Btn>
            </div>
          </div>
          <canvas ref={bigMap} width={640} height={640} className="aspect-square w-full max-w-[min(75vh,640px)] border-4 border-[#5b3b20] shadow-2xl" />
        </div>
      )}

      {screen === "game" && mode === "shop" && hud && (
        <div className="absolute inset-0 z-20 flex items-center justify-start bg-gradient-to-l from-black/90 to-transparent p-6">
          <div className="w-full max-w-sm">
            <h2 className="title-ar text-4xl text-amber-200">المتجر العام</h2>
            <p className="mb-4 text-emerald-300">رصيدك: ${hud.money}</p>
            <Btn onClick={() => game?.buy("revolver")}>ذخيرة مسدس ×24 — 5$</Btn>
            <Btn onClick={() => game?.buy("rifle")}>ذخيرة بندقية ×16 — 8$</Btn>
            <Btn onClick={() => game?.buy("tonic")}>مقوّي صحة — 10$</Btn>
            <p className="my-2 text-sm text-stone-300">لديك: {hud.tonics} مقوّي</p>
            <Btn onClick={() => game?.closeShop()}>مغادرة</Btn>
          </div>
        </div>
      )}

      {screen === "game" && mode === "dead" && (
        <div className="deadfade absolute inset-0 z-20 flex flex-col items-center justify-center gap-6 bg-black/75">
          <div className="title-ar text-6xl text-red-600">سقطتَ</div>
          <div className="w-64">
            <Btn onClick={() => game?.retry()}>انهض من جديد</Btn>
            <Btn onClick={toMenu}>القائمة الرئيسية</Btn>
          </div>
        </div>
      )}

      {panelView}
    </div>
  );
}
