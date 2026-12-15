import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { RegionalHandover } from "../regional_handovers/api";
import { workProgressTitle } from "../regional_handovers/WorkProgressDocument";
import RegionalIncidents from "./RegionalIncidents";

const printableHeightMm = 181;
const pixelsPerMm = 96 / 25.4;
const progressLimit = Math.floor((printableHeightMm * 0.8 - 4) * pixelsPerMm);
const summaryLimit = Math.floor(printableHeightMm * 0.2 * pixelsPerMm);

export default function WorkProgressReport({ children, rows, incidentStatus, month, period }: {
  children: ReactNode;
  rows: RegionalHandover[] | null;
  incidentStatus: ReactNode;
  month: string;
  period: string;
}) {
  const progress = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const [inline, setInline] = useState(false);

  useLayoutEffect(() => {
    const progressContent = progress.current;
    const summaryContent = summary.current;
    if (!progressContent || !summaryContent) return;
    function checkFit() {
      if (!progressContent || !summaryContent) return;
      setInline(
        progressContent.offsetHeight <= progressLimit && summaryContent.offsetHeight <= summaryLimit,
      );
    }
    checkFit();
    const observer = new ResizeObserver(checkFit);
    observer.observe(progressContent);
    observer.observe(summaryContent);
    const beforePrint = () => flushSync(checkFit);
    window.addEventListener("beforeprint", beforePrint);
    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", beforePrint);
    };
  }, [children, rows, incidentStatus]);

  return <>
    <section className="new-report-sheet new-report-operations new-report-work-progress" aria-labelledby="new-report-work-progress-title">
      <div className={`new-report-progress-layout${inline ? " is-inline" : ""}`}
        style={inline ? { height: `${printableHeightMm}mm` } : undefined}>
        <div className="new-report-progress-content" ref={progress}>
          <header className="new-report-operations-header">
            <h2 id="new-report-work-progress-title">{workProgressTitle}</h2>
            <time dateTime={month}>{period}</time>
          </header>
          {children}
        </div>
        <div className="new-report-progress-summary" aria-hidden={!inline}>
          <div ref={summary} className="new-report-progress-summary-content">
            {rows ? <RegionalIncidents rows={rows} month={month} period={period} compact /> : incidentStatus}
          </div>
        </div>
      </div>
    </section>
    {!inline && rows && <RegionalIncidents rows={rows} month={month} period={period} />}
  </>;
}
