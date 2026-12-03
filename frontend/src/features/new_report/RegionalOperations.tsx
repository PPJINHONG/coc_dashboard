import { sectionRows, type DataRow, type Snapshot } from "../../shared/api/operations";
import { categories, countLabels, countValue, formatCount, rate, regions, sumCounts, workResultCounts, type Category } from "../work_results/workResults";

import { staffMetrics } from "./staffMetrics";

type RegionalNote = { region: string; note: string };

function NotesCell({ notes }: { notes: RegionalNote[] }) {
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

function StaffRows({ snapshot }: { snapshot: Snapshot }) {
  const people = sectionRows(snapshot, "staff");
  const { metrics, changes, hasStarted } = staffMetrics(people, snapshot.month);

  const total = metrics.reduce((sum, item) => ({
    headcount: sum.headcount + item.headcount,
    opening: sum.opening + item.opening,
    changed: sum.changed + item.changed,
    exits: sum.exits + item.exits,
  }), { headcount: 0, opening: 0, changed: 0, exits: 0 });
  const cells = [...metrics, total];

  return <>
    <tr>
      <th scope="row">총 운영인력 / 당월 변경인력</th>
      {cells.map((item, index) => (
        <td key={index}>{formatCount(item.headcount)} / {hasStarted ? `${formatCount(item.changed)}명` : "—"}</td>
      ))}
      <NotesCell notes={changes} />
    </tr>
    <tr>
      <th scope="row">이직 인원 / 이직률</th>
      {cells.map((item, index) => (
        <td key={index}>{hasStarted ? <>
          {formatCount(item.exits)}명
          <span className="new-report-operations-rate">{item.opening ? `(${rate(item.opening, item.exits)})` : "—"}</span>
        </> : "—"}</td>
      ))}
      <td className="new-report-operations-notes">이직률 기준: 전월 말 운영인력 대비 당월 업무 종료 인원</td>
    </tr>
  </>;
}

export default function RegionalOperations({ snapshot, period }: { snapshot: Snapshot; period: string }) {
  const rows = sectionRows(snapshot, "work_results");
  return (
    <section className="new-report-operations" aria-labelledby="new-report-operations-title">
      <header className="new-report-operations-header">
        <h2 id="new-report-operations-title">권역별 운영현황</h2>
        <time dateTime={snapshot.month}>{period}</time>
      </header>
      <div className="report-table-scroll" role="region" aria-label="권역별 운영현황 표" tabIndex={0}>
        <table className="new-report-operations-table" aria-labelledby="new-report-operations-title">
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
          <tbody>
            <tr className="new-report-operations-group">
              <th scope="rowgroup" colSpan={regions.length + 3}><strong className="new-report-operations-label">운영 인력</strong></th>
            </tr>
            <StaffRows snapshot={snapshot} />
          </tbody>
        </table>
      </div>
    </section>
  );
}
