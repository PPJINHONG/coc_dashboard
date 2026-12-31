import type { RegionalRequest } from "./api";

export default function RequestSchedule({ ticket }: { ticket: RegionalRequest }) {
  return (
    <span className="request-schedule">
      {ticket.assignee_schedules.map(({ region, start, end, start_zone, end_zone }) => {
        const sameDay = start.slice(0, 10) === end.slice(0, 10);
        if (!sameDay) {
          return (
            <span className="request-multiday" key={region}>
              <span>{region} · {start_zone === end_zone ? start_zone : `${start_zone} → ${end_zone}`}</span>
              <span>시작　{start.slice(0, 10)} {start.slice(11, 16)}</span>
              <span>종료　{end.slice(0, 10)} {end.slice(11, 16)}</span>
            </span>
          );
        }
        return (
          <span key={region}>
            <span>{region} · {start.slice(0, 10)}</span>
            <span>{start.slice(11, 16)}{start_zone !== end_zone && ` ${start_zone}`} – {end.slice(11, 16)} {end_zone}</span>
          </span>
        );
      })}
    </span>
  );
}
