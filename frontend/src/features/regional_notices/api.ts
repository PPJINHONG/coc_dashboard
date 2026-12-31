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
  attachments: { id: string; name: string; size: number }[];
  related_ids: number[];
  related_url: string;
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
  author_avatar?: string;
  can_edit: boolean;
  can_delete: boolean;
  created_at: string | null;
  updated_at: string;
}

export interface RegionalNoticeInput {
  files?: File[];
  remove_files?: string[];
  related_ids?: number[];
  country_code: NoticeCountry;
  scheduled_local: string;
  scheduled_end_local: string;
  title: string;
  content: string;
  category: string;
}

const root = "/api/operations/regional_notices";

export const listNotices = (month: string, calendar = false) =>
  request<RegionalNotice[]>("GET", `${root}/?month=${encodeURIComponent(month)}${calendar ? "&calendar=1" : ""}`);

function noticeBody({ files = [], remove_files = [], ...values }: RegionalNoticeInput) {
  if (!files.length && !remove_files.length) return values;
  const data = new FormData();
  data.append("payload", JSON.stringify(values));
  files.forEach(file => data.append("files", file));
  remove_files.forEach(id => data.append("remove_files", id));
  return data;
}

export const attachmentUrl = (id: number, key: string) => `${root}/${id}/files/${key}/`;

export const createNotice = (values: RegionalNoticeInput) =>
  request<{ revision: number; row: RegionalNotice }>("POST", `${root}/`, noticeBody(values));

export const updateNotice = (id: number, values: RegionalNoticeInput) =>
  request<{ revision: number; row: RegionalNotice }>("PATCH", `${root}/${id}/`, noticeBody(values));

export const deleteNotice = (id: number, updatedAt: string) =>
  request<{ revision: number }>("DELETE", `${root}/${id}/`, { expected_updated_at: updatedAt });
