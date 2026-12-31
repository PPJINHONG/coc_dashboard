import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ApiError, request } from "../../shared/api/client";
import { sectionRows } from "../../shared/api/operations";
import ErrorMessage from "../../shared/components/ErrorMessage";
import useMediaQuery from "../../shared/useMediaQuery";
import Modal from "../../shared/components/Modal";
import WorkResultsSection from "./WorkResultsSection";
import WorkResultsTable from "./WorkResultsTable";
import type { FeaturePageProps } from "../../shared/feature";
import { categories, countFields, countLabels, countValue, formatCount, rate, regions, sumCounts, workResultCounts, type Category } from "./workResults";
import "./work_results.css";

export const workResultsTitle = "수행 내역 현황";

type Fields = { total: string; completed: string; human_error_count: string; notes: string; human_error_notes: string };
type Draft = Record<string, Fields>;
const empty: Fields = { total: "", completed: "", human_error_count: "", notes: "", human_error_notes: "" };
const noteLabels = { notes: "비고", human_error_notes: "휴먼에러 비고" } as const;
const editLabels: Record<Category, string> = { ticket: "티켓", change: "변경요청", incident: "장애·휴먼에러" };
const noteLineLength = 26;
const noteLimit = "PDF 기준 최대 2줄 · 한 줄 26자, 최대 52자";

function fitsReportNote(value: string) {
  return value.trim().split(/\r\n?|\n/).reduce((lines, line) =>
    lines + Math.max(1, Math.ceil([...line].length / noteLineLength)), 0) <= 2;
}

function handleFieldShortcut(event: KeyboardEvent<HTMLFormElement>) {
  if (event.defaultPrevented || event.altKey || event.shiftKey || event.nativeEvent.isComposing) return;
  const field = event.target;
  if (!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement)) return;

  if ((event.ctrlKey || event.metaKey) && event.code === "KeyA") {
    event.preventDefault();
    field.select();
  }
  // macOS reserves the native copy command for ⌘C. Also accept Ctrl+C here.
  if (event.ctrlKey && !event.metaKey && event.code === "KeyC" && /Mac/.test(navigator.platform)) {
    const selected = field instanceof HTMLTextAreaElement
      ? field.value.slice(field.selectionStart, field.selectionEnd)
      : window.getSelection()?.toString();
    if (selected && navigator.clipboard) {
      event.preventDefault();
      void navigator.clipboard.writeText(selected).catch(() => document.execCommand("copy"));
    }
  }
}

function ResultsForm({ snapshot, data, user, setDirty, setBusy, refresh }: FeaturePageProps) {
  const desktop = useMediaQuery("screen and (width > 800px)");
  const [editing, setEditing] = useState<{ category: Category; baseline: typeof snapshot } | null>(null);
  const activeCategory = editing?.category;
  const baseline = editing?.baseline ?? snapshot;
  const original: Draft = {};
  const versions: Record<string, string> = {};
  for (const row of sectionRows(baseline, "work_results")) {
    const key = `${row.category}-${row.country_code}`;
    if (typeof row.updated_at === "string") versions[key] = row.updated_at;
    original[key] = {
      total: String(row.total), completed: String(row.completed), human_error_count: String(row.human_error_count ?? ""),
      notes: String(row.notes ?? ""), human_error_notes: String(row.human_error_notes ?? ""),
    };
  }
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const editable = data.can_manage && user?.is_staff;
  const invalidDraft = Object.entries(draft).some(([key, fields]) =>
    (Object.keys(noteLabels) as (keyof typeof noteLabels)[]).some(field =>
      fields[field] !== original[key]?.[field] && !fitsReportNote(fields[field]),
    ),
  );
  function change(key: string, fields: Fields) {
    const next = { ...draft };
    const previous = original[key] ?? empty;
    if (fields.total === previous.total && fields.completed === previous.completed && fields.human_error_count === previous.human_error_count &&
        fields.notes === previous.notes && fields.human_error_notes === previous.human_error_notes) {
      delete next[key];
    } else {
      next[key] = fields;
    }
    setDraft(next);
    setDirty(Object.keys(next).length > 0);
    setError("");
  }
  function close() {
    setEditing(null);
    setDraft({});
    setError("");
    setDirty(false);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!activeCategory || saving || invalidDraft) return;
    const changes = Object.entries(draft).map(([key, fields]) => {
      const [category, country_code] = key.split("-");
      const row = { category, country_code, expected_updated_at: original[key] ? versions[key] : null };
      if (!Object.values(fields).some(Boolean)) return { ...row, delete: true };
      return { ...row, total: Number(fields.total), completed: Number(fields.completed), notes: fields.notes,
        ...(category === "incident" && {
          human_error_count: fields.human_error_count === "" ? null : Number(fields.human_error_count),
          human_error_notes: fields.human_error_notes,
        }) };
    });
    if (!changes.length) return close();
    setSaving(true);
    setBusy(true);
    let saved = false;
    try {
      await request("PUT", "/api/db-admin/work_results/", { month: baseline.month, revision: baseline.revision, changes });
      saved = true;
      close();
      await refresh();
    } catch (err) {
      setError(saved ? "저장했습니다. 최신 데이터 불러오기를 눌러 화면을 갱신하세요." :
        err instanceof ApiError ? Object.values(err.fieldErrors).flat().join(" ") || err.message : "저장에 실패했습니다.");
      if (err instanceof ApiError && err.status === 409) await refresh().catch(() => undefined);
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }
  function editor(category: Category) {
    const counts = countFields(category);
    const noteFields = category === "incident" ? ["notes", "human_error_notes"] as const : ["notes"] as const;
    const rows = regions.map(region => {
      const key = category + "-" + region;
      const fields = draft[key] ?? original[key] ?? empty;
      return { region, key, fields, progress: workResultCounts(fields) };
    });
    const total = sumCounts(rows.map(row => row.progress?.total ?? null));
    const completed = sumCounts(rows.map(row => row.progress?.completed ?? null));
    const errors = sumCounts(rows.map(row => countValue(row.fields.human_error_count)));
    return (
      <Modal title={`수행내역 ${desktop ? "수정" : "편집"} · ${baseline.month}`} className="work-results-modal" onClose={() => { if (!saving) close(); }}>
        <form onSubmit={save} onKeyDown={desktop ? handleFieldShortcut : undefined}>
          <div className="work-results-tabs" role="group" aria-label="수행내역 구분">
            {(Object.keys(editLabels) as Category[]).map(item => (
              <button key={item} type="button" aria-pressed={category === item} disabled={saving}
                onClick={event => {
                  if (category === item || !event.currentTarget.form?.reportValidity()) return;
                  setEditing({ category: item, baseline });
                }}>{editLabels[item]}</button>
            ))}
          </div>
          <div key={category} className="work-results-body">
            <div className="work-results-summary">
              <h3>{categories[category]}</h3>
              <span>전체 <b>{formatCount(total)}</b></span>
              <span>완료 <b>{formatCount(completed)}</b></span>
              <span>미완료 <b>{total !== null && completed !== null ? formatCount(total - completed) : "—"}</b></span>
              <span>완료율 <b>{total !== null && completed !== null ? rate(total, completed) : "—"}</b></span>
              {category === "incident" && <span>휴먼에러 <b>{formatCount(errors)}</b></span>}
            </div>
            <div className="work-results-regions" data-category={category}>
              {rows.map(({ region, key, fields, progress }) => {
                const filled = Object.values(fields).some(Boolean);
                const title = categories[category] + " " + region;
                return <fieldset key={key} disabled={saving} aria-label={title}>
                  <div className="work-results-region" data-region={region}>
                    <strong>{region}</strong>
                    <span>미완료 {progress ? formatCount(progress.total - progress.completed) : "—"}</span>
                    <span>완료율 {progress ? rate(progress.total, progress.completed) : "—"}</span>
                  </div>
                  <div className="work-results-counts">
                    {counts.map(field => (
                      <label key={field}>{countLabels[field]}
                        <input type="number" inputMode="numeric" min="0" step="1"
                          max={field !== "total" && fields.total !== "" ? Number(fields.total) : 2147483647}
                          aria-label={title + " " + countLabels[field]}
                          value={fields[field]} required={filled && field !== "human_error_count"}
                          onChange={e => change(key, { ...fields, [field]: e.target.value })} />
                      </label>
                    ))}
                  </div>
                  {noteFields.map(field => {
                    const invalid = fields[field] !== original[key]?.[field] && !fitsReportNote(fields[field]);
                    return <label key={field}>{noteLabels[field]}
                      <textarea aria-label={title + " " + noteLabels[field]} rows={desktop ? 4 : 3}
                        aria-invalid={invalid} aria-describedby="work-results-limit"
                        ref={element => { element?.setCustomValidity(invalid ? "비고를 PDF 기준 2줄 이내로 입력하세요." : ""); }}
                        value={fields[field]} onChange={e => change(key, { ...fields, [field]: e.target.value })} />
                      {invalid && <small role="alert">비고가 PDF 2줄을 초과했습니다.</small>}
                    </label>;
                  })}
                </fieldset>;
              })}
            </div>
            <small id="work-results-limit">비고는 {noteLimit}</small>
          </div>
          <ErrorMessage message={error} />
          <div className="actions">
            <button type="button" className="btn" disabled={saving} onClick={close}>취소</button>
            <button className="btn btn-primary" type="submit" disabled={saving || invalidDraft || !Object.keys(draft).length}>
              {saving ? "저장 중…" : "저장"}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  return <div className="report-sections work-results">
    <header className="section-head">
      <h1>{workResultsTitle}</h1>
      <div className="work-results-tools">
        {!editable && <span>관리자만 {desktop ? "수정" : "편집"}할 수 있습니다.</span>}
        <button type="button" className="btn btn-primary" disabled={!editable || saving}
          onClick={() => {
            setError("");
            setEditing({ category: "ticket", baseline: snapshot });
          }}>편집</button>
      </div>
    </header>
    {!activeCategory && <ErrorMessage message={error} />}
    <WorkResultsTable rows={sectionRows(snapshot, "work_results")} label={workResultsTitle} />
    <div className="results-desktop">
      {(Object.keys(categories) as Category[]).map(category => (
        <WorkResultsSection key={category} category={category} rows={sectionRows(snapshot, "work_results")}
          editable={Boolean(editable && !saving)} onEdit={() => {
            setError("");
            setEditing({ category, baseline: snapshot });
          }} />
      ))}
    </div>
    {activeCategory && editor(activeCategory)}
  </div>;
}

export default function WorkResultsPage(props: FeaturePageProps) {
  return <ResultsForm key={props.snapshot.month} {...props} />;
}
