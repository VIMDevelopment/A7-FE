import React, { useMemo, useState } from "react";
import { Button, Checkbox, DatePicker, Drawer, Grid, Skeleton } from "antd";
import { FilterOutlined } from "@ant-design/icons";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import "dayjs/locale/ru";
import css from "./index.module.css";
import { useGetProjects, useGetPhotosProcessingusage } from "../../apiV2/a7-service";
import { defaultApiAxiosParams } from "../../api/helpers";
import { useProfile } from "../../auth/auth";
import { useShowPermissions } from "../../auth/userData";
import { UserRolesItem } from "../../apiV2/a7-service/model";
import Select from "../../components/Select/Select";
import { formatUTCDate } from "../../lib/formatters/date";
import { CostTotalReport, describeCostTotal } from "./costTotal";
import DayKpiBlock from "./DayKpiBlock";
import {
  NOTHING_SELECTED,
  STATISTICS_BLOCKS,
  describeFilters,
  needsUsage,
  useStatisticsFilters,
  type StatisticsBlock,
} from "./statisticsFilters";

const { RangePicker } = DatePicker;

dayjs.locale("ru");

type ProcessingUsageReport = CostTotalReport & {
  runCount: number;
  photoCount: number;
};

const intFormatter = new Intl.NumberFormat("ru-RU");

const ISO = "YYYY-MM-DD";
/** [R-90.7] панель фильтров на широком экране — сбоку этой ширины, на телефоне — на всю ширину */
const FILTERS_PANEL_WIDTH = 380;

const StatisticsPage = () => {
  const { data: projectsData } = useGetProjects({
    axios: defaultApiAxiosParams,
  });
  const { data: user } = useProfile();
  const { hasPrivileges } = useShowPermissions();

  const hasAllowToAllProjects = hasPrivileges([
    UserRolesItem.admin,
    UserRolesItem.owner,
    UserRolesItem.agency,
    UserRolesItem.cluster,
  ]);

  const availableProjects = useMemo(() => {
    const projects = projectsData?.data.projects ?? [];
    if (hasAllowToAllProjects) return projects;
    return projects.filter((item) =>
      user?.workplace?.includes(item.id ?? "")
    );
  }, [projectsData, hasAllowToAllProjects, user?.workplace]);

  // [R-90] филиал, период и блоки (R-88) — выбор этого пользователя в этом браузере
  const [filters, setFilters] = useStatisticsFilters(user?.id);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const screens = Grid.useBreakpoint();
  const { blocks, period } = filters;
  const show = (block: StatisticsBlock) => blocks.includes(block);

  // [R-90.5] [R-90.6] запомненный филиал — только из доступных; не выбирали или он недоступен — первый доступный
  const selectedProject = useMemo(
    () => availableProjects.find((item) => item.id && item.id === filters.projectId) ?? availableProjects[0],
    [availableProjects, filters.projectId]
  );
  const selectedProjectId = selectedProject?.id ?? "";

  // [R-90.5] период не выбирали — каждый день «сегодня»; выбранный — теми же датами
  const today = dayjs().startOf("day");
  const dateRange: [Dayjs, Dayjs] = period ? [dayjs(period.from), dayjs(period.to)] : [today, today];
  const fromDay = formatUTCDate(dateRange[0]);
  const toDay = formatUTCDate(dateRange[1]);

  const usageParams = useMemo(() => {
    if (!selectedProjectId) return undefined;
    return {
      projectId: selectedProjectId,
      from: `${fromDay}T00:00:00.000Z`,
      to: `${toDay}T23:59:59.999Z`,
    };
  }, [selectedProjectId, fromDay, toDay]);

  const { data: usageResponse, isLoading } = useGetPhotosProcessingusage(
    usageParams,
    {
      axios: defaultApiAxiosParams,
      // [R-88.4] затраты и обработка скрыты — их общий ответ не нужен
      query: { enabled: !!usageParams && needsUsage(blocks) },
    }
  );

  const report = usageResponse?.data as ProcessingUsageReport | undefined;
  const costTotal = describeCostTotal(report);

  const projectOptions = useMemo(
    () =>
      availableProjects.map((item) => ({
        label: item.name ?? "",
        value: item.id ?? "",
      })),
    [availableProjects]
  );

  const hasNoProjects = availableProjects.length === 0;

  const disableFutureDate = (current: Dayjs) =>
    !!current && current.isAfter(dayjs(), "day");

  return (
    <div className={css.container}>
      <div className={css.pageTitle}>Статистика</div>

      {hasNoProjects ? (
        <div className={css.emptyState}>Нет доступных филиалов</div>
      ) : (
        <div className={css.content}>
          {/* [R-90.1] [R-90.3] выбор — в кнопке, рядом одной строкой то, что выбрано */}
          <div className={css.filtersBar}>
            <Button icon={<FilterOutlined />} onClick={() => setFiltersOpen(true)}>
              Фильтры
            </Button>
            <span className={css.filtersSummary}>
              {describeFilters(selectedProject?.name, period, blocks, today.format(ISO))}
            </span>
          </div>

          {/* [R-90.2] выбор действует сразу, «Применить» нет; закрывается крестиком или нажатием мимо панели */}
          <Drawer
            title="Фильтры"
            open={filtersOpen}
            onClose={() => setFiltersOpen(false)}
            placement="right"
            width={screens.sm ? FILTERS_PANEL_WIDTH : "100%"}
          >
            <div className={css.filtersPanel}>
              <div className={css.selectWrapper}>
                <Select
                  label="Филиал"
                  placeholder="Выберите филиал"
                  value={selectedProjectId || undefined}
                  onChange={(val) => setFilters({ projectId: val ?? null })}
                  options={projectOptions}
                />
              </div>
              <div className={css.dateRangeWrapper}>
                <div className={css.dateRangeLabel}>Период</div>
                <RangePicker
                  className={css.rangePicker}
                  classNames={{ popup: { root: css.rangePopup } }}
                  // [R-90.7] на телефоне календарь — внутри панели: месяцы столбиком выше экрана, панель прокручивается до них
                  getPopupContainer={screens.sm ? undefined : (trigger) => trigger.parentElement ?? document.body}
                  value={dateRange}
                  onChange={(values) => {
                    if (values?.[0] && values[1]) {
                      setFilters({ period: { from: values[0].format(ISO), to: values[1].format(ISO) } });
                    }
                  }}
                  format="DD.MM.YYYY"
                  allowClear={false}
                  disabledDate={disableFutureDate}
                />
              </div>
              <div className={css.blocksWrapper}>
                <div className={css.dateRangeLabel}>Показать</div>
                <Checkbox.Group
                  className={css.blocksGroup}
                  options={STATISTICS_BLOCKS.map((block) => ({
                    label: block.label,
                    value: block.key,
                  }))}
                  value={blocks}
                  onChange={(values) => setFilters({ blocks: values as StatisticsBlock[] })}
                />
              </div>
            </div>
          </Drawer>

          {blocks.length === 0 && (
            <div className={css.emptyState}>{NOTHING_SELECTED}</div>
          )}

          {show("cost") && (
            <div className={css.card}>
              <div className={css.cardLabel}>Затраты на ИИ</div>
              {isLoading ? (
                <Skeleton.Input
                  active
                  size="large"
                  style={{ width: 220, height: 40 }}
                />
              ) : (
                <div className={css.cardValue}>{costTotal.value}</div>
              )}
              {costTotal.warning && (
                <div className={css.cardHint}>{costTotal.warning}</div>
              )}
              {costTotal.rateNote && (
                <div className={css.cardHint}>{costTotal.rateNote}</div>
              )}
              <div className={css.cardHint}>
                Сумма всех запусков ИИ-обработки за выбранный период. Стоимость
                запуска фиксируется в долларах в момент обработки и пересчитывается
                в рубли по курсу продажи USD Т&#8209;Банка (обновляется раз в
                сутки). Итог округляется вверх до целого рубля.
              </div>
            </div>
          )}

          {show("processing") && (
            <div className={css.metricsGrid}>
              {[
                { label: "Запусков обработки", value: report?.runCount ?? 0 },
                { label: "Фотографий", value: report?.photoCount ?? 0 },
              ].map((item) => (
                <div key={item.label} className={css.metricCard}>
                  <div className={css.cardLabel}>{item.label}</div>
                  {isLoading ? (
                    <Skeleton.Input active size="small" style={{ width: 80 }} />
                  ) : (
                    <div className={css.metricValue}>
                      {intFormatter.format(item.value)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {show("kpi") && selectedProjectId && (
            <DayKpiBlock
              projectId={selectedProjectId}
              from={fromDay}
              to={toDay}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default StatisticsPage;
