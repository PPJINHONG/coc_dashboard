import { useEffect, useState } from "react";
import StaffAnnualTrends from "./StaffAnnualTrends";
import ErrorMessage from "../../shared/components/ErrorMessage";
import { errorMessage } from "../../shared/errors";
import { staffTrend, type StaffTrend } from "./api";
import { StaffHeadcountChart } from "./StaffTrendChart";

export default function StaffTrends({ revision }: { revision: number }) {
  const [result, setResult] = useState<StaffTrend | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    staffTrend()
      .then((value) => { if (active) setResult(value); })
      .catch((cause) => { if (active) setError(errorMessage(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision, retry]);

  return <div className="report-sections staff-trends">
    <header className="section-head">
      <div><h1>인력 추이</h1><p className="section-sub">현재 업무 투입 인원과 연도별 리전 인력 변화</p></div>
    </header>
    <ErrorMessage message={error} />
    {error && <div><button className="btn" onClick={() => setRetry((value) => value + 1)}>다시 불러오기</button></div>}
    {loading && <p role="status">인력 추이를 불러오는 중입니다…</p>}
    {result && !loading && !error && <>
      <StaffHeadcountChart headcounts={result.current_headcounts} />
      {result.missing_dates > 0 && <p className="staff-trend-footnote">업무 투입일이 없는 {result.missing_dates}명은 날짜 기반 운영 인원 집계에서 제외됩니다.</p>}
    </>}
    <StaffAnnualTrends revision={revision} />
  </div>;
}
