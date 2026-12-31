import Icon from "../../shared/components/Icon";
import { COUNTRY_LABELS, NOTICE_COUNTRIES, type RegionalNotice, type NoticeCountry } from "./api";

const timelineCardWidth = 15;
const timelineRowHeight = 55;
const timelineDateFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  day: "2-digit",
});
const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
});
const timeFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const monthFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
});

export function isToday(notice: RegionalNotice, now: number) {
  const today = timelineDateFormatter.format(now);
  const start = timelineDateFormatter.format(Date.parse(notice.scheduled_at));
  const end = notice.scheduled_end_at
    ? timelineDateFormatter.format(Date.parse(notice.scheduled_end_at))
    : start;
  return start <= today && today <= end;
}

function dayOf(notice: RegionalNotice) {
  return Number(dayFormatter.format(new Date(notice.scheduled_at)));
}

function daysInMonth(month: string) {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value, 0)).getUTCDate();
}

function monthLabel(month: string) {
  const [year, value] = month.split("-");
  return `${year}년 ${Number(value)}월`;
}

function timelinePosition(day: number, totalDays: number) {
  return 1.5 + ((day - 1) / (totalDays - 1)) * (97.5 - timelineCardWidth);
}

function positionRows(rows: RegionalNotice[], totalDays: number) {
  const levelsUntil: number[] = [];
  const positioned = [...rows]
    .sort((left, right) => new Date(left.scheduled_at).getTime() - new Date(right.scheduled_at).getTime())
    .map((notice) => {
      const left = timelinePosition(dayOf(notice), totalDays);
      let level = levelsUntil.findIndex((until) => left >= until);
      if (level < 0) level = levelsUntil.length;
      levelsUntil[level] = left + timelineCardWidth + 0.5;
      return { notice, left, level };
    });
  return { positioned, levels: Math.max(1, levelsUntil.length) };
}

function EmptyLane() {
  return <div className="regional-notice-lane-empty">등록된 일정 없음</div>;
}

export function MonthlyTimeline({
  rows,
  month,
  onSelect,
  countries = NOTICE_COUNTRIES,
  title = "작업 타임라인",
}: {
  countries?: NoticeCountry[];
  title?: string;
  rows: RegionalNotice[];
  month: string;
  onSelect: (notice: RegionalNotice) => void;
}) {
  const totalDays = daysInMonth(month);
  const tickDays = [...new Set([1, 8, 15, 22, totalDays])];
  const currentParts = Object.fromEntries(
    monthFormatter
      .formatToParts(new Date())
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  const currentMonth = `${currentParts.year}-${currentParts.month}`;
  const today = Number(dayFormatter.format(new Date()));
  const todayLeft = timelinePosition(today, totalDays);

  return (
    <section className="regional-notice-timeline-panel">
      <header>
        <h2>{monthLabel(month)} {title}</h2>
        <div className="regional-notice-legend" aria-label="리전 색상">
          {countries.map((country) => (
            <span key={country}><i className={`is-${country.toLowerCase()}`} />{country === "COMMON" ? "Common" : country}</span>
          ))}
        </div>
      </header>

      <div className="regional-notice-timeline-scroll" role="region" aria-label={`월간 ${title}`} tabIndex={0}>
        <div className="regional-notice-timeline">
          <div className="regional-notice-axis-label">REGION / CLUSTER</div>
          <div className="regional-notice-axis">
            {tickDays.map((day) => (
              <span
                key={day}
                style={{ left: `${timelinePosition(day, totalDays)}%` }}
              >
                {day}일
              </span>
            ))}
          </div>

          {countries.map((country) => {
            const countryRows = rows.filter((notice) => notice.country_code === country);
            const { positioned, levels } = positionRows(countryRows, totalDays);
            return (
              <div className="regional-notice-timeline-row" key={country}>
                <div className={`regional-notice-lane-label is-${country.toLowerCase()}`}>
                  <i />
                  <div><strong>{country === "COMMON" ? "공통" : country}</strong><span>{COUNTRY_LABELS[country]}</span></div>
                  <small>{countryRows.length}</small>
                </div>
                <div className="regional-notice-lane" style={{ height: `${20 + levels * timelineRowHeight}px` }}>
                  {tickDays.map((day) => (
                    <i
                      className="regional-notice-gridline"
                      key={day}
                      style={{ left: `${timelinePosition(day, totalDays)}%` }}
                    />
                  ))}
                  {currentMonth === month && (
                    <i className="regional-notice-today-line" style={{ left: `${todayLeft}%` }}>
                      <span>TODAY</span>
                    </i>
                  )}
                  {!countryRows.length && <EmptyLane />}
                  {positioned.map(({ notice, left, level }) => (
                    <button
                      type="button"
                      className={`regional-notice-timeline-card is-${country.toLowerCase()}`}
                      style={{
                        left: `${left}%`,
                        top: `${18 + level * timelineRowHeight}px`,
                        width: `${timelineCardWidth}%`,
                      }}
                      onClick={() => onSelect(notice)}
                      title={`${notice.region_name} · ${notice.title} · ${noticeSchedule(notice)}`}
                      key={notice.id}
                    >
                      <span>{notice.category}</span>
                      <strong>{notice.title}</strong>
                      <time>{timelineDateFormatter.format(new Date(notice.scheduled_at)).replaceAll("-", ".")}</time>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function TodayNotices({
  rows,
  onSelect,
}: {
  rows: RegionalNotice[];
  onSelect: (notice: RegionalNotice) => void;
}) {
  return (
    <section className="regional-notice-today-panel">
      <header>
        <h2>오늘 작업 공지</h2>
        <strong>{rows.length}건</strong>
      </header>
      <div className="regional-notice-today-columns">
        {NOTICE_COUNTRIES.map((country) => {
          const countryRows = rows.filter((notice) => notice.country_code === country);
          return (
            <section className={`regional-notice-today-country is-${country.toLowerCase()}`} key={country}>
              <header><div><i /><strong>{country === "COMMON" ? "공통" : country}</strong><span>{COUNTRY_LABELS[country]}</span></div><b>{countryRows.length}</b></header>
              <div>
                {countryRows.length ? countryRows.map((notice) => (
                  <button type="button" onClick={() => onSelect(notice)} key={notice.id}>
                    <time>{noticeSchedule(notice, false)}</time>
                    <span>{notice.category}</span>
                    <strong>{notice.title}</strong>
                    <p>{notice.content}</p>
                    <footer><small>{notice.region_name} · {notice.author}</small><Icon name="chevron" size={13} /></footer>
                  </button>
                )) : <div className="regional-notice-today-empty">오늘 등록된 작업이 없습니다.</div>}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}

export function scheduleDateTime(value: string) {
  const date = new Date(value);
  return `${dateFormatter.format(date)} ${timeFormatter.format(date)}`;
}

export function noticeSchedule(notice: RegionalNotice, showStartDate = true) {
  const start = new Date(notice.scheduled_at);
  const startLabel = showStartDate ? scheduleDateTime(notice.scheduled_at) : timeFormatter.format(start);
  if (!notice.scheduled_end_at) return `${startLabel} KST`;

  const end = new Date(notice.scheduled_end_at);
  const sameDay = dateFormatter.format(start) === dateFormatter.format(end)
    && monthFormatter.format(start) === monthFormatter.format(end);
  const endLabel = sameDay ? timeFormatter.format(end) : scheduleDateTime(notice.scheduled_end_at);
  return `${startLabel} ~ ${endLabel} KST`;
}
