import { useState } from "react";
import useMediaQuery from "../../shared/useMediaQuery";
import type { FeaturePageProps } from "../../shared/feature";
import Icon, { type IconName } from "../../shared/components/Icon";
import ResourceDelta from "./ResourceDelta";
import ResourceTrendCharts from "./ResourceTrendCharts";
import { amountText, areaOrder, locations, measure, trendMetrics, difference, signed, type Quantity } from "./resourceMetrics";
import { monthAt } from "../../shared/month";
import { useResourceHistory } from "./useResourceHistory";

const icons: Record<Quantity, IconName> = {
  host_count: "server", vm_count: "cloud", compute_rack_count: "grid", storage_count: "database", rack: "layers",
};

export default function ResourceComparison({ data, snapshot }: FeaturePageProps) {
  const summary = useMediaQuery("screen and (width > 800px)");
  const [length, setLength] = useState(3);
  const [metric, setMetric] = useState<Quantity>("host_count");
  const offset = length === 2 ? 1 : length;
  const earlierMonth = length === 3 ? undefined : monthAt(snapshot.month, -offset);
  const intervalLabel = earlierMonth ? (offset === 12 ? "1년 전" : `${offset}개월 전`) : undefined;
  const current = useResourceHistory(snapshot.month, length, snapshot.revision);
  const earlier = useResourceHistory(earlierMonth, length, snapshot.revision);
  const buildPeriods = (end: string, history: typeof current.months) => Array.from({ length }, (_, i) => {
    const month = monthAt(end, i - length + 1);
    const rows = history?.[month] ?? [];
    return { month, rows, sites: locations(rows, data) };
  });
  const periods = buildPeriods(snapshot.month, current.months);
  const first = periods[0], last = periods[length - 1];
  const baselines = earlierMonth ? buildPeriods(earlierMonth, earlier.months) : periods.map((_, i) => i > 0 ? first : null);
  const baseline = baselines[length - 1]!;
  const areas = areaOrder(periods.flatMap(({ sites }) => sites.map((site) => site.area)));
  const error = current.error || earlier.error;
  const selected = trendMetrics.find((item) => item.key === metric)!;
  const unit = selected.unit;
  return <div className="infrastructure-page resource-trends">
    <header className="page-heading"><div><span className="eyebrow">INFRASTRUCTURE</span><h1>인프라 자원 증감 추이</h1>
      <p>권역별 월간 수량과 순증감 순위를 확인합니다.</p></div>
    </header>
    <div className="resource-period-bar"><div className="resource-range"><Icon name="clock" size={19} /><div><small>조회 기간</small><strong>{first.month} — {last.month}</strong></div></div>
      <div role="group" aria-label="조회 기간">{[2, 3, 6, 12].map((n) =>
        <button key={n} className="resource-period-choice" data-period={n} aria-pressed={length === n} onClick={() => setLength(n)}>
          {n === 2 ? "전월 비교" : n === 12 ? "1년" : `${n}개월`}</button>)}</div></div>
    {error ? <p role="alert" className="resource-comparison-message">{error} <button className="btn btn-sm" onClick={() => { if (current.error) current.retry(); if (earlier.error) earlier.retry(); }}>다시 시도</button></p>
      : !current.months || (earlierMonth && !earlier.months) ? <p role="status" className="resource-comparison-message">자원 추이를 불러오는 중입니다.</p>
      : <>
        <label className="resource-mobile-metric">비교 지표
          <select value={metric} onChange={event => setMetric(event.target.value as Quantity)}>
            {trendMetrics.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
        </label>
        <div className="resource-compare-metrics" role="group" aria-label="비교 지표">{trendMetrics.map(({key, label, unit}) => {
          const current = measure(last.rows, key);
          const previous = measure(baseline.rows, key);
          const change = difference(current, previous);
          const delta = change === null ? "비교 자료 부족" : signed(change) + unit;
          return <button key={key} aria-pressed={key === metric} onClick={() => setMetric(key)}>
            <span>{summary && <Icon name={icons[key]} size={15} />}{label}</span>
            {summary && <span className="resource-baseline">{baseline.month} 기준 {amountText(previous, unit)}</span>}
            <strong>{amountText(current)} {current.value !== null && !current.incomplete && <small>{unit}</small>}</strong>
            {summary ? (
              <span className="resource-delta">
                <ResourceDelta change={change} unit={unit} />
                {change !== null && `${baseline.month} 대비`}
              </span>
            ) : <b data-sign={Math.sign(change ?? 0)}>{baseline.month} 대비 {delta}</b>}
          </button>;
        })}</div>
        <div className="resource-trend-layout">
          <ResourceTrendCharts summary={summary} periods={periods} baselines={baselines} intervalLabel={intervalLabel} metric={metric} areas={areas} label={selected.label} unit={unit} />
        </div>
      </>}
  </div>;
}
