import React from "react";
import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import DayKpiBlock from "./DayKpiBlock";
import type { DayKpiDay } from "./dayKpi";

const useGetDayKpi = vi.fn();
vi.mock("../../api/dayKpiApi", () => ({ useGetDayKpi: (...args: unknown[]) => useGetDayKpi(...args) }));

const day: DayKpiDay = {
  date: "2026-12-19",
  children: 40,
  shot: 30,
  shotProgress: null,
  photos: 1024,
  kef: 75,
  fkon: 34.13,
  computedAt: "2026-12-19T16:05:00.000Z",
  receivedAt: "2026-12-19T16:06:00.000Z",
};

beforeAll(() => {
  // antd Table спрашивает размеры экрана
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }),
  });
});

beforeEach(() => useGetDayKpi.mockReset());

describe("DayKpiBlock", () => {
  it("[R-87.1] [R-87.6] филиал и период — строка на день: у дня с итогом пять чисел точки, у дня без итога «нет данных»", () => {
    useGetDayKpi.mockReturnValue({ data: { data: { days: [day] } }, isLoading: false, isError: false });

    render(<DayKpiBlock projectId={"b".repeat(24)} from="2026-12-18" to="2026-12-19" />);

    expect(useGetDayKpi).toHaveBeenCalledWith({ projectId: "b".repeat(24), from: "2026-12-18", to: "2026-12-19" });
    expect(screen.getByText("Параметры KPI")).toBeTruthy();
    expect(screen.getByText("19.12.2026")).toBeTruthy();
    expect(screen.getByText("18.12.2026")).toBeTruthy();
    expect(screen.getByText(/75,00\s%/)).toBeTruthy();
    expect(screen.getAllByText("нет данных")).toHaveLength(5);
  });

  it("[R-85.4] у «Отснято д.» подпись «снято отдельно, включая взрослых»", () => {
    useGetDayKpi.mockReturnValue({ data: { data: { days: [] } }, isLoading: false, isError: false });

    render(<DayKpiBlock projectId={"b".repeat(24)} from="2026-12-19" to="2026-12-19" />);

    // заголовок таблицы antd с прокруткой рисует дважды (видимый и для замера ширины)
    expect(screen.getAllByText("Отснято д.").length).toBeGreaterThan(0);
    expect(screen.getAllByText("снято отдельно, включая взрослых").length).toBeGreaterThan(0);
  });

  it("[R-87.7] период больше года — сервер не спрашиваем, просим выбрать короче", () => {
    useGetDayKpi.mockReturnValue({ data: undefined, isLoading: false, isError: false });

    render(<DayKpiBlock projectId={"b".repeat(24)} from="2025-01-01" to="2026-12-19" />);

    expect(useGetDayKpi).toHaveBeenCalledWith(undefined);
    expect(screen.getByText(/Период больше года/)).toBeTruthy();
  });
});
