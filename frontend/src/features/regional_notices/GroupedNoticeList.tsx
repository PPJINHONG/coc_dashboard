import { useState, type ReactNode } from "react";
import Icon from "../../shared/components/Icon";
import StatusMark from "../../shared/components/StatusMark";
import { NOTICE_COUNTRIES, type NoticeCountry, type RegionalNotice } from "./api";
import { compareCreation, noticePeriod, periodNames, periodMarks } from "./NoticeFeed";
import { scheduleDateTime } from "./NoticeTimeline";
import "./grouped-notices.css";

const groups = ["ongoing", "upcoming", "ended"] as const;
const regionName = (country: NoticeCountry) => country === "COMMON" ? "공통" : country;

type Props = {
  rows: RegionalNotice[];
  now: number;
  loading: boolean;
  viewTabs: ReactNode;
  createButton: ReactNode;
  onSelect: (row: RegionalNotice) => void;
};

export default function GroupedNoticeList({ rows, now, loading, viewTabs, createButton, onSelect }: Props) {
  const [region, setRegion] = useState("all");
  const [oldest, setOldest] = useState(false);
  const visible = rows.filter(row => region === "all" || row.country_code === region);
  visible.sort((a, b) => compareCreation(a, b, oldest));
  const grouped: Record<typeof groups[number], RegionalNotice[]> = { ongoing: [], upcoming: [], ended: [] };
  for (const row of visible) grouped[noticePeriod(row, now)].push(row);

  return <section className="notice-groups" aria-label="공지 목록 상태별 보기">
    <div className="ng-tools">
      {viewTabs}
      <label className="ng-filter">
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M2 4h12M4.5 8h7M7 12h2" />
        </svg>
        <select aria-label="리전 필터" value={region} onChange={event => setRegion(event.target.value)}>
          <option value="all">전체 리전</option>
          {NOTICE_COUNTRIES.map(country => <option key={country} value={country}>{regionName(country)}</option>)}
        </select>
        <Icon name="chevron" size={12} />
      </label>
      <button type="button" className="ng-sort" onClick={() => setOldest(!oldest)}
        title={oldest ? "등록일 최신순으로 정렬" : "등록일 오래된순으로 정렬"}>
        <Icon name="sort" size={14} />{oldest ? "오래된순" : "최신순"}
      </button>
      {createButton}
    </div>
    <div className="ng-scroll" aria-busy={loading}>
      {loading ? <p role="status">작업 공지를 불러오고 있습니다…</p> :
        groups.map(status => <NoticeGroup key={status} status={status} rows={grouped[status]} onSelect={onSelect} />)}
    </div>
  </section>;
}

function NoticeGroup({ status, rows, onSelect }: Pick<Props, "rows" | "onSelect"> & { status: typeof groups[number] }) {
  const [expanded, setExpanded] = useState(true);
  return <section className={`ng-section ng-${status}`} aria-label={periodNames[status]}>
    <h2>
      <button className="ng-header" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <StatusMark status={periodMarks[status]} />
        <span lang="en">{periodNames[status]}</span> <span className="ng-count">{rows.length}</span>
        <Icon name="chevron" size={15} />
      </button>
    </h2>
    {expanded && rows.map(row => (
      <button type="button" className="ng-row" key={row.id}
        onClick={() => onSelect(row)} aria-haspopup="dialog">
        <span className="ng-region">{regionName(row.country_code)}</span>
        <span className="ng-number">#{row.id}</span>
        <span className="ng-status" lang="en">
          <StatusMark status={periodMarks[status]} />
          {periodNames[status]}
        </span>
        <span className="ng-title" title={row.title}>{row.title}</span>
        <span className="ng-tag" title={row.category}>{row.category}</span>
        <span className="ng-schedule">
          <time dateTime={row.scheduled_at}>{scheduleDateTime(row.scheduled_at)}</time>
          {row.scheduled_end_at && <> ~ <time dateTime={row.scheduled_end_at}>{scheduleDateTime(row.scheduled_end_at)}</time></>} KST
        </span>
      </button>
    ))}
  </section>;
}
