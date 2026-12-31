import { PersonAvatar } from "../../shared/components/ProfileAvatar";
import StatusMark from "../../shared/components/StatusMark";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import type { FeaturePageProps } from "../../shared/feature";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Icon from "../../shared/components/Icon";
import Modal from "../../shared/components/Modal";
import {
  createHandover,
  deleteHandover,
  HANDOVER_PRIORITY_LABELS,
  listHandovers,
  updateHandover,
  type HandoverPriority,
  type HandoverRegion,
  type RegionalHandover,
  type RegionalHandoverInput,
} from "./api";
import HandoverForm from "./HandoverForm";

type RegionFilter = "all" | HandoverRegion;
type FormMode = "create" | "edit" | null;

const REGIONS: HandoverRegion[] = ["KR", "EU", "NA"];
const SUMMARY_REGIONS: RegionFilter[] = ["all", ...REGIONS];
const EMPTY_HANDOVERS: RegionalHandover[] = [];
const SORT_FIELDS = [
  ["handover_date", "생성일"],
] as const;
type SortColumn = typeof SORT_FIELDS[number][0];
const collator = new Intl.Collator("ko-KR", { numeric: true });
const PRIORITY_ORDER: Record<HandoverPriority, number> = { high: 0, normal: 1 };
function dateTime(value: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

function monthLabel(value: string) {
  const [year, month] = value.split("-");
  return `${year}년 ${Number(month)}월`;
}

function HandoverBody({ row }: { row: RegionalHandover }) {
  return <>
    {row.priority === "high" && row.report_headline && (
      <div className="handover-highlight-preview"><strong>리포트 하이라이트</strong><p>{row.report_headline}</p></div>
    )}
    <div className="handover-rich-content" dangerouslySetInnerHTML={{ __html: row.content_html }} />
  </>;
}

function textContent(html: string) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  return parsed.body.textContent?.replace(/\s+/g, " ").trim() || "";
}

const cardDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul", month: "short", day: "numeric", year: "numeric",
});

function HandoverCardSummary({ row }: { row: RegionalHandover }) {
  const summary = useMemo(() => textContent(row.content_html), [row.content_html]);
  const date = row.handover_date || row.created_at;
  return (
    <>
      <span className="incident-head">
        <span className="incident-name">
          <strong id={`handover-title-${row.id}`}>{row.title}</strong>
          <span className="incident-state"><StatusMark status={row.status} />{row.status_label}</span>
        </span>
        <span className="incident-region">{row.region}</span>
      </span>
      <span className="incident-meta" id={`handover-meta-${row.id}`}>
        <time dateTime={date}><Icon name="calendar" size={13} />{cardDate.format(new Date(date))}</time>
        <span className="incident-author">
          <PersonAvatar name={row.author_name} value={row.author_avatar} />{row.author_name}
          <span className={`incident-tag ${row.priority}`}>{row.priority_label}</span>
        </span>
      </span>
      {row.priority === "high" && row.report_headline && (
        <span className="incident-headline">{row.report_headline}</span>
      )}
      {summary && <span className="incident-excerpt">{summary}</span>}
      {row.images.length > 0 && <span className="incident-tag incident-images">이미지 {row.images.length}개</span>}
    </>
  );
}

function regionCounts(rows: RegionalHandover[], region: RegionFilter) {
  const scoped = region === "all" ? rows : rows.filter((row) => row.region === region);
  return {
    total: scoped.length,
    active: scoped.filter((row) => row.status !== "completed").length,
  };
}

export default function RegionalHandoversPage({ snapshot, user, refresh, setDirty, setBusy }: FeaturePageProps) {
  const month = snapshot.month;
  const [listing, setListing] = useState<{ month: string; rows: RegionalHandover[] } | null>(null);
  const requestId = useRef(0);
  const [region, setRegion] = useState<RegionFilter>("all");
  const [reportFilter, setReportFilter] = useState<"all" | HandoverPriority>("all");
  const [sort, setSort] = useState<{ column: SortColumn; direction: "ascending" | "descending" } | null>(null);
  const [mode, setMode] = useState<FormMode>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<RegionalHandover | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const canWrite = Boolean(user);
  const handovers = useMemo(() => {
    if (listing?.month !== month) return EMPTY_HANDOVERS;
    return listing.rows.filter(row => row.category === "issue");
  }, [listing, month]);
  const recordName = "장애";
  const monthLoading = loading || (listing?.month !== month && !error);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const response = await listHandovers(month);
      if (id === requestId.current) setListing({ month, ...response });
    } catch (cause) {
      if (id === requestId.current) {
        setError(cause instanceof Error ? cause.message : "장애 현황을 불러오지 못했습니다.");
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setExpandedId(null);
    setConfirmDelete(null);
    void load();
    return () => { requestId.current += 1; };
  }, [load]);
  useEffect(() => () => {
    setDirty(false);
    setBusy(false);
  }, [setBusy, setDirty]);

  const visibleHandovers = useMemo(() => {
    const scoped = handovers.filter(row => region === "all" || row.region === region);
    const filtered = scoped.filter(row => reportFilter === "all" || row.priority === reportFilter);
    return filtered.sort((left, right) => {
        if (sort && sort.column === "handover_date") {
          const difference = collator.compare(left[sort.column], right[sort.column]);
          if (difference) return sort.direction === "ascending" ? difference : -difference;
        }
        const statusDifference = Number(left.status === "completed") - Number(right.status === "completed");
        if (statusDifference) return statusDifference;
        const priorityDifference = PRIORITY_ORDER[left.priority] - PRIORITY_ORDER[right.priority];
        if (priorityDifference) return priorityDifference;
        return new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime();
      });
  }, [reportFilter, handovers, region, sort]);

  function sortBy(column: SortColumn) {
    setSort((current) => ({
      column,
      direction: current?.column === column && current.direction === "ascending" ? "descending" : "ascending",
    }));
  }

  function markDirty(value: boolean) {
    setFormDirty(value);
    setDirty(value);
  }

  function closeForm() {
    if (formDirty && !window.confirm("입력 중인 내용을 취소하시겠습니까?")) return;
    setMode(null);
    setEditing(null);
    markDirty(false);
  }

  async function save(values: RegionalHandoverInput) {
    setBusy(true);
    try {
      if (mode === "edit" && editing) await updateHandover(editing.id, values);
      else await createHandover(values);
      setMode(null);
      setEditing(null);
      markDirty(false);
      await load();
      try {
        await refresh();
      } catch {
        setError("홈 화면 건수를 새로고침하지 못했습니다. 목록의 저장 내용은 반영되었습니다.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: RegionalHandover) {
    setDeleting(row.id);
    setError("");
    setBusy(true);
    try {
      await deleteHandover(row.id, row.updated_at);
      setConfirmDelete(null);
      setExpandedId(null);
      await load();
      try {
        await refresh();
      } catch {
        setError("홈 화면 건수를 새로고침하지 못했습니다. 핸드오버는 삭제되었습니다.");
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) await load();
      setError(cause instanceof Error ? cause.message : "핸드오버를 삭제하지 못했습니다.");
    } finally {
      setDeleting(null);
      setBusy(false);
    }
  }

  function openEdit(row: RegionalHandover) {
    setEditing(row);
    setMode("edit");
    setConfirmDelete(null);
  }

  function renderDetails(row: RegionalHandover) {
    return (
      <div className="handover-card-body">
        <div className="incident-detail-meta">
          <span className="incident-state"><StatusMark status={row.status} />{row.status_label}</span>
          <span>{row.region} · {row.priority_label}</span>
          <time dateTime={row.handover_date}>{row.handover_date}</time>
        </div>
        <HandoverBody row={row} />
        <footer className="handover-card-footer">
          <div>
            <span>Created by <strong><PersonAvatar name={row.author_name} value={row.author_avatar} />{row.author_name}</strong></span>
            <time dateTime={row.created_at}>등록 {dateTime(row.created_at)} KST</time>
            <time dateTime={row.updated_at}>최근 수정 {dateTime(row.updated_at)} KST</time>
          </div>
          <div className="handover-card-actions">

            {row.can_edit && <button className="btn" onClick={() => openEdit(row)}>수정</button>}
            {row.can_delete && <button className="btn btn-danger" onClick={() => setConfirmDelete(row.id)}>삭제</button>}
          </div>
        </footer>
        {confirmDelete === row.id && (
          <div className="handover-delete-confirm" role="alert">
            <div><strong>이 {recordName}를 삭제할까요?</strong><span>본문 이미지도 함께 삭제됩니다.</span></div>
            <div>
              <button className="btn" disabled={deleting === row.id} onClick={() => setConfirmDelete(null)}>취소</button>
              <button className="btn btn-danger" disabled={deleting === row.id} onClick={() => void remove(row)}>
                {deleting === row.id ? "삭제 중…" : "삭제"}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const detail = visibleHandovers.find(row => row.id === expandedId);
  const allCounts = regionCounts(handovers, "all");

  return (
    <div className="handover-page">
      <section className="handover-overview" aria-label="운영 상황 요약">
        <article className="handover-intro-card">
          <header className="handover-intro-heading"><h1 id="handover-page-title">{"장애 현황"}</h1></header>
          <div className="handover-intro-copy">
            <Icon name="layers" size={28} />
            <p>다음 권역이 바로 확인해야 할 이슈와 작업 내용을 공유합니다.</p>
          </div>
          <footer>

            {canWrite && (
              <button className="btn btn-primary handover-create" disabled={monthLoading} onClick={() => { setMode("create"); setEditing(null); }}>
                <span aria-hidden="true">＋</span> {recordName} 등록
              </button>
            )}
          </footer>
        </article>

        {SUMMARY_REGIONS.map((item) => {
          const counts = item === "all" ? allCounts : regionCounts(handovers, item);

          const pending = monthLoading || !listing || listing.month !== month;
          return (
            <button
              type="button"
              key={item}
              className="incident-summary"
              data-region={item}
              aria-pressed={region === item}
              aria-busy={pending}
              disabled={pending}
              onClick={() => setRegion(current => current === item ? "all" : item)}
            >
              <strong>{item === "all" ? "전체 리전" : item} <span>{pending ? "—" : counts.total}</span></strong>
              <span className="incident-totals">
                <span><StatusMark status="in_progress" />진행 중 {pending ? "—" : counts.active}건</span>
                <span><StatusMark status="completed" />완료 {pending ? "—" : counts.total - counts.active}건</span>
              </span>
            </button>
          );
        })}
      </section>

      <section className="handover-list-panel" aria-labelledby="handover-page-title">
        <header className="handover-list-heading">

          <span>{monthLabel(month)} · {monthLoading ? "불러오는 중" : `${visibleHandovers.length}건`}</span>
        </header>

          <div className="handover-sort-controls" role="group" aria-label="장애 현황 필터 및 정렬">
            <div className="incident-filters" role="group" aria-label="리포트 여부">
              {(["all", "high", "normal"] as const).map(value => (
                <button type="button" key={value} aria-pressed={reportFilter === value}
                  onClick={() => setReportFilter(value)}>
                  {value === "all" ? "전체" : HANDOVER_PRIORITY_LABELS[value]}
                </button>
              ))}
            </div>
            {SORT_FIELDS.map(([column, label]) => {
              const direction = sort?.column === column ? sort.direction : undefined;
              const directionLabel = direction === "ascending" ? "오름차순" : "내림차순";
              return (
                <button
                  key={column}
                  type="button"
                  className="handover-sort-button"
                  aria-pressed={direction !== undefined}
                  aria-label={direction ? `${label} 정렬, ${directionLabel}` : `${label} 정렬`}
                  onClick={() => sortBy(column)}
                >
                  {label}
                  {direction ? <span aria-hidden="true">{direction === "ascending" ? "↑" : "↓"}</span> : <Icon name="sort" size={12} />}
                </button>
              );
            })}
          </div>

        {error && <ErrorMessage message={error} />}
        {monthLoading ? (
          <div className="panel handover-empty" role="status">{recordName}를 불러오고 있습니다…</div>
        ) : visibleHandovers.length === 0 ? (
          <div className="panel handover-empty">
            <Icon name="layers" size={30} />
            <strong>{"조건에 맞는 장애가 없습니다."}</strong>
          </div>
        ) : (
          <ul className="handover-list-cards" role="list">
            {visibleHandovers.map((row) => {
              const expanded = expandedId === row.id;
              const titleId = `handover-title-${row.id}`;
              const metaId = `handover-meta-${row.id}`;
              return (
                <li className={`handover-card category-${row.category}`} key={row.id}>
                  <h3 className="handover-card-heading">
                    <button
                      type="button"
                      className="handover-card-toggle"
                      aria-labelledby={titleId}
                      aria-describedby={metaId}
                      aria-haspopup="dialog"
                      data-selected={expanded ? true : undefined}
                      onClick={() => { setExpandedId(expanded ? null : row.id); setConfirmDelete(null); }}
                    >
                      <HandoverCardSummary row={row} />
                    </button>
                  </h3>

                </li>
              );
            })}
          </ul>
        )}
      </section>

      {detail && (
        <Modal title={detail.title} className="incident-drawer" closeOnBackdrop
          onClose={() => {
            if (deleting !== null) return;
            setExpandedId(null);
            setConfirmDelete(null);
          }}>
          {error && <ErrorMessage message={error} />}
          {renderDetails(detail)}
        </Modal>
      )}

      {mode && (
        <Modal
          title={mode === "create" ? `${recordName} 등록` : "장애 수정"}
          className="handover-modal"
          onClose={closeForm}
        >
          <HandoverForm
            incidentOnly
            key={editing?.id ?? "create"}
            handover={editing ?? undefined}
            month={snapshot.month}
            onSubmit={save}
            onCancel={closeForm}
            onDirty={markDirty}
          />
        </Modal>
      )}
    </div>
  );
}
