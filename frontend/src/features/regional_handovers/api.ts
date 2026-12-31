import { ApiError, getCookie, request } from "../../shared/api/client";

export type HandoverRegion = "KR" | "EU" | "NA";
export type HandoverPriority = "normal" | "high";
export type HandoverStatus = "in_progress" | "completed";
export type HandoverCategory = "issue" | "notice";

export const HANDOVER_PRIORITY_LABELS = { high: "리포트", normal: "일반" } satisfies Record<HandoverPriority, string>;

export interface HandoverImage {
  id: number;
  url: string;
  original_name: string;
}

export interface RegionalHandover {
  id: number;
  region: HandoverRegion;
  region_label: string;
  priority: HandoverPriority;
  priority_label: string;
  status: HandoverStatus;
  status_label: string;
  category: HandoverCategory;
  category_label: string;
  month: string;
  handover_date: string;
  title: string;
  report_headline: string;
  content_html: string;
  author_name: string;
  author_avatar?: string;
  images: HandoverImage[];
  can_edit: boolean;
  can_delete: boolean;
  created_at: string;
  updated_at: string;
}

export interface RegionalHandoverInput {
  region: HandoverRegion;
  priority: HandoverPriority;
  status: HandoverStatus;
  category: HandoverCategory;
  handover_date: string;
  title: string;
  report_headline: string;
  content_html: string;
}

interface HandoverListResponse {
  revision: number;
  rows: RegionalHandover[];
}

const root = "/api/operations/regional_handovers";

export const listHandovers = (month?: string) =>
  request<HandoverListResponse>("GET", `${root}/${month ? `?month=${encodeURIComponent(month)}` : ""}`);
export const getHandover = (id: number) => request<RegionalHandover>("GET", `${root}/${id}/`);
export const createHandover = (values: RegionalHandoverInput) =>
  request<{ revision: number; row: RegionalHandover }>("POST", `${root}/`, values);
export const updateHandover = (id: number, values: RegionalHandoverInput) =>
  request<{ revision: number; row: RegionalHandover }>("PATCH", `${root}/${id}/`, values);
export const deleteHandover = (id: number, updatedAt: string) =>
  request<{ revision: number }>("DELETE", `${root}/${id}/`, { expected_updated_at: updatedAt });

async function uploadImage(path: string, file: File): Promise<HandoverImage> {
  let token = getCookie("csrftoken");
  if (!token) {
    await fetch("/api/auth/csrf/", { credentials: "include" });
    token = getCookie("csrftoken");
  }
  const body = new FormData();
  body.append("file", file);
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      credentials: "include",
      headers: token ? { "X-CSRFToken": token } : undefined,
      body,
    });
  } catch {
    throw new ApiError(0, "이미지를 업로드할 수 없습니다.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const fileErrors = data && Array.isArray(data.file) ? data.file : [];
    throw new ApiError(
      response.status,
      fileErrors[0] || data?.detail || "이미지를 업로드할 수 없습니다.",
      { file: fileErrors },
    );
  }
  return data as HandoverImage;
}

type WorkProgress = { content_html: string; version: number; can_edit: boolean };

export const getWorkProgress = (month: string) =>
  request<WorkProgress>("GET", `${root}/work-progress/?month=${encodeURIComponent(month)}`);

export const saveWorkProgress = (month: string, version: number, content_html: string) =>
  request<WorkProgress>("PUT", `${root}/work-progress/`, { month, version, content_html });

export const uploadHandoverImage = (file: File) =>
  uploadImage(`${root}/images/`, file);

export async function uploadWorkProgressImage(month: string, file: File) {
  if (file.size > 5 * 1024 * 1024) {
    throw new ApiError(400, "사진은 5MB까지 업로드할 수 있습니다.");
  }
  return uploadImage(`${root}/work-progress/images/?month=${encodeURIComponent(month)}`, file);
}

export const getWorkProgressReport = (month: string) =>
  request<{ content_html: string }>("GET", `${root}/work-progress/report/?month=${encodeURIComponent(month)}`);
