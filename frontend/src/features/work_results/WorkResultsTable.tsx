import type { ReactNode } from "react";
import type { DataRow } from "../../shared/api/operations";
import { categories, countLabels, countValue, formatCount, rate, regions, sumCounts, workResultCounts, type Category } from "./workResults";
import "./workResultsTable.css";

type RegionalNote = { region: string; note: string };

export function NotesCell({ notes }: { notes: RegionalNote[] }) {
  return <td className="new-report-operations-notes">
    {notes.length ? <ul>{notes.map(({ region, note }) => (
      <li key={region}><strong>{region}</strong>{" "}<span>{note}</span></li>
    ))}</ul> : "—"}
  </td>;
}

function regionalNotes(rows: (DataRow | undefined)[], field: "notes" | "human_error_notes") {
  return regions.flatMap((region, index) => {
    const note = rows[index]?.[field];
    return typeof note === "string" && note.trim() ? [{ region, note }] : [];
  });
}

function WorkResultRows({ category, rows }: { category: Category; rows: DataRow[] }) {
  const regionRows = regions.map(region => rows.find(row => row.category === category && row.country_code === region));
  const progress = regionRows.map(workResultCounts);
  const total = sumCounts(progress.map(item => item?.total ?? null));
  const completed = sumCounts(progress.map(item => item?.completed ?? null));
  const progressCells = [...progress, total !== null && completed !== null ? { total, completed } : null];
  const humanErrors = category === "incident"
    ? regionRows.map(row => countValue(String(row?.human_error_count ?? "")))
    : null;

  return (
    <>
      <tr>
        <th scope="row">{categories[category]}</th>
        {progressCells.map((item, index) => (
          <td key={index}>
            {item ? <>
              <span>{formatCount(item.total)} / {formatCount(item.completed)}건</span>
              <span className="new-report-operations-rate">{item.total > 0 ? `(${rate(item.total, item.completed)})` : "—"}</span>
            </> : "—"}
          </td>
        ))}
        <NotesCell notes={regionalNotes(regionRows, "notes")} />
      </tr>
      {humanErrors && (
        <tr>
          <th scope="row">{countLabels.human_error_count}</th>
          {[...humanErrors, sumCounts(humanErrors)].map((count, index) => (
            <td key={index}>{count === null ? "—" : formatCount(count) + "건"}</td>
          ))}
          <NotesCell notes={regionalNotes(regionRows, "human_error_notes")} />
        </tr>
      )}
    </>
  );
}

export default function WorkResultsTable({ rows, label, children }: {
  rows: DataRow[];
  label: string;
  children?: ReactNode;
}) {
  return (
    <div className="report-table-scroll" role="region" aria-label={label + " 표"} tabIndex={0}>
      <table className="new-report-operations-table" aria-label={label}>
        <caption><strong className="new-report-operations-label">수행내역</strong><span>전체 건수 / 완료 건수 (완료율)</span></caption>
        <colgroup>
          <col className="new-report-operations-item-column" />
          <col span={regions.length + 1} />
          <col className="new-report-operations-notes-column" />
        </colgroup>
        <thead><tr>
          <th scope="col">주요 항목</th>
          {regions.map(region => <th scope="col" key={region}>{region}</th>)}
          <th scope="col">합계</th>
          <th scope="col" className="new-report-operations-notes">비고</th>
        </tr></thead>
        <tbody>
          {(Object.keys(categories) as Category[]).map(category => (
            <WorkResultRows key={category} category={category} rows={rows} />
          ))}
        </tbody>
        {children}
      </table>
    </div>
  );
}
