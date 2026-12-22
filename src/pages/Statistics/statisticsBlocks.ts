import { useCallback, useState } from "react";

/**
 * [R-88] Какие блоки показывает страница «Статистика». Выбор живёт только в этом браузере (localStorage) и у каждого
 * пользователя свой: на сервер не уходит, другим не передаётся. Хранилище недоступно или в нём мусор — показываем все три.
 */
export type StatisticsBlock = "cost" | "processing" | "kpi";

/** В порядке страницы. «Обработка ИИ» — карточки «Запусков обработки» и «Фотографий». */
export const STATISTICS_BLOCKS: { key: StatisticsBlock; label: string }[] = [
  { key: "cost", label: "Затраты на ИИ" },
  { key: "processing", label: "Обработка ИИ" },
  { key: "kpi", label: "Параметры KPI" },
];

export const NOTHING_SELECTED = "Выберите, что показать";

export type BlockStorage = Pick<Storage, "getItem" | "setItem">;

const ALL: StatisticsBlock[] = STATISTICS_BLOCKS.map((block) => block.key);

const isBlock = (value: unknown): value is StatisticsBlock =>
  typeof value === "string" && (ALL as string[]).includes(value);

export const blocksStorageKey = (userId: string) => `wanmax.statistics.blocks:${userId}`;

/** Видимые блоки в порядке страницы. Пользователь неизвестен, хранилища нет, записи нет или в ней мусор — все три. */
export function loadBlocks(storage: BlockStorage | undefined, userId: string | undefined): StatisticsBlock[] {
  if (!storage || !userId) return ALL;
  try {
    const raw = storage.getItem(blocksStorageKey(userId));
    if (raw === null) return ALL;
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || !value.every(isBlock)) return ALL;
    return ALL.filter((key) => value.includes(key));
  } catch {
    return ALL;
  }
}

/** Хранилище недоступно (приватный режим, квота) — выбор живёт до перезагрузки страницы. */
export function saveBlocks(storage: BlockStorage | undefined, userId: string | undefined, blocks: StatisticsBlock[]): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(blocksStorageKey(userId), JSON.stringify(ALL.filter((key) => blocks.includes(key))));
  } catch {
    // не сохранили — не беда
  }
}

/** [R-88.4] «Затраты на ИИ» и «Обработка ИИ» берут числа из одного ответа — он нужен, пока виден хотя бы один из двух. */
export const needsUsage = (blocks: StatisticsBlock[]): boolean => blocks.includes("cost") || blocks.includes("processing");

function browserStorage(): BlockStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** Выбор блоков пользователя `userId`: прочитан из браузера, каждое изменение туда же записано. */
export function useStatisticsBlocks(userId: string | undefined): [StatisticsBlock[], (next: StatisticsBlock[]) => void] {
  const [state, setState] = useState(() => ({ userId, blocks: loadBlocks(browserStorage(), userId) }));
  const blocks = state.userId === userId ? state.blocks : loadBlocks(browserStorage(), userId);
  const setBlocks = useCallback(
    (next: StatisticsBlock[]) => {
      const ordered = ALL.filter((key) => next.includes(key));
      saveBlocks(browserStorage(), userId, ordered);
      setState({ userId, blocks: ordered });
    },
    [userId]
  );
  return [blocks, setBlocks];
}
