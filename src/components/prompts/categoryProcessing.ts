import type { BindCategoryArgs, CategoryProcessing, CategoryWithProcessing } from "../../api/processingApi";
import type { CategoryModelInfo, ExplorerConfigResponse } from "../../api/explorerApi";

/**
 * Модель обработки по умолчанию — категория без привязки: с 08.12 Nano Banana Pro в 2К (R-82, та же, что на точках);
 * с 13.10 по 08.12 — grok-imagine-image (R-61, R-62). Выбора разрешения в окне улучшения нет. Цена — как в справочнике бэкенда.
 */
export const DEFAULT_MODEL_LABEL = "Nano Banana Pro ($0.15 за фото, 2К)";

/** Привязка категории или null — без привязки обработка идёт моделью по умолчанию (R-39.3, R-61). */
export function processingOf(
  category: CategoryWithProcessing | undefined
): CategoryProcessing | null {
  return category?.processing ?? null;
}

const usd = (value: number) =>
  `$${value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}`;

/** Короткая строка для админа: шаги цепочки и цена за фото (R-39.5). */
export function describeProcessing(processing: CategoryProcessing): string {
  const steps = processing.steps
    .map((s) => `${s.model.split("/")[1] ?? s.model}${s.resolution ? ` (${s.resolution.replace("K", "К")})` : ""}`)
    .join(" → ");
  return `${steps} · ~${usd(processing.estimateUsd)} за фото`;
}

// ── Привязка к модели без цепочки (R-75) ──

type Resolution = "2K" | "4K";
type BindingGroup = { label: string; options: { label: string; value: string }[] };

/** Так сервер помечает привязку к модели в записи категории; тем же префиксом помечен выбор модели в списке. */
const MODEL_PREFIX = "model:";
const CHAIN_PREFIX = "chain:";

const resolutionRu = (resolution: Resolution) => resolution.replace("K", "К");

const modelOf = (choice: string | undefined, models: CategoryModelInfo[] | undefined) =>
  choice?.startsWith(MODEL_PREFIX)
    ? (models ?? []).find((m) => m.slug === choice.slice(MODEL_PREFIX.length))
    : undefined;

/** Привязка к модели, а не к цепочке конструктора (R-75.5). */
export function isModelBinding(processing: CategoryProcessing): boolean {
  return processing.chainId.startsWith(MODEL_PREFIX);
}

/**
 * Список выбора в блоке «Обработка категории» (R-75.1): модели с ценой за фото и цепочки конструктора —
 * двумя группами; пустая группа не показывается.
 */
export function bindingOptions(
  config: Pick<ExplorerConfigResponse, "categoryModels" | "chains"> | undefined
): BindingGroup[] {
  const models = (config?.categoryModels ?? []).map((m) => ({
    label: m.resolutionChoice
      ? `${m.title} · 2К ${usd(m.priceUsd["2K"])} / 4К ${usd(m.priceUsd["4K"])}`
      : `${m.title} · ${usd(m.priceUsd["2K"])}`,
    value: `${MODEL_PREFIX}${m.slug}`,
  }));
  const chains = (config?.chains ?? [])
    .filter((chain) => chain.stepsInfo?.[0]?.kind !== "upscale")
    .map((chain) => ({
      label: `${chain.title} · ${usd(chain.estimateUsd)}`,
      value: `${CHAIN_PREFIX}${chain.id}`,
    }));
  return [
    { label: "Модели", options: models },
    { label: "Цепочки из конструктора", options: chains },
  ].filter((group) => group.options.length > 0);
}

/** Выбор качества (R-75.3): только у модели, различающей 2К и 4К; иначе null — выбора нет. */
export function qualityOptions(
  choice: string | undefined,
  models: CategoryModelInfo[] | undefined
): { label: string; value: Resolution }[] | null {
  const model = modelOf(choice, models);
  if (!model?.resolutionChoice) return null;
  return (["2K", "4K"] as const).map((resolution) => ({
    label: `${resolutionRu(resolution)} · ${usd(model.priceUsd[resolution])} за фото`,
    value: resolution,
  }));
}

/** Запрос привязки по выбору в списке (R-75.2); null — привязывать нечего. */
export function bindArgs(
  categoryId: string | undefined,
  choice: string | undefined,
  resolution: Resolution | undefined,
  models: CategoryModelInfo[] | undefined
): BindCategoryArgs | null {
  if (!categoryId || !choice) return null;
  if (choice.startsWith(CHAIN_PREFIX)) {
    return { categoryId, chainId: choice.slice(CHAIN_PREFIX.length) };
  }
  if (choice.startsWith(MODEL_PREFIX)) {
    const model = choice.slice(MODEL_PREFIX.length);
    return modelOf(choice, models)?.resolutionChoice
      ? { categoryId, model, resolution: resolution ?? "2K" }
      : { categoryId, model };
  }
  return null;
}

/** Строка привязки для справочника (R-75.5, R-39.5): модель — именем, качеством и ценой; цепочка — шагами. */
export function processingSummary(processing: CategoryProcessing): string {
  if (!isModelBinding(processing)) {
    return `Цепочка «${processing.chainTitle}»: ${describeProcessing(processing)}`;
  }
  const resolution = processing.steps[0]?.resolution;
  return `Модель «${processing.chainTitle}»${resolution ? `, ${resolutionRu(resolution)}` : ""} · ~${usd(
    processing.estimateUsd
  )} за фото`;
}

export function bindSuccessMessage(processing: CategoryProcessing): string {
  return `Категория привязана к ${isModelBinding(processing) ? "модели" : "цепочке"} «${processing.chainTitle}»`;
}

/**
 * Тело запроса улучшения (R-39.2): категория уходит всегда — по ней бэкенд берёт цепочку.
 * Разрешения нет (R-61): модель по умолчанию — только 2К, у цепочки оно задано шагами снимка.
 */
export function addLayerPayload(args: {
  photoId: string;
  prompt: string;
  categoryId: string;
}): { photoId: string; prompt: string; categoryId: string } {
  const { photoId, prompt, categoryId } = args;
  return { photoId, prompt, categoryId };
}
