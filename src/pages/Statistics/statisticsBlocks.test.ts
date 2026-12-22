import { STATISTICS_BLOCKS, blocksStorageKey, loadBlocks, needsUsage, saveBlocks, type BlockStorage } from "./statisticsBlocks";

const memory = (init: Record<string, string> = {}) => {
  const data = new Map(Object.entries(init));
  const storage: BlockStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
  return { storage, data };
};

const broken: BlockStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

const ALL = ["cost", "processing", "kpi"];

describe("statisticsBlocks", () => {
  it("[R-88.1] три отметки в порядке страницы: «Затраты на ИИ», «Обработка ИИ», «Параметры KPI»", () => {
    expect(STATISTICS_BLOCKS.map((b) => b.label)).toEqual(["Затраты на ИИ", "Обработка ИИ", "Параметры KPI"]);
  });

  it("[R-88.1] в этом браузере страницу ещё не открывали — отмечены все три", () => {
    expect(loadBlocks(memory().storage, "u1")).toEqual(ALL);
  });

  it("[R-88.3] выбор сохраняется в браузере и читается при следующем открытии — в порядке страницы", () => {
    const { storage } = memory();

    saveBlocks(storage, "u1", ["kpi", "cost"]);

    expect(loadBlocks(storage, "u1")).toEqual(["cost", "kpi"]);
  });

  it("[R-88.3] записанное в другом порядке или с повтором читается в порядке страницы, без повторов", () => {
    const { storage } = memory({ [blocksStorageKey("u1")]: '["kpi","cost","kpi"]' });

    expect(loadBlocks(storage, "u1")).toEqual(["cost", "kpi"]);
  });

  it("[R-88.3] [R-88.5] сняты все три — так и сохраняется", () => {
    const { storage } = memory();

    saveBlocks(storage, "u1", []);

    expect(loadBlocks(storage, "u1")).toEqual([]);
  });

  it("[R-88.3] у другого пользователя этого браузера — свой выбор: чужой не передаётся", () => {
    const { storage } = memory();

    saveBlocks(storage, "u1", ["kpi"]);

    expect(loadBlocks(storage, "u2")).toEqual(ALL);
  });

  it("[R-88.3] хранилище недоступно — показываем все три, сохранение не роняет страницу", () => {
    expect(loadBlocks(broken, "u1")).toEqual(ALL);
    expect(loadBlocks(undefined, "u1")).toEqual(ALL);
    expect(() => saveBlocks(broken, "u1", ["kpi"])).not.toThrow();
  });

  it("[R-88.3] в хранилище мусор — показываем все три", () => {
    for (const junk of ["{", '"kpi"', '{"kpi":true}', '["kpi",1]', '["kpi","charts"]', "null"]) {
      const { storage } = memory({ [blocksStorageKey("u1")]: junk });
      expect(loadBlocks(storage, "u1")).toEqual(ALL);
    }
  });

  it("[R-88.3] пользователь ещё не известен — все три, в хранилище ничего не пишем", () => {
    const { storage, data } = memory();

    saveBlocks(storage, undefined, ["kpi"]);

    expect(data.size).toBe(0);
    expect(loadBlocks(storage, undefined)).toEqual(ALL);
  });

  it("[R-88.4] затраты и обработка берут числа из одного ответа — он нужен, пока виден хотя бы один из двух", () => {
    expect(needsUsage(["cost"])).toBe(true);
    expect(needsUsage(["processing"])).toBe(true);
    expect(needsUsage(["kpi"])).toBe(false);
    expect(needsUsage([])).toBe(false);
  });
});
