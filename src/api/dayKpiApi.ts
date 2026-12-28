/**
 * [R-87] Ручной API-модуль итогов дня KPI точек (GET /points/day-kpi).
 * Не входит в orval-генерацию (orval.config.ts → clean: true): в OpenAPI прода маршрута ещё нет.
 */
import axios, { AxiosError, AxiosRequestConfig } from "axios";
import { useQuery, UseQueryOptions, UseQueryResult } from "react-query";
import { defaultApiAxiosParams } from "./helpers";
import type { DayKpiDay } from "../pages/Statistics/dayKpi";

export type DayKpiParams = {
  projectId: string;
  /** ГГГГ-ММ-ДД */
  from: string;
  /** ГГГГ-ММ-ДД */
  to: string;
};

export type DayKpiResponse = { days: DayKpiDay[] };

export type ApiError = AxiosError<{ message?: string; error?: string }>;

const get = <TResp>(url: string, axiosOptions?: AxiosRequestConfig) =>
  axios.get<TResp>(url, { ...defaultApiAxiosParams, ...axiosOptions });

export const getDayKpiKey = (params?: DayKpiParams) => [
  "/points/day-kpi",
  params?.projectId ?? "",
  params?.from ?? "",
  params?.to ?? "",
];

export const fetchDayKpi = (params: DayKpiParams) =>
  get<DayKpiResponse>("/points/day-kpi", { params });

export const useGetDayKpi = <TData = { data: DayKpiResponse }, TError = ApiError>(
  params: DayKpiParams | undefined,
  options?: UseQueryOptions<{ data: DayKpiResponse }, TError, TData>
): UseQueryResult<TData, TError> =>
  useQuery<{ data: DayKpiResponse }, TError, TData>(
    getDayKpiKey(params),
    () => fetchDayKpi(params as DayKpiParams),
    { enabled: !!params, ...options }
  );
