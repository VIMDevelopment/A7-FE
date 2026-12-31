import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import JournalDownload from "./JournalDownload";

const downloadJournal = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock("./journalDownload", () => ({ downloadJournal: (...args: unknown[]) => downloadJournal(...args) }));

const BRANCH = "b".repeat(24);
const projects = [{ id: BRANCH, name: "КТ Санкт-Петербург" }, { id: "c".repeat(24), name: "Тест-точка" }, { name: "без номера" }];

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }),
  });
});

beforeEach(() => downloadJournal.mockClear());

describe("[R-95.4] выгрузка журнала админом: облако и точки одной таблицей, выбор филиала", () => {
  it("[R-95.4] подписи: записи об удалении — облака и всех точек, журнал действий — облака", () => {
    render(<JournalDownload projects={projects} />);

    expect(screen.getByText("Журнал (CSV): с")).toBeTruthy();
    expect(screen.getByText("Записи об удалении — облака и всех точек, журнал действий — облака.")).toBeTruthy();
    expect(screen.getByText("Все филиалы")).toBeTruthy();
  });

  it("[R-95.4] филиал не выбран — выгрузка по всем: филиала в запросе нет", async () => {
    render(<JournalDownload projects={projects} />);

    fireEvent.click(screen.getByText("Записи об удалении"));

    await waitFor(() => expect(downloadJournal).toHaveBeenCalledWith("deletion", { from: "", to: "", projectId: undefined }, expect.anything()));
  });

  it("[R-95.4] выбран филиал — его номер уходит в выгрузку; в списке только филиалы с номером", async () => {
    render(<JournalDownload projects={projects} />);

    fireEvent.mouseDown(screen.getByRole("combobox"));
    expect(screen.queryByText("без номера")).toBeNull();
    fireEvent.click(await screen.findByText("КТ Санкт-Петербург"));
    fireEvent.click(screen.getByText("Записи об удалении"));

    await waitFor(() => expect(downloadJournal).toHaveBeenCalledWith("deletion", { from: "", to: "", projectId: BRANCH }, expect.anything()));
  });
});
