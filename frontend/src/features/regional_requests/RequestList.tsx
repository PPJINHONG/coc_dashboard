import { PersonAvatar } from "../../shared/components/ProfileAvatar";
import StatusMark from "../../shared/components/StatusMark";
import { useMemo, useState } from "react";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Icon from "../../shared/components/Icon";
import { regionalInput } from "../../shared/regionalTime";
import type { AssigneeRegion, RegionalRequest, RequestStatus } from "./api";
import RequestSchedule from "./RequestSchedule";
import RequestTitle from "./RequestTitle";

type RegionFilter = "all" | AssigneeRegion;
type StatusFilter = "all" | RequestStatus;

const REGIONS: RegionFilter[] = ["all", "KR", "NA", "EU"];
const STATES: RequestStatus[] = ["open", "in_progress", "completed"];
const STATUSES: StatusFilter[] = ["all", ...STATES];
const REGION_NAMES = { all: "전체 리전", KR: "한국", NA: "북미", EU: "유럽" };
const SUMMARY_LABELS = { open: "대기", in_progress: "진행", completed: "완료" };
const STATUS_LABELS = {
  all: "전체",
  open: "Open",
  in_progress: "In Progress",
  completed: "Completed",
};

function plainContent(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.body.textContent?.replace(/\s+/g, " ").trim() || "첨부 이미지";
}

interface RequestListProps {
  desktop: boolean;
  tickets: RegionalRequest[];
  loading: boolean;
  error: string;
  onSelect: (ticket: RegionalRequest) => void;
}

export default function RequestList({ desktop, tickets, loading, error, onSelect }: RequestListProps) {
  const regionNames = desktop ? { all: "All regions", KR: "Korea", NA: "North America", EU: "Europe" } : REGION_NAMES;
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [region, setRegion] = useState<RegionFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [todayOnly, setTodayOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("nearest");
  const today = regionalInput(new Date(), "KR").slice(0, 10);
  const rows = useMemo(() => tickets.map((ticket) => {
    const summary = plainContent(ticket.content_html);
    const searchText = [`#${ticket.ticket_number ?? ticket.id}`, ticket.title, ticket.requester, ticket.assignee_name, summary]
      .join(" ").toLowerCase();
    return { ticket, summary, searchText, date: regionalInput(ticket.schedule_start, "KR").slice(0, 10) };
  }), [tickets]);

  const search = query.trim().toLowerCase();
  const matching = rows.filter((row) => row.searchText.includes(search));
  const byRegion = (value: RegionFilter) => value === "all"
    ? matching
    : matching.filter(({ ticket }) => ticket.assignee_regions.includes(value));
  const regionRows = byRegion(region);
  const todayRows = regionRows.filter((row) => row.date === today);
  const filtered = todayOnly ? todayRows : regionRows;
  const visible = filtered.filter(({ ticket }) => status === "all" || ticket.status === status);
  if (order === "newest") visible.sort((a, b) => b.ticket.id - a.ticket.id);
  if (order === "updated") visible.sort((a, b) => Date.parse(b.ticket.updated_at) - Date.parse(a.ticket.updated_at));

  function clearFilters() {
    setQuery("");
    setRegion("all");
    setStatus("all");
    setTodayOnly(false);
  }

  return (
    <>
      <div className="request-summaries" role="group" aria-label={desktop ? "Filter by assigned region" : "담당권역별 요청 작업 요약 및 필터"} aria-busy={loading}>
        {REGIONS.map((value) => {
          const items = byRegion(value);
          return (
            <button type="button" key={value} data-region={value} aria-pressed={region === value} onClick={() => setRegion(value)}>
              <span className="request-summary-heading">
                {value === "all" ? <Icon name="globe" size={18} /> : <b>{value}</b>}
                {regionNames[value]}
                <strong>{loading ? "–" : items.length}</strong>
              </span>
              <span className="request-summary-states">
                {STATES.map((state) => (
                  <span key={state} title={STATUS_LABELS[state]}>
                    <StatusMark status={state} />
                    {desktop ? STATUS_LABELS[state] : SUMMARY_LABELS[state]}
                    <b>{loading ? "–" : items.filter(({ ticket }) => ticket.status === state).length}</b>
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <div className="request-tools">
        <label className="request-search">
          <Icon name="search" size={18} />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label={desktop ? "Search requests" : "요청 작업 검색"} placeholder={desktop ? "Search by ticket, title, description, requester or assignee" : "티켓 번호, 제목, 내용, 요청자 또는 담당자 검색"} />
        </label>
        <button className="btn request-today" aria-pressed={todayOnly} onClick={() => setTodayOnly(!todayOnly)}>
          <Icon name="calendar" size={16} /> {desktop ? "Today" : "오늘 작업"} <span className="request-count">{todayRows.length}</span>
        </button>
        <label className="request-sort">
          <Icon name="sort" size={16} />
          <select aria-label={desktop ? "Sort requests" : "요청 작업 정렬"} value={order} onChange={(event) => setOrder(event.target.value)}>
            <option value="nearest">{desktop ? "Nearest first" : "가까운 일정순"}</option>
            <option value="newest">{desktop ? "Newest first" : "최근 등록순"}</option>
            <option value="updated">{desktop ? "Recently updated" : "최근 수정순"}</option>
          </select>
          <Icon name="chevron" size={13} />
        </label>
      </div>

      <section className="request-list" aria-label="요청 작업 목록" aria-busy={loading}>
        <div className="request-list-header">
          <div className="request-status-tabs" role="group" aria-label={desktop ? "Filter by status" : "상태 선택"}>
            {STATUSES.map((value) => (
              <button key={value} aria-pressed={status === value} onClick={() => setStatus(value)}>
                {value !== "all" && <StatusMark status={value} />}
                {desktop && value === "all" ? "All" : STATUS_LABELS[value]}
                <span className="request-count">
                  {value === "all" ? filtered.length : filtered.filter(({ ticket }) => ticket.status === value).length}
                </span>
              </button>
            ))}
          </div>
          <span>요청권역 <Icon name="arrow" size={14} /> 담당권역</span>
          <span>작업 일정</span>
          <span className="request-list-requester">요청자</span>
          <span>담당자</span>
          <span>{desktop ? "Comments" : "코멘트"}</span>
        </div>

        {error && <ErrorMessage message={error} />}
        {loading ? (
          <div className="regional-request-empty" role="status">요청 작업을 불러오고 있습니다…</div>
        ) : visible.length === 0 ? (
          <div className="regional-request-empty">
            <Icon name={tickets.length ? "search" : "work"} size={28} />
            <strong>{tickets.length ? "조건에 맞는 요청 작업이 없습니다." : "등록된 요청 작업이 없습니다."}</strong>
            {tickets.length > 0 && <button className="btn" onClick={clearFilters}>{desktop ? "Reset filters" : "필터 초기화"}</button>}
          </div>
        ) : visible.map(({ ticket, summary, date }) => (
          <button
            type="button"
            className="request-row"
            key={ticket.id}
            aria-current={currentId === ticket.id ? "true" : undefined}
            aria-haspopup="dialog"
            onClick={() => {
              setCurrentId(ticket.id);
              onSelect(ticket);
            }}
          >
            <span className="request-row-main">
              <StatusMark status={ticket.status} />
              <span className="request-row-title">
                <RequestTitle ticket={ticket} />
                {date === today && <span className="request-today-label">오늘</span>}
              </span>
              <span className="request-row-description">
                <span className={`request-state-text ${ticket.status}`}>{STATUS_LABELS[ticket.status]}</span>
                <span className="request-row-requester-inline"><PersonAvatar name={ticket.requester} value={ticket.requester_avatar} />{ticket.requester} 요청</span>
                <span>{summary}</span>
              </span>
            </span>
            <span className="request-row-route">
              <span aria-label={`요청권역 ${ticket.region}`}>{ticket.region}</span>
              <Icon name="arrow" size={15} />
              <span aria-label={`담당권역 ${ticket.assignee_regions.join(", ") || "미지정"}`}>
                {ticket.assignee_regions.join(" · ") || "미지정"}
              </span>
            </span>
            <RequestSchedule ticket={ticket} />
            <span className="request-row-people">
              <span className="request-row-requester" title={`요청자 ${ticket.requester}`} aria-label={`요청자 ${ticket.requester}`}>
                <PersonAvatar name={ticket.requester} value={ticket.requester_avatar} />
                <span>{ticket.requester}</span>
              </span>
              <span className="request-row-assignee">
                {ticket.assignee_name
                  ? <PersonAvatar name={ticket.assignee_name} value={ticket.assignee_avatar} />
                  : <Icon name="person" size={15} />}
                <span>{ticket.assignee_name || "미지정"}</span>
              </span>
            </span>
            <span className="request-row-comments" aria-label={desktop ? `Comments: ${ticket.comment_count}` : `코멘트 ${ticket.comment_count}개`}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3 2h10a1.5 1.5 0 0 1 1.5 1.5V10a1.5 1.5 0 0 1-1.5 1.5H7L3.5 14v-2.5H3A1.5 1.5 0 0 1 1.5 10V3.5A1.5 1.5 0 0 1 3 2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              </svg>
              {ticket.comment_count}
            </span>
          </button>
        ))}
      </section>
    </>
  );
}
