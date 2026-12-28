import { downloadXlsx } from "../../api/downloadXlsx";
import { apiClient } from "../../api/client";
import type { SchoolStatistics } from "../../types";
import type { StatisticsFilter } from "./statistics";

const toParams = ({ from, to, groupId, subject }: StatisticsFilter) => ({
  from, to, ...(groupId && { groupId }), ...(subject && { subject }),
});

export async function getStatistics(filter: StatisticsFilter): Promise<SchoolStatistics> {
  return (await apiClient.get("/admin/statistics", { params: toParams(filter), silent: true })).data.data;
}

export async function downloadStatistics(filter: StatisticsFilter, format: "xlsx" | "pdf", lang: string): Promise<void> {
  const result = await downloadXlsx("/admin/statistics/export", { ...toParams(filter), format, lang }, `school-statistics.${format}`);
  if (!result.ok) throw result.error;
}
