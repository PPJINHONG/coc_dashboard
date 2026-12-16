import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "../../shared/api/client";
import type { Bootstrap, DataRow, Region } from "../../shared/api/operations";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Icon from "../../shared/components/Icon";
import Modal from "../../shared/components/Modal";
import { errorMessage } from "../../shared/errors";
import useMediaQuery from "../../shared/useMediaQuery";
import {
  createRegion,
  RESOURCE_FIELD_LABELS,
  createResource,
  createResourceService,
  deleteRegion,
  deleteResource,
  deleteResourceService,
  getResourceOptions,
  updateRegion,
  updateResource,
  updateResourceService,
  type ResourceInput,
  type ResourceOptions,
} from "./api";
import ResourceForm, { type ResourceChanges, type ResourceSelection } from "./ResourceForm";
import ResourceRegistryDialog, { registryLabels, type ResourceRegistryEntry, type ResourceRegistryKind } from "./ResourceRegistryDialog";
import ResourceCountryTabs from "./ResourceCountryTabs";
import { areaCode, groupResourcesByArea } from "./resourceMetrics";

type SortKey =
  | "region"
  | "service"
  | "host_count"
  | "vm_count"
  | "compute_rack_count"
  | "storage_count"
  | "remarks"
  | "updated_at";
const COLUMNS: { key: SortKey; label: string; numeric?: boolean }[] = [
  { key: "region", label: "리전" },
  { key: "service", label: "서비스" },
  { key: "host_count", label: "Host", numeric: true },
  { key: "vm_count", label: "VM", numeric: true },
  { key: "compute_rack_count", label: "Compute Rack", numeric: true },
  { key: "storage_count", label: "Storage Rack", numeric: true },
  { key: "remarks", label: "비고" },
  { key: "updated_at", label: "업데이트" },
];
const QUANTITY_KEYS = ["host_count", "vm_count", "compute_rack_count", "storage_count"] as const;
const number = (value: unknown) =>
  value === null || value === undefined
    ? "—"
    : Number(value).toLocaleString("ko-KR");
const date = (value: unknown) =>
  value
    ? new Date(String(value)).toLocaleDateString("ko-KR", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
    : "—";

/** 인프라 자원 목록표. */
export default function ResourcesPage({
  rows,
  data,
  month,
  revision,
  canManage,
  loading,
  refresh,
  setDirty,
  setBusy: setPageBusy,
}: {
  rows: DataRow[];
  data: Bootstrap;
  month: string;
  revision: number;
  canManage: boolean;
  loading?: boolean;
  refresh: () => Promise<void>;
  setDirty: (dirty: boolean) => void;
  setBusy: (busy: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const [service, setService] = useState("");
  const [sort, setSort] = useState<SortKey>("region");
  const [direction, setDirection] = useState<1 | -1>(1);
  const [page, setPage] = useState(0),
    [selectedLimit, setLimit] = useState(30);
  const [editMode, setEditMode] = useState(false);
  const [editor, setEditor] = useState<DataRow | "new" | null>(null);
  const mobile = useMediaQuery("screen and (max-width: 680px)");
  const [editorTarget, setEditorTarget] = useState<HTMLDivElement | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<DataRow | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [options, setOptions] = useState<ResourceOptions | null>(null);
  const [optionsError, setOptionsError] = useState("");
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [registryDialog, setRegistryDialog] = useState<ResourceRegistryKind | null>(null);
  const [regions, setRegions] = useState<Region[]>(data.regions);
  const [selection, setSelection] = useState<ResourceSelection | null>(null);
  const limit = selectedLimit;
  const regionInfo = (id: number | undefined) =>
    regions.find((item) => item.id === id);
  const regionName = (id: number | undefined) => regionInfo(id)?.region_name ?? "미등록 리전";
  const serviceName = (value: unknown) => String(value ?? "—");
  const services = [...new Set(rows.map((row) => String(row.service ?? "")).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, "ko", { numeric: true }));
  const groups = useMemo(() => groupResourcesByArea(rows, regions), [rows, regions]);
  const countryRows = country ? groups.get(country) ?? [] : rows;
  const filtered = useMemo(
    () =>
      countryRows
        .filter(
          (row) =>
            (!region || String(row.region) === region) &&
            (!service || row.service === service) &&
            (!query ||
              `${regionName(row.region)} ${serviceName(row.service)} ${String(row.remarks)}`
                .toLowerCase()
                .includes(query.toLowerCase())),
        )
        .sort((a, b) => {
          const left =
            sort === "region"
              ? regionName(a.region)
              : sort === "service"
                ? serviceName(a.service)
                : a[sort];
          const right =
            sort === "region"
              ? regionName(b.region)
              : sort === "service"
                ? serviceName(b.service)
                : b[sort];
          if (left == null || right == null)
            return left == null ? (right == null ? 0 : 1) : -1;
          return (
            (typeof left === "number" && typeof right === "number"
              ? left - right
              : String(left).localeCompare(String(right), "ko", {
                  numeric: true,
                })) * direction
          );
        }),
    [countryRows, regions, region, service, query, sort, direction],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / limit));
  const currentPage = Math.min(page, pages - 1);
  const visible = filtered.slice(
    currentPage * limit,
    (currentPage + 1) * limit,
  );
  const sum = (key: string, list = filtered) =>
    list.reduce((total, row) => total + Number(row[key] ?? 0), 0);
  function resetFilters() {
    setCountry("");
    setRegion("");
    setService("");
    setQuery("");
    setPage(0);
  }
  function sortBy(key: SortKey) {
    setDirection(sort === key ? (direction === 1 ? -1 : 1) : 1);
    setSort(key);
    setPage(0);
  }
  const onFormDirty = useCallback(
    (dirty: boolean) => {
      setFormDirty(dirty);
      setDirty(dirty);
    },
    [setDirty],
  );
  useEffect(() => () => setDirty(false), [setDirty]);
  useEffect(() => { setRegions(data.regions); }, [data.regions]);
  useEffect(() => {
    if (!canManage) {
      setEditMode(false);
      setEditor(null);
      setRegistryDialog(null);
      setSelection(null);
      setDeleteConfirm(null);
      onFormDirty(false);
    }
  }, [canManage, onFormDirty]);

  useEffect(() => {
    if (!editMode || !canManage) return;
    let active = true;
    setOptionsError("");
    getResourceOptions()
      .then(result => { if (active) setOptions(result); })
      .catch(cause => { if (active) setOptionsError(errorMessage(cause)); });
    return () => { active = false; };
  }, [editMode, canManage, optionsAttempt]);

  function discardEditor() {
    if (saving) return false;
    if (formDirty && !window.confirm("입력 중인 내용을 취소하시겠습니까?")) return false;
    setEditor(null);
    setSelection(null);
    onFormDirty(false);
    setError("");
    return true;
  }

  function closeEditor() {
    discardEditor();
  }

  function leaveEditMode() {
    if (!discardEditor()) return;
    setDeleteConfirm(null);
    setEditMode(false);
    setOptions(null);
  }

  async function saveResource(
    values: ResourceInput,
    changes: ResourceChanges | null,
  ) {
    setSaving(true);
    setPageBusy(true);
    setError("");
    try {
      if (changes) {
        await updateResource(changes.id, month, changes.values, changes.original, changes.updatedAt);
      } else {
        await createResource(month, values);
        resetFilters();
      }
      setEditor(null);
      setSelection(null);
      setDeleteConfirm(null);
      onFormDirty(false);
      try {
        await refresh();
      } catch {
        setError("저장은 완료했지만 화면을 갱신하지 못했습니다. 새로고침해 주세요.");
      }
    } finally {
      setSaving(false);
      setPageBusy(false);
    }
  }

  async function changeRegistry(kind: ResourceRegistryKind, entry: ResourceRegistryEntry | null, next?: { value: string; code: string }) {
    setPageBusy(true);
    try {
      if (kind === "region") {
        if (next) {
          const saved = entry
            ? await updateRegion(Number(entry.id), next.value, next.code)
            : await createRegion(next.value, next.code);
          setRegions(current => entry
            ? current.map(item => item.id === saved.id ? saved : item)
            : [...current, saved]);
          if (!entry && editor) setSelection({ field: "region", value: saved.id });
        } else if (entry) {
          await deleteRegion(Number(entry.id));
          setRegions(current => current.filter(item => item.id !== entry.id));
          setRegion(current => current === String(entry.id) ? "" : current);
        }
      } else {
        const previous = entry?.value;
        let value = "";
        if (next) {
          const saved = previous === undefined
            ? await createResourceService(next.value)
            : await updateResourceService(previous, next.value);
          value = saved.value;
        } else if (previous !== undefined) {
          await deleteResourceService(previous);
        }
        setOptions(current => {
          if (!current) return current;
          const options = current.service;
          const updated = previous === undefined ? [...options, value] :
            options.flatMap(item => item === previous ? (value ? [value] : []) : [item]);
          return { ...current, service: [...new Set(updated)] };
        });
        if (editor) setSelection({ field: "service", value, previous });
        if (previous !== undefined) setService(current => current === previous ? value : current);
      }
      try {
        await refresh();
      } catch {
        setError("변경은 완료했지만 자원 목록을 갱신하지 못했습니다. 새로고침해 주세요.");
      }
    } finally {
      setPageBusy(false);
    }
  }

  async function removeResource(row: DataRow) {
    if (row.id == null) return;
    setSaving(true);
    setPageBusy(true);
    setError("");
    try {
      await deleteResource(row.id, month, String(row.updated_at ?? ""));
      setDeleteConfirm(null);
      try {
        await refresh();
      } catch {
        setError("삭제는 완료했지만 화면을 갱신하지 못했습니다. 새로고침해 주세요.");
      }
    } catch (cause) {
      if (cause instanceof ApiError && (cause.status === 409 || cause.status === 404)) {
        setDeleteConfirm(null);
        const message = cause.status === 404 ? "다른 세션에서 이미 삭제한 자원입니다." : cause.message;
        try {
          await refresh();
          setError(message);
        } catch {
          setError(`${message} 목록을 갱신하지 못했습니다. 최신 데이터를 다시 불러와 주세요.`);
        }
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      setSaving(false);
      setPageBusy(false);
    }
  }
  const editorIndex = editor && editor !== "new" ? visible.findIndex(row => row.id === editor.id) : -1;
  const editorForm = editor && (
    <ResourceForm
      key={editor === "new" ? "new-resource" : `edit-resource-${editor.id}`}
      row={editor === "new" ? null : editor}
      rowNumber={editorIndex === -1 ? undefined : currentPage * limit + editorIndex + 1}
      regions={regions}
      services={options?.service ?? []}
      selection={selection}
      month={month}
      busy={saving}
      loading={loading}
      onSubmit={saveResource}
      onCancel={closeEditor}
      onDirty={onFormDirty}
      mobileTarget={mobile ? editorTarget : null}
    />
  );
  const summary = (key: typeof QUANTITY_KEYS[number]) =>
    filtered.some(row => row[key] != null) ? number(sum(key)) : "—";
  const quantities = (value: (key: typeof QUANTITY_KEYS[number]) => string) => (
    <dl className="resource-card-quantities">
      {QUANTITY_KEYS.map(key => <div key={key}><dt>{RESOURCE_FIELD_LABELS[key]}</dt><dd>{value(key)}</dd></div>)}
    </dl>
  );
  const rowActions = (row: DataRow) => (
    <div className="resource-row-actions">
      {deleteConfirm && deleteConfirm.id === row.id ? (
        <>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={saving || loading}
            onClick={() => void removeResource(deleteConfirm)}
          >
            삭제 확인
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={saving}
            onClick={() => setDeleteConfirm(null)}
          >
            취소
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="btn btn-sm"
            disabled={Boolean(editor) || saving || loading}
            onClick={() => {
              setEditor(row);
              setDeleteConfirm(null);
              setError("");
            }}
          >
            수정
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={Boolean(editor) || saving || loading}
            onClick={() => {
              setDeleteConfirm(row);
              setError("");
            }}
          >
            삭제
          </button>
        </>
      )}
    </div>
  );
  return (
    <div className="infrastructure-page">
      <header className="page-heading">
        <h1>자원 목록표</h1>
      </header>
      {error && !editor && <ErrorMessage message={error} />}
      {editMode && optionsError && <div className="resource-conflict-actions">
        <ErrorMessage message={optionsError} />
        <button type="button" className="btn btn-sm" onClick={() => setOptionsAttempt(value => value + 1)}>선택 목록 다시 불러오기</button>
      </div>}
      {canManage && registryDialog && options && <ResourceRegistryDialog
        kind={registryDialog}
        codes={options.region_code}
        entries={registryDialog === "region"
          ? regions.map(item => ({ id: item.id, value: item.region_name, code: item.country_code }))
          : options.service.map(value => ({ id: value, value }))}
        onClose={() => setRegistryDialog(null)}
        onSave={(entry, value, code) => changeRegistry(registryDialog, entry, { value, code })}
        onDelete={(entry) => changeRegistry(registryDialog, entry)}
      />}
      <ResourceCountryTabs
        groups={groups}
        total={rows.length}
        country={country}
        onChange={(code) => {
          setCountry(code);
          setRegion("");
          setPage(0);
        }}
      />
      <section className="inventory-panel panel">
        <header className="inventory-panel-heading">
          <div className="inventory-title">
            <Icon name="server" size={18} />
            <h2>자원 목록</h2>
          </div>
          <div className="inventory-toolbar">
            {canManage && (
              <div className="resource-edit-mode-controls">
                {editMode && (<>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={Boolean(editor) || saving || loading || !options}
                    onClick={() => {
                      setEditor("new");
                      setDeleteConfirm(null);
                      setError("");
                    }}
                  >
                    ＋ 행 추가
                  </button>
                  {(["region", "service"] as const).map(kind => (
                    <button key={kind} type="button" className="btn btn-sm"
                      disabled={saving || loading || !options} onClick={() => setRegistryDialog(kind)}>
                      {registryLabels[kind]} 관리
                    </button>
                  ))}
                </>)}
                <button
                  type="button"
                  className={`btn btn-sm${editMode ? " btn-primary" : ""}`}
                  disabled={saving || loading}
                  aria-pressed={editMode}
                  onClick={() => {
                    if (editMode) leaveEditMode();
                    else {
                      setEditMode(true);
                      setDeleteConfirm(null);
                      setError("");
                    }
                  }}
                >
                  {editMode ? "편집 종료" : "편집"}
                </button>
              </div>
            )}
            <label className="search-control">
              <Icon name="search" size={16} />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
                placeholder="리전, 서비스, 비고 검색..."
                aria-label="인프라 자원 검색"
              />
            </label>
            <div className="inventory-selects">
              <label>
                <Icon name="globe" size={14} />
                <select
                  className="select-picker"
                  aria-label="리전 필터"
                  value={region}
                  onChange={(event) => {
                    setRegion(event.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">전체 리전</option>
                  {regions
                    .filter((item) => !country || areaCode(item.country_code) === country)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.region_name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                <Icon name="layers" size={14} />
                <select
                  className="select-picker"
                  aria-label="서비스 필터"
                  value={service}
                  onChange={(event) => {
                    setService(event.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">전체 서비스</option>
                  {services.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              {(query || country || region || service) && (
                <button
                  className="icon-button"
                  title="필터 초기화"
                  aria-label="필터 초기화"
                  onClick={resetFilters}
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
          </div>
        </header>
        {mobile && editor && (
          <Modal title="자원 정보 입력" className="resource-mobile-modal" onClose={closeEditor}>
            <div ref={setEditorTarget} />
          </Modal>
        )}
        <div className="inventory-grid-scroll" role="region" aria-label="자원 목록표" tabIndex={0}>
          <table className="inventory-grid">
            <colgroup>
              <col className="gutter-col" />
              <col className="region-col" />
              <col className="service-col" />
              <col className="number-col" />
              <col className="number-col" />
              <col className="rack-col" />
              <col className="rack-col" />
              <col className="remarks-col" />
              <col className="date-col" />
              {editMode && <col className="resource-action-col" />}
            </colgroup>
            <thead>
              <tr className="grid-groups">
                <th rowSpan={2} scope="col" className="grid-gutter">
                  #
                </th>
                <th colSpan={2} scope="colgroup">
                  리소스 위치
                </th>
                <th colSpan={2} scope="colgroup">
                  컴퓨팅
                </th>
                <th colSpan={2} scope="colgroup">
                  Rack
                </th>
                <th colSpan={2} scope="colgroup">
                  운영 정보
                </th>
                {editMode && (
                  <th rowSpan={2} scope="col" className="resource-action-head">
                    관리
                  </th>
                )}
              </tr>
              <tr>
                {COLUMNS.map((column) => (
                  <th
                    key={column.key}
                    aria-sort={
                      sort === column.key
                        ? direction === 1
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      onClick={() => sortBy(column.key)}
                      className={column.numeric ? "numeric" : ""}
                    >
                      {column.label}
                      <Icon
                        name="sort"
                        size={12}
                        className={sort === column.key ? "sort-active" : ""}
                      />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                editorIndex === -1 ? editorForm : null,
                ...visible.map((row, index) => index === editorIndex ? editorForm : (
                  <tr key={row.id}>
                    <th className="grid-gutter" scope="row">
                      {currentPage * limit + index + 1}
                    </th>
                    <td className="resource-region">
                      <span
                        className={`country-tag country-${regionInfo(row.region)?.country_code.toLowerCase()}`}
                      >
                        {regionInfo(row.region)?.country_code ?? "—"}
                      </span>
                      <span>{regionName(row.region)}</span>
                    </td>
                    <td>
                      <span
                        className={`service-tag ${row.service === "CCS" ? "service-ccs" : ""}`}
                      >
                        <i />
                        {serviceName(row.service)}
                      </span>
                    </td>
                    {QUANTITY_KEYS.map((key) => (
                      <td
                        key={key}
                        className={`numeric ${row[key] == null ? "is-null" : ""}`}
                        title={row[key] == null ? "수량 미입력" : undefined}
                      >
                        {number(row[key])}
                      </td>
                    ))}
                    <td className="resource-remarks">
                      <span title={String(row.remarks || "")}>
                        {String(row.remarks || "—")}
                      </span>
                    </td>
                    <td className="resource-date">{date(row.updated_at)}</td>
                    {editMode && (
                      <td className="resource-action">
                        {rowActions(row)}
                      </td>
                    )}
                  </tr>
                )),
              ]}
              {!visible.length && !editor && (
                <tr>
                  <td colSpan={editMode ? 10 : 9}>
                    <div className="table-empty">
                      <Icon name="search" size={26} />
                      <strong>조회된 자원이 없습니다.</strong>
                      <span>검색 조건을 바꾸거나 필터를 초기화하세요.</span>
                      <button className="btn btn-sm" onClick={resetFilters}>
                        필터 초기화
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
            {!!filtered.length && (
              <tfoot>
                <tr>
                  <th className="grid-gutter">합계</th>
                  <td colSpan={2}>표시된 {filtered.length}개 자원 합계</td>
                  {QUANTITY_KEYS.map((key) => (
                    <td key={key} className="numeric">
                      {summary(key)}
                    </td>
                  ))}
                  <td colSpan={editMode ? 3 : 2} className="total-note">
                    미입력 수량은 합계에서 제외
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {mobile && (
          <section className="resource-card-list" aria-label="자원 목록">
            <div className="resource-card-controls">
              <strong>{filtered.length.toLocaleString("ko-KR")}개 자원</strong>
              <label><Icon name="sort" size={15} /><select aria-label="자원 정렬"
                value={sort} onChange={event => sortBy(event.target.value as SortKey)}>
                {COLUMNS.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
              </select></label>
              <button type="button" className="icon-button" aria-label={direction === 1 ? "내림차순으로 정렬" : "오름차순으로 정렬"}
                onClick={() => sortBy(sort)} title={direction === 1 ? "오름차순" : "내림차순"}>
                <Icon name="arrow" size={16} style={{ rotate: direction === 1 ? "-90deg" : "90deg" }} />
              </button>
            </div>
            {filtered.length > 0 && (
              <details className="resource-card-total">
                <summary>조회한 자원 합계</summary>
                {quantities(summary)}
                <p>미입력 수량은 합계에서 제외</p>
              </details>
            )}
            {visible.map(row => (
              <article className="resource-inventory-card" key={row.id}>
                <header>
                  <span className={`country-tag country-${regionInfo(row.region)?.country_code.toLowerCase()}`}>
                    {regionInfo(row.region)?.country_code ?? "—"}
                  </span>
                  <strong>{regionName(row.region)}</strong>
                  <span className="resource-card-service">{serviceName(row.service)}</span>
                </header>
                {quantities(key => number(row[key]))}
                {row.remarks ? <p>{String(row.remarks)}</p> : null}
                <footer>
                  <span>업데이트 {date(row.updated_at)}</span>
                  {editMode && rowActions(row)}
                </footer>
              </article>
            ))}
            {!visible.length && !editor && <div className="table-empty">
              <Icon name="search" size={22} /><strong>조회된 자원이 없습니다.</strong>
              <button className="btn btn-sm" onClick={resetFilters}>필터 초기화</button>
            </div>}
          </section>
        )}
        <footer className="inventory-pagination">
          <span>
            전체 {filtered.length}개 중{" "}
            <strong>
              {filtered.length ? currentPage * limit + 1 : 0}–
              {Math.min((currentPage + 1) * limit, filtered.length)}
            </strong>{" "}
            표시
          </span>
          <div>
            <label>
              페이지당
              <select
                className="select-picker"
                aria-label="페이지당 자원 수"
                value={limit}
                onChange={(event) => {
                  setLimit(Number(event.target.value));
                  setPage(0);
                }}
              >
                {[30, 50, 100].map((value) => (
                  <option key={value} value={value}>
                    {value}개
                  </option>
                ))}
              </select>
            </label>
            <span className="page-position">
              {currentPage + 1} / {pages}
            </span>
            <button
              className="icon-button"
              disabled={!currentPage}
              aria-label="이전 페이지"
              onClick={() => setPage((value) => value - 1)}
            >
              <Icon
                name="chevron"
                size={15}
                style={{ transform: "rotate(180deg)" }}
              />
            </button>
            <button
              className="icon-button"
              disabled={currentPage >= pages - 1}
              aria-label="다음 페이지"
              onClick={() => setPage((value) => value + 1)}
            >
              <Icon name="chevron" size={15} />
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
