import { sectionRows, type Snapshot } from "../../shared/api/operations";
import { formatCount, rate, regions } from "../work_results/workResults";
import WorkResultsTable, { NotesCell } from "../work_results/WorkResultsTable";
import { staffMetrics } from "./staffMetrics";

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
    <section className="new-report-sheet new-report-operations" aria-labelledby="new-report-operations-title">
      <header className="new-report-operations-header">
        <h2 id="new-report-operations-title">권역별 운영현황</h2>
        <time dateTime={snapshot.month}>{period}</time>
      </header>
      <WorkResultsTable rows={rows} label="권역별 운영현황">
        <tbody>
          <tr className="new-report-operations-group">
            <th scope="rowgroup" colSpan={regions.length + 3}><strong className="new-report-operations-label">운영 인력</strong></th>
          </tr>
          <StaffRows snapshot={snapshot} />
        </tbody>
      </WorkResultsTable>
    </section>
  );
}
