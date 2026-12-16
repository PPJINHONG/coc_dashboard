import { Fragment, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ApiError } from "../../shared/api/client";
import type { DataRow, Region } from "../../shared/api/operations";
import ErrorMessage from "../../shared/components/ErrorMessage";
import { errorMessage } from "../../shared/errors";
import {
  readResourceConflict,
  RESOURCE_FIELD_LABELS,
  RESOURCE_FIELDS,
  type ResourceField,
  type ResourceInput,
} from "./api";

type ResourceDraft = Omit<ResourceInput, "host_count"> & {
  host_count: number | "";
};

function initialValues(row: DataRow | null, regions: Region[], services: string[]): ResourceInput {
  return {
    region: Number(row?.region ?? regions[0]?.id ?? 0),
    service: String(row?.service ?? services[0] ?? ""),
    host_count: row?.host_count == null ? 0 : Number(row.host_count),
    vm_count: row?.vm_count == null ? null : Number(row.vm_count),
    compute_rack_count:
      row?.compute_rack_count == null ? null : Number(row.compute_rack_count),
    storage_count:
      row?.storage_count == null ? null : Number(row.storage_count),
    remarks: String(row?.remarks ?? ""),
  };
}

export interface ResourceChanges {
  id: number;
  updatedAt?: string;
  values: Partial<ResourceInput>;
  original: Partial<ResourceInput>;
}

export type ResourceSelection =
  | { field: "region"; value: number }
  | { field: "service"; value: string; previous?: string };

export default function ResourceForm({
  row,
  rowNumber,
  regions,
  services,
  selection,
  month,
  busy,
  loading,
  onSubmit,
  onCancel,
  onDirty,
  mobileTarget,
}: {
  row: DataRow | null;
  rowNumber?: number;
  regions: Region[];
  services: string[];
  selection: ResourceSelection | null;
  month: string;
  busy: boolean;
  loading?: boolean;
  onSubmit: (values: ResourceInput, changes: ResourceChanges | null) => Promise<void>;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
  mobileTarget: HTMLDivElement | null;
}) {
  const [baseline, setBaseline] = useState(() => initialValues(row, regions, services));
  const [updatedAt, setUpdatedAt] = useState(typeof row?.updated_at === "string" ? row.updated_at : undefined);
  const [values, setValues] = useState<ResourceDraft>(baseline);
  const [entered, setEntered] = useState<Set<ResourceField>>(() => new Set());
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<ReturnType<typeof readResourceConflict>>(null);
  const [missing, setMissing] = useState(false);
  const [editingId, setEditingId] = useState(row?.id ?? null);
  const [duplicate, setDuplicate] = useState<DataRow | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const hasRegion = regions.some((region) => region.id === values.region);
  const creating = editingId == null;
  const serviceOptions = [...new Set([...services, values.service].filter(Boolean))];
  const changedFields = RESOURCE_FIELDS.filter((field) => values[field] !== baseline[field]);
  const dirty = changedFields.length > 0 || (creating && Boolean(row));

  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);

  useEffect(() => {
    feedback.current?.scrollIntoView({ block: "nearest" });
  }, [error, conflict, missing, duplicate, mobileTarget]);

  function update<K extends keyof ResourceDraft>(
    key: K,
    value: ResourceDraft[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    if (creating) setEntered((current) => new Set(current).add(key));
    if (key === "region" || key === "service") setDuplicate(null);
    setError("");
  }

  const applySelection = useEffectEvent((next: ResourceSelection) => {
    if (next.field === "service" && next.previous !== undefined) {
      if (baseline.service === next.previous) setBaseline(current => ({ ...current, service: next.value }));
      if (values.service !== next.previous) return;
    }
    update(next.field, next.value);
  });
  useEffect(() => {
    if (selection) applySelection(selection);
  }, [selection]);

  async function submit() {
    const quantities = [
      values.host_count,
      values.vm_count,
      values.compute_rack_count,
      values.storage_count,
    ].filter((value) => value !== null && value !== "") as number[];
    if (!hasRegion || !values.service) {
      setError("리전과 서비스를 선택해 주세요.");
      return;
    }
    if (
      values.host_count === "" ||
      quantities.some((value) => !Number.isInteger(value) || value < 0)
    ) {
      setError("수량은 0 이상의 정수로 입력해 주세요.");
      return;
    }
    setError("");
    const input: ResourceInput = { ...values, host_count: values.host_count };
    const selectFields = (source: ResourceInput) =>
      Object.fromEntries(changedFields.map((field) => [field, source[field]]));
    try {
      await onSubmit(input, editingId == null ? null : {
        id: editingId,
        updatedAt,
        values: selectFields(input),
        original: selectFields(baseline),
      });
    } catch (cause) {
      const latest = readResourceConflict(cause);
      if (latest) {
        setConflict(latest);
      } else if (!creating && cause instanceof ApiError && cause.status === 404) {
        setMissing(true);
      } else {
        if (creating && cause instanceof ApiError && cause.status === 400) {
          const existing = (cause.data as { row?: DataRow } | null)?.row;
          setDuplicate(existing?.id != null ? existing : null);
        }
        setError(errorMessage(cause));
      }
    }
  }

  function resolveConflict(keepDraft: boolean) {
    if (!conflict) return;
    const latest = initialValues(conflict.row, regions, services);
    const retained = changedFields.filter((field) => keepDraft || !conflict.fields.includes(field));
    setValues({
      ...latest,
      ...Object.fromEntries(retained.map((field) => [field, values[field]])),
    });
    setBaseline(latest);
    setUpdatedAt(typeof conflict.row.updated_at === "string" ? conflict.row.updated_at : undefined);
    setConflict(null);
    setError("");
  }

  function editExisting() {
    if (duplicate?.id == null) return;
    const latest = initialValues(duplicate, regions, services);
    const fields = RESOURCE_FIELDS.filter((field) =>
      (entered.has(field) || changedFields.includes(field)) && values[field] !== latest[field]);
    setValues({
      ...latest,
      ...Object.fromEntries(fields.map((field) => [field, values[field]])),
    });
    setBaseline(latest);
    setUpdatedAt(typeof duplicate.updated_at === "string" ? duplicate.updated_at : undefined);
    setEditingId(duplicate.id);
    setConflict(fields.length ? { fields, row: duplicate, message: "기존 행의 값과 입력한 값을 확인해 주세요." } : null);
    setDuplicate(null);
    setError("");
  }

  function displayValue(field: ResourceField, value: unknown) {
    if (field === "region") return regions.find((region) => region.id === value)?.region_name ?? "미등록 리전";
    return value == null || value === "" ? "—" : String(value);
  }

  const field = (label: string, input: ReactNode, className?: string) => mobileTarget
    ? <label><span>{label}</span>{input}</label>
    : <td className={className}>{input}</td>;
  const nullableNumber = (
    key: "vm_count" | "compute_rack_count" | "storage_count",
    label: string,
  ) => field(label,
      <input
        aria-label={label}
        title={label}
        disabled={busy}
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        value={values[key] ?? ""}
        placeholder="미입력"
        onChange={(event) =>
          update(key, event.target.value === "" ? null : Number(event.target.value))
        }
      />, "resource-edit-number",
  );

  const fields = <>
    {field("리전",
      <select
        className="select-picker"
        aria-label="리전"
        disabled={busy}
        value={hasRegion ? values.region : ""}
        onChange={(event) => update("region", Number(event.target.value))}
      >
        {!hasRegion && <option value="">리전 선택</option>}
        {regions.map((region) => (
          <option key={region.id} value={region.id}>
            {region.region_name} ({region.country_code})
          </option>
        ))}
      </select>,
    )}
    {field("서비스",
      <select
        className="select-picker"
        aria-label="서비스"
        title="서비스"
        disabled={busy}
        value={values.service}
        onChange={(event) => update("service", event.target.value)}
      >
        {!values.service && <option value="">서비스 선택</option>}
        {serviceOptions.map((service) => (
          <option key={service} value={service}>{service}</option>
        ))}
      </select>,
    )}
    {field("Host",
      <input
        aria-label="Host"
        title="Host"
        disabled={busy}
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        value={values.host_count}
        onChange={(event) =>
          update(
            "host_count",
            event.target.value === "" ? "" : Number(event.target.value),
          )
        }
      />, "resource-edit-number",
    )}
    {nullableNumber("vm_count", "VM")}
    {nullableNumber("compute_rack_count", "Compute Rack")}
    {nullableNumber("storage_count", "Storage Rack")}
    {field("비고",
      <input
        aria-label="비고"
        disabled={busy}
        value={values.remarks}
        placeholder="비고"
        onChange={(event) => update("remarks", event.target.value)}
      />,
    )}
  </>;
  const submitDisabled = busy || loading || !hasRegion || !values.service || Boolean(conflict) || missing;
  const actions = <>
    <button
      type={mobileTarget ? "submit" : "button"}
      className="btn btn-sm btn-primary"
      disabled={submitDisabled}
      onClick={mobileTarget ? undefined : () => void submit()}
    >
      {busy ? "저장 중…" : creating || dirty ? "저장" : "확인"}
    </button>
    <button type="button" className="btn btn-sm" disabled={busy} onClick={onCancel}>
      취소
    </button>
  </>;
  const noRegions = regions.length === 0;
  const regionNotice = "첫 자원을 저장하려면 자원 목록 위에서 리전을 추가하세요.";
  const feedbackContent = (error || conflict || missing || duplicate) ? (
    <div ref={feedback}>
      <ErrorMessage message={conflict
        ? conflict.message
        : missing
          ? "다른 세션에서 이 행을 삭제했습니다. 입력값을 새 행에 저장할 수 있습니다."
          : duplicate
            ? "같은 리전·서비스의 자원이 이미 있습니다. 기존 행에서 입력을 이어갈 수 있습니다."
            : error} />
      {conflict && (
        <>
          {conflict.fields.length > 0 && <ul className="resource-conflict-values">
            {conflict.fields.map((field) => (
              <li key={field}>
                <strong>{RESOURCE_FIELD_LABELS[field]}</strong>
                <span>최신값 {displayValue(field, conflict.row[field])}</span>
                <span>내 입력 {displayValue(field, values[field])}</span>
              </li>
            ))}
          </ul>}
          <div className="resource-conflict-actions">
            <button type="button" className="btn btn-sm" onClick={() => resolveConflict(false)}>{conflict.fields.length ? "충돌 항목에 최신값 적용" : "최신 내용 반영"}</button>
            {conflict.fields.length > 0 && <button type="button" className="btn btn-sm" onClick={() => resolveConflict(true)}>내 입력 유지</button>}
          </div>
        </>
      )}
      {missing && (
        <div className="resource-conflict-actions">
          <button type="button" className="btn btn-sm" onClick={() => {
            setEditingId(null);
            setMissing(false);
          }}>새 행으로 전환</button>
        </div>
      )}
      {duplicate && (
        <div className="resource-conflict-actions">
          <button type="button" className="btn btn-sm" onClick={editExisting}>기존 행에서 입력 이어가기</button>
        </div>
      )}
    </div>
  ) : null;
  const title = `${month} 기준 ${creating ? "새 자원 추가" : "자원 수정"}`;
  if (mobileTarget) return createPortal(
    <form className="resource-mobile-form" aria-label={title}
      onSubmit={event => { event.preventDefault(); if (!submitDisabled) void submit(); }}>
      <p className="resource-mobile-period">{title}</p>
      <div className="resource-mobile-fields">{fields}</div>
      {noRegions && <p>{regionNotice}</p>}
      {feedbackContent}
      <div className="actions">{actions}</div>
    </form>,
    mobileTarget,
  );
  return (
    <Fragment>
      <tr className={`resource-edit-row${rowNumber === undefined ? " resource-extra-row" : ""}`}>
        <th className="grid-gutter" scope="row" title={title}>{rowNumber ?? (creating ? "신규" : "수정")}</th>
        {fields}
        <td className="resource-date">{creating ? "저장 전" : "수정 중"}</td>
        <td className="resource-action resource-edit-actions">{actions}</td>
      </tr>
      {noRegions && <tr className="resource-edit-notice"><td colSpan={10}>{regionNotice}</td></tr>}
      {feedbackContent && <tr className="resource-edit-error"><td colSpan={10}>{feedbackContent}</td></tr>}
    </Fragment>
  );
}
