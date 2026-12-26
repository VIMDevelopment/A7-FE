import { act, renderHook } from "@testing-library/react";
import {
  STATISTICS_BLOCKS,
  blocksStorageKey,
  describeFilters,
  filtersStorageKey,
  loadFilters,
  needsUsage,
  saveFilters,
  useStatisticsFilters,
  type FiltersStorage,
  type StatisticsFilters,
} from "./statisticsFilters";

const memory = (init: Record<string, string> = {}) => {
  const data = new Map(Object.entries(init));
  const storage: FiltersStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
  return { storage, data };
};

const broken: FiltersStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

const ALL = ["cost", "processing", "kpi"];
const FIRST_OPEN: StatisticsFilters = { projectId: null, period: null, blocks: ["cost", "processing", "kpi"] };
const CHOSEN: StatisticsFilters = { projectId: "p2", period: { from: "2026-11-26", to: "2026-12-02" }, blocks: ["kpi"] };
const stored = (value: unknown) => ({ [filtersStorageKey("u1")]: JSON.stringify(value) });

describe("statisticsFilters — что помнит браузер", () => {
  it("[R-88.1] три отметки в порядке страницы: «Затраты на ИИ», «Обработка ИИ», «Параметры KPI»", () => {
    expect(STATISTICS_BLOCKS.map((b) => b.label)).toEqual(["Затраты на ИИ", "Обработка ИИ", "Параметры KPI"]);
  });

  it("[R-90.5] в этом браузере страницу этот пользователь ещё не открывал — филиал и период не выбраны, отмечены все блоки", () => {
    expect(loadFilters(memory().storage, "u1")).toEqual(FIRST_OPEN);
  });

  it("[R-90.4] филиал, период и блоки сохраняются в браузере и читаются при следующем открытии; блоки — в порядке страницы", () => {
    const { storage } = memory();

    saveFilters(storage, "u1", { ...CHOSEN, blocks: ["kpi", "cost"] });

    expect(loadFilters(storage, "u1")).toEqual({ ...CHOSEN, blocks: ["cost", "kpi"] });
  });

  it("[R-88.3] блоки, записанные в другом порядке или с повтором, читаются в порядке страницы, без повторов", () => {
    const { storage } = memory(stored({ ...CHOSEN, blocks: ["kpi", "cost", "kpi"] }));

    expect(loadFilters(storage, "u1").blocks).toEqual(["cost", "kpi"]);
  });

  it("[R-88.3] [R-88.5] сняты все блоки — так и сохраняется", () => {
    const { storage } = memory();

    saveFilters(storage, "u1", { ...CHOSEN, blocks: [] });

    expect(loadFilters(storage, "u1").blocks).toEqual([]);
  });

  it("[R-90.4] у другого пользователя этого браузера — свой выбор: чужой не передаётся", () => {
    const { storage } = memory();

    saveFilters(storage, "u1", CHOSEN);

    expect(loadFilters(storage, "u2")).toEqual(FIRST_OPEN);
  });

  it("[R-90.4] хранилище недоступно — как при первом открытии, сохранение не роняет страницу", () => {
    expect(loadFilters(broken, "u1")).toEqual(FIRST_OPEN);
    expect(loadFilters(undefined, "u1")).toEqual(FIRST_OPEN);
    expect(() => saveFilters(broken, "u1", CHOSEN)).not.toThrow();
  });

  it("[R-90.4] в хранилище мусор целиком — как при первом открытии", () => {
    for (const junk of ["{", "null", '"kpi"', '["kpi"]', "42"]) {
      const { storage } = memory({ [filtersStorageKey("u1")]: junk });
      expect(loadFilters(storage, "u1")).toEqual(FIRST_OPEN);
    }
  });

  it.each([
    ["филиал — не строка", { projectId: 7 }, { projectId: null }],
    ["филиал — пустая строка", { projectId: "" }, { projectId: null }],
    ["филиал — слишком длинный", { projectId: "p".repeat(65) }, { projectId: null }],
    ["период — не объект", { period: "26.11–02.12" }, { period: null }],
    ["период без конца", { period: { from: "2026-11-26" } }, { period: null }],
    ["дня нет в календаре", { period: { from: "2026-02-30", to: "2026-03-02" } }, { period: null }],
    ["день не ГГГГ-ММ-ДД", { period: { from: "26.11.2026", to: "2026-12-02" } }, { period: null }],
    ["начало позже конца", { period: { from: "2026-12-02", to: "2026-11-26" } }, { period: null }],
    ["блоки — не список", { blocks: "kpi" }, { blocks: ALL }],
    ["в блоках чужое", { blocks: ["kpi", "charts"] }, { blocks: ALL }],
  ])("[R-90.4] мусор в одном поле (%s) — это поле как при первом открытии, остальные помнятся", (_what, junk, expected) => {
    const { storage } = memory(stored({ ...CHOSEN, ...junk }));

    expect(loadFilters(storage, "u1")).toEqual({ ...CHOSEN, ...expected });
  });

  it("[R-90.4] пользователь ещё не известен — как при первом открытии, в хранилище ничего не пишем", () => {
    const { storage, data } = memory();

    saveFilters(storage, undefined, CHOSEN);

    expect(data.size).toBe(0);
    expect(loadFilters(storage, undefined)).toEqual(FIRST_OPEN);
  });

  it("[R-88.3] [R-90.4] блоки, которые браузер помнил до R-90 (только списком), не теряются; новое — главнее", () => {
    const before = memory({ [blocksStorageKey("u1")]: '["kpi"]' });
    const both = memory({ [blocksStorageKey("u1")]: '["kpi"]', ...stored({ ...CHOSEN, blocks: ["cost"] }) });

    expect(loadFilters(before.storage, "u1")).toEqual({ projectId: null, period: null, blocks: ["kpi"] });
    expect(loadFilters(both.storage, "u1").blocks).toEqual(["cost"]);
  });

  it("[R-88.4] затраты и обработка берут числа из одного ответа — он нужен, пока виден хотя бы один из двух", () => {
    expect(needsUsage(["cost"])).toBe(true);
    expect(needsUsage(["processing"])).toBe(true);
    expect(needsUsage(["kpi"])).toBe(false);
    expect(needsUsage([])).toBe(false);
  });
});

describe("describeFilters — строка выбранного рядом с кнопкой", () => {
  const TODAY = "2026-12-22";

  it("[R-90.3] филиал · период · блоки; отмечены все — «все блоки»", () => {
    expect(describeFilters("Тест-точка Windows Server", { from: "2026-11-26", to: "2026-12-02" }, ["cost", "processing", "kpi"], TODAY))
      .toBe("Тест-точка Windows Server · 26.11–02.12 · все блоки");
  });

  it("[R-90.3] [R-90.5] период не выбирали — «сегодня»; один день — одной датой", () => {
    expect(describeFilters("Тест-точка", null, ["kpi"], TODAY)).toBe("Тест-точка · сегодня · Параметры KPI");
    expect(describeFilters("Тест-точка", { from: "2026-12-02", to: "2026-12-02" }, ["kpi"], TODAY)).toBe("Тест-точка · 02.12 · Параметры KPI");
  });

  it("[R-90.3] период не в этом году — даты с годом", () => {
    expect(describeFilters("Тест-точка", { from: "2025-12-30", to: "2026-01-02" }, ["kpi"], TODAY)).toBe("Тест-точка · 30.12.2025–02.01.2026 · Параметры KPI");
  });

  it("[R-90.3] отмечены не все — перечень в порядке страницы; ни одного — «блоки не выбраны»", () => {
    expect(describeFilters("Тест-точка", null, ["cost", "kpi"], TODAY)).toBe("Тест-точка · сегодня · Затраты на ИИ, Параметры KPI");
    expect(describeFilters("Тест-точка", null, [], TODAY)).toBe("Тест-точка · сегодня · блоки не выбраны");
  });
});

describe("useStatisticsFilters", () => {
  beforeEach(() => window.localStorage.clear());

  it("[R-90.4] выбор меняется по частям и весь сохраняется: период, потом блоки, потом филиал", () => {
    const { result } = renderHook(() => useStatisticsFilters("u1"));

    act(() => result.current[1]({ period: { from: "2026-11-26", to: "2026-12-02" } }));
    act(() => result.current[1]({ blocks: ["kpi"] }));
    act(() => result.current[1]({ projectId: "p2" }));

    expect(result.current[0]).toEqual(CHOSEN);
    expect(JSON.parse(window.localStorage.getItem(filtersStorageKey("u1")) ?? "null")).toEqual(CHOSEN);
  });

  // пробы второго взгляда на R-88 (KIPP, dbded6b) — на расширенном ключе
  it("[R-88.3] [R-90.4] пользователь стал известен после первого показа — читается его выбор, а не первый показ", () => {
    window.localStorage.setItem(filtersStorageKey("u1"), JSON.stringify(CHOSEN));
    const { result, rerender } = renderHook(({ userId }: { userId?: string }) => useStatisticsFilters(userId), {
      initialProps: { userId: undefined as string | undefined },
    });
    expect(result.current[0]).toEqual(FIRST_OPEN);
    rerender({ userId: "u1" });
    expect(result.current[0]).toEqual(CHOSEN);
  });

  it("[R-88.3] [R-90.4] сменился пользователь без перезагрузки — у второго свой выбор, выбор первого не трогается", () => {
    window.localStorage.setItem(filtersStorageKey("u1"), JSON.stringify(CHOSEN));
    const { result, rerender } = renderHook(({ userId }: { userId?: string }) => useStatisticsFilters(userId), {
      initialProps: { userId: "u1" as string | undefined },
    });
    expect(result.current[0]).toEqual(CHOSEN);
    rerender({ userId: "u2" });
    expect(result.current[0]).toEqual(FIRST_OPEN);
    act(() => result.current[1]({ blocks: ["cost"] }));
    expect(result.current[0]).toEqual({ ...FIRST_OPEN, blocks: ["cost"] });
    expect(JSON.parse(window.localStorage.getItem(filtersStorageKey("u2")) ?? "null")).toEqual({ ...FIRST_OPEN, blocks: ["cost"] });
    expect(JSON.parse(window.localStorage.getItem(filtersStorageKey("u1")) ?? "null")).toEqual(CHOSEN);
  });

  it("[R-88.3] [R-90.4] пользователь не известен — первый показ, даже если в хранилище есть запись без пользователя", () => {
    const { storage } = memory({ "wanmax.statistics.filters:undefined": JSON.stringify(CHOSEN) });
    expect(loadFilters(storage, undefined)).toEqual(FIRST_OPEN);
  });
});

describe("statisticsFilters — границы того, что помнит браузер", () => {
  it.each([
    ["филиал — ровно 64 знака", { projectId: "p".repeat(64) }],
    ["период — один день", { period: { from: "2026-12-02", to: "2026-12-02" } }],
  ])("[R-90.4] на границе (%s) — помнится как есть", (_what, kept) => {
    const { storage } = memory(stored({ ...CHOSEN, ...kept }));

    expect(loadFilters(storage, "u1")).toEqual({ ...CHOSEN, ...kept });
  });

  it("[R-90.4] конец периода — не день календаря, хотя строкой позже начала — период как при первом открытии", () => {
    const { storage } = memory(stored({ ...CHOSEN, period: { from: "2026-11-26", to: "2026-12-32" } }));

    expect(loadFilters(storage, "u1")).toEqual({ ...CHOSEN, period: null });
  });

  it("[R-90.3] у филиала нет имени — строка выбранного без пустого места в начале", () => {
    expect(describeFilters(undefined, null, ["kpi"], "2026-12-22")).toBe("сегодня · Параметры KPI");
    expect(describeFilters("", null, ["kpi"], "2026-12-22")).toBe("сегодня · Параметры KPI");
  });
});
