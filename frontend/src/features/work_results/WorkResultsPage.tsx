import { useState, type FormEvent } from "react";
import { ApiError, request } from "../../shared/api/client";
import { sectionRows } from "../../shared/api/operations";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Panel from "../../shared/components/Panel";
import type { FeaturePageProps } from "../../shared/feature";
import { categories, countFields, countLabels, countValue, formatCount, rate, regions, sumCounts, type Category } from "./workResults";
import "./work_results.css";

type Fields = { total: string; completed: string; human_error_count: string; notes: string; human_error_notes: string };
type Draft = Record<string, Fields>;
const empty: Fields = { total: "", completed: "", human_error_count: "", notes: "", human_error_notes: "" };
const noteLabels = { notes: "비고", human_error_notes: "휴먼에러 비고" } as const;
const noteLineLength = 26;
const noteLimit = "PDF 기준 최대 2줄 · 한 줄 26자, 최대 52자";
const categoryTabs: Record<Category, string> = { ticket: "티켓", change: "변경요청", incident: "장애" };

function fitsReportNote(value: string) {
  return value.trim().split(/\r\n?|\n/).reduce((lines, line) =>
    lines + Math.max(1, Math.ceil([...line].length / noteLineLength)), 0) <= 2;
}

function ResultsForm({ snapshot, data, user, setDirty, setBusy, refresh }: FeaturePageProps) {
  const [mobileCategory, setMobileCategory] = useState<Category>("ticket");
  const original: Draft = {};
  for (const row of sectionRows(snapshot, "work_results")) {
    original[`${row.category}-${row.country_code}`] = {
      total: String(row.total), completed: String(row.completed), human_error_count: String(row.human_error_count ?? ""),
      notes: String(row.notes ?? ""), human_error_notes: String(row.human_error_notes ?? ""),
    };
  }
  const [activeCategory, setActiveCategory] = useState<Category | null>(null);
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
    setActiveCategory(null);
    setDraft({});
    setError("");
    setDirty(false);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!activeCategory || saving || invalidDraft) return;
    const changes = Object.entries(draft).map(([key, fields]) => {
      const [category, country_code] = key.split("-");
      if (!Object.values(fields).some(Boolean)) return { category, country_code, delete: true };
      return { category, country_code, total: Number(fields.total), completed: Number(fields.completed), notes: fields.notes,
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
      await request("PUT", "/api/db-admin/work_results/", { month: snapshot.month, revision: snapshot.revision, changes });
      saved = true;
      close();
      await refresh();
    } catch (err) {
      setError(saved ? "저장했습니다. 최신 데이터 불러오기를 눌러 화면을 갱신하세요." :
        err instanceof ApiError ? Object.values(err.fieldErrors).flat().join(" ") || err.message : "저장에 실패했습니다.");
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }
  return <form className="report-sections work-results" onSubmit={save}>
    <header className="section-head"><h1>수행내역현황</h1></header>
    <nav className="work-results-category-tabs" aria-label="수행내역 구분">
      {(Object.keys(categories) as Category[]).map(category => (
        <button type="button" key={category} aria-pressed={(activeCategory ?? mobileCategory) === category}
          disabled={Boolean(activeCategory && activeCategory !== category)}
          onClick={() => setMobileCategory(category)}>{categoryTabs[category]}</button>
      ))}
    </nav>
    {!activeCategory && <ErrorMessage message={error} />}
    {(Object.keys(categories) as Category[]).map(category => {
      const counts = countFields(category);
      const noteFields = category === "incident" ? ["notes", "human_error_notes"] as const : ["notes"] as const;
      const editing = activeCategory === category;
      const rows = regions.map(region => {
        const key = category + "-" + region;
        const fields = draft[key] ?? original[key] ?? empty;
        const total = countValue(fields.total);
        const completed = countValue(fields.completed);
        const progress = total !== null && completed !== null && completed <= total ? { total, completed } : null;
        return { region, key, fields, progress };
      });
      const progressTotal = sumCounts(rows.map(row => row.progress?.total ?? null));
      const progressCompleted = sumCounts(rows.map(row => row.progress?.completed ?? null));
      const actions = editable && (editing ? <div className="work-results-actions">
        <button type="button" className="btn btn-sm" disabled={saving} onClick={close}>취소</button>
        <button className="btn btn-sm btn-primary" type="submit" disabled={saving || invalidDraft || !Object.keys(draft).length}>{saving ? "저장 중…" : "저장"}</button>
      </div> : <button type="button" className="btn btn-sm" aria-label={categories[category] + " 편집"}
        disabled={Boolean(activeCategory) || saving}
        onClick={() => { setError(""); setMobileCategory(category); setActiveCategory(category); }}>편집</button>);
      return <div key={category} className="work-results-category" data-category={category} data-mobile-active={(activeCategory ?? mobileCategory) === category}>
      <Panel title={categories[category]} action={actions}>
      {editing && <ErrorMessage message={error} />}
      <div className="report-table-scroll" role="region" aria-label={categories[category]} tabIndex={0}>
      <table className={`report-table${editing ? " work-results-editing" : ""}`} aria-label={categories[category]}>
        <thead><tr><th scope="col">리전</th>{[...counts.map(field => countLabels[field]), "미완료 건수", "완료율"].map(title => <th scope="col" className="numeric" key={title}>{title}</th>)}</tr></thead>
        {rows.map(({ region, key, fields, progress }) => {
          const filled = Object.values(fields).some(Boolean);
          const title = categories[category] + " " + region;
          return <tbody key={region}>
            <tr><th scope="rowgroup" rowSpan={2}>{region}</th>
              {counts.map(field => <td className="numeric" data-label={countLabels[field]} key={field}>
                {editing ? <input type="number" inputMode="numeric" className="input" min="0" step="1"
                  max={field !== "total" && fields.total !== "" ? Number(fields.total) : 2147483647}
                  aria-label={title + " " + countLabels[field]}
                  value={fields[field]} required={filled && field !== "human_error_count"} disabled={saving}
                  onChange={e => change(key, { ...fields, [field]: e.target.value })} /> :
                  formatCount(countValue(fields[field]))}
              </td>)}
              <td className="numeric" data-label="미완료 건수">{formatCount(progress ? progress.total - progress.completed : null)}</td>
              <td className="numeric" data-label="완료율">{progress ? rate(progress.total, progress.completed) : "—"}</td>
            </tr>
            <tr><td colSpan={counts.length + 2} className="work-results-note">
              {noteFields.map(field => {
                const invalid = fields[field] !== original[key]?.[field] && !fitsReportNote(fields[field]);
                return (
                <div className="work-results-noteline" key={field}>
                  <label htmlFor={`${key}-${field}`}>{noteLabels[field]}</label>
                  {editing ? <div>
                    <textarea id={`${key}-${field}`} aria-label={`${title} ${noteLabels[field]}`} className="input" rows={2} disabled={saving}
                      aria-invalid={invalid} aria-describedby={`${key}-${field}-limit`}
                      value={fields[field]} onChange={e => change(key, { ...fields, [field]: e.target.value })} />
                    <small id={`${key}-${field}-limit`} className="work-results-note-limit" data-invalid={invalid}>
                      {invalid ? "비고가 PDF 2줄을 초과했습니다. " : ""}{noteLimit}
                    </small>
                  </div> :
                    <div className="work-results-notetext">{fields[field] || "—"}</div>}
                </div>
              ); })}
            </td></tr>
          </tbody>;
        })}
        <tfoot><tr>
          <th scope="row">합계</th>
          {counts.map(field => <td key={field} className="numeric" data-label={countLabels[field]}>{formatCount(sumCounts(rows.map(row => countValue(row.fields[field]))))}</td>)}
          <td className="numeric" data-label="미완료 건수">{formatCount(progressTotal !== null && progressCompleted !== null ? progressTotal - progressCompleted : null)}</td>
          <td className="numeric" data-label="완료율">{progressTotal !== null && progressCompleted !== null ? rate(progressTotal, progressCompleted) : "—"}</td>
        </tr></tfoot>
      </table></div>
    </Panel></div>;
    })}
  </form>;
}

export default function WorkResultsPage(props: FeaturePageProps) {
  return <ResultsForm key={props.snapshot.month + "-" + props.snapshot.revision} {...props} />;
}
