import ResourceDelta from "./ResourceDelta";
import { useLayoutEffect, useRef, useState } from "react";
import type { DataRow } from "../../shared/api/operations";
import { amountText, difference, formatCount, mainAreas, measure, signed, type Amount, type Quantity, type locations } from "./resourceMetrics";

type Period = { month: string; rows: DataRow[]; sites: ReturnType<typeof locations> };
const colors = ["#636ba6", "#327dac", "#2a856f", "#92673b", "#596e84"];

function AreaRanking({ summary, rows, before, after, label, unit }: {
  summary: boolean;
  rows: { area: string; baseline: Amount; current: Amount }[];
  before?: string; after: string; label: string; unit: string;
}) {
  const ranked = rows.map((row) => ({ ...row, change: difference(row.current, row.baseline) }))
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  return <section className="resource-visual-panel resource-rank">
    <header className="resource-visual-header"><h2>권역별 순증감 순위</h2><span>{label} · {unit}</span></header>
    <ol>{ranked.map(({ area, baseline, current, change }, i) => {
      let result = before ? "비교 자료 부족" : "비교 기준 월 없음";
      if (change !== null) result = change === 0 ? "변동 없음" : `${formatCount(Math.abs(change))}${unit} ${change > 0 ? "증가" : "감소"}`;
      return <li key={area} data-region={area}>
        <div className="resource-rank-row">
          <strong>{change !== null && <span className="resource-rank-number">{i + 1}</span>}{area}</strong>
          {summary
            ? <ResourceDelta change={change} unit={unit} fallback={result} />
            : <b className="resource-rank-change" data-direction={Math.sign(change ?? 0)}>{result}</b>}
        </div>
        <div className="resource-rank-months">
          <div>{before && <time dateTime={before}>{before}</time>}<b>{before ? amountText(baseline, unit) : "—"}</b></div>
          <span aria-hidden="true">→</span>
          <div><time dateTime={after}>{after}</time><b>{amountText(current, unit)}</b></div>
        </div>
      </li>;
    })}</ol>
  </section>;
}

export default function ResourceTrendCharts({ summary, periods, baselines, intervalLabel, metric, areas, label, unit }: {
  summary: boolean; periods: Period[]; baselines: (Period | null)[]; intervalLabel?: string; metric: Quantity; areas: string[]; label: string; unit: string;
}) {
  const [month, setMonth] = useState("");
  const found = periods.findIndex((period) => period.month === month);
  const index = found === -1 ? periods.length - 1 : found;
  const selectedMonth = periods[index].month;
  const baselinePeriod = baselines[index];
  const monthTitle = (value: string) => `${value.slice(0, 4)}년 ${Number(value.slice(5))}월`;
  const baselineTitle = baselinePeriod ? monthTitle(baselinePeriod.month) : "";
  const comparison = `${intervalLabel ?? baselineTitle} 대비`;
  const areaTotal = (period: Period, area: string) =>
    measure(period.sites.filter((site) => site.area === area).flatMap((site) => site.rows), metric);
  const series = areas.map((area, i) => ({
    area, color: `var(--resource-series-${["KR", "NA", "EU"].includes(area) ? area : "other"}, ${colors[i % colors.length]})`,
    values: periods.map((period) => areaTotal(period, area)),
    baseline: baselinePeriod ? areaTotal(baselinePeriod, area) : { value: null, incomplete: false },
  }));
  const maximum = Math.max(1, ...series.flatMap(({ values }) =>
    values.map(({ value, incomplete }) => incomplete ? 0 : value ?? 0)));
  const scroller = useRef<HTMLDivElement>(null);
  const activeGroup = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const container = scroller.current;
    const group = activeGroup.current;
    if (!container || !group) return;
    const viewport = container.getBoundingClientRect();
    const barGroup = group.getBoundingClientRect();
    if (barGroup.right > viewport.right) container.scrollLeft += barGroup.right - viewport.right;
    else if (barGroup.left < viewport.left) container.scrollLeft -= viewport.left - barGroup.left;
  }, [selectedMonth, periods.length, metric]);
  return <>
    <section className="resource-visual-panel resource-trend-chart">
      <header className="resource-visual-header"><h2>권역별 월간 추이</h2><span>{label} · {unit}</span></header>
      <div className="resource-bars-scroll" ref={scroller} role="group" aria-label="권역별 월 선택">
        <div className="resource-month-groups">
          {periods.map(({ month }, i) => <button type="button" className="resource-month-group" key={month}
            aria-pressed={i === index} ref={i === index ? activeGroup : undefined} onClick={() => setMonth(month)}>
            <span className="resource-group-bars">{series.map(({ area, color, values }) => {
              const amount = values[i];
              const value = amount.incomplete ? null : amount.value;
              return <span className="resource-area-bar" key={area} title={`${month} · ${area} · ${amountText(amount)}${value === null ? "" : unit}`}>
                <span className="resource-bar-column">
                  <span className="resource-trend-bar-value">{value === null ? (amount.incomplete ? "미입력" : "미등록") : formatCount(value)}</span>
                  {value !== null && <i style={{height: value / maximum * 136, color, backgroundColor: color}} />}
                </span>
                <span className="resource-bar-name">{area}</span>
              </span>;
            })}</span>
            <span className="resource-group-month">{month}</span>
          </button>)}
        </div>
      </div>
      <div className="resource-area-summary" aria-live="polite">
        <h3>{monthTitle(selectedMonth)} <small>{baselinePeriod ? `비교 기준 ${baselineTitle}` : "비교 기준 월 없음"}</small></h3>
        <dl>{series.map(({ area, color, values, baseline }) => {
          const current = values[index];
          const delta = difference(current, baseline);
          return <div key={area}>
            <dt><i aria-hidden="true" style={{background: color}} />{area}</dt>
            <dd>{current.value === null ? amountText(current) : <>{formatCount(current.value)}<small>{unit}</small>{current.incomplete && <small> + 미입력</small>}</>}</dd>
            <dd className="resource-area-change">{baselinePeriod ? `${comparison} ${delta === null ? "자료 부족" : signed(delta) + unit}` : "—"}</dd>
          </div>;
        })}</dl>
      </div>
    </section>
    <AreaRanking summary={summary} before={baselinePeriod?.month} after={selectedMonth} label={label} unit={unit}
      rows={series.filter(({ area }) => mainAreas.includes(area)).map(({ area, baseline, values }) =>
        ({ area, baseline, current: values[index] }))} />
  </>;
}
