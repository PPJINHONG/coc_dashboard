import { sectionRows, type DataRow, type Snapshot } from "../../shared/api/operations";
import { countValue, formatCount, regions, type Category } from "../work_results/workResults";
import { staffMetrics } from "./staffMetrics";
import "./regionalTrends.css";

const chartTitles = { ticket: "티켓 처리", change: "변경요청 처리", incident: "장애 발생" };
const monthTones = ["light", "mid", "dark"];
const regionTones = { KR: "dark", NA: "mid", EU: "light" } as const;

type ReportMonth = { month: string; work: DataRow[] };

function monthLabel(month: string) {
  return `${Number(month.slice(5))}월`;
}

function chartTicks(max: number) {
  const rawStep = Math.max(1, max / 4);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = ([1, 2, 5, 10].find(value => value * magnitude >= rawStep) ?? 10) * magnitude;
  return [0, step, 2 * step, 3 * step, 4 * step];
}

function LegendItem({ tone, children }: { tone: string; children: string }) {
  return <span className="new-report-trends-legend-item"><i className={`new-report-trends-swatch new-report-trends-${tone}`} aria-hidden="true" />{children}</span>;
}

function WorkChart({ category, months }: { category: Category; months: ReportMonth[] }) {
  const groups = regions.map(region => ({
    region,
    points: months.map(({ month, work }, index) => {
      const row = work.find(item => item.category === category && item.country_code === region);
      return { month, tone: monthTones[index], total: countValue(String(row?.total ?? "")) };
    }),
  }));
  const ticks = chartTicks(Math.max(0, ...groups.flatMap(({ points }) => points.map(({ total }) => total ?? 0))));
  const scale = ticks[ticks.length - 1];
  return (
    <figure className="new-report-trends-work-chart">
      <figcaption>{chartTitles[category]}</figcaption>
      <div className="new-report-trends-plot">
        <div className="new-report-trends-work-grid" aria-hidden="true">
          {ticks.map(tick => <div key={tick} style={{ bottom: `${100 * tick / scale}%` }}><span>{formatCount(tick)}</span></div>)}
        </div>
        {groups.map(({ region, points }) => (
          <div className="new-report-trends-bars" key={region} aria-label={region}>
            {points.map(({ month, total, tone }) => (
              <div className="new-report-trends-bar-slot" key={month}
                aria-label={total !== null ? `${monthLabel(month)} 전체 ${total}건` : `${monthLabel(month)} 미등록`}>
                <div className={`new-report-trends-bar new-report-trends-${tone}`} style={{ height: `${100 * (total ?? 0) / scale}%` }}>
                  <span aria-hidden="true">{formatCount(total)}</span>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="new-report-trends-region-labels">
        {regions.map(region => <strong key={region}>{region}</strong>)}
      </div>
    </figure>
  );
}

function StaffGauges({ months, people }: { months: ReportMonth[]; people: DataRow[] }) {
  const now = new Date();
  const gauges = months.map(({ month }) => {
    const { metrics, hasStarted } = staffMetrics(people, month, now);
    return {
      month, metrics, hasStarted,
      total: metrics.reduce((sum, item) => sum + item.periodHeadcount, 0),
      entries: metrics.reduce((sum, item) => sum + item.entries, 0),
      departures: metrics.reduce((sum, item) => sum + item.departures, 0),
    };
  });
  const current = gauges[gauges.length - 1];
  return (
    <figure className="new-report-trends-staff">
      <figcaption className="new-report-trends-section-head">
        <h3>운영 인력</h3>
      </figcaption>
      <div className="new-report-trends-gauges">
        {gauges.map(({ month, metrics, hasStarted, total, entries, departures }) => {
          // Keep growth gradual and within the left column, even for large headcounts.
          const width = total > 0 ? (5 + 2 * total / (total + 50)) / 7 * 100 : 0;
          const segments = metrics.filter(({ periodHeadcount }) => periodHeadcount > 0).map(({ region, periodHeadcount }) => ({
            region, periodHeadcount, label: `${region} ${formatCount(periodHeadcount)}명`,
          }));
          return (
            <div className="new-report-trends-gauge-row" key={month}>
              <time dateTime={month}>{monthLabel(month)}</time>
              <div className="new-report-trends-gauge" style={{ width: `${width}%` }}>
                {hasStarted && segments.map(({ region, periodHeadcount, label }) => (
                  <div className={`new-report-trends-gauge-segment new-report-trends-${regionTones[region]}`} key={region}
                    style={{ flexGrow: periodHeadcount }} title={label}>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              {hasStarted && segments.length > 0 && (
                <div className="new-report-trends-gauge-labels">
                  {segments.map(({ region, label }) => <LegendItem key={region} tone={regionTones[region]}>{label}</LegendItem>)}
                </div>
              )}
              <div className="new-report-trends-gauge-total">
                <span>{month === current.month ? "당월 총원" : "전월 총원"}</span>
                <b>{hasStarted ? `${formatCount(total)}명` : "—"}</b>
                {hasStarted && (
                  <span className="new-report-trends-gauge-change">
                    증감: <strong>+ {formatCount(entries)} / - {formatCount(departures)}</strong>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="new-report-trends-note">전월 말과 당월 집계일의 운영인원 비교 (KST)</p>
    </figure>
  );
}

export default function RegionalTrends({ snapshots }: { snapshots: Snapshot[] }) {
  const current = snapshots[snapshots.length - 1];
  const months = snapshots.map(snapshot => ({ month: snapshot.month, work: sectionRows(snapshot, "work_results") }));
  return (
    <section className="new-report-sheet new-report-trends" aria-labelledby="new-report-trends-title">
      <header className="new-report-operations-header">
        <h2 id="new-report-trends-title">권역별 운영 추이</h2>
        <span>{months[0].month.replace("-", ".")}–{current.month.replace("-", ".")}</span>
      </header>
      <section className="new-report-trends-work" aria-labelledby="new-report-work-trends-title">
        <div className="new-report-trends-section-head new-report-trends-work-head">
          <h3 id="new-report-work-trends-title">수행내역</h3>
          <div className="new-report-trends-legend">
            {months.map(({ month }, index) => <LegendItem key={month} tone={monthTones[index]}>{monthLabel(month)}</LegendItem>)}
            <span>전체 건수</span>
          </div>
        </div>
        <div className="new-report-trends-work-panels">
          {(Object.keys(chartTitles) as Category[]).map(category => <WorkChart key={category} category={category} months={months} />)}
        </div>
      </section>
      <StaffGauges months={months.slice(-2)} people={sectionRows(current, "staff")} />
    </section>
  );
}
