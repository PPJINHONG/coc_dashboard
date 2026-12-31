import { TrendLine } from "./Charts";
import { useEffect, useState } from "react";
import { monthAt } from "../../shared/month";
import type { DataRow } from "../../shared/api/operations";
import type { RegionalRequest } from "../../features/regional_requests/api";
import { regions } from "../../features/work_results/workResults";
import {
  amountText,
  measure,
  type Quantity,
} from "../../features/resources/resourceMetrics";
import type { StaffRegion } from "../../features/staff/api";

const zones = {
  KR: "Asia/Seoul",
  NA: "America/Los_Angeles",
  EU: "Europe/Berlin",
};

export function World({ counts }: { counts: Record<StaffRegion, number> }) {
  const [now, setNow] = useState(() => new Date());
  const [focus, setFocus] = useState<StaffRegion | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const total = regions.reduce((s, r) => s + counts[r], 0);
  return (
    <>
      <div className="dash-world">
        <div className="dash-land" />
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
          <path d="M18 16 Q35 0 52 11 Q71 0 88 16" />
        </svg>
        {regions.map((r) => (
          <button
            key={r}
            data-area={r}
            aria-pressed={focus === r}
            onClick={() => setFocus(focus === r ? null : r)}
          >
            {r} <b>{counts[r]}명</b>
          </button>
        ))}
        <div aria-live="polite">
          <small>{focus ? focus + " 투입 인원" : "전체 투입 인원"}</small>
          <strong>{focus ? counts[focus] : total}명</strong>
          {focus && total > 0 && (
            <small>전체의 {((counts[focus] / total) * 100).toFixed(1)}%</small>
          )}
        </div>
      </div>
      <div className="dash-zones">
        {regions.map((r) => (
          <span key={r} data-area={r}>
            {r}
            <time>
              {now.toLocaleTimeString("en-GB", {
                timeZone: zones[r],
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          </span>
        ))}
      </div>
    </>
  );
}

export function RequestBreakdown({ rows }: { rows: RegionalRequest[] }) {
  const states = [
    ["open", "대기", "var(--region-eu)"],
    ["in_progress", "진행 중", "var(--region-kr)"],
    ["completed", "완료", "var(--region-na)"],
  ];
  const parts = states.map(([status, label, color]) => ({
    label,
    color,
    count: rows.filter((r) => r.status === status).length,
  }));
  return (
    <>
      <div className="dash-total">
        <strong>{rows.length}건</strong> 전체 요청
      </div>
      <div className="dash-stack">
        {parts.map((p) => (
          <i key={p.label} style={{ flex: p.count, background: p.color }} />
        ))}
      </div>
      <div className="dash-legend">
        {parts.map((p) => (
          <span key={p.label}>
            <i style={{ background: p.color }} />
            {p.label}
            <b>{p.count}</b>
          </span>
        ))}
      </div>
      <div className="dash-rates">
        <div>
          <span>리전</span>
          <span>완료 / 전체</span>
          <span>완료율</span>
        </div>
        {regions.map((region) => {
          const local = rows.filter((r) => r.region === region);
          const done = local.filter((r) => r.status === "completed").length;
          const rate = local.length
            ? Math.round((done / local.length) * 100)
            : 0;
          return (
            <div key={region} data-area={region}>
              <b>{region}</b>
              <span>
                {done} / {local.length}
              </span>
              <i>
                <span style={{ width: rate + "%" }} />
              </i>
              <b>{local.length ? rate + "%" : "—"}</b>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function Capacity({ groups }: { groups: Map<string, DataRow[]> }) {
  const rows = Array.from(new Set([...regions, ...groups.keys()])).map(
    (area) => ({ area, n: measure(groups.get(area) ?? [], "host_count") }),
  );
  const max = Math.max(1, ...rows.map((r) => r.n.value ?? 0));
  return (
    <div className="dash-capacity">
      {rows.map(({ area, n }) => (
        <div key={area} data-area={area}>
          <strong>{area}</strong>
          <span>{amountText(n, "대")}</span>
          <div>
            <i style={{ width: ((n.value ?? 0) / max) * 100 + "%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Activity({
  month,
  rows,
}: {
  month: string;
  rows: RegionalRequest[];
}) {
  const date = new Date(month + "-01T00:00:00Z");
  const offset = (date.getUTCDay() + 6) % 7;
  const days = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const counts = Array<number>(days).fill(0);
  const kst = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });
  for (const row of rows) {
    const time = new Date(row.requested_at);
    if (!Number.isFinite(time.getTime())) continue;
    const day = kst.format(time);
    if (day.startsWith(month)) counts[Number(day.slice(-2)) - 1]++;
  }
  const peak = Math.max(1, ...counts);
  return (
    <div className="dash-days">
      {Array.from("월화수목금토일", (day) => (
        <small key={day}>{day}</small>
      ))}
      {counts.map((count, i) => (
        <span
          key={i}
          title={`${i + 1}일 · ${count}건`}
          aria-label={`${i + 1}일 ${count}건`}
          style={{
            gridColumnStart: i === 0 ? offset + 1 : undefined,
            background: count
              ? `color-mix(in srgb,var(--region-kr) ${20 + (count / peak) * 75}%,var(--surface))`
              : undefined,
            color: count / peak > 0.5 ? "white" : undefined,
          }}
        >
          {i + 1}
        </span>
      ))}
    </div>
  );
}

export function History({
  month,
  months,
}: {
  month: string;
  months: Record<string, DataRow[]>;
}) {
  const [metric, setMetric] = useState<Quantity>("host_count");
  const [line, setLine] = useState(true);
  const series = Array.from({ length: 6 }, (_, i) => {
    const key = monthAt(month, i - 5);
    return {
      key,
      amount: measure(months[key] ?? [], metric),
      previous: measure(months[monthAt(key, -1)] ?? [], metric),
    };
  });
  const max = Math.max(
    ...series.flatMap((m) => [m.amount.value ?? 0, m.previous.value ?? 0]),
  );
  const step = Math.max(1, Math.ceil(max / 4));
  const unit = metric === "rack" ? "개" : "대";
  return (
    <>
      <div className="dash-controls">
        <strong>{amountText(series[5].amount, unit)}</strong>
        <div className="dash-switch" role="group" aria-label="그래프 유형">
          <button aria-pressed={line} onClick={() => setLine(true)}>
            선
          </button>
          <button aria-pressed={!line} onClick={() => setLine(false)}>
            막대
          </button>
        </div>
        <div className="dash-switch" role="group" aria-label="자원 종류">
          {(
            [
              ["host_count", "Host"],
              ["vm_count", "VM"],
              ["rack", "Rack"],
            ] as const
          ).map(([key, name]) => (
            <button
              key={key}
              aria-pressed={key === metric}
              onClick={() => setMetric(key)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="dash-history">
        {[0, 1, 2, 3, 4].map((n) => (
          <div className="dash-tick" key={n} style={{ bottom: n * 25 + "%" }}>
            <span>{(step * n).toLocaleString("ko-KR")}</span>
          </div>
        ))}
        {line && (
          <>
            <TrendLine
              values={series.map((m) => m.amount.value)}
              limit={step * 4}
            />
            <TrendLine
              values={series.map((m) => m.previous.value)}
              limit={step * 4}
              comparison
            />
          </>
        )}
        {series.map(({ key, amount, previous }) => {
          const description =
            key +
            " · 해당 월 " +
            amountText(amount, unit) +
            " / 전월 " +
            amountText(previous, unit);
          return (
            <div
              key={key}
              className="dash-pair"
              tabIndex={0}
              aria-label={description}
              role="img"
            >
              {[amount, previous].map((v, i) =>
                line ? (
                  v.value === null ? (
                    <em key={i}>–</em>
                  ) : (
                    <div
                      className="dash-dot"
                      key={i}
                      style={{ bottom: (v.value / step) * 25 + "%" }}
                    />
                  )
                ) : (
                  <i
                    key={i}
                    style={{ height: ((v.value ?? 0) / step) * 25 + "%" }}
                  >
                    {v.value === null ? "–" : v.value === 0 ? "0" : null}
                  </i>
                ),
              )}
              <small>{Number(key.slice(5))}월</small>
              <span>
                {key}
                <br />
                해당 월　{amountText(amount, unit)}
                <br />
                전월　{amountText(previous, unit)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="dash-legend">
        <span>
          <i style={{ background: line ? "var(--curve)" : "var(--text)" }} />
          해당 월
        </span>
        <span>
          <i
            style={{ background: line ? "var(--prior)" : "var(--comparison)" }}
          />
          전월
        </span>
      </div>
    </>
  );
}
