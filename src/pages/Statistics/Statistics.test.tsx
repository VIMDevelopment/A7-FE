import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import dayjs from "dayjs";
import { vi } from "vitest";
import StatisticsPage from "./Statistics";
import { filtersStorageKey } from "./statisticsFilters";

const useGetPhotosProcessingusage = vi.fn();
const useGetDayKpi = vi.fn();
const profile = { id: "u1", workplace: ["p1", "p2"] };

vi.mock("../../apiV2/a7-service", () => ({
  useGetProjects: () => ({
    data: { data: { projects: [{ id: "p1", name: "Тест-точка" }, { id: "p2", name: "Вторая точка" }] } },
  }),
  useGetPhotosProcessingusage: (...args: unknown[]) => useGetPhotosProcessingusage(...args),
}));
vi.mock("../../api/dayKpiApi", () => ({ useGetDayKpi: (...args: unknown[]) => useGetDayKpi(...args) }));
vi.mock("../../auth/auth", () => ({ useProfile: () => ({ data: profile }) }));
vi.mock("../../auth/userData", () => ({ useShowPermissions: () => ({ hasPrivileges: () => false }) }));

const COST_HINT = /Сумма всех запусков ИИ-обработки/;
const PROCESSING = "Запусков обработки";
const KPI_HINT = /Итог дня считает и присылает программа точки/;

const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const openFilters = () => fireEvent.click(screen.getByRole("button", { name: /Фильтры/ }));
const summary = (container: HTMLElement) => container.querySelector('[class*="filtersSummary"]')?.textContent;
const lastKpi = () => useGetDayKpi.mock.calls[useGetDayKpi.mock.calls.length - 1][0];
const remember = (filters: unknown) => window.localStorage.setItem(filtersStorageKey("u1"), JSON.stringify(filters));
const today = () => dayjs().format("YYYY-MM-DD");
async function pickBranch(name: string) {
  fireEvent.mouseDown(screen.getByRole("combobox"));
  fireEvent.click(await screen.findByTitle(name));
}
const usageEnabled = () => {
  const calls = useGetPhotosProcessingusage.mock.calls;
  return (calls[calls.length - 1][1] as { query: { enabled: boolean } }).query.enabled;
};

beforeAll(() => {
  // antd спрашивает размеры экрана
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }),
  });
});

beforeEach(() => {
  window.localStorage.clear();
  useGetPhotosProcessingusage.mockReset();
  useGetPhotosProcessingusage.mockReturnValue({ data: { data: { totalRub: 1200, runCount: 7, photoCount: 12 } }, isLoading: false });
  useGetDayKpi.mockReset();
  useGetDayKpi.mockReturnValue({ data: { data: { days: [] } }, isLoading: false, isError: false });
});

describe("StatisticsPage — фильтры в кнопке (R-90)", () => {
  it("[R-90.1] под заголовком — кнопка «Фильтры» и строка выбранного; выбора филиала, периода и блоков на странице нет", () => {
    const { container } = render(<StatisticsPage />);

    expect(screen.getByRole("button", { name: /Фильтры/ })).toBeTruthy();
    expect(summary(container)).toBe("Тест-точка · сегодня · все блоки");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(container.querySelector(".ant-picker-range")).toBeNull();
  });

  it("[R-90.2] «Фильтры» — панель «Филиал», «Период», «Показать»; выбор действует сразу, «Применить» нет; закрывается кнопкой", async () => {
    const { container } = render(<StatisticsPage />);
    openFilters();
    const panel = within(screen.getByRole("dialog"));

    expect(["Филиал", "Период", "Показать"].map((label) => panel.getAllByText(label).length > 0)).toEqual([true, true, true]);
    expect(panel.queryByRole("button", { name: /Применить/ })).toBeNull();

    await pickBranch("Вторая точка");
    expect(lastKpi()).toMatchObject({ projectId: "p2" });
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(panel.getByRole("button", { name: /close|закрыть/i }));
    expect(summary(container)).toBe("Вторая точка · сегодня · все блоки");
  });

  it("[R-90.2] нажатие мимо панели закрывает её", () => {
    render(<StatisticsPage />);
    openFilters();
    expect(document.querySelector(".ant-drawer-open")).not.toBeNull();

    fireEvent.click(document.querySelector(".ant-drawer-mask") as HTMLElement);

    expect(document.querySelector(".ant-drawer-open")).toBeNull();
  });

  it("[R-90.3] строка выбранного — вслед за выбором: сняли блок — перечень остальных", () => {
    const { container } = render(<StatisticsPage />);
    openFilters();

    fireEvent.click(box("Обработка ИИ"));

    expect(summary(container)).toBe("Тест-точка · сегодня · Затраты на ИИ, Параметры KPI");
  });

  it("[R-90.4] страницу открыли заново в том же браузере — тот же филиал, период и блоки, и запросы — за них", () => {
    remember({ projectId: "p2", period: { from: "2026-11-26", to: "2026-12-02" }, blocks: ["kpi"] });

    const { container } = render(<StatisticsPage />);

    expect(summary(container)).toBe("Вторая точка · 26.11–02.12 · Параметры KPI");
    expect(lastKpi()).toEqual({ projectId: "p2", from: "2026-11-26", to: "2026-12-02" });
    expect(usageEnabled()).toBe(false);
  });

  it("[R-90.4] выбранное в панели помнится после закрытия страницы", async () => {
    const first = render(<StatisticsPage />);
    openFilters();
    await pickBranch("Вторая точка");
    fireEvent.click(box("Обработка ИИ"));
    first.unmount();

    const { container } = render(<StatisticsPage />);

    expect(summary(container)).toBe("Вторая точка · сегодня · Затраты на ИИ, Параметры KPI");
    expect(window.localStorage.getItem(filtersStorageKey("u1"))).not.toBeNull();
  });

  it("[R-90.4] период, выбранный в панели, помнится датами", () => {
    const { container } = render(<StatisticsPage />);
    openFilters();
    const [start, end] = Array.from(screen.getByRole("dialog").querySelectorAll(".ant-picker-range input")) as HTMLInputElement[];

    fireEvent.mouseDown(start);
    fireEvent.focus(start);
    fireEvent.change(start, { target: { value: "26.11.2026" } });
    fireEvent.keyDown(start, { key: "Enter", code: "Enter", keyCode: 13 });
    fireEvent.change(end, { target: { value: "02.12.2026" } });
    fireEvent.keyDown(end, { key: "Enter", code: "Enter", keyCode: 13 });

    expect(lastKpi()).toMatchObject({ from: "2026-11-26", to: "2026-12-02" });
    expect(summary(container)).toBe("Тест-точка · 26.11–02.12 · все блоки");
    expect(JSON.parse(window.localStorage.getItem(filtersStorageKey("u1")) ?? "null").period).toEqual({ from: "2026-11-26", to: "2026-12-02" });
  });

  it("[R-90.5] первое открытие в этом браузере — первый доступный филиал, период «сегодня», все блоки", () => {
    render(<StatisticsPage />);

    expect(lastKpi()).toEqual({ projectId: "p1", from: today(), to: today() });
    expect(usageEnabled()).toBe(true);
  });

  it("[R-90.6] запомненный филиал больше не доступен — первый доступный, без ошибки; чужой не запрашивается", () => {
    remember({ projectId: "p9", period: null, blocks: ["cost", "processing", "kpi"] });

    const { container } = render(<StatisticsPage />);

    expect(summary(container)).toBe("Тест-точка · сегодня · все блоки");
    expect(lastKpi()).toMatchObject({ projectId: "p1" });
    const asked = [...useGetDayKpi.mock.calls, ...useGetPhotosProcessingusage.mock.calls].map((call) => JSON.stringify(call[0] ?? null));
    expect(asked.some((params) => params.includes("p9"))).toBe(false);
  });

  it("[R-90.7] узкий экран — та же кнопка, панель на ширину экрана; широкий — панель сбоку", () => {
    const narrow = render(<StatisticsPage />);
    openFilters();
    const width = () => (document.querySelector(".ant-drawer-content-wrapper") as HTMLElement).style.width;
    expect(width()).toBe("100%");
    narrow.unmount();
    document.body.innerHTML = "";

    const narrowMatch = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...narrowMatch(query), matches: /min-width/.test(query) })) as typeof window.matchMedia;
    try {
      render(<StatisticsPage />);
      openFilters();
      expect(width()).toBe("380px");
    } finally {
      window.matchMedia = narrowMatch;
    }
  });
});

describe("StatisticsPage — панель на телефоне (R-90.7, обход стенда 22.12)", () => {
  it("[R-90.7] календарь периода — с классом, по которому на узком экране месяцы встают столбиком и не уходят за край", async () => {
    render(<StatisticsPage />);
    openFilters();
    const start = screen.getByRole("dialog").querySelector(".ant-picker-range input") as HTMLInputElement;

    fireEvent.mouseDown(start);
    fireEvent.focus(start);
    fireEvent.click(start);

    await waitFor(() => expect(document.querySelector(".ant-picker-dropdown")).not.toBeNull());
    expect((document.querySelector(".ant-picker-dropdown") as HTMLElement).className).toMatch(/rangePopup/);
  });

  it("[R-90.7] узкий экран — календарь открывается внутри панели (панель прокручивается до нижних дней); широкий — поверх страницы", async () => {
    const openCalendar = async () => {
      openFilters();
      const start = screen.getByRole("dialog").querySelector(".ant-picker-range input") as HTMLInputElement;
      fireEvent.mouseDown(start);
      fireEvent.focus(start);
      fireEvent.click(start);
      await waitFor(() => expect(document.querySelector(".ant-picker-dropdown")).not.toBeNull());
      return document.querySelector(".ant-picker-dropdown") as HTMLElement;
    };

    const narrow = render(<StatisticsPage />);
    const inPanel = await openCalendar();
    expect(screen.getByRole("dialog").contains(inPanel)).toBe(true);
    narrow.unmount();
    document.body.innerHTML = "";

    const narrowMatch = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...narrowMatch(query), matches: /min-width/.test(query) })) as typeof window.matchMedia;
    try {
      render(<StatisticsPage />);
      const overPage = await openCalendar();
      expect(screen.getByRole("dialog").contains(overPage)).toBe(false);
    } finally {
      window.matchMedia = narrowMatch;
    }
  });
});

describe("StatisticsPage — выбор блоков в панели (R-88)", () => {
  it("[R-88.1] в панели после филиала и периода — три отметки; страница открыта впервые — отмечены все три, видны все три блока", () => {
    render(<StatisticsPage />);
    openFilters();

    expect([box("Затраты на ИИ").checked, box("Обработка ИИ").checked, box("Параметры KPI").checked]).toEqual([true, true, true]);
    expect(screen.getByText(COST_HINT)).toBeTruthy();
    expect(screen.getByText(PROCESSING)).toBeTruthy();
    expect(screen.getByText(KPI_HINT)).toBeTruthy();
  });

  it("[R-88.2] сняли отметку — блок исчез, остальные на месте; поставили снова — вернулся за тот же филиал и период", async () => {
    render(<StatisticsPage />);
    openFilters();
    await pickBranch("Вторая точка");
    const before = lastKpi();
    expect(before).toMatchObject({ projectId: "p2" });

    fireEvent.click(box("Затраты на ИИ"));
    expect(screen.queryByText(COST_HINT)).toBeNull();
    expect(screen.getByText(PROCESSING)).toBeTruthy();
    expect(screen.getByText(KPI_HINT)).toBeTruthy();

    fireEvent.click(box("Параметры KPI"));
    expect(screen.queryByText(KPI_HINT)).toBeNull();
    fireEvent.click(box("Параметры KPI"));
    fireEvent.click(box("Затраты на ИИ"));

    expect(screen.getByText(COST_HINT)).toBeTruthy();
    expect(screen.getByText(KPI_HINT)).toBeTruthy();
    expect(lastKpi()).toEqual(before);
  });

  it("[R-88.3] в хранилище мусор — показаны все три", () => {
    window.localStorage.setItem(filtersStorageKey("u1"), "{мусор");

    render(<StatisticsPage />);
    openFilters();

    expect([box("Затраты на ИИ").checked, box("Обработка ИИ").checked, box("Параметры KPI").checked]).toEqual([true, true, true]);
  });

  it("[R-88.4] скрыты затраты и обработка — их общий ответ у сервера не запрашивается; виден хотя бы один — запрашивается", () => {
    render(<StatisticsPage />);
    openFilters();
    expect(usageEnabled()).toBe(true);

    fireEvent.click(box("Затраты на ИИ"));
    expect(usageEnabled()).toBe(true);

    fireEvent.click(box("Обработка ИИ"));
    expect(usageEnabled()).toBe(false);
  });

  it("[R-88.4] «Параметры KPI» скрыт — итоги дней не запрашиваются", () => {
    render(<StatisticsPage />);
    openFilters();
    fireEvent.click(box("Параметры KPI"));
    useGetDayKpi.mockClear();

    fireEvent.click(box("Затраты на ИИ"));

    expect(useGetDayKpi).not.toHaveBeenCalled();
  });

  it("[R-88.5] сняты все три — вместо пустой страницы подсказка «Выберите, что показать»", () => {
    render(<StatisticsPage />);
    openFilters();
    expect(screen.queryByText("Выберите, что показать")).toBeNull();

    fireEvent.click(box("Затраты на ИИ"));
    fireEvent.click(box("Обработка ИИ"));
    fireEvent.click(box("Параметры KPI"));

    expect(screen.getByText("Выберите, что показать")).toBeTruthy();
  });
});

describe("StatisticsPage — затраты и обработка за период, выбранный в панели", () => {
  it("[R-90.2] [R-88.4] выбрали в панели период, потом филиал — затраты и обработка запрашиваются за новые даты и новый филиал", async () => {
    const lastUsage = () => useGetPhotosProcessingusage.mock.calls[useGetPhotosProcessingusage.mock.calls.length - 1][0];
    render(<StatisticsPage />);
    openFilters();
    const [start, end] = Array.from(screen.getByRole("dialog").querySelectorAll(".ant-picker-range input")) as HTMLInputElement[];

    fireEvent.mouseDown(start);
    fireEvent.focus(start);
    fireEvent.change(start, { target: { value: "26.11.2026" } });
    fireEvent.keyDown(start, { key: "Enter", code: "Enter", keyCode: 13 });
    fireEvent.change(end, { target: { value: "02.12.2026" } });
    fireEvent.keyDown(end, { key: "Enter", code: "Enter", keyCode: 13 });

    expect(lastUsage()).toEqual({ projectId: "p1", from: "2026-11-26T00:00:00.000Z", to: "2026-12-02T23:59:59.999Z" });

    await pickBranch("Вторая точка");

    expect(lastUsage()).toEqual({ projectId: "p2", from: "2026-11-26T00:00:00.000Z", to: "2026-12-02T23:59:59.999Z" });
  });
});
