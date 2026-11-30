import type { PromptResponse, PromptResponseHistoryItem } from "../../apiV2/a7-service/model";
import { photomenuGroups, photomenuScenes, photomenuSeries } from "./a7PhotomenuScenes";

/**
 * Справочник промптов (R-38): запись справочника = КАТЕГОРИЯ («Комикс»), её history =
 * ПРОМПТЫ внутри («Страница», «Значок»). Хранение и API прежние — десктоп на точках
 * синхронизирует справочник с прода и работает без нового релиза (R-38.7).
 */

/**
 * Какой промпт подставить после выбора категории (R-38.5): один промпт — он сам;
 * несколько — никакой, выбирает человек (это разные эффекты, а не версии одного).
 */
export function defaultPromptOf(category: PromptResponse | undefined): string | null {
  const prompts = category?.history ?? [];
  return prompts.length === 1 ? prompts[0].promptVersion ?? null : null;
}

/** Текст для нейросети — только у выбранного промпта; body категории не отправляется. */
export function promptBodyOf(
  category: PromptResponse | undefined,
  promptName: string | null
): string | undefined {
  if (!category || promptName == null) return undefined;
  const found = (category.history ?? []).find((h) => h.promptVersion === promptName);
  return found?.promptBody ?? undefined;
}

/** Проверка имени нового промпта в категории (R-38.3): не пустое и уникальное. */
export function validateNewPromptName(
  category: PromptResponse | undefined,
  rawName: string
): string | null {
  const name = rawName.trim();
  if (!name) return "Введите название промпта";
  if ((category?.history ?? []).some((h) => h.promptVersion === name)) {
    return `Промпт «${name}» уже есть в категории «${category?.title ?? ""}»`;
  }
  return null;
}

/** Имя новой категории (R-38.2): не пустое и уникальное — без учёта регистра и пробелов. */
export function validateNewCategoryName(
  categories: PromptResponse[],
  rawName: string
): string | null {
  const name = rawName.trim();
  if (!name) return "Введите название категории";
  const key = name.toLowerCase();
  const clash = categories.find((c) => (c.title ?? "").trim().toLowerCase() === key);
  return clash ? `Категория «${clash.title}» уже есть` : null;
}

/** Фотографу (модалка, Explorer) — только категории с промптами: в пустой применять нечего (R-38.5). */
export function categoriesWithPrompts(categories: PromptResponse[]): PromptResponse[] {
  return categories.filter((c) => (c.history ?? []).length > 0);
}

const sceneKey = (category: string, prompt: string) => JSON.stringify([category, prompt]);

const catalogText = (value: string) => value.trim().toLowerCase().replace(/ё/g, "е");
const presentationKey = (category: string, prompt: string) =>
  sceneKey(catalogText(category), catalogText(prompt));

const presentationByScene = new Map(
  photomenuScenes.flatMap(([category, prompt, group, title], order) => {
    const presentation = { group, title, order };
    return [
      [presentationKey(category, prompt), presentation],
      [presentationKey(category, title), presentation],
    ] as const;
  })
);

export function photomenuPresentation(category: string, prompt: string) {
  return presentationByScene.get(presentationKey(category, prompt));
}

type SeriesPresentation = { group: string; title?: string };
const presentationBySeries = new Map<string, SeriesPresentation>(
  Object.entries(photomenuSeries).map(([name, presentation]) => [catalogText(name), presentation])
);
const testGroup = "Служебные пробы";
const otherGroup = "Другие сюжеты";
const isTest = (title: string) => /^тест(?:[\s·.\-:]|$)/.test(catalogText(title));

function catalogOptions<Option>() {
  return new Map<string, Option[]>(
    [...photomenuGroups, otherGroup, testGroup].map((label) => [label, []])
  );
}

export function seriesGroups(categories: PromptResponse[]) {
  const groups = catalogOptions<{ label: string; value: string; searchText: string }>();
  for (const { title, id } of categories) {
    if (!id || !title) continue;
    const series = presentationBySeries.get(catalogText(title));
    const group = isTest(title) ? testGroup : series?.group ?? otherGroup;
    const label = series?.title ?? title;
    groups.get(group)?.push({ label, value: id, searchText: catalogText([label, group, title].join(" ")) });
  }
  return [...groups].filter(([, options]) => options.length > 0)
    .map(([label, options]) => ({ label, options }));
}

export function matchesCatalogSearch(input: string, option?: { [key: string]: unknown }) {
  return typeof option?.searchText === "string" && option.searchText.includes(catalogText(input));
}

type SceneOption = {
  label: string;
  value: string;
  categoryId: string;
  promptVersion: string;
  item: PromptResponseHistoryItem;
  searchText: string;
  order: number;
};

export function sceneGroups(
  categories: PromptResponse[],
  favoriteIds: ReadonlySet<string>
) {
  const groups = catalogOptions<SceneOption>();
  for (const category of categories) {
    const categoryId = category.id;
    if (!categoryId) continue;
    const categoryTitle = category.title ?? "";
    const series = presentationBySeries.get(catalogText(categoryTitle));
    for (const item of category.history ?? []) {
      const promptVersion = item.promptVersion;
      if (!promptVersion) continue;
      const display = photomenuPresentation(categoryTitle, promptVersion);
      const group = isTest(categoryTitle) || isTest(promptVersion)
        ? testGroup
        : display?.group ?? series?.group ?? otherGroup;
      const label = display?.title ?? (series || group === testGroup
        ? promptVersion
        : [categoryTitle, promptVersion].filter(Boolean).join(" · "));
      groups.get(group)?.push({
        label,
        value: sceneKey(categoryId, promptVersion),
        categoryId,
        promptVersion,
        item,
        searchText: catalogText([label, group, categoryTitle, series?.title, promptVersion].join(" ")),
        order: display?.order ?? Number.MAX_SAFE_INTEGER,
      });
    }
  }

  return [...groups]
    .filter(([, options]) => options.length > 0)
    .map(([label, options]) => ({
      label,
      options: options.sort((a, b) =>
        Number(favoriteIds.has(b.categoryId)) - Number(favoriteIds.has(a.categoryId))
        || a.order - b.order
      ),
    }));
}
