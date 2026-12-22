import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import StatisticsPage from "./Statistics";
import { blocksStorageKey } from "./statisticsBlocks";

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

describe("StatisticsPage — выбор блоков", () => {
  it("[R-88.1] рядом с филиалом и периодом три отметки; страница открыта впервые — отмечены все три, видны все три блока", () => {
    render(<StatisticsPage />);

    expect([box("Затраты на ИИ").checked, box("Обработка ИИ").checked, box("Параметры KPI").checked]).toEqual([true, true, true]);
    expect(screen.getByText(COST_HINT)).toBeTruthy();
    expect(screen.getByText(PROCESSING)).toBeTruthy();
    expect(screen.getByText(KPI_HINT)).toBeTruthy();
  });

  it("[R-88.2] сняли отметку — блок исчез, остальные на месте; поставили снова — вернулся за тот же филиал и период", async () => {
    render(<StatisticsPage />);
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByTitle("Вторая точка"));
    const before = useGetDayKpi.mock.calls[useGetDayKpi.mock.calls.length - 1][0];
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
    expect(useGetDayKpi.mock.calls[useGetDayKpi.mock.calls.length - 1][0]).toEqual(before);
  });

  it("[R-88.3] страницу открыли заново в том же браузере — те же блоки", () => {
    const first = render(<StatisticsPage />);
    fireEvent.click(box("Обработка ИИ"));
    first.unmount();

    render(<StatisticsPage />);

    expect(box("Обработка ИИ").checked).toBe(false);
    expect(screen.queryByText(PROCESSING)).toBeNull();
    expect(screen.getByText(COST_HINT)).toBeTruthy();
    expect(window.localStorage.getItem(blocksStorageKey("u1"))).not.toBeNull();
  });

  it("[R-88.3] в хранилище мусор — показаны все три", () => {
    window.localStorage.setItem(blocksStorageKey("u1"), "{мусор");

    render(<StatisticsPage />);

    expect([box("Затраты на ИИ").checked, box("Обработка ИИ").checked, box("Параметры KPI").checked]).toEqual([true, true, true]);
  });

  it("[R-88.4] скрыты затраты и обработка — их общий ответ у сервера не запрашивается; виден хотя бы один — запрашивается", () => {
    render(<StatisticsPage />);
    expect(usageEnabled()).toBe(true);

    fireEvent.click(box("Затраты на ИИ"));
    expect(usageEnabled()).toBe(true);

    fireEvent.click(box("Обработка ИИ"));
    expect(usageEnabled()).toBe(false);
  });

  it("[R-88.4] «Параметры KPI» скрыт — итоги дней не запрашиваются", () => {
    render(<StatisticsPage />);
    fireEvent.click(box("Параметры KPI"));
    useGetDayKpi.mockClear();

    fireEvent.click(box("Затраты на ИИ"));

    expect(useGetDayKpi).not.toHaveBeenCalled();
  });

  it("[R-88.5] сняты все три — вместо пустой страницы подсказка «Выберите, что показать»", () => {
    render(<StatisticsPage />);
    expect(screen.queryByText("Выберите, что показать")).toBeNull();

    fireEvent.click(box("Затраты на ИИ"));
    fireEvent.click(box("Обработка ИИ"));
    fireEvent.click(box("Параметры KPI"));

    expect(screen.getByText("Выберите, что показать")).toBeTruthy();
  });
});
