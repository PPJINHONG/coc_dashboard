import Panel from "../../shared/components/Panel";
import { type StaffRegion, type TrendMonth } from "./api";
import { REGIONS } from "./fields";

const regions = Object.keys(REGIONS) as StaffRegion[];

export default function StaffYearChart({ year, months, filter }: {
  year: number; months: TrendMonth[]; filter: StaffRegion | "";
}) {
  const shown = regions.filter((region) => !filter || region === filter);
  const step = Math.max(1, Math.ceil(Math.max(0, ...(months.flatMap((month) =>
    shown.map((region) => month.regions[region].headcount ?? 0)))) / 4));
  const max = step * 4;

  return <Panel title="리전별 인력 그래프" subtitle={`${year}년 1월 – 12월 · 단위 명`}
>
    <div className="staff-year-content">
      <div className="staff-year-legend">{shown.map((region) =>
        <span key={region} className={`staff-country-${region.toLowerCase()}`}><i />{region} · {REGIONS[region]}</span>)}</div>
      <div className="staff-year-scroll" tabIndex={0} role="region" aria-label={`${year}년 리전별 월간 운영 인원`}>
        <div className="staff-year-plot">
          <div className="staff-year-scale" aria-hidden="true">{[4, 3, 2, 1, 0].map((tick) =>
            <span key={tick}>{tick * step}</span>)}</div>
          <div className="staff-year-months">
            {months.map((month) => <div className="staff-year-month" key={month.month}>
              <div className="staff-year-bars">
                {shown.map((region) => {
                  const count = month.regions[region].headcount;
                  return <div key={region} className={`staff-year-bar staff-country-${region.toLowerCase()}`}
                    style={{ height: `${(count ?? 0) / max * 100}%` }}
                    title={`${Number(month.month.slice(5))}월 · ${region} · ${count === null ? "미집계" : count + "명"}`}
                    aria-label={`${region} ${count === null ? "미집계" : count + "명"}`}>
                    <span>{count === null ? "—" : count}</span>
                  </div>;
                })}
              </div>
              <strong>{Number(month.month.slice(5))}월</strong>
            </div>)}
          </div>
        </div>
      </div>
    </div>
  </Panel>;
}
