import { useId, useState } from "react";
import { regions } from "../../features/work_results/workResults";

type Slice = { label: string; count: number; color: string };
type Category = { label: string; color: string; areas: string[] };

function Donut({ parts }: { parts: Slice[] }) {
  const total = parts.reduce((sum, p) => sum + p.count, 0);
  const [hover, setHover] = useState<string>();
  const current = parts.find((p) => p.label === hover);
  const segments = parts.map((p, i) => {
    const start =
      (parts.slice(0, i).reduce((sum, row) => sum + row.count, 0) * 100) /
      (total || 1);
    const percent = (p.count * 100) / (total || 1);
    const gap = percent === 100 ? 0 : Math.min(0.52, percent * 0.15);
    return { ...p, start, percent, gap };
  });
  return (
    <div className="dash-donut">
      <div className="dash-wheel" onMouseLeave={() => setHover(undefined)}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {!total && <circle cx="60" cy="60" r="51" stroke="var(--soft)" />}
          {segments.map(
            (p) =>
              p.count > 0 && (
                <circle
                  key={p.label}
                  cx="60"
                  cy="60"
                  r="51"
                  pathLength="100"
                  stroke={p.color}
                  strokeDasharray={`${p.percent - p.gap} 100`}
                  strokeDashoffset={-p.start - p.gap / 2}
                  opacity={current && current.label !== p.label ? 0.45 : 1}
                  onMouseEnter={() => setHover(p.label)}
                />
              ),
          )}
        </svg>
        <strong>{(current?.count ?? total).toLocaleString("ko-KR")}건</strong>
        <small>{current?.label ?? "Total"}</small>
      </div>
      <ul onMouseLeave={() => setHover(undefined)}>
        {segments.map((p) => (
          <li key={p.label} onMouseEnter={() => setHover(p.label)}>
            <i style={{ background: p.color }} />
            {p.label}
            <b>{p.count.toLocaleString("ko-KR")}건</b>
            <span>{total ? p.percent.toFixed(1) + "%" : "—"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function OperationsDonut({
  categories,
  regional,
}: {
  categories: Category[];
  regional: boolean;
}) {
  const [index, setIndex] = useState(0);
  const category = categories[index];
  const parts = regional
    ? [...regions, ...(index === 0 ? ["COMMON"] : [])].map((area) => ({
        label: area === "COMMON" ? "공통" : area,
        count: category.areas.filter((code) => code === area).length,
        color:
          area === "COMMON"
            ? "#79869d"
            : "var(--region-" + area.toLowerCase() + ")",
      }))
    : categories.map((c) => ({
        label: c.label,
        color: c.color,
        count: c.areas.length,
      }));
  return (
    <>
      {regional ? (
        <div className="dash-switch" role="group" aria-label="리전 분포 항목">
          {categories.map((c, i) => (
            <button
              key={c.label}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : (
        <small className="dash-description">
          작업 공지 · 요청 작업 · 장애 발생 건수
        </small>
      )}
      <Donut key={index} parts={parts} />
    </>
  );
}

// Place points at the same column centers as the bars. Missing samples break the line.
export function TrendLine({
  values,
  limit,
  comparison = false,
}: {
  values: (number | null)[];
  limit: number;
  comparison?: boolean;
}) {
  const id = useId();
  const paths: { line: string; start: number }[] = [];
  let prevY: number | undefined;
  values.forEach((value, i) => {
    if (value === null) {
      prevY = undefined;
      return;
    }
    const x = i * 100 + 50,
      y = 100 - (value / limit) * 100;
    if (prevY === undefined) paths.push({ line: `M${x} ${y}`, start: x });
    else {
      const path = paths[paths.length - 1];
      path.line += ` C${x - 56} ${prevY} ${x - 44} ${y} ${x} ${y}`;
    }
    prevY = y;
  });
  return (
    <svg
      className="dash-curve"
      viewBox={`0 0 ${values.length * 100} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={id}
          x1="0"
          y1="0"
          x2="0"
          y2="100"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--curve)" stopOpacity=".34" />
          <stop offset="1" stopColor="var(--curve)" stopOpacity=".01" />
        </linearGradient>
        {!comparison && (
          <linearGradient
            id={id + "-line"}
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2={values.length * 100}
          >
            <stop stopColor="#16b6c3" />
            <stop offset=".5" stopColor="var(--curve)" />
            <stop offset="1" stopColor="#6679ff" />
          </linearGradient>
        )}
      </defs>
      {paths.map(({ line, start }) => (
        <g key={start}>
          {!comparison && (
            <path d={line + ` V100 H${start} Z`} fill={`url(#${id})`} />
          )}
          <path
            d={line}
            fill="none"
            stroke={comparison ? "var(--prior)" : `url(#${id}-line)`}
            strokeWidth={comparison ? 2 : 2.6}
            strokeDasharray={comparison ? "5 5" : undefined}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
    </svg>
  );
}
