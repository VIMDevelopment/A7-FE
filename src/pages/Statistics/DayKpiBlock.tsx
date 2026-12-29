import React, { useMemo } from "react";
import { Skeleton, Table, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import css from "./index.module.css";
import { useGetDayKpi } from "../../api/dayKpiApi";
import {
  DAY_KPI_COLUMNS,
  DASH,
  MAX_KPI_DAYS,
  NO_DATA,
  TOTAL_HINT,
  TOTAL_KEY,
  dayCount,
  type PendingKey,
  dayKpiRows,
  dayKpiTotal,
  type DayKpiRow,
} from "./dayKpi";

type Props = {
  projectId: string;
  /** ГГГГ-ММ-ДД */
  from: string;
  /** ГГГГ-ММ-ДД */
  to: string;
};

/**
 * [R-85.8] Пометка серого числа: мышью — при наведении, с клавиатуры — при фокусе; на экране без мыши (телефон) — по нажатию.
 * Наведение и нажатие вместе на телефоне не годятся: после нажатия браузер «уводит мышь», и пометка тут же закрывается.
 */
const hintTrigger = (): Array<"hover" | "focus" | "click"> =>
  typeof window.matchMedia === "function" && window.matchMedia("(hover: none)").matches ? ["click"] : ["hover", "focus"];

const columns: ColumnsType<DayKpiRow> = [
  {
    key: "date",
    title: "День",
    render: (_value, row) => (
      <div>
        <div>{row.date}</div>
        {row.updatedAt && <div className={css.kpiMuted}>{row.updatedAt}</div>}
      </div>
    ),
  },
  ...DAY_KPI_COLUMNS.map((column) => ({
    key: column.key,
    dataIndex: column.key,
    align: "right" as const,
    title: (
      <div>
        <div>{column.title}</div>
        {column.hint && <div className={css.kpiMuted}>{column.hint}</div>}
      </div>
    ),
    render: (value: string, row: DayKpiRow) => {
      const cell = value === NO_DATA ? <span className={css.kpiMuted}>{value}</span> : value;
      const hint = row.pending[column.key as PendingKey];
      if (!hint) return cell;
      // [R-85.8], [R-89.8] день досчитывается: число серое, что это значит — в пометке
      return (
        <Tooltip title={hint} trigger={hintTrigger()}>
          <span className={value === NO_DATA ? css.kpiMuted : css.kpiPending} tabIndex={0}>
            {value}
          </span>
        </Tooltip>
      );
    },
  })),
];

/** [R-87] Блок «Параметры KPI»: итоги дней, которые прислали программы точек филиала; [R-89] под ними — «Итого» за период. */
const DayKpiBlock = ({ projectId, from, to }: Props) => {
  const tooLong = dayCount(from, to) > MAX_KPI_DAYS;
  const params = projectId && !tooLong ? { projectId, from, to } : undefined;
  const { data, isLoading, isError } = useGetDayKpi(params);
  const rows = useMemo(() => dayKpiRows(from, to, data?.data.days), [from, to, data]);
  // [R-89.7] период не показан (ошибка загрузки; больше года — таблицы нет вовсе) — и итога нет
  const withTotal = !isError && rows.length > 0;
  const dataSource = useMemo(
    () => (withTotal ? [...rows, dayKpiTotal(from, to, data?.data.days)] : rows),
    [withTotal, rows, from, to, data]
  );

  return (
    <div className={css.kpiCard}>
      <div className={css.cardLabel}>Параметры KPI</div>
      {tooLong ? (
        <div className={css.cardHint}>Период больше года — выберите период короче.</div>
      ) : isLoading ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : (
        <Table
          className={css.kpiTable}
          rowKey="key"
          columns={columns}
          dataSource={dataSource}
          rowClassName={(row) => (row.key === TOTAL_KEY ? css.kpiTotal : "")}
          pagination={false}
          size="small"
          scroll={{ x: "max-content" }}
        />
      )}
      {!tooLong && !isLoading && withTotal && <div className={css.cardHint}>{TOTAL_HINT}</div>}
      {isError && <div className={css.cardHint}>Не удалось загрузить итоги дней — обновите страницу.</div>}
      <div className={css.cardHint}>
        Итог дня считает и присылает программа точки — те же числа, что в её окне. Фото относятся к дню съёмки по дате
        в файле, без даты — к дню загрузки. «{NO_DATA}» — точка ещё не прислала итог за этот день (старая версия
        программы, не было связи) или показатель не посчитан; «{DASH}» — делить не на что (0 детей или 0 отснятых).
        Серое число — точка ещё досчитывает лица дня: люди по уже посчитанным фото.
      </div>
    </div>
  );
};

export default DayKpiBlock;
