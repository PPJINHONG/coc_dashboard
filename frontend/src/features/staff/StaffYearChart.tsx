import { useState } from "react";
import useMediaQuery from "../../shared/useMediaQuery";
import Panel from "../../shared/components/Panel";
import { type StaffRegion, type TrendMonth } from "./api";
import { REGIONS } from "./fields";

const regions = Object.keys(REGIONS) as StaffRegion[];

export default function StaffYearChart({ year, months, filter }: {
  year: number; months: TrendMonth[]; filter: StaffRegion | "";
}) {
  const desktop = useMediaQuery("screen and (width > 800px)");
  const [active, setActive] = useState<{ month: string; left: number } | null>(null);
  function highlight(month: string, column: HTMLElement) {
    const plot = column.closest(".staff-year-scroll");
    if (!plot) return;
    const bounds = plot.getBoundingClientRect();
    const rect = column.getBoundingClientRect();
    const width = 184;
    const left = rect.right + width < bounds.right ? rect.right - bounds.left : rect.left - bounds.left - width;
    setActive({ month, left: left + plot.scrollLeft });
  }

  const shown = regions.filter((region) => !filter || region === filter);
  const step = Math.max(1, Math.ceil(Math.max(0, ...(months.flatMap((month) =>
    shown.map((region) => month.regions[region].headcount ?? 0)))) / 4));
  const max = step * 4;

  return <Panel title="리전별 인력 그래프" subtitle={`${year}년 1월 – 12월 · 단위 명`}
>
    <div className="staff-year-content">
      <div className="staff-year-legend">{shown.map((region) =>
        <span key={region} className={`staff-country-${region.toLowerCase()}`}><i />{region} · {REGIONS[region]}</span>)}</div>
      <div className="staff-year-scroll" onScroll={() => setActive(null)} tabIndex={0} role="region" aria-label={`${year}년 리전별 월간 운영 인원`}>
        <div className="staff-year-plot">
          <div className="staff-year-scale" aria-hidden="true">{[4, 3, 2, 1, 0].map((tick) =>
            <span key={tick}>{tick * step}</span>)}</div>
          <div className="staff-year-months">
            {months.map((month) => <div className="staff-year-month" key={month.month}
              tabIndex={desktop ? 0 : undefined}
              onMouseEnter={desktop ? e => highlight(month.month, e.currentTarget) : undefined}
              onMouseLeave={() => setActive(null)}
              onFocus={desktop ? e => highlight(month.month, e.currentTarget) : undefined}
              onBlur={() => setActive(null)}
              onKeyDown={e => { if (e.key === "Escape") setActive(null); }}
              data-highlighted={desktop && active?.month === month.month}>
              <div className="staff-year-bars">
                {shown.map((region) => {
                  const count = month.regions[region].headcount;
                  return <div key={region} className={`staff-year-bar staff-country-${region.toLowerCase()}`}
                    style={{ height: `${(count ?? 0) / max * 100}%` }}
                    title={desktop ? undefined : `${Number(month.month.slice(5))}월 · ${region} · ${count === null ? "미집계" : count + "명"}`}
                    aria-label={`${region} ${count === null ? "미집계" : count + "명"}`}>
                    <span>{count === null ? "—" : count}</span>
                  </div>;
                })}
              </div>
              <strong>{Number(month.month.slice(5))}월</strong>
              {desktop && active?.month === month.month && (
                <div className="staff-year-tooltip" style={{ left: active.left }} aria-hidden="true">
                  <b>{year}년 {Number(month.month.slice(5))}월</b>
                  {shown.map(region => {
                    const count = month.regions[region].headcount;
                    return <span key={region} className={`staff-country-${region.toLowerCase()}`}>
                      {region} · {REGIONS[region]} <b>{count === null ? "미집계" : count + "명"}</b>
                    </span>;
                  })}
                  <footer>{shown.some(region => month.regions[region].headcount === null)
                    ? "미집계 항목 있음"
                    : `합계 ${shown.reduce((sum, region) => sum + (month.regions[region].headcount ?? 0), 0)}명`}</footer>
                </div>
              )}
            </div>)}
          </div>
        </div>
      </div>
    </div>
  </Panel>;
}
