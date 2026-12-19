/**
 * [R-87] Блок «Параметры KPI» статистики филиала. Итог дня присылает программа точки — пять готовых чисел из её окна
 * с теми же «нет данных» и «—»; веб их только показывает, формулы не повторяет. День без итога — «нет данных» (R-87.6).
 */
export const NO_DATA = "нет данных";
export const DASH = "—";
/** Столько дней отдаёт сервер за один запрос. */
export const MAX_KPI_DAYS = 366;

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

const shotOf = (day: DayKpiDay): string =>
  day.shotProgress
    ? `посчитано ${intFormatter.format(day.shotProgress.done)} из ${intFormatter.format(day.shotProgress.total)} фото`
    : count(day.shot);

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
});

/** Строка на каждый день периода, свежие сверху; дни без итога — «нет данных». */
export function dayKpiRows(from: string, to: string, days: DayKpiDay[] | undefined): DayKpiRow[] {
  const total = Math.min(dayCount(from, to), MAX_KPI_DAYS);
  const end = utcMs(to);
  if (!total || end === null) return [];
  const byDate = new Map((days ?? []).map((day) => [day.date, day]));
  return Array.from({ length: total }, (_, i) => {
    const isoDay = isoOf(end - i * DAY_MS);
    const day = byDate.get(isoDay);
    if (!day) return emptyRow(isoDay);
    return {
      key: isoDay,
      date: ruDate(isoDay),
      updatedAt: updatedAtOf(day),
      kids: count(day.children),
      shot: shotOf(day),
      photos: intFormatter.format(day.photos),
      kef: ratio(day.kef, " %"),
      fkon: ratio(day.fkon),
    };
  });
}
