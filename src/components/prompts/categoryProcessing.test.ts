import {
  addLayerPayload,
  bindArgs,
  bindingOptions,
  bindSuccessMessage,
  DEFAULT_MODEL_LABEL,
  describeProcessing,
  isModelBinding,
  processingOf,
  processingSummary,
  qualityOptions,
} from "./categoryProcessing";
import type { CategoryProcessing } from "../../api/processingApi";
import type { CategoryModelInfo, ExplorerChainConfig } from "../../api/explorerApi";

const bound: CategoryProcessing = {
  chainId: "ch-1",
  chainTitle: "Комикс · Seedream 4.5 → Crisp",
  steps: [
    { model: "bytedance/seedream-4.5", kind: "generative", resolution: "2K", estimateUsd: 0.04 },
    { model: "recraft-ai/recraft-crisp-upscale", kind: "upscale", estimateUsd: 0.006 },
  ],
  estimateUsd: 0.046,
  boundAt: "2026-10-05T12:00:00.000Z",
  boundBy: "max@wanmax.io",
};

describe("Привязка категории к цепочке обработки [R-39]", () => {
  it("[R-39.5] processingOf: null/undefined/нет категории → null, иначе привязка", () => {
    expect(processingOf(undefined)).toBeNull();
    expect(processingOf({} as never)).toBeNull();
    expect(processingOf({ processing: null } as never)).toBeNull();
    expect(processingOf({ processing: bound } as never)).toBe(bound);
  });

  it("[R-39.5] describeProcessing: шаги короткими именами с разрешением и цена за фото", () => {
    expect(describeProcessing(bound)).toBe("seedream-4.5 (2К) → recraft-crisp-upscale · ~$0.046 за фото");
  });

  it("[R-39.2][R-61] payload улучшения: categoryId всегда, разрешения нет — модель по умолчанию только 2К, у цепочки оно в шагах", () => {
    expect(addLayerPayload({ photoId: "ph", prompt: "p", categoryId: "cat" })).toStrictEqual({
      photoId: "ph",
      prompt: "p",
      categoryId: "cat",
    });
  });
});

describe("Модель обработки по умолчанию [R-61]", () => {
  it("[R-62] без привязки фото обрабатывает grok-imagine-image (v1) за $0.02, ~1 МП", () => {
    expect(DEFAULT_MODEL_LABEL).toBe("grok-imagine-image ($0.02 за фото, ~1 МП)");
  });
});

const models: CategoryModelInfo[] = [
  { slug: "xai/grok-imagine-image", title: "Grok Imagine Image (~1МП)", priceUsd: { "2K": 0.02, "4K": 0.02 }, resolutionChoice: false },
  { slug: "prunaai/flux-kontext-fast", title: "FLUX Kontext Fast (~1МП, быстрая)", priceUsd: { "2K": 0.01, "4K": 0.01 }, resolutionChoice: false },
  { slug: "google/nano-banana-pro", title: "Nano Banana Pro (нативно 2К/4К)", priceUsd: { "2K": 0.15, "4K": 0.3 }, resolutionChoice: true },
];
const chains = [
  { id: "ch-1", title: "Nano Banana → Real-ESRGAN", estimateUsd: 0.041 },
  { id: "ch-2", title: "Seedream 4 (нативный 2К/4К)", estimateUsd: 0.03 },
] as ExplorerChainConfig[];

const boundModel: CategoryProcessing = {
  chainId: "model:google/nano-banana-pro",
  chainTitle: "Nano Banana Pro (нативно 2К/4К)",
  steps: [{ model: "google/nano-banana-pro", kind: "generative", resolution: "4K", estimateUsd: 0.3 }],
  estimateUsd: 0.3,
  boundAt: "2026-11-30T12:00:00.000Z",
  boundBy: "zhenya@wanmax.io",
};

describe("Категории назначается модель без цепочки [R-75]", () => {
  it("[R-75.1] список выбора: группа «Модели» с ценой за фото и группа «Цепочки из конструктора»", () => {
    expect(bindingOptions({ categoryModels: models, chains })).toStrictEqual([
      {
        label: "Модели",
        options: [
          { label: "Grok Imagine Image (~1МП) · $0.02", value: "model:xai/grok-imagine-image" },
          { label: "FLUX Kontext Fast (~1МП, быстрая) · $0.01", value: "model:prunaai/flux-kontext-fast" },
          { label: "Nano Banana Pro (нативно 2К/4К) · 2К $0.15 / 4К $0.3", value: "model:google/nano-banana-pro" },
        ],
      },
      {
        label: "Цепочки из конструктора",
        options: [
          { label: "Nano Banana → Real-ESRGAN · $0.041", value: "chain:ch-1" },
          { label: "Seedream 4 (нативный 2К/4К) · $0.03", value: "chain:ch-2" },
        ],
      },
    ]);
  });

  it("[R-75.1] пустые группы не показываются; сервер без списка моделей — только цепочки, как раньше", () => {
    expect(bindingOptions({ chains })).toStrictEqual([
      { label: "Цепочки из конструктора", options: [
        { label: "Nano Banana → Real-ESRGAN · $0.041", value: "chain:ch-1" },
        { label: "Seedream 4 (нативный 2К/4К) · $0.03", value: "chain:ch-2" },
      ] },
    ]);
    expect(bindingOptions({ categoryModels: models, chains: [] })).toHaveLength(1);
    expect(bindingOptions(undefined)).toStrictEqual([]);
  });

  it("[R-75.3] качество выбирается только у модели, различающей 2К и 4К, — с ценой каждого", () => {
    expect(qualityOptions("model:google/nano-banana-pro", models)).toStrictEqual([
      { label: "2К · $0.15 за фото", value: "2K" },
      { label: "4К · $0.3 за фото", value: "4K" },
    ]);
    expect(qualityOptions("model:xai/grok-imagine-image", models)).toBeNull();
    expect(qualityOptions("chain:ch-1", models)).toBeNull();
    expect(qualityOptions(undefined, models)).toBeNull();
    expect(qualityOptions("model:acme/unknown", models)).toBeNull();
  });

  it("[R-75.2] запрос привязки: модель — слагом и качеством (2К по умолчанию), цепочка — идентификатором", () => {
    expect(bindArgs("cat-1", "model:prunaai/flux-kontext-fast", "4K", models)).toStrictEqual({
      categoryId: "cat-1",
      model: "prunaai/flux-kontext-fast",
    });
    expect(bindArgs("cat-1", "model:google/nano-banana-pro", undefined, models)).toStrictEqual({
      categoryId: "cat-1",
      model: "google/nano-banana-pro",
      resolution: "2K",
    });
    expect(bindArgs("cat-1", "model:google/nano-banana-pro", "4K", models)).toStrictEqual({
      categoryId: "cat-1",
      model: "google/nano-banana-pro",
      resolution: "4K",
    });
    expect(bindArgs("cat-1", "chain:ch-2", "4K", models)).toStrictEqual({ categoryId: "cat-1", chainId: "ch-2" });
  });

  it("[R-75.6] без категории или без выбора запрос не собирается", () => {
    expect(bindArgs(undefined, "model:prunaai/flux-kontext-fast", undefined, models)).toBeNull();
    expect(bindArgs("cat-1", undefined, undefined, models)).toBeNull();
    expect(bindArgs("cat-1", "что-то другое", undefined, models)).toBeNull();
  });

  it("[R-75.5] привязка к модели отличается от привязки к цепочке по записи категории", () => {
    expect(isModelBinding(boundModel)).toBe(true);
    expect(isModelBinding(bound)).toBe(false);
  });

  it("[R-75.5] строка для справочника: модель — именем, качеством и ценой; цепочка — как раньше, шагами", () => {
    expect(processingSummary(boundModel)).toBe("Модель «Nano Banana Pro (нативно 2К/4К)», 4К · ~$0.3 за фото");
    expect(
      processingSummary({
        ...boundModel,
        chainId: "model:prunaai/flux-kontext-fast",
        chainTitle: "FLUX Kontext Fast (~1МП, быстрая)",
        steps: [{ model: "prunaai/flux-kontext-fast", kind: "generative", estimateUsd: 0.01 }],
        estimateUsd: 0.01,
      })
    ).toBe("Модель «FLUX Kontext Fast (~1МП, быстрая)» · ~$0.01 за фото");
    expect(processingSummary(bound)).toBe(
      "Цепочка «Комикс · Seedream 4.5 → Crisp»: seedream-4.5 (2К) → recraft-crisp-upscale · ~$0.046 за фото"
    );
  });

  it("[R-75.2] сообщение после привязки называет модель или цепочку", () => {
    expect(bindSuccessMessage(boundModel)).toBe("Категория привязана к модели «Nano Banana Pro (нативно 2К/4К)»");
    expect(bindSuccessMessage(bound)).toBe("Категория привязана к цепочке «Комикс · Seedream 4.5 → Crisp»");
  });

  it("[R-39.5] describeProcessing для цепочки не изменился", () => {
    expect(describeProcessing(bound)).toBe("seedream-4.5 (2К) → recraft-crisp-upscale · ~$0.046 за фото");
  });
});
