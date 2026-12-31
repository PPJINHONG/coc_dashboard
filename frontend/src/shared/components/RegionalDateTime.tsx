import "./RegionalDateTime.css";
import { useRef, useState } from "react";
import Icon from "./Icon";
import { regionalInput, scheduleZoneLabel, type ScheduleRegion } from "../regionalTime";

const pad = (n: number) => String(n).padStart(2, "0");

export default function RegionalDateTime({ label, value, fallback, region, original, dateOnly = false, timeOnly = false, triggerId, clearable, onChange }: {
  label: string;
  value: string;
  fallback?: string;
  dateOnly?: boolean;
  timeOnly?: boolean;
  triggerId?: string;
  clearable?: boolean;
  region: ScheduleRegion;
  original?: string;
  onChange: (value: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const today = regionalInput(new Date(), region).slice(0, 10);
  const initial = timeOnly ? today + "T" + (value || fallback || "00:00") : dateOnly ? (value || today) + "T00:00" : value || fallback || today + "T00:00";
  const [draft, setDraft] = useState(initial);
  const [date, time] = draft.split("T");
  const [hour, minute] = time.split(":");
  const [year, month, day] = date.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();

  function moveMonth(offset: number) {
    const last = new Date(Date.UTC(year, month + offset, 0));
    last.setUTCDate(Math.min(day, last.getUTCDate()));
    setDraft(last.toISOString().slice(0, 10) + "T" + time);
  }

  return (
    <div>
      <label className="regional-picker-field">
        {!triggerId && <span>{label}{!dateOnly && !timeOnly && " · " + scheduleZoneLabel(value, region, original)}</span>}
        <button type="button" id={triggerId} aria-label={triggerId ? label : undefined} className="btn regional-picker-date-trigger" aria-haspopup="dialog" onClick={() => {
          setDraft(initial);
          dialog.current?.showModal();
        }}>
          <Icon name={timeOnly ? "clock" : "calendar"} size={16} />
          {value ? value.replace("T", "  ") : dateOnly ? "날짜 선택" : timeOnly ? "시간 선택" : "날짜와 시간 선택"}
        </button>
      </label>
      <dialog ref={dialog} className="regional-picker-date-dialog" aria-label={label + " 선택"}>
        <strong>{label}{!dateOnly && " · " + scheduleZoneLabel(draft, region, original)}</strong>
        {!timeOnly && <>
        <div className="regional-picker-month">
          <button type="button" className="btn" aria-label="이전 달" onClick={() => moveMonth(-1)}>‹</button>
          <strong aria-live="polite">{year}년 {month}월</strong>
          <button type="button" className="btn" aria-label="다음 달" onClick={() => moveMonth(1)}>›</button>
        </div>
        <div className="regional-picker-days">
          {Array.from("일월화수목금토", name => <span key={name}>{name}</span>)}
          {Array.from({ length: count }, (_, i) => {
            const key = date.slice(0, 8) + pad(i + 1);
            return <button key={key} type="button" style={i === 0 ? { gridColumnStart: first + 1 } : undefined}
              aria-label={key} aria-pressed={key === date} aria-current={key === today ? "date" : undefined}
              onClick={() => setDraft(key + "T" + time)}>{i + 1}</button>;
          })}
        </div>
        </>}
        {!dateOnly && <div className="regional-picker-clock">
          시간
          <select aria-label="시" value={hour} onChange={e => setDraft(date + "T" + e.target.value + ":" + minute)}>
            {Array.from({ length: 24 }, (_, i) => <option key={i}>{pad(i)}</option>)}
          </select>
          :
          <select aria-label="분" value={minute} onChange={e => setDraft(date + "T" + hour + ":" + e.target.value)}>
            {Array.from({ length: 60 }, (_, i) => <option key={i}>{pad(i)}</option>)}
          </select>
        </div>}
        <div className="regional-picker-date-actions">
          {!timeOnly && <button type="button" className="btn" onClick={() => setDraft(today + "T" + time)}>오늘</button>}
          {clearable && <button type="button" className="btn" onClick={() => {
            onChange("");
            dialog.current?.close();
          }}>비우기</button>}
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>취소</button>
          <button type="button" className="btn btn-primary" onClick={() => {
            onChange(timeOnly ? time : dateOnly ? date : draft);
            dialog.current?.close();
          }}>확인</button>
        </div>
      </dialog>
    </div>
  );
}
