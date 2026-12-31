import { useId, type ReactNode } from "react";
import Panel from "../../shared/components/Panel";
import { REGIONS } from "./fields";
import type { StaffRegion, TrendMonth } from "./api";

const regions = Object.keys(REGIONS) as StaffRegion[];
const number = new Intl.NumberFormat("ko-KR");
const signed = new Intl.NumberFormat("ko-KR", { signDisplay: "exceptZero" });
const formatMonth = (month: string) => `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;

function RegionLabel({ region }: { region: StaffRegion }) {
  return <span className="staff-trend-region"><strong>{region}</strong><span>{REGIONS[region]}</span></span>;
}

export function StaffHeadcountChart({ headcounts }: { headcounts: Record<StaffRegion, number> }) {
  const counts = regions.map((region) => headcounts[region]);
  const total = counts.reduce((sum, count) => sum + count, 0);
  let offset = 0;
  const slices = regions.map((region) => {
    const count = headcounts[region];
    const share = total ? 100 * count / total : 0;
    const start = offset;
    offset += share;
    return { region, count, share, start };
  });
  return <Panel title="리전별 운영 인원" subtitle="현재 업무 투입 인원">
    <div className="staff-trend-summary">
      <div className="staff-trend-donut">
        <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
          <g fill="none" strokeWidth="20" transform="rotate(-90 100 100)">
            <circle cx="100" cy="100" r="88" stroke="#edf2f7" />
            {slices.filter(({ share }) => share > 0).map(({ region, share, start }) =>
              <circle key={region} className={`staff-country-${region.toLowerCase()}`}
                cx="100" cy="100" r="88" pathLength="100" stroke="var(--staff-color)"
                strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={-start} />
            )}
          </g>
          {slices.filter(({ share }) => share > 0 && share < 100).map(({ region, start }) =>
            <line key={region} x1="100" x2="100" y1="2" y2="31" strokeDasharray="20 11" stroke="white"
              strokeWidth="1.5" transform={`rotate(${start * 3.6} 100 100)`} />
          )}
        </svg>
        <div className="staff-trend-donut-total">
          <span>전체 인원</span>
          <strong>{number.format(total)}<small>명</small></strong>
        </div>
      </div>
      <table className="staff-trend-shares" aria-label="리전별 운영 인원과 구성비">
        <thead><tr><th scope="col">리전</th><th scope="col">인원</th><th scope="col">구성비</th></tr></thead>
        <tbody>{slices.map(({ region, count, share }) =>
          <tr key={region} className={`staff-country-${region.toLowerCase()}`}>
            <th scope="row"><RegionLabel region={region} /></th>
            <td>{number.format(count)}명</td>
            <td><span className="staff-share-track" aria-hidden="true"><i style={{ width: `${share}%` }} /></span>{total ? `${Number(share.toFixed(1))}%` : "—"}</td>
          </tr>
        )}</tbody>
      </table>
    </div>
  </Panel>;
}

function YearlyChange({ months, region }: { months: TrendMonth[]; region: StaffRegion }) {
  let gains = 0, losses = 0, known = 0;
  for (const month of months) {
    const movement = month.movements[region];
    if (!movement) continue;
    gains += movement.gains;
    losses -= movement.losses;
    known++;
  }
  return <li className={`staff-country-${region.toLowerCase()}`}>
    <strong>{region}</strong>
    {known ? <span>증가 <b>{signed.format(gains)}명</b><i aria-hidden="true">·</i>감소 <b>{signed.format(losses)}명</b>
      {known < months.length && <small>{known}개월 집계</small>}
    </span> : <span>미집계</span>}
  </li>;
}

function StaffMovementCell({ row, region }: { row: TrendMonth; region: StaffRegion }) {
  const id = useId();
  const movement = row.movements[region];
  const names = row.movement_names?.[region];
  const monthLabel = `${formatMonth(row.month)} · ${region}`;
  const description = movement ? `증가 ${movement.gains}명, 감소 ${movement.losses}명` : "미집계";

  if (!movement || (!movement.gains && !movement.losses)) {
    return <td title={`${monthLabel} · ${description}`} aria-label={description}>
      <span className="staff-movement-tile" aria-hidden="true">{movement ? <i /> : "—"}</span>
    </td>;
  }

  return <td>
    <button
      type="button"
      className="staff-movement-tile staff-movement-gain"
      aria-label={`${monthLabel} · ${description}`}
      title={`${monthLabel} · ${description}`}
      popoverTarget={id}
    >
      {movement.gains > 0 && <b className="staff-gain">+{number.format(movement.gains)}</b>}
      {movement.gains > 0 && movement.losses > 0 && " / "}
      {movement.losses > 0 && <b className="staff-loss">−{number.format(movement.losses)}</b>}
    </button>
    <div id={id} className="staff-movement-popover" popover="auto" role="region" aria-labelledby={`${id}-month`}>
      <strong id={`${id}-month`}>{monthLabel}</strong>
      {names ? <ul>
        {names.gains.map((name, index) => <li key={`gain-${index}`}><span className="staff-movement-plus">+</span> {name}</li>)}
        {names.losses.map((name, index) => <li key={`loss-${index}`}><span className="staff-movement-minus">−</span> {name}</li>)}
      </ul> : <p>인원 이름을 불러올 수 없습니다.</p>}
    </div>
  </td>;
}

export function StaffMovementChart({ months, filter, year, action, status }: {
  months: TrendMonth[]; filter: StaffRegion | ""; year: number; action: ReactNode; status?: ReactNode;
}) {
  const shown = regions.filter((region) => !filter || filter === region);
  return <Panel title="월별 리전 인원 증감" subtitle={`${year}년 1월 – ${year}년 12월`} action={action}>
    {status}
    {months.length > 0 && <div className="staff-movement-layout">
      <div className="staff-trend-scroll" tabIndex={0} role="region" aria-label="리전별 월간 증감 인원">
        <table className="staff-trend-matrix" aria-label="월별 증가 및 감소 인원">
          <thead><tr>
            <th scope="col">리전</th>
            {months.map(({ month }) => <th key={month} scope="col" title={formatMonth(month)}>{month.slice(5)}월</th>)}
          </tr></thead>
          <tbody>{shown.map((region) => (
            <tr key={region} className={`staff-country-${region.toLowerCase()}`}>
              <th scope="row"><RegionLabel region={region} /></th>
              {months.map(row => <StaffMovementCell key={row.month} row={row} region={region} />)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <aside className="staff-movement-year" aria-label="연간 증감 요약">
        <h3>연간 증감 요약</h3>
        <ul>{shown.map((region) => <YearlyChange key={region} months={months} region={region} />)}</ul>
      </aside>
    </div>}
  </Panel>;
}
