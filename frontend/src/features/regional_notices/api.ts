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

export interface RelatedItem {
  kind: "notice" | "request" | "incident";
  id: number;
  title: string;
  region: NoticeCountry;
  month: string;
  date: string;
  ticket?: string | null;
}

export interface RegionalNotice {
  attachments: { id: string; name: string; size: number; offset?: number; order?: number }[];
  related_items: RelatedItem[];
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

export type NoticeImage = { src: string; offset: number; id?: string; file?: File };

export function noticeImages(notice?: RegionalNotice | null): NoticeImage[] {
  if (!notice) return [];
  return (notice.attachments ?? []).filter(file => file.offset !== undefined)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map(file => ({ id: file.id, offset: file.offset!, src: attachmentUrl(notice.id, file.id) }));
}

export interface RegionalNoticeInput {
  images?: NoticeImage[];
  files?: File[];
  remove_files?: string[];
  related_items?: RelatedItem[];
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

export const listRelatedOptions = (month: string) =>
  request<RelatedItem[]>("GET", `${root}/related/?month=${encodeURIComponent(month)}`);

export const getNotice = (id: number) => request<RegionalNotice>("GET", `${root}/${id}/`);

function noticeBody({ files = [], remove_files = [], images, related_items, ...fields }: RegionalNoticeInput) {
  const ids = (kind: RelatedItem["kind"]) => related_items?.filter(item => item.kind === kind).map(item => item.id);
  const values = {
    ...fields,
    inline_images: images?.map(({ id, offset }) => ({ id, offset })),
    related_ids: ids("notice"),
    related_request_ids: ids("request"),
    related_incident_ids: ids("incident"),
  };
  const uploads = images?.flatMap(image => image.file ? [image.file] : []) ?? [];
  if (!files.length && !uploads.length && !remove_files.length) return values;
  const data = new FormData();
  data.append("payload", JSON.stringify(values));
  uploads.forEach(file => data.append("inline_files", file));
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
