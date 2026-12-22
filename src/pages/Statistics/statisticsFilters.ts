import { useCallback, useState } from "react";

/**
 * [R-90] Фильтры страницы «Статистика» — филиал, период и блоки (R-88). Выбор живёт только в этом браузере (localStorage)
 * и у каждого пользователя свой: на сервер не уходит, другим не передаётся. Хранилища нет или в нём мусор — как при первом
 * открытии: первый доступный филиал, период «сегодня», все блоки; мусор в одном поле не сбрасывает остальные.
 */
export type StatisticsBlock = "cost" | "processing" | "kpi";

/** В порядке страницы. «Обработка ИИ» — карточки «Запусков обработки» и «Фотографий». */
export const STATISTICS_BLOCKS: { key: StatisticsBlock; label: string }[] = [
  { key: "cost", label: "Затраты на ИИ" },
  { key: "processing", label: "Обработка ИИ" },
  { key: "kpi", label: "Параметры KPI" },
];

export const NOTHING_SELECTED = "Выберите, что показать";

export type FiltersStorage = Pick<Storage, "getItem" | "setItem">;

/** Период датами ГГГГ-ММ-ДД, оба конца включительно. */
export type StatisticsPeriod = { from: string; to: string };

export type StatisticsFilters = {
  /** выбранный филиал; null — не выбирали: первый доступный (R-90.5, R-90.6) */
  projectId: string | null;
  /** выбранный период; null — не выбирали: каждый день «сегодня» (R-90.5) */
  period: StatisticsPeriod | null;
  /** видимые блоки в порядке страницы (R-88) */
  blocks: StatisticsBlock[];
};

const ALL: StatisticsBlock[] = STATISTICS_BLOCKS.map((block) => block.key);
const FIRST_OPEN: StatisticsFilters = { projectId: null, period: null, blocks: ALL };
const MAX_PROJECT_ID = 64;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export const filtersStorageKey = (userId: string) => `wanmax.statistics.filters:${userId}`;
/** До R-90 браузер помнил только блоки — списком под этим ключом; читается, пока нового выбора нет. */
export const blocksStorageKey = (userId: string) => `wanmax.statistics.blocks:${userId}`;

const isBlock = (value: unknown): value is StatisticsBlock =>
  typeof value === "string" && (ALL as string[]).includes(value);

const inPageOrder = (blocks: StatisticsBlock[]): StatisticsBlock[] => ALL.filter((key) => blocks.includes(key));

const blocksOf = (value: unknown): StatisticsBlock[] =>
  Array.isArray(value) && value.every(isBlock) ? inPageOrder(value) : ALL;

const projectOf = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 && value.length <= MAX_PROJECT_ID ? value : null;

/** Настоящий календарный день в виде ГГГГ-ММ-ДД. */
function isIsoDay(value: unknown): value is string {
  const match = typeof value === "string" ? ISO_DAY.exec(value) : null;
  if (!match) return false;
  const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return day.toISOString().slice(0, 10) === value;
}

function periodOf(value: unknown): StatisticsPeriod | null {
  if (typeof value !== "object" || value === null) return null;
  const { from, to } = value as Record<string, unknown>;
  return isIsoDay(from) && isIsoDay(to) && from <= to ? { from, to } : null;
}

function read(storage: FiltersStorage, userId: string): StatisticsFilters {
  const raw = storage.getItem(filtersStorageKey(userId));
  if (raw === null) {
    const before = storage.getItem(blocksStorageKey(userId));
    return { ...FIRST_OPEN, blocks: before === null ? ALL : blocksOf(JSON.parse(before)) };
  }
  const value: unknown = JSON.parse(raw);
  if (typeof value !== "object" || value === null) return FIRST_OPEN;
  const { projectId, period, blocks } = value as Record<string, unknown>;
  return { projectId: projectOf(projectId), period: periodOf(period), blocks: blocksOf(blocks) };
}

/** Выбор пользователя в этом браузере. Пользователь неизвестен, хранилища нет или в нём мусор — как при первом открытии. */
export function loadFilters(storage: FiltersStorage | undefined, userId: string | undefined): StatisticsFilters {
  if (!storage || !userId) return FIRST_OPEN;
  try {
    return read(storage, userId);
  } catch {
    return FIRST_OPEN;
  }
}

/** Хранилище недоступно (приватный режим, квота) — выбор живёт до перезагрузки страницы. */
export function saveFilters(storage: FiltersStorage | undefined, userId: string | undefined, filters: StatisticsFilters): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(filtersStorageKey(userId), JSON.stringify({ ...filters, blocks: inPageOrder(filters.blocks) }));
  } catch {
    // не сохранили — не беда
  }
}

/** [R-88.4] «Затраты на ИИ» и «Обработка ИИ» берут числа из одного ответа — он нужен, пока виден хотя бы один из двух. */
export const needsUsage = (blocks: StatisticsBlock[]): boolean => blocks.includes("cost") || blocks.includes("processing");

const dayMonth = (isoDay: string) => `${isoDay.slice(8, 10)}.${isoDay.slice(5, 7)}`;
const fullDate = (isoDay: string) => `${dayMonth(isoDay)}.${isoDay.slice(0, 4)}`;

function periodText(period: StatisticsPeriod | null, today: string): string {
  if (!period) return "сегодня";
  const thisYear = period.from.slice(0, 4) === today.slice(0, 4) && period.to.slice(0, 4) === today.slice(0, 4);
  const date = thisYear ? dayMonth : fullDate;
  return period.from === period.to ? date(period.from) : `${date(period.from)}–${date(period.to)}`;
}

function blocksText(blocks: StatisticsBlock[]): string {
  if (blocks.length === 0) return "блоки не выбраны";
  if (ALL.every((key) => blocks.includes(key))) return "все блоки";
  return STATISTICS_BLOCKS.filter((block) => blocks.includes(block.key)).map((block) => block.label).join(", ");
}

/** [R-90.3] Строка выбранного рядом с кнопкой «Фильтры»: филиал · период · блоки. `today` — ГГГГ-ММ-ДД. */
export function describeFilters(
  projectName: string | undefined,
  period: StatisticsPeriod | null,
  blocks: StatisticsBlock[],
  today: string
): string {
  return [projectName, periodText(period, today), blocksText(blocks)].filter(Boolean).join(" · ");
}

function browserStorage(): FiltersStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** Фильтры пользователя `userId`: прочитаны из браузера, каждое изменение (часть выбора) туда же записано. */
export function useStatisticsFilters(
  userId: string | undefined
): [StatisticsFilters, (patch: Partial<StatisticsFilters>) => void] {
  const [state, setState] = useState(() => ({ userId, filters: loadFilters(browserStorage(), userId) }));
  const filters = state.userId === userId ? state.filters : loadFilters(browserStorage(), userId);
  const update = useCallback(
    (patch: Partial<StatisticsFilters>) => {
      const next = { ...filters, ...patch };
      const ordered = { ...next, blocks: inPageOrder(next.blocks) };
      saveFilters(browserStorage(), userId, ordered);
      setState({ userId, filters: ordered });
    },
    [filters, userId]
  );
  return [filters, update];
}
