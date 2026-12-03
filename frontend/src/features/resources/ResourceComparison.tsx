import { useState } from "react";
import type { FeaturePageProps } from "../../shared/feature";
import Icon from "../../shared/components/Icon";
import ResourceTrendCharts from "./ResourceTrendCharts";
import { amountText, areaOrder, locations, measure, trendMetrics, difference, signed, type Quantity } from "./resourceMetrics";
import { monthAt } from "../../shared/month";
import { useResourceHistory } from "./useResourceHistory";

export default function ResourceComparison({ data, snapshot }: FeaturePageProps) {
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
          const change = difference(current, measure(baseline.rows, key));
          return <button key={key} aria-pressed={key === metric} onClick={() => setMetric(key)}>
            <span>{label}</span><strong>{amountText(current)} {current.value !== null && !current.incomplete && <small>{unit}</small>}</strong>
            <b>{baseline.month} 대비 {change === null ? "비교 자료 부족" : signed(change) + unit}</b>
          </button>;
        })}</div>
        <div className="resource-trend-layout">
          <ResourceTrendCharts periods={periods} baselines={baselines} intervalLabel={intervalLabel} metric={metric} areas={areas} label={selected.label} unit={unit} />
        </div>
      </>}
  </div>;
}
