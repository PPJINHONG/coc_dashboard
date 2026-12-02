import { Fragment, useEffect, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import type { Bootstrap, DataRow, Region } from "../../shared/api/operations";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Modal from "../../shared/components/Modal";
import { errorMessage } from "../../shared/errors";
import {
  readResourceConflict,
  RESOURCE_FIELD_LABELS,
  RESOURCE_FIELDS,
  RESOURCE_SERVICES,
  type ResourceField,
  type ResourceInput,
} from "./api";

type ResourceDraft = Omit<ResourceInput, "host_count"> & {
  host_count: number | "";
};

function initialValues(row: DataRow | null, regions: Region[]): ResourceInput {
  return {
    region: Number(row?.region ?? regions[0]?.id ?? 0),
    service: row?.service === "CCS" ? "CCS" : "HCLOUD",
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
  values: Partial<ResourceInput>;
  original: Partial<ResourceInput>;
}

export default function ResourceForm({
  row,
  data,
  month,
  busy,
  loading,
  onSubmit,
  onCreateRegion,
  onCancel,
  onDirty,
}: {
  row: DataRow | null;
  data: Bootstrap;
  month: string;
  busy: boolean;
  loading?: boolean;
  onSubmit: (values: ResourceInput, changes: ResourceChanges | null) => Promise<void>;
  onCreateRegion: (name: string, countryCode: string) => Promise<Region>;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [baseline, setBaseline] = useState(() => initialValues(row, data.regions));
  const [values, setValues] = useState<ResourceDraft>(baseline);
  const [entered, setEntered] = useState<Set<ResourceField>>(() => new Set());
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<ReturnType<typeof readResourceConflict>>(null);
  const [missing, setMissing] = useState(false);
  const [editingId, setEditingId] = useState(row?.id ?? null);
  const [duplicate, setDuplicate] = useState<DataRow | null>(null);
  const [regionDialog, setRegionDialog] = useState(false);
  const [registeredRegion, setRegisteredRegion] = useState<Region | null>(null);
  const feedbackRow = useRef<HTMLTableRowElement>(null);
  const regions = registeredRegion && !data.regions.some((region) => region.id === registeredRegion.id)
    ? [...data.regions, registeredRegion]
    : data.regions;
  const hasRegion = regions.some((region) => region.id === values.region);
  const creating = editingId == null;
  const changedFields = RESOURCE_FIELDS.filter((field) => values[field] !== baseline[field]);
  const dirty = changedFields.length > 0 || (creating && Boolean(row));

  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);

  useEffect(() => {
    feedbackRow.current?.scrollIntoView({ block: "nearest" });
  }, [error, conflict, missing, duplicate]);

  function update<K extends keyof ResourceDraft>(
    key: K,
    value: ResourceDraft[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    if (creating) setEntered((current) => new Set(current).add(key));
    if (key === "region" || key === "service") setDuplicate(null);
    setError("");
  }

  async function submit() {
    const quantities = [
      values.host_count,
      values.vm_count,
      values.compute_rack_count,
      values.storage_count,
    ].filter((value) => value !== null && value !== "") as number[];
    if (!hasRegion) {
      setError("리전을 선택해 주세요.");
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
    const latest = initialValues(conflict.row, regions);
    const retained = changedFields.filter((field) => keepDraft || !conflict.fields.includes(field));
    setValues({
      ...latest,
      ...Object.fromEntries(retained.map((field) => [field, values[field]])),
    });
    setBaseline(latest);
    setConflict(null);
    setError("");
  }

  function editExisting() {
    if (duplicate?.id == null) return;
    const latest = initialValues(duplicate, regions);
    const fields = RESOURCE_FIELDS.filter((field) =>
      (entered.has(field) || changedFields.includes(field)) && values[field] !== latest[field]);
    setValues({
      ...latest,
      ...Object.fromEntries(fields.map((field) => [field, values[field]])),
    });
    setBaseline(latest);
    setEditingId(duplicate.id);
    setConflict(fields.length ? { fields, row: duplicate } : null);
    setDuplicate(null);
    setError("");
  }

  function displayValue(field: ResourceField, value: unknown) {
    if (field === "region") return regions.find((region) => region.id === value)?.region_name ?? "미등록 리전";
    return value == null || value === "" ? "—" : String(value);
  }

  const nullableNumber = (
    key: "vm_count" | "compute_rack_count" | "storage_count",
    label: string,
  ) => (
    <td className="resource-edit-number">
      <input
        aria-label={label}
        title={label}
        disabled={busy}
        type="number"
        min={0}
        step={1}
        value={values[key] ?? ""}
        placeholder="미입력"
        onChange={(event) =>
          update(key, event.target.value === "" ? null : Number(event.target.value))
        }
      />
    </td>
  );

  return (
    <Fragment>
      <tr className="resource-edit-row">
        <th
          className="grid-gutter"
          scope="row"
          title={`${month} 기준 ${creating ? "새 자원 추가" : "자원 수정"}`}
        >
          {creating ? "신규" : "수정"}
        </th>
        <td>
          <select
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
          </select>
        </td>
        <td>
          <select
            aria-label="서비스"
            title="서비스"
            disabled={busy}
            value={values.service}
            onChange={(event) => update("service", event.target.value as ResourceInput["service"])}
          >
            {RESOURCE_SERVICES.map((service) => (
              <option key={service} value={service}>{service}</option>
            ))}
          </select>
        </td>
        <td className="resource-edit-number">
          <input
            aria-label="Host"
            title="Host"
            disabled={busy}
            type="number"
            min={0}
            step={1}
            value={values.host_count}
            onChange={(event) =>
              update(
                "host_count",
                event.target.value === "" ? "" : Number(event.target.value),
              )
            }
          />
        </td>
        {nullableNumber("vm_count", "VM")}
        {nullableNumber("compute_rack_count", "Compute Rack")}
        {nullableNumber("storage_count", "Storage Rack")}
        <td>
          <input
            aria-label="비고"
            disabled={busy}
            value={values.remarks}
            placeholder="비고"
            onChange={(event) => update("remarks", event.target.value)}
          />
        </td>
        <td className="resource-date">{creating ? "저장 전" : "수정 중"}</td>
        <td className="resource-action resource-edit-actions">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={
              busy || loading || !hasRegion || Boolean(conflict) || missing
            }
            onClick={() => void submit()}
          >
            {busy ? "저장 중…" : creating || dirty ? "저장" : "확인"}
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={onCancel}>
            취소
          </button>
        </td>
      </tr>
      {!regions.length && (
        <tr className="resource-edit-notice">
          <td colSpan={10}>
            <div className="resource-edit-notice-content">
              <span>첫 자원을 저장하려면 리전을 등록해 주세요.</span>
              <button type="button" className="btn btn-sm" disabled={busy || loading} onClick={() => setRegionDialog(true)}>
                리전 등록
              </button>
            </div>
            {regionDialog && (
              <ResourceRegionDialog
                onClose={() => setRegionDialog(false)}
                onSubmit={async (name, code) => {
                  const region = await onCreateRegion(name, code);
                  setRegisteredRegion(region);
                  update("region", region.id);
                  setRegionDialog(false);
                }}
              />
            )}
          </td>
        </tr>
      )}
      {(error || conflict || missing || duplicate) && (
        <tr className="resource-edit-error" ref={feedbackRow}>
          <td colSpan={10}>
            <ErrorMessage message={conflict
              ? "다른 세션에서 같은 항목을 수정했습니다. 저장할 값을 선택해 주세요."
              : missing
                ? "다른 세션에서 이 행을 삭제했습니다. 입력값을 새 행에 저장할 수 있습니다."
                : duplicate
                  ? "같은 리전·서비스의 자원이 이미 있습니다. 기존 행에서 입력을 이어갈 수 있습니다."
                  : error} />
            {conflict && (
              <>
                <ul className="resource-conflict-values">
                  {conflict.fields.map((field) => (
                    <li key={field}>
                      <strong>{RESOURCE_FIELD_LABELS[field]}</strong>
                      <span>최신값 {displayValue(field, conflict.row[field])}</span>
                      <span>내 입력 {displayValue(field, values[field])}</span>
                    </li>
                  ))}
                </ul>
                <div className="resource-conflict-actions">
                  <button type="button" className="btn btn-sm" onClick={() => resolveConflict(false)}>충돌 항목에 최신값 적용</button>
                  <button type="button" className="btn btn-sm" onClick={() => resolveConflict(true)}>내 입력 유지</button>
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
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function ResourceRegionDialog({
  onSubmit,
  onClose,
}: {
  onSubmit: (name: string, code: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("KR");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <Modal title="리전 등록" onClose={() => { if (!busy) onClose(); }}>
      <form className="resource-region-form" onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !name.trim()) return;
        setBusy(true);
        setError("");
        try {
          await onSubmit(name.trim(), code);
        } catch (cause) {
          setError(errorMessage(cause));
          setBusy(false);
        }
      }}>
        <label>
          리전 이름
          <input value={name} disabled={busy} required maxLength={80} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          국가 코드
          <select value={code} disabled={busy} onChange={(event) => setCode(event.target.value)}>
            {["KR", "EU", "NA", "CN"].map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
        <ErrorMessage message={error} />
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>취소</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            {busy ? "등록 중…" : "등록"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
