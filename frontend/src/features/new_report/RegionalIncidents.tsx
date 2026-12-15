import { Fragment } from "react";
import type { RegionalHandover } from "../regional_handovers/api";
import { regions } from "../work_results/workResults";

function IncidentEntries({ entries, compact, showRegion = false }: {
  entries: RegionalHandover[];
  compact: boolean;
  showRegion?: boolean;
}) {
  const split = 3;
  const twoColumns = !compact && entries.length > split;
  return (
    <div className={`new-report-incident-list${twoColumns ? " new-report-incident-list-split" : ""}`}>
      {entries.map(({ id, region, title, report_headline }, index) => (
        <article className="new-report-incident-entry" key={id} style={twoColumns ? {
          gridColumn: index < split ? 1 : 2,
          gridRow: (index < split ? index : index - split) + 1,
        } : undefined}>
          <h4>{showRegion && <><span className="new-report-incident-entry-region">[{region}]</span>{" "}</>}{title}</h4>
          {report_headline.trim() && <p>{report_headline}</p>}
        </article>
      ))}
    </div>
  );
}

export default function RegionalIncidents({ rows, month, period, compact = false }: {
  rows: RegionalHandover[];
  month: string;
  period: string;
  compact?: boolean;
}) {
  const important = rows.filter(row => row.priority === "high");
  const byRegion = regions.map(region => ({ region, entries: important.filter(row => row.region === region) }));
  const withIncidents = byRegion.filter(({ entries }) => entries.length > 0);

  const id = compact ? "new-report-incidents-compact" : "new-report-incidents";

  return (
    <section className={compact ? "new-report-incidents-compact" : "new-report-sheet new-report-incidents"} aria-labelledby={id}>
      <header className="new-report-operations-header">
        <h2 id={id}>주요 장애 발생 현황</h2>
        {!compact && <time dateTime={month}>{period}</time>}
      </header>
      {withIncidents.length <= 1 ? (
        <section className="new-report-incident-single" aria-labelledby={`${id}-counts`}>
          <h3 id={`${id}-counts`} className="new-report-incident-counts">
            {withIncidents.length === 0 ? `${regions.join(" · ")} 0건` :
              byRegion.map(({ region, entries }, index) => (
                <Fragment key={region}>
                  {index > 0 && <span className="new-report-incident-count-divider"> · </span>}
                  <span className="new-report-incident-count">{region} {entries.length}건</span>
                </Fragment>
              ))}
          </h3>
          {withIncidents[0] ? <IncidentEntries entries={withIncidents[0].entries} compact={compact} showRegion /> :
            <p className="new-report-incident-empty">해당 권역 주요 장애 발생 없음</p>}
        </section>
      ) : (
        <div className="new-report-incident-regions">
          {byRegion.map(({ region, entries }) => (
            <section className="new-report-incident-region" aria-labelledby={`${id}-${region}`} key={region}>
              <h3 id={`${id}-${region}`}>{region}</h3>
              {entries.length ? <IncidentEntries entries={entries} compact={compact} /> :
                <p className="new-report-incident-empty">해당 권역 장애 발생 없음</p>}
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
