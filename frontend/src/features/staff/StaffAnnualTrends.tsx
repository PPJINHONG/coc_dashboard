import { useEffect, useState } from "react";
import ErrorMessage from "../../shared/components/ErrorMessage";
import { errorMessage } from "../../shared/errors";
import { staffTrend, type StaffRegion, type StaffTrend } from "./api";
import { REGIONS } from "./fields";
import { StaffMovementChart } from "./StaffTrendChart";
import StaffYearChart from "./StaffYearChart";

export default function StaffAnnualTrends({ revision }: { revision: number }) {
  const currentYear = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Seoul" }).format(new Date()));
  const [year, setYear] = useState(currentYear);
  const [filter, setFilter] = useState<StaffRegion | "">("");
  const [result, setResult] = useState<StaffTrend | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setResult(null);
    setError("");
    staffTrend(`${year}-12`)
      .then((value) => { if (active) setResult(value); })
      .catch((cause) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [year, revision, retry]);

  return <>
    <StaffMovementChart months={result?.months ?? []} year={year} filter={filter}
      action={<div className="staff-annual-filters">
        <label className="staff-trend-filter">리전
          <select value={filter} onChange={(event) => setFilter(event.target.value as StaffRegion | "")}>
            <option value="">전체 리전</option>
            {Object.entries(REGIONS).map(([code, label]) => <option key={code} value={code}>{code} · {label}</option>)}
          </select>
        </label>
        <label className="staff-trend-filter">조회 연도
          <select value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {Array.from({ length: 11 }, (_, offset) => currentYear - offset).map((value) =>
              <option key={value} value={value}>{value}년</option>)}
          </select>
        </label>
      </div>}
      status={!result && <div className="staff-year-content">
        <ErrorMessage message={error} />
        {error ? <button className="btn" onClick={() => setRetry((value) => value + 1)}>다시 불러오기</button>
          : <p role="status">연간 인력 데이터를 불러오는 중입니다…</p>}
      </div>} />
    {result && <StaffYearChart year={year} months={result.months} filter={filter} />}
  </>;
}
