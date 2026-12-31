import React from "react";
import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import AdministrationPage from "./Administration";

const journalProps = vi.fn();
const projects = [{ id: "b".repeat(24), name: "КТ Санкт-Петербург" }, { id: "c".repeat(24), name: "Тест-точка" }];
const profile = { id: "u1", roles: ["admin"], workplace: [] as string[] };

vi.mock("./JournalDownload", () => ({
  default: (props: unknown) => {
    journalProps(props);
    return <div>выгрузка журнала</div>;
  },
}));
vi.mock("./PendingUsersTab", () => ({ default: () => null }));
vi.mock("../../auth/auth", () => ({ useProfile: () => ({ data: profile }) }));
vi.mock("react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("../../apiV2/a7-service", () => ({
  useGetProjects: () => ({ data: { data: { projects } }, isLoading: false }),
  useGetUsersAll: () => ({ data: { data: [] } }),
  usePutUsersUpdate: () => ({ isLoading: false, isSuccess: false, mutate: vi.fn() }),
  useDeleteUsersDelete: () => ({ isLoading: false, mutateAsync: vi.fn() }),
}));

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }),
  });
});

beforeEach(() => {
  journalProps.mockClear();
  profile.roles = ["admin"];
});

describe("[R-95.4] «Администрирование»: выгрузка журнала с выбором филиала", () => {
  it("[R-95.4] админу — выгрузка, в выбор филиала уходят филиалы из списка проектов облака", () => {
    render(<AdministrationPage />);

    expect(screen.getByText("выгрузка журнала")).toBeTruthy();
    expect(journalProps).toHaveBeenLastCalledWith({ projects });
  });

  it("[R-95.8] не админу выгрузки нет", () => {
    profile.roles = ["supervisor"];

    render(<AdministrationPage />);

    expect(screen.queryByText("выгрузка журнала")).toBeNull();
    expect(journalProps).not.toHaveBeenCalled();
  });
});
