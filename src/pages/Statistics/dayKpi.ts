/**
 * [R-87] Блок «Параметры KPI» статистики филиала. Итог дня присылает программа точки — пять готовых чисел из её окна
 * с теми же «нет данных» и «—»; веб их только показывает, формулы не повторяет. День без итога — «нет данных» (R-87.6).
 * [R-85.8] Пока точка досчитывает лица дня, «Отснято д.» — люди по уже посчитанным фото, КЭФ и ФКон — по ним же: все три
 * серые, при наведении — «ещё считается: N из M фото» (Макс 22.12).
 */
export const NO_DATA = "нет данных";
export const DASH = "—";
/** Столько дней отдаёт сервер за один запрос. */
export const MAX_KPI_DAYS = 366;
/** [R-89] Строка «Итого» за период — последняя в таблице. */
export const TOTAL_KEY = "total";
export const TOTAL_LABEL = "Итого";
export const TOTAL_HINT =
  "Итого: дети, отснято и Σ фото — сумма по дням с числом; КЭФ и ФКон — среднее по дням, где они посчитаны.";

export type DayKpiRatio = number | null | typeof DASH;

export type DayKpiDay = {
  /** ГГГГ-ММ-ДД — день точки */
  date: string;
  children: number | null;
  shot: number | null;
  shotProgress: { done: number; total: number } | null;
  photos: number;
  kef: DayKpiRatio;
  fkon: DayKpiRatio;
  computedAt: string;
  receivedAt: string;
};

/** Столбцы, которые зависят от «Отснято д.» и бывают серыми, пока день досчитывается (R-85.8). */
export type PendingKey = "shot" | "kef" | "fkon";

export type DayKpiRow = {
  key: string;
  date: string;
  /** «на 19:05» — на какое время точки посчитан итог; у дня без итога — пусто */
  updatedAt: string;
  /** «Кол-во детей»; не `children` — так antd Table зовёт вложенные строки */
  kids: string;
  shot: string;
  photos: string;
  kef: string;
  fkon: string;
  /** серые ячейки строки и что сказать при наведении (R-85.8, R-89.8); пусто — числа окончательные */
  pending: Partial<Record<PendingKey, string>>;
};

export type DayKpiColumn = {
  key: "kids" | "shot" | "photos" | "kef" | "fkon";
  title: string;
  hint?: string;
};

export const DAY_KPI_COLUMNS: DayKpiColumn[] = [
  { key: "kids", title: "Кол-во детей" },
  { key: "shot", title: "Отснято д.", hint: "снято отдельно, включая взрослых" },
  { key: "photos", title: "Σ фото" },
  { key: "kef", title: "КЭФ", hint: "отснято / дети" },
  { key: "fkon", title: "ФКон", hint: "Σ фото / отснято" },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const intFormatter = new Intl.NumberFormat("ru-RU");
const twoDigits = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moscowTime = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" });
const moscowDay = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", year: "numeric" });
const moscowDayShort = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit" });

const utcMs = (isoDay: string): number | null => {
  const match = ISO_DAY.exec(isoDay);
  return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
};

const isoOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const ruDate = (isoDay: string): string => isoDay.split("-").reverse().join(".");

/** Сколько дней в периоде (оба конца включительно); кривой период — 0. */
export function dayCount(from: string, to: string): number {
  const start = utcMs(from);
  const end = utcMs(to);
  return start === null || end === null || start > end ? 0 : Math.round((end - start) / DAY_MS) + 1;
}

const count = (value: number | null): string => (value == null ? NO_DATA : intFormatter.format(value));

const ratio = (value: DayKpiRatio, suffix = ""): string =>
  value == null ? NO_DATA : value === DASH ? DASH : `${twoDigits.format(value)}${suffix}`;

/** Пометка дня, который ещё досчитывается: сколько фото из скольких готово. */
const progressHint = (progress: NonNullable<DayKpiDay["shotProgress"]>): string =>
  `ещё считается: ${intFormatter.format(progress.done)} из ${intFormatter.format(progress.total)} фото`;

/** [R-89.8] Пометка столбца «Итого», куда вошёл день, который ещё досчитывается. */
export const TOTAL_PENDING_HINT = "ещё считается";

function pendingOf(day: DayKpiDay): DayKpiRow["pending"] {
  if (!day.shotProgress) return {};
  const hint = progressHint(day.shotProgress);
  return { shot: hint, kef: hint, fkon: hint };
}

function updatedAtOf(day: DayKpiDay): string {
  const at = new Date(day.computedAt);
  if (Number.isNaN(at.getTime())) return "";
  const sameDay = moscowDay.format(at) === ruDate(day.date);
  return sameDay ? `на ${moscowTime.format(at)}` : `на ${moscowDayShort.format(at)} ${moscowTime.format(at)}`;
}

const emptyRow = (isoDay: string): DayKpiRow => ({
  key: isoDay,
  date: ruDate(isoDay),
  updatedAt: "",
  kids: NO_DATA,
  shot: NO_DATA,
  photos: NO_DATA,
  kef: NO_DATA,
  fkon: NO_DATA,
  pending: {},
});

/** Дни периода от старых к новым (не больше года до конца периода): итог точки или `undefined`, если его нет. */
function periodDays(from: string, to: string, days: DayKpiDay[] | undefined): { isoDay: string; day?: DayKpiDay }[] {
  const total = Math.min(dayCount(from, to), MAX_KPI_DAYS);
  const end = utcMs(to);
  if (!total || end === null) return [];
  const byDate = new Map((days ?? []).map((day) => [day.date, day]));
  const start = end - (total - 1) * DAY_MS;
  return Array.from({ length: total }, (_, i) => {
    const isoDay = isoOf(start + i * DAY_MS);
    return { isoDay, day: byDate.get(isoDay) };
  });
}

/** Строка на каждый день периода, от старых к новым (R-87.9, Макс 22.12); дни без итога — «нет данных». */
export function dayKpiRows(from: string, to: string, days: DayKpiDay[] | undefined): DayKpiRow[] {
  return periodDays(from, to, days).map(({ isoDay, day }) =>
    day
      ? {
          key: isoDay,
          date: ruDate(isoDay),
          updatedAt: updatedAtOf(day),
          kids: count(day.children),
          shot: count(day.shot),
          photos: intFormatter.format(day.photos),
          kef: ratio(day.kef, " %"),
          fkon: ratio(day.fkon),
          pending: pendingOf(day),
        }
      : emptyRow(isoDay)
  );
}

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const sum = (values: number[]): string =>
  values.length ? intFormatter.format(values.reduce((a, b) => a + b, 0)) : NO_DATA;

/** Среднее от чисел точки; округление — только при показе, как у дней. */
const mean = (values: number[], suffix = ""): string =>
  values.length ? `${twoDigits.format(values.reduce((a, b) => a + b, 0) / values.length)}${suffix}` : NO_DATA;

/**
 * [R-89] «Итого» за период: дети, отснято и Σ фото — сумма по дням, где в столбце число («нет данных» и «—» не входят);
 * КЭФ и ФКон — среднее дневных значений (выбор Макса 21.12, не пересчёт из сумм). Нет ни одного числа — «нет данных».
 * День, который ещё досчитывается, входит своими серыми числами, и такие столбцы «Итого» тоже серые (R-89.2, 3, 8; 22.12).
 */
export function dayKpiTotal(from: string, to: string, days: DayKpiDay[] | undefined): DayKpiRow {
  const withTotal = periodDays(from, to, days).flatMap(({ day }) => (day ? [day] : []));
  const pending: DayKpiRow["pending"] = {};
  const column = (key: PendingKey, value: (day: DayKpiDay) => unknown): number[] => {
    const counted = withTotal.filter((day) => isNumber(value(day)));
    if (counted.some((day) => day.shotProgress)) pending[key] = TOTAL_PENDING_HINT;
    return counted.map((day) => value(day) as number);
  };
  return {
    key: TOTAL_KEY,
    date: TOTAL_LABEL,
    updatedAt: "",
    kids: sum(withTotal.map((day) => day.children).filter(isNumber)),
    shot: sum(column("shot", (day) => day.shot)),
    photos: sum(withTotal.map((day) => day.photos).filter(isNumber)),
    kef: mean(column("kef", (day) => day.kef), " %"),
    fkon: mean(column("fkon", (day) => day.fkon)),
    pending,
  };
}
