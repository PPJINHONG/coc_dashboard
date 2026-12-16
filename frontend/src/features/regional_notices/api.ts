import type { ScheduleRegion } from "../../shared/regionalTime";
import { request } from "../../shared/api/client";

export type NoticeCountry = ScheduleRegion | "COMMON";

export const NOTICE_COUNTRIES: NoticeCountry[] = ["COMMON", "KR", "NA", "EU"];

export const COUNTRY_LABELS: Record<NoticeCountry, string> = {
  COMMON: "Common",
  KR: "KOREA",
  NA: "NORTH AMERICA",
  EU: "EUROPE",
};

export function noticeTimeRegion(country: NoticeCountry): ScheduleRegion {
  return country === "COMMON" ? "KR" : country;
}

export interface RegionalNotice {
  id: number;
  month: string;
  region: number | null;
  region_name: string;
  country_code: NoticeCountry;
  scheduled_at: string;
  scheduled_end_at: string | null;
  title: string;
  content: string;
  category: string;
  author: string;
  can_edit: boolean;
  can_delete: boolean;
  updated_at: string;
}

export interface RegionalNoticeInput {
  country_code: NoticeCountry;
  scheduled_local: string;
  scheduled_end_local: string;
  title: string;
  content: string;
  category: string;
}

const root = "/api/operations/regional_notices";

export const listNotices = (month: string) =>
  request<RegionalNotice[]>("GET", `${root}/?month=${encodeURIComponent(month)}`);

export const createNotice = (values: RegionalNoticeInput) =>
  request<{ revision: number; row: RegionalNotice }>("POST", `${root}/`, values);

export const updateNotice = (id: number, values: RegionalNoticeInput) =>
  request<{ revision: number; row: RegionalNotice }>("PATCH", `${root}/${id}/`, values);

export const deleteNotice = (id: number, updatedAt: string) =>
  request<{ revision: number }>("DELETE", `${root}/${id}/`, { expected_updated_at: updatedAt });
