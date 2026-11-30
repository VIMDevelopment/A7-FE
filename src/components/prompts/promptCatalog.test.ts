import {
  categoriesWithPrompts,
  defaultPromptOf,
  matchesCatalogSearch,
  photomenuPresentation,
  promptBodyOf,
  sceneGroups,
  seriesGroups,
  validateNewCategoryName,
  validateNewPromptName,
} from "./promptCatalog";
import type {
  PromptResponse,
  PromptResponseHistoryItem,
} from "../../apiV2/a7-service/model";

const item = (name: string, body = `body-${name}`): PromptResponseHistoryItem => ({
  promptVersion: name,
  promptBody: body,
  description: "",
  rate: 0,
});

const category = (history: PromptResponseHistoryItem[]): PromptResponse =>
  ({ id: "c1", title: "Комикс", body: "stale-category-body", history } as PromptResponse);

describe("Справочник: категории и промпты [R-38]", () => {
  it("[R-38.5] в категории с несколькими промптами промпт не подставляется — выбирает человек", () => {
    expect(defaultPromptOf(category([item("Страница"), item("Значок")]))).toBeNull();
  });

  it("[R-38.5] в категории с одним промптом он подставляется сам", () => {
    expect(defaultPromptOf(category([item("Страница")]))).toBe("Страница");
  });

  it("[R-38.5] без категории или без промптов подставлять нечего", () => {
    expect(defaultPromptOf(undefined)).toBeNull();
    expect(defaultPromptOf(category([]))).toBeNull();
  });

  it("[R-38.5] текст для улучшения — только выбранного промпта; body категории не отправляется", () => {
    const c = category([item("Страница"), item("Значок")]);
    expect(promptBodyOf(c, "Значок")).toBe("body-Значок");
    expect(promptBodyOf(c, null)).toBeUndefined();
    expect(promptBodyOf(c, "Нет такого")).toBeUndefined();
    expect(promptBodyOf(undefined, "Значок")).toBeUndefined();
  });

  it("[R-38.3] имя нового промпта: не пустое и уникальное в категории", () => {
    const c = category([item("Страница")]);
    expect(validateNewPromptName(c, "   ")).toBe("Введите название промпта");
    expect(validateNewPromptName(c, " Страница ")).toBe(
      "Промпт «Страница» уже есть в категории «Комикс»"
    );
    expect(validateNewPromptName(c, "Значок")).toBeNull();
  });

  it("[R-38.2] имя новой категории: не пустое и уникальное (без учёта регистра и пробелов)", () => {
    const cats = [category([item("Страница")])];
    expect(validateNewCategoryName(cats, "   ")).toBe("Введите название категории");
    expect(validateNewCategoryName(cats, " комикс ")).toBe("Категория «Комикс» уже есть");
    expect(validateNewCategoryName(cats, "Значки")).toBeNull();
  });

  it("[R-38.5] фотографу показываются только категории с промптами — в пустой применять нечего", () => {
    const empty = { id: "c2", title: "Пустая", body: "", history: [] } as PromptResponse;
    const noHistory = { id: "c3", title: "Старая", body: "x" } as PromptResponse;
    const full = category([item("Страница")]);
    expect(categoriesWithPrompts([empty, noHistory, full]).map((c) => c.id)).toEqual(["c1"]);
    expect(categoriesWithPrompts([])).toEqual([]);
  });
});

describe("Названия фотоменю", () => {
  it("сохраняет исходную категорию и текст при выборе совпадающего названия", () => {
    const zootopia = {
      ...category([item("Базовый", "original-body")]),
      title: "Зверополис",
      id: "zootopia",
    };
    const lemurs = {
      ...category([item("Трио Лемуров")]),
      title: "Мадагаскар",
      id: "lemurs",
    };
    const extra = {
      ...category([item("Базовый")]),
      title: "Новая категория",
      id: "other",
    };

    const [heroes, other] = sceneGroups([zootopia, lemurs, extra], new Set(["zootopia"]));

    expect(heroes.label).toBe("В кадре с героем");
    expect(heroes.options.map((entry) => entry.label)).toEqual([
      "Расследование с Джуди и Ником",
      "Танец с лемурами",
    ]);
    const selected = heroes.options[0];
    expect(selected.categoryId).toBe("zootopia");
    expect(selected.searchText).toContain("зверополис");
    expect(promptBodyOf(zootopia, selected.promptVersion)).toBe("original-body");
    expect(other.label).toBe("Другие сюжеты");
    expect(other.options[0].value).not.toBe(selected.value);
    expect(other.options[0].label).toBe("Новая категория · Базовый");
  });

  it("объединяет серии по сюжету, сохраняя ID обработки и старый поиск", () => {
    const [heroes, roles, trials] = seriesGroups([
      { id: "1", title: "Зверополис" },
      { id: "2", title: "Кунг-Фу Панда" },
      { id: "3", title: "Суперсемейка" },
      { id: "4", title: "Я - супергерой" },
      { id: "5", title: "Тест Чемпион" },
    ]);

    expect(heroes.label).toBe("В кадре с героем");
    expect(heroes.options.map(({ label, value }) => [label, value])).toEqual([
      ["Зверополис", "1"],
      ["Кунг-фу Панда", "2"],
      ["Суперсемейка", "3"],
    ]);
    expect(roles.label).toBe("В новой роли");
    expect(matchesCatalogSearch("Я - супергерой", roles.options[0])).toBe(true);
    expect(trials.label).toBe("Служебные пробы");
  });

  it("сохраняет группу при переименовании сюжета и для новых промптов серии", () => {
    const legacy = photomenuPresentation("Мадагаскар", "Четвёрка пингвинов");
    expect(legacy).toEqual(photomenuPresentation("Мадагаскар", "Пингвины на секретной миссии"));
    expect(legacy?.group).toBe("В кадре с героем");
    const [heroes, trials] = sceneGroups([
      {
        id: "panda",
        title: "Кунг-Фу Панда",
        history: [item("Зарядка с По"), item("Тест 30.11 · Зарядка с По")],
      },
    ], new Set());
    expect(heroes.options.map((option) => option.label)).toEqual(["Зарядка с По"]);
    expect(trials.label).toBe("Служебные пробы");
    expect(trials.options.map((option) => option.label)).toEqual(["Тест 30.11 · Зарядка с По"]);
  });
});
