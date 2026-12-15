import { sectionRows, type Bootstrap, type Snapshot } from "../../shared/api/operations";
import {
  amountText, difference, formatCount, locations, measure, signed, type Amount, type Quantity,
} from "../resources/resourceMetrics";
import "./resourceTrends.css";

const areas = ["KR", "NA", "EU"] as const;
const reportMetrics = [
  { key: "host_count", label: "Host" },
  { key: "vm_count", label: "VM" },
  { key: "rack", label: "Rack" },
] satisfies { key: Quantity; label: string }[];
const percent = new Intl.NumberFormat("ko-KR", {
  style: "percent", signDisplay: "exceptZero", minimumFractionDigits: 1, maximumFractionDigits: 1,
});

function monthNumber(month: string) {
  return `${Number(month.slice(5))}월`;
}

function monthLabel(month: string) {
  return `${month.slice(0, 4)}년 ${monthNumber(month)}`;
}

function resourceAmounts(data: Bootstrap, snapshot: Snapshot) {
  const sites = locations(sectionRows(snapshot, "resources"), data);
  return areas.map(area => {
    const rows = sites.filter(site => site.area === area).flatMap(site => site.rows);
    return reportMetrics.map(({ key }) => measure(rows, key));
  });
}

function ShareBar({ label, amounts }: { label: string; amounts: Amount[] }) {
  const complete = amounts.every(amount => amount.value !== null && !amount.incomplete);
  const segments = amounts.map((amount, index) => {
    const quantity = amount.value ?? 0;
    return { area: areas[index], quantity, label: `${areas[index]} ${formatCount(quantity)}EA` };
  });
  const visibleSegments = segments.filter(segment => segment.quantity > 0);

  if (!complete || !visibleSegments.length) {
    return <div className="new-report-resource-share-empty">{complete ? "등록 수량 0EA" : "구성 자료 부족"}</div>;
  }

  return (
    <div className="new-report-resource-share" role="img"
      aria-label={`${label} 권역별 수량 · ${segments.map(segment => segment.label).join(", ")}`}>
      {visibleSegments.map(({ area, quantity, label }) => (
        <span key={area} data-area={area} style={{ flexGrow: quantity }} aria-hidden="true">{label}</span>
      ))}
    </div>
  );
}

function ShareMonth({ month, label, amounts }: { month: string; label: string; amounts: Amount[][] }) {
  return (
    <section className="new-report-resource-month">
      <h4><span>{label}</span><time dateTime={month}>{monthNumber(month)}</time></h4>
      <div className="new-report-resource-plot">
        {reportMetrics.map(({ key, label }, index) => (
          <div className="new-report-resource-metric" key={key}>
            <strong>{label}</strong>
            <ShareBar label={label} amounts={amounts.map(metrics => metrics[index])} />
          </div>
        ))}
      </div>
    </section>
  );
}

function ComparisonValues({ earlier, later }: { earlier: Amount; later: Amount }) {
  const change = difference(later, earlier);

  return (
    <>
      <td data-current>{amountText(later)}</td>
      <td>{amountText(earlier)}</td>
      <td><strong>{change === null ? "—" : signed(change)}</strong></td>
      <td>{change !== null && earlier.value ? percent.format(change / earlier.value) : "—"}</td>
    </>
  );
}

export default function ResourceTrends({ data, current, previous }: { data: Bootstrap; current: Snapshot; previous: Snapshot }) {
  const earlier = resourceAmounts(data, previous);
  const later = resourceAmounts(data, current);

  return (
    <section className="new-report-sheet new-report-resource" aria-labelledby="new-report-resource-title">
      <header className="new-report-resource-header">
        <h2 id="new-report-resource-title">인프라 자원 증감 추이</h2>
        <p><time dateTime={previous.month}>{monthLabel(previous.month)}</time><span aria-hidden="true"> → </span><time dateTime={current.month}>{monthLabel(current.month)}</time></p>
      </header>
      <div className="new-report-resource-layout">
        <figure className="new-report-resource-figure">
          <figcaption className="new-report-resource-section-head"><h3>권역별 자원 구성</h3></figcaption>
          <ShareMonth month={current.month} label="당월" amounts={later} />
          <ShareMonth month={previous.month} label="전월" amounts={earlier} />
        </figure>
        <div className="new-report-resource-comparison">
          <div className="new-report-resource-section-head">
            <h3 id="new-report-resource-comparison-title">권역별 전월 대비 증감</h3>
            <span>단위 EA</span>
          </div>
          <div className="report-table-scroll" role="region" aria-label="권역별 전월 대비 증감 표" tabIndex={0}>
            <table className="new-report-resource-table" aria-labelledby="new-report-resource-comparison-title">
              <colgroup><col className="new-report-resource-area-col" /></colgroup>
              <colgroup span={2} />
              <colgroup span={2} />
              <thead>
                <tr>
                  <th scope="col" rowSpan={2}>자원 / 권역</th>
                  <th scope="colgroup" colSpan={2}>비교 월</th>
                  <th scope="col" rowSpan={2}>증감량</th>
                  <th scope="col" rowSpan={2}>증감률</th>
                </tr>
                <tr>
                  <th scope="col">당월 {monthNumber(current.month)}</th>
                  <th scope="col">전월 {monthNumber(previous.month)}</th>
                </tr>
              </thead>
              {reportMetrics.map(({ key, label }, metricIndex) => (
                <tbody key={key}>
                  <tr><th scope="rowgroup" colSpan={5}>{label}</th></tr>
                  {areas.map((area, areaIndex) => (
                    <tr key={area}>
                      <th scope="row">{area}</th>
                      <ComparisonValues earlier={earlier[areaIndex][metricIndex]} later={later[areaIndex][metricIndex]} />
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </div>
      </div>
      <footer className="new-report-resource-note">집계 기준 · KR에 CN 포함 / 전체 Rack = Compute Rack + Storage Rack</footer>
    </section>
  );
}
