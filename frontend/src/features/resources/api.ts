import { ApiError, request } from "../../shared/api/client";
import type { DataRow, Region } from "../../shared/api/operations";

export type ResourceOptions = { service: string[]; region_code: string[] };

export interface ResourceInput {
  region: number;
  service: string;
  host_count: number;
  vm_count: number | null;
  compute_rack_count: number | null;
  storage_count: number | null;
  remarks: string;
}

export const RESOURCE_FIELD_LABELS = {
  region: "리전",
  service: "서비스",
  host_count: "Host",
  vm_count: "VM",
  compute_rack_count: "Compute Rack",
  storage_count: "Storage Rack",
  remarks: "비고",
} satisfies Record<keyof ResourceInput, string>;

export type ResourceField = keyof ResourceInput;
export const RESOURCE_FIELDS = Object.keys(RESOURCE_FIELD_LABELS) as ResourceField[];

export interface ResourceSaveResponse {
  revision: number;
  row: DataRow;
}

const root = "/api/operations/resources";

export const getResourceOptions = () =>
  request<ResourceOptions>("GET", `${root}/options/`);

export const createResourceService = (value: string) =>
  request<{ value: string }>("POST", `${root}/options/`, { kind: "service", value });

export const updateResourceService = (previous: string, value: string) =>
  request<{ value: string }>("PATCH", `${root}/options/`, { kind: "service", previous, value });

export const deleteResourceService = (value: string) =>
  request<void>("DELETE", `${root}/options/`, { kind: "service", value });

export const createResource = (
  month: string,
  values: ResourceInput,
) =>
  request<ResourceSaveResponse>("POST", `${root}/`, {
    month,
    ...values,
  });

export const updateResource = (
  id: number,
  month: string,
  values: Partial<ResourceInput>,
  original: Partial<ResourceInput>,
  updatedAt?: string,
) =>
  request<ResourceSaveResponse>("PATCH", `${root}/${id}/`, {
    month,
    original,
    expected_updated_at: updatedAt,
    ...values,
  });

export const deleteResource = (id: number, month: string, updatedAt: string) =>
  request<{ revision: number }>("DELETE", `${root}/${id}/`, {
    month,
    updated_at: updatedAt,
  });

export const createRegion = (regionName: string, countryCode: string) =>
  request<Region>("POST", "/api/db-admin/common/regions/", {
    region_name: regionName,
    country_code: countryCode,
  });

export const updateRegion = (id: number, regionName: string, countryCode: string) =>
  request<Region>("PATCH", `/api/db-admin/common/regions/${id}/`, {
    region_name: regionName,
    country_code: countryCode,
  });

export const deleteRegion = (id: number) =>
  request<void>("DELETE", `/api/db-admin/common/regions/${id}/`);

export function readResourceConflict(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const data = error.data as { fields?: unknown; row?: DataRow } | null;
  const reportedFields = data?.fields;
  if (!data?.row || !Array.isArray(reportedFields)) return null;
  const fields = RESOURCE_FIELDS.filter((field) => reportedFields.includes(field));
  return { fields, row: data.row, message: error.message };
}
