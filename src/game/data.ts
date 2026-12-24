export const W = 960;
export const H = 540;
export const WORLD = 12400;
export const TOP = 396;
export const BOTTOM = 526;

export interface Region {
  name: string;
  from: number;
  to: number;
  bg: string;
  ground: [string, string, string];
}

export const REGIONS: Region[] = [
  { name: "غابة المخيم", from: 0, to: 2400, bg: "night", ground: ["#4a4a34", "#2f3326", "#6b6b42"] },
  { name: "وادي الجبال", from: 2400, to: 4800, bg: "mountain", ground: ["#8a7048", "#5a4630", "#7d9447"] },
  { name: "بلدة دستي كريك", from: 4800, to: 7400, bg: "town", ground: ["#b9784e", "#8a5238", "#d49a66"] },
  { name: "سهول الغروب", from: 7400, to: 9800, bg: "sunset", ground: ["#7a3f30", "#3d2020", "#b0603a"] },
  { name: "الأخدود الأحمر", from: 9800, to: WORLD, bg: "canyon", ground: ["#a2503a", "#6b2e26", "#c87350"] },
];

export const regionAt = (x: number) => REGIONS.find((r) => x < r.to) ?? REGIONS[REGIONS.length - 1];

export interface Building {
  id: string;
  sprite: string;
  x: number;
  label: string;
}

export const BUILDINGS: Building[] = [
  { id: "store", sprite: "store", x: 5150, label: "المتجر العام" },
  { id: "saloon", sprite: "saloon", x: 5600, label: "الحانة" },
  { id: "jail", sprite: "jail", x: 6060, label: "مكتب الشريف" },
  { id: "bank", sprite: "bank", x: 6500, label: "البنك" },
  { id: "stable", sprite: "stable", x: 7000, label: "الإسطبل" },
];

export interface Line {
  who: string;
  text: string;
}

export type Cond =
  | { type: "talk"; id: string }
  | { type: "mount" }
  | { type: "reach"; x: number }
  | { type: "kill"; tag: string }
  | { type: "hunt"; count: number }
  | { type: "use"; id: string }
  | { type: "duel" };

export interface Step {
  text: string;
  x: number;
  cond: Cond;
  before?: Line[];
  after?: Line[];
  spawn?: { tag: string; x: number; n: number; hp: number };
  reward?: number;
}

export interface Chapter {
  title: string;
  intro: string;
  steps: Step[];
}

const A = "آرثر";
const D = "العم دان";
const S = "الشريف هوك";
const V = "فيكتور الأفعى";

export const CHAPTERS: Chapter[] = [
  {
    title: "الفصل الأول: نار المخيم",
    intro: "عام 1899.. انتهى زمن الخارجين عن القانون. عصابة صغيرة تختبئ في الغابة بعد ليلة دامية، ولم يبقَ لها سوى الأمل.. ورجلٌ اسمه آرثر.",
    steps: [
      {
        text: "تحدّث مع العم دان عند نار المخيم",
        x: 760,
        cond: { type: "talk", id: "dan" },
        after: [
          { who: D, text: "آرثر، يا بني.. المؤن تكاد تنفد، والرجال متعبون." },
          { who: A, text: "وماذا تريدني أن أفعل هذه المرة؟" },
          { who: D, text: "اذهب إلى بلدة دستي كريك. الشريف هناك يبحث عن رجل لا يخاف." },
          { who: A, text: "شريف؟ غريب أن تُرسلني إليه.. لكن حسناً." },
        ],
      },
      { text: "اركب حصانك (F)", x: 520, cond: { type: "mount" } },
      { text: "انطلق شرقاً إلى بلدة دستي كريك", x: 5000, cond: { type: "reach", x: 4950 } },
    ],
  },
  {
    title: "الفصل الثاني: دستي كريك",
    intro: "بلدة من خشب وغبار، تحكمها الفضة والرصاص.. وأحدهم يروّع أهلها.",
    steps: [
      {
        text: "تحدّث مع الشريف أمام مكتبه",
        x: 6060,
        cond: { type: "talk", id: "sheriff" },
        after: [
          { who: S, text: "وجه جديد؟ جيد. عصابة الأوشحة الحمراء في الشارع الآن." },
          { who: S, text: "خلّصني منهم وسأدفع لك خمسين دولاراً." },
          { who: A, text: "اجعلها ستين.. وأبقِ رأسك منخفضاً." },
          { who: "تلميح", text: "أطلق النار بزر المسافة أو بالنقر على العدو. R للتلقيم، وQ لتفعيل (عين الموت) وإبطاء الزمن." },
        ],
      },
      { text: "اقضِ على رجال الأوشحة الحمراء", x: 6750, cond: { type: "kill", tag: "town" }, spawn: { tag: "town", x: 6600, n: 4, hp: 50 } },
      {
        text: "عد إلى الشريف لتقبض أجرك",
        x: 6060,
        cond: { type: "talk", id: "sheriff" },
        reward: 60,
        after: [
          { who: S, text: "لم أرَ سرعة كهذه منذ سنين." },
          { who: S, text: "نصيحة: أحدهم قال قبل أن يهرب إن «الأفعى» يعرف مكان مخيمكم." },
          { who: A, text: "فيكتور... ظننتُه مات." },
        ],
      },
    ],
  },
  {
    title: "الفصل الثالث: رزق البرية",
    intro: "الشتاء يقترب، والمخيم جائع. البرية لا ترحم من يقف مكتوف اليدين.",
    steps: [
      { text: "اصطد غزالين واسلخهما (E) في وادي الجبال", x: 3500, cond: { type: "hunt", count: 2 } },
      {
        text: "أحضر اللحم إلى العم دان",
        x: 760,
        cond: { type: "talk", id: "dan" },
        reward: 25,
        after: [
          { who: D, text: "رائحة طيبة! الليلة لن ينام أحد جائعاً." },
          { who: A, text: "فيكتور يعرف مكاننا يا دان." },
          { who: D, text: "إذن نحتاج مالاً لنرحل.. قطار الغروب يحمل رواتب شركة السكك." },
          { who: D, text: "أشعل الإشارة عند جسر الأخدود الأحمر، وسيتوقف." },
        ],
      },
      { text: "اطبخ الطعام على نار المخيم", x: 900, cond: { type: "use", id: "fire" } },
    ],
  },
  {
    title: "الفصل الرابع: قطار الغروب",
    intro: "عجلات حديدية، دخان أسود، وخزنة مليئة.. آخر عملية قبل الرحيل.",
    steps: [
      { text: "اذهب إلى ذراع الإشارة في الأخدود الأحمر", x: 10700, cond: { type: "use", id: "lever" } },
      { text: "انتظر توقف القطار ثم اقتحم العربة (E)", x: 10950, cond: { type: "use", id: "train" } },
      { text: "تخلّص من حرس القطار", x: 11100, cond: { type: "kill", tag: "guards" }, spawn: { tag: "guards", x: 10750, n: 4, hp: 60 } },
      {
        text: "انهب خزنة القطار",
        x: 10950,
        cond: { type: "use", id: "train" },
        reward: 250,
        after: [
          { who: A, text: "الخزنة ممتلئة.. لكن هذا هدوء لا يعجبني." },
          { who: "رسالة", text: "«المال الذي سرقتَه لن ينقذك. العم دان معي. تعال إلى سهول الغروب.. وحدك. — ف»" },
        ],
      },
    ],
  },
  {
    title: "الفصل الخامس: غروب الأفعى",
    intro: "لكل طريق نهاية. عند الغروب، لا يبقى واقفاً إلا رجل واحد.",
    steps: [
      { text: "اقتحم وكر فيكتور في سهول الغروب", x: 8700, cond: { type: "kill", tag: "hideout" }, spawn: { tag: "hideout", x: 8600, n: 5, hp: 60 } },
      {
        text: "واجه فيكتور في مبارزة",
        x: 9300,
        cond: { type: "talk", id: "victor" },
        after: [
          { who: V, text: "آرثر.. الكلب الوفيّ. ما زلت تقاتل من أجل عجوز؟" },
          { who: A, text: "أقاتل من أجل العائلة. شيءٌ لن تفهمه." },
          { who: V, text: "إذن لنرَ من الأسرع." },
        ],
      },
      { text: "المبارزة!", x: 9300, cond: { type: "duel" }, reward: 100 },
      {
        text: "عد إلى المخيم.. إلى البيت",
        x: 760,
        cond: { type: "talk", id: "dan" },
        after: [
          { who: D, text: "ظننتُ أنني لن أراك مجدداً يا بني." },
          { who: A, text: "انتهى الأمر. الأفعى لن تلدغ أحداً بعد اليوم." },
          { who: D, text: "لقد منحتنا حياة جديدة. أما أنت.. فالبرية كلها لك الآن." },
        ],
      },
    ],
  },
];
