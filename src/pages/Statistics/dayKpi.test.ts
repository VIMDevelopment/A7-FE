import { DAY_KPI_COLUMNS, NO_DATA, dayKpiRows, type DayKpiDay } from "./dayKpi";

const day = (over: Partial<DayKpiDay> = {}): DayKpiDay => ({
  date: "2026-12-19",
  children: 40,
  shot: 30,
  shotProgress: null,
  photos: 1024,
  kef: 75,
  fkon: 34.13,
  computedAt: "2026-12-19T16:05:00.000Z",
  receivedAt: "2026-12-19T16:06:00.000Z",
  ...over,
});

const plain = (s: string) => s.replace(/\s/g, " ");

describe("dayKpiRows", () => {
  it("[R-87.1] день с итогом — пять чисел точки: дети, отснято, Σ фото, КЭФ в процентах и ФКон, два знака после запятой", () => {
    const [row] = dayKpiRows("2026-12-19", "2026-12-19", [day()]);

    expect(row.date).toBe("19.12.2026");
    expect(plain(row.kids)).toBe("40");
    expect(plain(row.shot)).toBe("30");
    expect(plain(row.photos)).toBe("1 024");
    expect(plain(row.kef)).toBe("75,00 %");
    expect(plain(row.fkon)).toBe("34,13");
  });

  it("[R-87.1] «нет данных» и «—» точки — те же в вебе: детей не ввели, распознавание выключено, деление на ноль", () => {
    const [row] = dayKpiRows("2026-12-19", "2026-12-19", [day({ children: null, shot: null, kef: null, fkon: "—" })]);

    expect([row.kids, row.shot, row.kef, row.fkon]).toEqual([NO_DATA, NO_DATA, NO_DATA, "—"]);
  });

  it("[R-86.3] 0 детей — фактический ноль, КЭФ «—»", () => {
    const [row] = dayKpiRows("2026-12-19", "2026-12-19", [day({ children: 0, kef: "—" })]);

    expect([row.kids, row.kef]).toEqual(["0", "—"]);
  });

  it("[R-85.8] расчёт «Отснято» на точке не закончен — «посчитано N из M» вместо числа", () => {
    const [row] = dayKpiRows("2026-12-19", "2026-12-19", [day({ shot: null, shotProgress: { done: 120, total: 130 }, kef: null, fkon: null })]);

    expect(plain(row.shot)).toBe("посчитано 120 из 130 фото");
  });

  it("[R-87.6] день без итога (старая точка не шлёт, точка была без связи) — «нет данных» во всех пяти", () => {
    const rows = dayKpiRows("2026-12-18", "2026-12-19", [day()]);

    expect(rows.map((r) => r.date)).toEqual(["19.12.2026", "18.12.2026"]);
    expect([rows[1].kids, rows[1].shot, rows[1].photos, rows[1].kef, rows[1].fkon]).toEqual([NO_DATA, NO_DATA, NO_DATA, NO_DATA, NO_DATA]);
    expect(rows[1].updatedAt).toBe("");
  });

  it("[R-87.2] у дня с итогом видно, на какое время точки он посчитан (по Москве)", () => {
    const [row] = dayKpiRows("2026-12-19", "2026-12-19", [day({ computedAt: "2026-12-19T16:05:00.000Z" })]);

    expect(row.updatedAt).toBe("на 19:05");
  });

  it("[R-87.6] итогов нет совсем — строка на каждый день периода, свежие сверху", () => {
    const rows = dayKpiRows("2026-12-01", "2026-12-03", undefined);

    expect(rows.map((r) => r.date)).toEqual(["03.12.2026", "02.12.2026", "01.12.2026"]);
  });
});

describe("DAY_KPI_COLUMNS", () => {
  it("[R-85.4] у «Отснято д.» подпись: снято отдельно, включая взрослых", () => {
    const shot = DAY_KPI_COLUMNS.find((c) => c.key === "shot");

    expect(shot?.title).toBe("Отснято д.");
    expect(shot?.hint).toBe("снято отдельно, включая взрослых");
  });

  it("[R-87.1] пять показателей — как в таблице ТЭО и в окне точки", () => {
    expect(DAY_KPI_COLUMNS.map((c) => c.title)).toEqual(["Кол-во детей", "Отснято д.", "Σ фото", "КЭФ", "ФКон"]);
  });
});
