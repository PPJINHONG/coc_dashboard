import type { RegionalHandover } from "../regional_handovers/api";
import { regions } from "../work_results/workResults";

function IncidentEntries({ entries }: { entries: RegionalHandover[] }) {
  const split = 3;
  const twoColumns = entries.length > split;
  return (
    <div className={`new-report-incident-list${twoColumns ? " new-report-incident-list-split" : ""}`}>
      {entries.map(({ id, title, report_headline }, index) => (
        <article className="new-report-incident-entry" key={id} style={{
          gridColumn: index < split ? 1 : 2,
          gridRow: (index < split ? index : index - split) + 1,
        }}>
          <h4>{title}</h4>
          {report_headline.trim() && <p>{report_headline}</p>}
        </article>
      ))}
    </div>
  );
}

export default function RegionalIncidents({ rows, month, period }: { rows: RegionalHandover[]; month: string; period: string }) {
  const important = rows.filter(row => row.priority === "high");

  return (
    <section className="new-report-incidents" aria-labelledby="new-report-incidents-title">
      <header className="new-report-operations-header">
        <h2 id="new-report-incidents-title">권역별 주요 장애 발생 요약</h2>
        <time dateTime={month}>{period}</time>
      </header>
      {regions.map(region => {
        const entries = important.filter(row => row.region === region);
        return (
          <section className="new-report-incident-region" aria-labelledby={`new-report-incident-${region}`} key={region}>
            <h3 id={`new-report-incident-${region}`}>{region}</h3>
            {entries.length === 0 ? <p className="new-report-incident-empty">해당사항 없음</p> :
              <IncidentEntries entries={entries} />}
          </section>
        );
      })}
    </section>
  );
}
