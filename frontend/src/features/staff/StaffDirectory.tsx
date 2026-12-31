import StaffSuggestion from "./StaffSuggestion";
import { useEffect, useRef, useState } from "react";
import { sectionRows, type DataRow } from "../../shared/api/operations";
import { ApiError } from "../../shared/api/client";
import ErrorMessage from "../../shared/components/ErrorMessage";
import FieldInput from "../../shared/components/FieldInput";
import Modal from "../../shared/components/Modal";
import { deleteStaffPerson, saveStaffPerson, type StaffOptions } from "./api";
import { staffFields } from "./fields";
import { exportCsv } from "../../shared/fields";
import StaffTable, { sortStaff } from "./StaffTable";
import Icon from "../../shared/components/Icon";
import Panel from "../../shared/components/Panel";
import type { Field } from "../../shared/fields";
import type { StaffPageProps } from "./StaffPage";
import StaffResponsibilities, { REGIONS } from "./StaffResponsibilities";
import StaffChoices from "./StaffChoices";
import StaffDateInput, { hasOngoing, ONGOING } from "./StaffDateInput";

export default function StaffDirectory(props: StaffPageProps & { options: StaffOptions }) {
  const { section, data, snapshot, user, refresh, setDirty, setBusy, options } = props;
  const [draft, setDraft] = useState<DataRow | null>(null);
  const [deleteUpdatedAt, setDeleteUpdatedAt] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [choicesOpen,setChoicesOpen] = useState(false);
  const countries = user?.staff_edit_countries ?? [];
  const canAddStaff = Boolean(user && user.role !== "readonly");
  const dates = options.items.filter((item) => !item.custom);
  const rows = sectionRows(snapshot, "staff").map((person) => ({
    ...person, ...(person.custom_values as Record<string, unknown>),
    ...Object.fromEntries(dates.filter((field) => hasOngoing(field.key)).map(({key}) => [key, person[key] ?? ONGOING])),
  }));
  const customItems=options.items.filter(item=>item.custom);
  const canDelete = Boolean(user?.is_staff && draft?.id);
  const [editing, setEditing] = useState(false);
  const [resizingColumns, setResizingColumns] = useState(false);
  const widthKey = "staff.columnWidths." + user?.id;
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem(widthKey) || "{}") ?? {}; }
    catch { return {}; }
  });
  const [draftWidths, setDraftWidths] = useState(widths);
  const [region, setRegion] = useState(() => window.matchMedia("screen and (width > 800px)").matches ? "KR" : "");
  const [search, setSearch] = useState("");
  const catalogFields: Field[] = [...staffFields(),...options.items.map(item=>({key:item.key,label:item.label}))];
  const order = options.column_order ?? catalogFields.map((field) => field.key);
  const allColumns = order.flatMap((key) => catalogFields.filter((field) => field.key === key));
  const [hidden, setHidden] = useState<string[]>([]);
  const columnPicker = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // A label click can blur the summary before the checkbox receives focus.
    function closeOutside(event: Event) {
      const picker = columnPicker.current;
      if (picker?.open && !event.composedPath().includes(picker)) picker.open = false;
    }
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside, true);
    };
  }, []);
  const columns = allColumns.filter((field) => !hidden.includes(field.key));
  const personBeingEdited = draft?.id == null ? undefined : rows.find(person => person.id === draft.id);
  const canRename = Boolean(user?.is_staff || !personBeingEdited?.account || personBeingEdited.account === user?.id);
  const [page, setPage] = useState(1);
  const inputFields: Field[] = [
    ...staffFields(),
    ...dates.map(({ key, label }) => ({ key, label, default: hasOngoing(key) ? ONGOING : "" })),
    ...customItems.map((item): Field => {
      const options = item.values
        .filter((entry) => entry.choice_id !== null)
        .map(({ value }) => ({ value, label: value }));
      if (item.allow_free_text) return { key: item.key, label: item.label, options };
      const current = String(draft?.[item.key] ?? "");
      if (current && !options.some((option) => option.value === current)) options.push({ value: current, label: current });
      return { key: item.key, label: item.label, type: "select", options: [{ value: "", label: "미등록" }, ...options] };
    }),
  ];
  const fields = order.flatMap((key) => inputFields.filter((field) => field.key === key));
  const matches = rows.filter((person) => String(person.staff_name ?? "").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const filtered = sortStaff(matches.filter((person) => !region || person.country_code === region));
  const groupCounts = filtered.reduce<Record<string, number>>((result, person) => ({ ...result, [String(person.country_code)]: (result[String(person.country_code)] ?? 0) + 1 }), {});
  const pages = Math.max(1, Math.ceil(filtered.length / 30));
  const current = Math.min(page, pages);
  function open(person?: DataRow) {
    if (person ? person.can_edit !== true : !canAddStaff) return;
    setError("");
    setConfirmDelete(false);
    setDeleteUpdatedAt(typeof person?.updated_at === "string" ? person.updated_at : undefined);
    const values = Object.fromEntries(inputFields
      .map((field) => [field.key, person?.[field.key] ?? field.default ?? ""]));
    setDraft(person ? { id: person.id, ...values } : values);
  }
  function close() {
    if (saving) return;
    setDraft(null);
    setConfirmDelete(false);
    setDirty(false);
  }
  async function persist(change: () => Promise<unknown>, action: "저장" | "삭제") {
    setSaving(true);
    setBusy(true);
    setError("");
    try {
      await change();
      setDraft(null);
      setConfirmDelete(false);
      setDirty(false);
      try { await refresh(); setRefreshError(""); }
      catch { setRefreshError(`${action}는 완료했지만 목록을 갱신하지 못했습니다. 새로고침해 주세요.`); }
    } catch (cause) {
      setError(cause instanceof ApiError ? [cause.message, ...Object.values(cause.fieldErrors).flat()].join(" ") : `${action}하지 못했습니다.`);
      if (cause instanceof ApiError && cause.status === 409) await refresh().catch(() => undefined);
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }
  const dateRequired = (key: string) => !draft?.id || hasOngoing(key) || Boolean(personBeingEdited?.[key]);
  async function save() {
    if (!draft || saving) return;
    if (canRename && !String(draft.staff_name ?? "").trim()) { setError("성명을 입력해 주세요."); return; }
    const missing = dates.find(field => dateRequired(field.key) && !draft[field.key]);
    if (missing) { setError(`${missing.label} 날짜를 선택해 주세요.`); return; }
    const person: DataRow = { ...draft };
    if (!canRename) delete person.staff_name;
    person.custom_values = Object.fromEntries(customItems.map(item => [item.key, String(draft[item.key] ?? "")]));
    for (const item of customItems) delete person[item.key];
    for (const { key } of dates) {
      if (key in person) person[key] = person[key] === ONGOING || person[key] === "" ? null : person[key];
    }
    await persist(() => saveStaffPerson(person), "저장");
  }
  async function remove() {
    const id = draft?.id;
    if (!confirmDelete || !canDelete || !id || saving) return;
    await persist(() => deleteStaffPerson(snapshot.revision, id, deleteUpdatedAt), "삭제");
  }
  return (
    <div className="report-sections staff-page staff-overview">
      <ErrorMessage message={refreshError} />
      <header className="section-head">
        <div><h1>{section.label}</h1><p className="section-sub">KR · EU · NA 현지 날짜 기준 오늘의 인력 현황</p></div>
        <div className="actions">{options.can_manage_choices && <button className="btn" onClick={() => setChoicesOpen(true)}>항목 관리</button>}{canAddStaff && <button className="btn btn-primary" onClick={() => open()}>운영 인력 추가</button>}<button className="btn" onClick={() => exportCsv(section.key, columns, filtered)}>CSV 내보내기</button></div>
      </header>
      <StaffResponsibilities rows={rows} options={options} countries={countries} revision={snapshot.revision} refresh={refresh} setBusy={setBusy} region={region} onRegion={(value) => { setRegion(value); setPage(1); }} />
      <Panel title="인력 현황" action={
        <div className="staff-toolbar" role="group" aria-label="인력 현황 도구">
          <label className="staff-search">
            <Icon name="search" size={15} />
            <input type="search" aria-label="이름 검색" value={search} placeholder="이름 검색" onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          </label>
          <details ref={columnPicker} className="staff-column-picker" onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}>
            <summary className="btn"><Icon name="panel" size={15} />표시 컬럼<Icon name="chevron" size={12} /></summary>
            <div>{allColumns.map((field) => <label key={field.key}>
              <input type="checkbox" checked={!hidden.includes(field.key)} disabled={["country_code", "staff_name"].includes(field.key)} onChange={(event) => {
                const visible = event.currentTarget.checked;
                setHidden(previous => visible ? previous.filter(key => key !== field.key) : [...previous, field.key]);
              }} />
              {field.label}
            </label>)}</div>
          </details>
          {(countries.length > 0 || rows.some((person) => person.can_edit)) && <div className="actions">
            {editing ? <>
              <button className="btn" onClick={() => { setEditing(false); setResizingColumns(false); }}>편집 종료</button>
              {resizingColumns
                ? <button className="btn btn-primary" onClick={() => {
                  try { localStorage.setItem(widthKey, JSON.stringify(draftWidths)); }
                  catch { setRefreshError("열 너비를 브라우저에 저장할 수 없습니다."); return; }
                  setWidths(draftWidths); setResizingColumns(false);
                }}>열 너비 저장</button>
                : <button className="btn" onClick={() => { setDraftWidths(widths); setResizingColumns(true); }}>열 너비 조절</button>}
            </> : <button className="btn btn-primary" onClick={() => setEditing(true)}>편집</button>}
          </div>}
        </div>
      }>
        <div className="staff-role-legend" aria-label="표 구분 범례">
          <span className="staff-legend-group">리전</span>
          {[["", "전체"], ...Object.entries(REGIONS)].map(([code, label]) => (
            <button type="button" key={code} className={`staff-legend-country ${code ? "staff-country-" + code.toLowerCase() : "staff-filter-all"}`}
              aria-pressed={region === code} onClick={() => { setRegion(region === code ? "" : code); setPage(1); }}>
              {code && <i aria-hidden="true" />}
              {code ? `${code} ${label}` : label}
              <span className="staff-filter-count">{code ? matches.filter(person => person.country_code === code).length : matches.length}</span>
            </button>
          ))}
        </div>
        <StaffTable rows={filtered.slice((current - 1) * 30, current * 30)} counts={groupCounts} columns={columns} data={data} widths={resizingColumns ? draftWidths : widths} onWidth={resizingColumns ? (key, width) => setDraftWidths((previous) => ({ ...previous, [key]: width })) : undefined} onEdit={editing ? open : undefined} />
        <div className="staff-pagination"><span>{filtered.length}명{region || search ? ` · 전체 ${rows.length}명 중` : ""}</span><div className="actions"><button className="btn btn-sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>이전</button><span>{current} / {pages}</span><button className="btn btn-sm" disabled={current >= pages} onClick={() => setPage(current + 1)}>다음</button></div></div>
      </Panel>
      {choicesOpen && <StaffChoices people={rows} columnOrder={order} items={options.items} revision={snapshot.revision} refresh={refresh} setBusy={setBusy} onClose={() => setChoicesOpen(false)} />}
      {draft && <Modal title={confirmDelete ? "운영 인력 삭제" : draft.id ? "운영 인력 정보 수정" : "운영 인력 추가"} className="staff-person-modal" onClose={close}>
        {confirmDelete ? <div className="staff-person-form">
          <div className="staff-person-delete-note">
            <strong>{String(rows.find(person => person.id === draft.id)?.staff_name ?? draft.staff_name ?? "")} 인력을 삭제하시겠습니까?</strong>
            <p>삭제하면 인력 목록과 인력 추이 집계에서 제외되고, 지정된 권역 책임자 연결이 해제됩니다.</p>
          </div>
          <ErrorMessage message={error} />
          <div className="actions">
            <button type="button" className="btn" autoFocus disabled={saving} onClick={() => { setConfirmDelete(false); setError(""); }}>취소</button>
            <button type="button" className="btn btn-danger" disabled={saving || !canDelete} onClick={() => void remove()}>{saving ? "삭제 중…" : "삭제 확인"}</button>
          </div>
        </div> : <form className="staff-person-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <fieldset disabled={saving} className="staff-person-fields">
            {fields.map((field) => dates.some((item) => item.key === field.key)
              ? <StaffDateInput key={field.key} fieldKey={field.key} label={field.label} value={String(draft[field.key] ?? "")}
                  required={dateRequired(field.key)}
                  onChange={(value) => { setDraft({ ...draft, [field.key]: value }); setDirty(true); }} />
              : !field.type && field.options
              ? <StaffSuggestion key={field.key} label={field.label} value={String(draft[field.key] ?? "")}
                  options={field.options.map(option => String(option.value))}
                  onChange={value => { setDraft({ ...draft, [field.key]: value }); setDirty(true); }} />
              : <label key={field.key}>
              <span>{field.label}{["staff_name", "country_code"].includes(field.key) && " *"}</span>
              <FieldInput field={field} value={draft[field.key]} label={field.label} selectClassName="select-picker"
                disabled={field.key === "staff_name" && !canRename} onChange={(value) => {
                setDraft({ ...draft, [field.key]: value });
                setDirty(true);
              }} />
              {field.key === "staff_name" && !canRename && <small className="field-hint">다른 회원의 로그인 이름과 연결되어 있습니다.</small>}
            </label>)}
          </fieldset>
          <ErrorMessage message={error} />
          <div className="actions">
            {canDelete && <button type="button" className="btn btn-danger staff-person-delete" disabled={saving} onClick={() => { setError(""); setConfirmDelete(true); }}>삭제</button>}
            <button type="button" className="btn" disabled={saving} onClick={close}>취소</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "저장 중…" : draft.id ? "저장" : "등록"}</button>
          </div>
        </form>}
      </Modal>}
    </div>
  );
}
