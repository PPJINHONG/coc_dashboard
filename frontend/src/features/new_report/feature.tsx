import { useEffect, useRef, useState } from "react";
import { snapshot as fetchSnapshot, type Snapshot } from "../../shared/api/operations";
import ErrorMessage from "../../shared/components/ErrorMessage";
import { errorMessage } from "../../shared/errors";
import type { FeatureDefinition, FeaturePageProps } from "../../shared/feature";
import { listHandovers, type RegionalHandover } from "../regional_handovers/api";
import { monthAt } from "../resources/useResourceHistory";
import RegionalIncidents from "./RegionalIncidents";
import RegionalOperations from "./RegionalOperations";
import RegionalTrends from "./RegionalTrends";
import ResourceTrends from "./ResourceTrends";
import homeLogo from "./home-logo.svg";
import "./new_report.css";

function NewReportPage({ data, snapshot, user, loading }: FeaturePageProps) {
  const reportMonth = snapshot.month;
  const [reportYear, month] = reportMonth.split("-");
  const reportEdition = `${reportYear} ${Number(month)}월 보고`;
  const report = useRef<HTMLDivElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [history, setHistory] = useState<{ source: Snapshot; snapshots: Snapshot[] } | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [handovers, setHandovers] = useState<{ source: Snapshot; userId: number; rows: RegionalHandover[] } | null>(null);
  const [handoverError, setHandoverError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const previousSnapshots = history?.source === snapshot ? history.snapshots : null;
  const incidentRows = user ? (handovers?.source === snapshot && handovers.userId === user.id ? handovers.rows : null) : [];

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `COC_${reportYear}년_${Number(month)}월 보고`;
    return () => { document.title = previousTitle; };
  }, [reportYear, month]);

  useEffect(() => {
    if (!user) return;
    let current = true;
    setHandovers(null);
    setHandoverError("");
    listHandovers(reportMonth)
      .then(({ rows }) => { if (current) setHandovers({ source: snapshot, userId: user.id, rows }); })
      .catch(cause => { if (current) setHandoverError(errorMessage(cause)); });
    return () => { current = false; };
  }, [snapshot, reportMonth, user, attempt]);

  useEffect(() => {
    let current = true;
    setHistory(null);
    setHistoryError("");
    Promise.all([-2, -1].map(offset => fetchSnapshot(monthAt(reportMonth, offset))))
      .then(snapshots => { if (current) setHistory({ source: snapshot, snapshots }); })
      .catch(cause => { if (current) setHistoryError(errorMessage(cause)); });
    return () => { current = false; };
  }, [snapshot, reportMonth, attempt]);

  async function printReport() {
    if (loading || !previousSnapshots || !incidentRows || preparing) return;
    setPreparing(true);
    try {
      await document.fonts.ready;
      if (report.current) window.print();
    } finally {
      setPreparing(false);
    }
  }

  return (
    <div ref={report} className="new-report-page">
      <div className="new-report-toolbar">
        <button type="button" className="btn btn-primary" disabled={loading || !previousSnapshots || !incidentRows || preparing} onClick={printReport}
          title="인쇄 창에서 PDF로 저장">
          {preparing ? "출력 준비 중…" : "인쇄 · PDF 저장"}
        </button>
      </div>
      <article className="new-report-cover" aria-labelledby="new-report-title">
        <header className="new-report-cover-header">
          <p>Solomontech AIDC사업부 클라우드운영팀</p>
        </header>
        <div className="new-report-cover-body">
          <h1 id="new-report-title">Cloud Operations Center</h1>
          <p className="new-report-cover-edition">
            <strong>Monthly Operations Report</strong>
            <time dateTime={reportMonth}>{reportEdition}</time>
          </p>
        </div>
      </article>
      <RegionalOperations snapshot={snapshot} period={reportEdition} />
      {previousSnapshots ? <RegionalTrends snapshots={[...previousSnapshots, snapshot]} /> : (
        <div className="new-report-status">
          {historyError ? <>
            <ErrorMessage message={historyError} />
            <button type="button" className="btn" onClick={() => setAttempt(attempt + 1)}>다시 불러오기</button>
          </> : <p role="status">권역별 운영 추이 불러오는 중…</p>}
        </div>
      )}
      {previousSnapshots && (incidentRows ? <RegionalIncidents rows={incidentRows} month={reportMonth} period={reportEdition} /> : (
        <div className="new-report-status">
          {handoverError ? <>
            <ErrorMessage message={handoverError} />
            <button type="button" className="btn" onClick={() => setAttempt(attempt + 1)}>다시 불러오기</button>
          </> : <p role="status">주요 장애 발생 요약 불러오는 중…</p>}
        </div>
      ))}
      {previousSnapshots && incidentRows && (
        <ResourceTrends data={data} current={snapshot} previous={previousSnapshots[previousSnapshots.length - 1]} />
      )}
    </div>
  );
}

export default {
  id: "new_report",
  label: "리포트",
  icon: "layers",
  order: 10,
  english: "OPERATIONS REPORT",
  homeCard: { logo: homeLogo, tone: "navy" },
  description: "운영 리포트 보기",
  Page: props => <NewReportPage key={props.snapshot.month} {...props} />,
} satisfies FeatureDefinition;
