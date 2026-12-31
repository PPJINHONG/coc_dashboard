import { PersonAvatar } from "../../shared/components/ProfileAvatar";
import { useMemo, useState } from "react";
import Icon from "../../shared/components/Icon";
import { regionalInput, REGION_TIME, scheduleZoneLabel, type ScheduleRegion } from "../../shared/regionalTime";
import { NOTICE_COUNTRIES, type NoticeCountry, type RegionalNotice } from "./api";
import "./notice-week.css";

const day = 86400000;
const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const weekdays = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const iso = (value: number) => new Date(value).toISOString().slice(0, 10);
type Region = NoticeCountry | "all";

function weekDays(monday: number, rows: RegionalNotice[], zone: ScheduleRegion) {
  const dates = weekdays.map((name, index) => {
    const date = monday + index * day;
    return { name, date: iso(date), label: dateLabel.format(date) };
  });
  const events = rows.map(notice => {
    const start = regionalInput(notice.scheduled_at, zone);
    const end = notice.scheduled_end_at && regionalInput(notice.scheduled_end_at, zone);
    const date = start.slice(0, 10);
    const endDay = end && end.slice(0, 10) !== date ? dateLabel.format(Date.parse(end.slice(0, 10))) + " " : "";
    const time = start.slice(11) + (end ? " – " + endDay + end.slice(11) : "");
    return { date, time, notice };
  }).sort((a, b) => Date.parse(a.notice.scheduled_at) - Date.parse(b.notice.scheduled_at) || a.notice.id - b.notice.id);
  return dates.map(day => ({ ...day, events: events.filter(event => event.date === day.date) }));
}

export default function NoticeWeek({ month, changeMonth, rows, now, zone, onZone, region, onRegion, onSelect, loading }: {
  month: string;
  zone: ScheduleRegion;
  onZone: (zone: ScheduleRegion) => void;
  changeMonth: (month: string) => void;
  rows: RegionalNotice[];
  now: number;
  region: Region;
  onRegion: (region: Region) => void;
  onSelect: (notice: RegionalNotice) => void;
  loading: boolean;
}) {
  const today = regionalInput(new Date(now), zone).slice(0, 10);
  const [focus, setFocus] = useState("");
  const anchor = Date.parse([focus, today].find(date => date.startsWith(month)) ?? month + "-01");
  const monday = anchor - ((new Date(anchor).getUTCDay() + 6) % 7) * day;
  const days = useMemo(() => weekDays(monday, rows, zone), [monday, rows, zone]);

  function go(date: string) {
    setFocus(date);
    if (!date.startsWith(month)) changeMonth(date.slice(0, 7));
  }

  return (
    <section className="notice-week" aria-label="주간 작업 캘린더">
      <div className="nw-tools">
        <button className="btn" onClick={() => go(today)}>Today</button>
        {[-1, 1].map(step => (
          <button className="icon-button" key={step} aria-label={step < 0 ? "이전 주" : "다음 주"}
            disabled={loading} onClick={() => go(iso(monday + (step < 0 ? -1 : 7) * day))}>
            <Icon name="chevron" size={15} />
          </button>
        ))}
        <strong aria-live="polite">{dateLabel.format(monday)} — {dateLabel.format(monday + 6 * day)}</strong>
        <div className="nw-actions">
          <label>
            <Icon name="clock" size={15} />
            {scheduleZoneLabel(iso(anchor) + "T12:00", zone)}
            <select aria-label="표시 시간대" value={zone} onChange={e => onZone(e.target.value as ScheduleRegion)}>
              {(["KR", "NA", "EU"] as const).map(key => <option key={key} value={key}>{key} · {REGION_TIME[key].label}</option>)}
            </select>
          </label>
          <label>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 2h14L9.5 8v6l-3-1.5V8z" />
            </svg>
            {region === "all" ? "전체 리전" : region === "COMMON" ? "공통" : region}
            <select aria-label="리전 선택" value={region} onChange={e => onRegion(e.target.value as Region)}>
              <option value="all">전체 리전</option>
              {NOTICE_COUNTRIES.map(code => <option key={code} value={code}>{code === "COMMON" ? "공통" : code}</option>)}
            </select>
          </label>
        </div>
      </div>
      {loading ? <div role="status" className="regional-notice-loading">작업 공지를 불러오고 있습니다…</div> :
        <div className="nw-grid" role="region" aria-label="요일별 작업 일정" tabIndex={0}>
          {days.map(({ date, name, label, events }) => (
            <section key={date} className="nw-day" aria-label={name + " " + label}>
              <h2 className="nw-head" aria-current={date === today ? "date" : undefined}>
                <time dateTime={date}>{name} <strong>{label}</strong></time>
                <span aria-label={events.length + "건"}>{events.length}</span>
              </h2>
              <div className="nw-cards">
                {events.map(({ notice, time }) => (
                  <button key={notice.id} type="button" onClick={() => onSelect(notice)}
                    className={`nw-event is-${notice.country_code.toLowerCase()}`}>
                    <time dateTime={notice.scheduled_at}>{time}</time>
                    <strong>{notice.title}</strong>
                    <span className="nw-summary">{notice.content}</span>
                    <span className="nw-meta">#{notice.id} <i aria-hidden="true">/</i> {notice.category}</span>
                    <span className="nw-footer">
                      <span className="nw-badge">{notice.country_code === "COMMON" ? "공통" : notice.country_code}</span>
                      <PersonAvatar name={notice.author} value={notice.author_avatar} />
                      <span className="nw-author">{notice.author}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>}
    </section>
  );
}
