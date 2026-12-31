import StatusMark from "../../shared/components/StatusMark";
import { PersonAvatar } from "../../shared/components/ProfileAvatar";
import { regionalInput, scheduleZoneLabel, type ScheduleRegion } from "../../shared/regionalTime";
import { useState, type ComponentProps } from "react";
import { NoticeActions } from "./NoticeDetail";
import NoticeMenu from "./NoticeMenu";
import { noticeSchedule } from "./NoticeTimeline";
import { attachmentUrl, type RegionalNotice } from "./api";

type FeedProps = Omit<ComponentProps<typeof NoticeActions>, "notice" | "onRequestDelete" | "compact"> & {
  notices: RegionalNotice[];
  onCopy?: (notice: RegionalNotice) => void;
  onRelated: (notice: RegionalNotice) => void;
  rows: RegionalNotice[];
  now: number;
  selected: RegionalNotice | null;
  onRequestDelete: (notice: RegionalNotice) => void;
  onSelect: (notice: RegionalNotice) => void;
};

const creationDate = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});
const kstDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

const shortTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false,
});

function listSchedule(notice: RegionalNotice) {
  const start = new Date(notice.scheduled_at);
  const end = notice.scheduled_end_at && new Date(notice.scheduled_end_at);
  if (!end || kstDay.format(start) === kstDay.format(end)) return noticeSchedule(notice);

  const compact = (date: Date) => `${kstDay.format(date).slice(5).replace("-", "/")} ${shortTime.format(date)}`;
  return `${compact(start)} ~ ${compact(end)} KST`;
}

export function noticePeriod(notice: RegionalNotice, now: number) {
  const start = Date.parse(notice.scheduled_at);
  const ended = notice.scheduled_end_at
    ? now >= Date.parse(notice.scheduled_end_at)
    : kstDay.format(now) > kstDay.format(start);
  return ended ? "ended" : now < start ? "upcoming" : "ongoing";
}

export const periodLabels = { ended: "완료", upcoming: "예정", ongoing: "진행 중" };

const periodNames = { ongoing: "In Progress", upcoming: "Planned", ended: "Completed" };
export const periodMarks = { ongoing: "in_progress", upcoming: "open", ended: "completed" } as const;

function NoticePeriod({ notice, state }: { notice: RegionalNotice; state: ReturnType<typeof noticePeriod> }) {
  const label = periodLabels[state];
  return (
    <span className={`notice-period is-${state}`} role="img" aria-label={label}
      title={`${label} · ${noticeSchedule(notice)}`}>
      <StatusMark status={periodMarks[state]} />
    </span>
  );
}

function NoticeTags({ notice }: { notice: RegionalNotice }) {
  return (
    <span className={`notice-tags is-${notice.country_code.toLowerCase()}`}>
      <span>{notice.country_code === "COMMON" ? "공통" : notice.region_name || notice.country_code}</span>
      <span>{notice.category}</span>
    </span>
  );
}

export default function NoticeFeed({ inline, notices, onRelated, rows, now, selected, onSelect, onRequestDelete, ...actions }: FeedProps & { inline: boolean }) {
  const [sort, setSort] = useState("newest");
  const sorted = [...rows].sort((a, b) => {
    const schedule = Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
    if (sort === "early") return schedule;
    if (sort === "late") return -schedule;
    if (sort === "title") return a.title.localeCompare(b.title, "ko");
    if (sort === "updated") return Date.parse(b.updated_at) - Date.parse(a.updated_at) || b.id - a.id;
    if (!a.created_at !== !b.created_at) return a.created_at ? -1 : 1;
    const created = a.created_at && b.created_at ? Date.parse(a.created_at) - Date.parse(b.created_at) : 0;
    return (created || a.id - b.id) * (sort === "oldest" ? 1 : -1);
  });

  const active = sorted.find(row => row.id === selected?.id) ?? (inline ? sorted[0] : undefined);

  return (
    <div className="notice-split">
      <section className="notice-feed" aria-label="공지 목록">
        <header>
          <span>공지 {rows.length}건</span>
          <select aria-label="공지 목록 정렬" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="newest">최신 등록순</option>
            <option value="oldest">오래된 등록순</option>
            <option value="updated">최근 수정순</option>
            <option value="early">일정 빠른순</option>
            <option value="late">일정 늦은순</option>
            <option value="title">제목순</option>
          </select>
        </header>
        <div className="notice-feed-list">
          {!rows.length && <p className="notice-feed-empty">해당 조건의 작업 공지가 없습니다.</p>}
          {sorted.map(notice => (
            <button key={notice.id} type="button" className="notice-feed-row" aria-pressed={active?.id === notice.id}
              aria-controls={inline ? "notice-preview" : undefined} aria-haspopup={inline ? undefined : "dialog"} disabled={actions.busy} onClick={() => onSelect(notice)}>
              <NoticePeriod notice={notice} state={noticePeriod(notice, now)} />
              <strong className="notice-feed-title">{notice.title}</strong>
              <span className="notice-feed-summary">{notice.content}</span>
              <span className="notice-feed-schedule">{listSchedule(notice)}</span>
              <NoticeTags notice={notice} />
            </button>
          ))}
        </div>
      </section>
      {inline && active && (
        <NoticePreview {...actions} active={active} notices={notices} now={now} onRelated={onRelated}
          confirmDelete={actions.confirmDelete && selected?.id === active.id} onRequestDelete={onRequestDelete} />
      )}
    </div>
  );
}

type PreviewProps = Omit<FeedProps, "rows" | "selected" | "onSelect"> & {
  active: RegionalNotice;
  zone?: ScheduleRegion;
};

export function NoticePreview({ active, notices, now, zone = "KR", onCopy, onRelated, onRequestDelete, ...actions }: PreviewProps) {
  const period = noticePeriod(active, now);
  function schedule(row: RegionalNotice) {
    if (zone === "KR") return noticeSchedule(row);
    return [row.scheduled_at, row.scheduled_end_at].flatMap(value => {
      if (!value) return [];
      const local = regionalInput(value, zone);
      return [local.replace("T", " ") + " " + scheduleZoneLabel(local, zone, value)];
    }).join(" ~ ");
  }

  return (
    <section id="notice-preview" className="notice-preview" aria-label="작업 공지 상세">
      <header>
        <NoticePeriod notice={active} state={period} />
        <div className="notice-heading-text">
          <h2>{active.title}</h2>
          <div><span lang="en">{periodNames[period]}</span> · {active.region_name || active.country_code} · {active.category} · #{active.id}</div>
        </div>
        <span className="notice-preview-schedule">{schedule(active)}</span>
        {actions.confirmDelete ? (
          <NoticeActions {...actions} compact notice={active} onRequestDelete={() => onRequestDelete(active)} />
        ) : (
          <NoticeMenu key={active.id} busy={actions.busy}
            onEdit={active.can_edit ? () => actions.onEdit(active) : undefined}
            onDelete={active.can_delete ? () => onRequestDelete(active) : undefined}
            onCopy={onCopy && (() => onCopy(active))} />
        )}
      </header>
      <div key={active.id} className="notice-preview-scroll" tabIndex={0}>
        <article>
          <div className="notice-content">{active.content}</div>
          <section className="notice-resources notice-files">
            <h3>Attachment</h3>
            {active.attachments?.length ? active.attachments.map(file =>
              <a key={file.id} href={attachmentUrl(active.id, file.id)} download={file.name}>
                <svg className="notice-file-icon" data-ext={file.name.split(".").pop()?.toLowerCase()}
                  viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
                  <path d="M3 1h6l4 4v10H3z M9 1v4h4 M5 8h6 M5 11h6" />
                </svg>
                <strong>{file.name}</strong>
                <small>{file.size >= 1048576 ? Number((file.size / 1048576).toFixed(1)) + " MB"
                  : file.size >= 1024 ? Math.ceil(file.size / 1024) + " KB" : file.size + " B"}</small>
              </a>) : <span>none</span>}
          </section>
          <section className="notice-resources notice-related">
            <h3>Related</h3>
            {notices.filter(row => active.related_ids?.includes(row.id)).map(row =>
              <button type="button" key={row.id} className={`is-${row.country_code.toLowerCase()}`} onClick={() => onRelated(row)}>
                <strong>{row.title}</strong><small>{schedule(row)} · {row.region_name}</small>
              </button>)}
            {active.related_url && <a href={active.related_url} target="_blank" rel="noopener noreferrer">{active.related_url}</a>}
            {!active.related_url && !notices.some(row => active.related_ids?.includes(row.id)) && <span>none</span>}
          </section>
          <footer className="notice-author">
            Created by <strong><PersonAvatar name={active.author} value={active.author_avatar} />{active.author}</strong>
            {active.created_at && <time dateTime={active.created_at}>{creationDate.format(Date.parse(active.created_at))} KST</time>}
          </footer>
        </article>
      </div>
    </section>
  );
}
