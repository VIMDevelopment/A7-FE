import { DAY_KPI_COLUMNS, NO_DATA, TOTAL_HINT, dayKpiRows, dayKpiTotal, type DayKpiDay } from "./dayKpi";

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

describe("dayKpiTotal", () => {
  it("[R-89.1] за период в один день — строка «Итого» с теми же пятью столбцами, без времени расчёта", () => {
    const total = dayKpiTotal("2026-12-19", "2026-12-19", [day()]);

    expect(total.date).toBe("Итого");
    expect(total.updatedAt).toBe("");
    expect([total.kids, total.shot, total.photos, total.kef, total.fkon].map(plain)).toEqual(["40", "30", "1 024", "75,00 %", "34,13"]);
  });

  it("[R-89.2] дети, отснято, Σ фото — сумма по дням с числом; «нет данных» и «посчитано N из M» в сумму не входят", () => {
    const total = dayKpiTotal("2026-12-15", "2026-12-19", [
      day({ date: "2026-12-19", children: 40, shot: 30, photos: 9000 }),
      day({ date: "2026-12-18", children: null, shot: null, photos: 1500 }),
      day({ date: "2026-12-17", children: 2, shot: 7, shotProgress: { done: 120, total: 130 }, photos: 84 }),
      day({ date: "2026-12-16", children: 0, shot: 0, photos: 0, kef: "—", fkon: "—" }),
      // 15.12 итога нет — «нет данных» во всех столбцах
    ]);

    expect([total.kids, total.shot, total.photos].map(plain)).toEqual(["42", "30", "10 584"]);
  });

  it("[R-89.3] КЭФ и ФКон — среднее дневных значений, а не пересчёт из сумм: 100,00 % и 50,00 % → 75,00 %", () => {
    const total = dayKpiTotal("2026-12-18", "2026-12-19", [
      day({ date: "2026-12-19", children: 10, shot: 10, kef: 100, photos: 100, fkon: 10 }),
      day({ date: "2026-12-18", children: 30, shot: 15, kef: 50, photos: 300, fkon: 20 }),
    ]);

    // из сумм было бы 25 / 40 = 62,50 % и 400 / 25 = 16,00
    expect(plain(total.kef)).toBe("75,00 %");
    expect(plain(total.fkon)).toBe("15,00");
  });

  it("[R-89.3] дни с «нет данных» и «—» в среднее КЭФ и ФКон не входят", () => {
    const total = dayKpiTotal("2026-12-16", "2026-12-19", [
      day({ date: "2026-12-19", kef: 60, fkon: 12 }),
      day({ date: "2026-12-18", kef: null, fkon: null }),
      day({ date: "2026-12-17", kef: "—", fkon: "—" }),
      day({ date: "2026-12-16", kef: 80, fkon: 18 }),
    ]);

    expect(plain(total.kef)).toBe("70,00 %");
    expect(plain(total.fkon)).toBe("15,00");
  });

  it("[R-89.4] в столбце за период нет ни одного числа — в «Итого» «нет данных»", () => {
    const empty = dayKpiTotal("2026-12-18", "2026-12-19", undefined);
    const noNumbers = dayKpiTotal("2026-12-19", "2026-12-19", [
      day({ children: null, shot: null, shotProgress: { done: 1, total: 2 }, kef: "—", fkon: null }),
    ]);

    expect([empty.kids, empty.shot, empty.photos, empty.kef, empty.fkon]).toEqual([NO_DATA, NO_DATA, NO_DATA, NO_DATA, NO_DATA]);
    expect([noNumbers.kids, noNumbers.shot, noNumbers.kef, noNumbers.fkon]).toEqual([NO_DATA, NO_DATA, NO_DATA, NO_DATA]);
  });

  it("[R-89.5] среднее — от чисел точки, округление только при показе, как у дней", () => {
    // по два знака на день было бы 1,01 + 1,01 + 1,00 → 1,01; от чисел точки — 1,0047 → 1,00
    const total = dayKpiTotal("2026-12-17", "2026-12-19", [
      day({ date: "2026-12-19", kef: 1.006, fkon: 1.006 }),
      day({ date: "2026-12-18", kef: 1.006, fkon: 1.006 }),
      day({ date: "2026-12-17", kef: 1.002, fkon: 1.002 }),
    ]);

    expect(plain(total.kef)).toBe("1,00 %");
    expect(plain(total.fkon)).toBe("1,00");
  });

  it("[R-89.2] итог — по дням периода: день вне периода в него не входит", () => {
    const total = dayKpiTotal("2026-12-19", "2026-12-19", [day(), day({ date: "2026-12-10", children: 1000, photos: 1 })]);

    expect(plain(total.kids)).toBe("40");
    expect(plain(total.photos)).toBe("1 024");
  });

  it("[R-89.6] подсказка одной строкой: суммы по дням с числом, КЭФ и ФКон — среднее по дням, где они посчитаны", () => {
    expect(TOTAL_HINT).not.toMatch(/\n/);
    expect(TOTAL_HINT).toMatch(/сумма по дням с числом/);
    expect(TOTAL_HINT).toMatch(/КЭФ и ФКон — среднее по дням, где они посчитаны/);
  });
});
