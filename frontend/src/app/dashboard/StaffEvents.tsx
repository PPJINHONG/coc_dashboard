import { useLayoutEffect, useRef } from "react";
import type { DataRow } from "../../shared/api/operations";
import { regionalInput } from "../../shared/regionalTime";

const events = [
  { field: "deployment_date", title: "업무 투입자" },
  { field: "assignment_end_date", title: "업무 종료자" },
] as const;

type Props = {
  rows: DataRow[];
  baseYear: string;
  year: string;
  setYear: (year: string) => void;
  onHeight: (height: number) => void;
};

export default function StaffEvents({ rows, baseYear, year, setYear, onHeight }: Props) {
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = content.current!;
    const card = node.closest("section")!;
    const measure = () => {
      const style = getComputedStyle(card);
      const height = node.getBoundingClientRect().bottom - card.getBoundingClientRect().top;
      onHeight(Math.ceil(height + parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [onHeight]);

  const now = new Date();
  const today = {
    KR: regionalInput(now, "KR").slice(0, 10),
    EU: regionalInput(now, "EU").slice(0, 10),
    NA: regionalInput(now, "NA").slice(0, 10),
  };
  const years = new Set([baseYear, today.KR.slice(0, 4), year]);
  const groups = events.map(({ field, title }) => {
    const entries = rows.flatMap(person => {
      const date = person[field];
      if (typeof date !== "string" || !date) return [];
      years.add(date.slice(0, 4));
      if (!date.startsWith(year + "-")) return [];
      return [{
        id: person.id,
        name: String(person.staff_name || "—"),
        area: person.country_code,
        date,
        planned: date > today[person.country_code ?? "KR"],
      }];
    });
    entries.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, "ko"));
    return { title, entries, planned: entries.filter(entry => entry.planned).length };
  });

  return (
    <div className="dash-staff-events" ref={content}>
      <select aria-label="명단 조회 연도" value={year} onChange={e => setYear(e.target.value)}>
        {[...years].sort().reverse().map(value => (
          <option key={value} value={value}>{value}년</option>
        ))}
      </select>
      <div className="dash-staff-groups">
        {groups.map(({ title, entries, planned }) => (
          <div key={title}>
            <h3>
              {title} <b>{entries.length - planned}명</b>
              {planned > 0 && <small>예정 {planned}명</small>}
            </h3>
            {entries.length ? (
              <ul className="dash-list" aria-label={year + "년 " + title}>
                {entries.map(({ id, name, area, date, planned }) => (
                  <li key={id}>
                    <span data-area={area}>{area}</span>
                    <strong>{name}</strong>
                    {planned && <small>예정</small>}
                    <time dateTime={date}>{date.replaceAll("-", ".")}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dash-empty">{year}년 {title}가 없습니다.</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
