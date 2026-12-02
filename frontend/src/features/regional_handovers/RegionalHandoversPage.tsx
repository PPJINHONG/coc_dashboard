import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import type { FeaturePageProps } from "../../shared/feature";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Icon from "../../shared/components/Icon";
import Modal from "../../shared/components/Modal";
import {
  createHandover,
  deleteHandover,
  listHandovers,
  updateHandover,
  type HandoverCategory,
  type HandoverPriority,
  type HandoverRegion,
  type HandoverStatus,
  type RegionalHandover,
  type RegionalHandoverInput,
} from "./api";
import HandoverForm from "./HandoverForm";


type RegionFilter = "all" | HandoverRegion;
type PriorityFilter = "all" | HandoverPriority;
type StatusFilter = "all" | HandoverStatus;
type CategoryFilter = "all" | HandoverCategory;
type FormMode = "create" | "edit" | null;

const REGIONS: HandoverRegion[] = ["KR", "EU", "NA"];
const EMPTY_HANDOVERS: RegionalHandover[] = [];
const LIST_COLUMNS = [
  ["region", "권역"], ["title", "제목"], ["category_label", "구분"],
  ["priority_label", "중요도"], ["status_label", "상태"],
  ["author_name", "작성자"], ["handover_date", "생성일"],
] as const;
type SortColumn = typeof LIST_COLUMNS[number][0];
const collator = new Intl.Collator("ko-KR", { numeric: true });
const PRIORITIES: HandoverPriority[] = ["high", "normal"];
const PRIORITY_LABELS: Record<HandoverPriority, string> = {
  high: "중요",
  normal: "일반",
};
const PRIORITY_ORDER: Record<HandoverPriority, number> = { high: 0, normal: 1 };
const STATUS_LABELS: Record<HandoverStatus, string> = {
  in_progress: "진행 중",
  completed: "완료",
};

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

function HandoverBadges({ row }: { row: RegionalHandover }) {
  return <span className="handover-badges">
    <span className="handover-region">{row.region}</span>
    <span className={`handover-priority ${row.priority}`}><i aria-hidden="true" />{row.priority_label}</span>
    <span className="handover-category">{row.category_label}</span>
    <span className={`handover-status ${row.status}`}>{row.status_label}</span>
  </span>;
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

function regionCounts(rows: RegionalHandover[], region: RegionFilter) {
  const scoped = region === "all" ? rows : rows.filter((row) => row.region === region);
  return {
    total: scoped.length,
    active: scoped.filter((row) => row.status !== "completed").length,
    issues: scoped.filter((row) => row.category === "issue").length,
    notices: scoped.filter((row) => row.category === "notice").length,
    high: scoped.filter((row) => row.priority === "high").length,
    normal: scoped.filter((row) => row.priority === "normal").length,
  };
}

export default function RegionalHandoversPage({ snapshot, user, refresh, setDirty, setBusy }: FeaturePageProps) {
  const month = snapshot.month;
  const [listing, setListing] = useState<{ month: string; rows: RegionalHandover[]; revision: number } | null>(null);
  const requestId = useRef(0);
  const [region, setRegion] = useState<RegionFilter>("all");
  const [priority, setPriority] = useState<PriorityFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ column: SortColumn; direction: "ascending" | "descending" } | null>(null);
  const [mode, setMode] = useState<FormMode>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [largeViewId, setLargeViewId] = useState<number | null>(null);
  const [editing, setEditing] = useState<RegionalHandover | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const canWrite = Boolean(user);
  const handovers = listing?.month === month ? listing.rows : EMPTY_HANDOVERS;
  const revision = listing?.revision ?? snapshot.revision;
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
        setError(cause instanceof Error ? cause.message : "핸드오버 목록을 불러오지 못했습니다.");
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setExpandedId(null);
    setLargeViewId(null);
    setConfirmDelete(null);
    void load();
    return () => { requestId.current += 1; };
  }, [load]);
  useEffect(() => () => {
    setDirty(false);
    setBusy(false);
  }, [setBusy, setDirty]);

  const visibleHandovers = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("ko-KR");
    return handovers
      .filter((row) => region === "all" || row.region === region)
      .filter((row) => priority === "all" || row.priority === priority)
      .filter((row) => statusFilter === "all" || row.status === statusFilter)
      .filter((row) => category === "all" || row.category === category)
      .filter((row) => !normalizedQuery || `${row.title} ${row.report_headline} ${row.author_name} ${textContent(row.content_html)}`.toLocaleLowerCase("ko-KR").includes(normalizedQuery))
      .sort((left, right) => {
        if (sort) {
          const difference = collator.compare(left[sort.column], right[sort.column]);
          if (difference) return sort.direction === "ascending" ? difference : -difference;
        }
        const statusDifference = Number(left.status === "completed") - Number(right.status === "completed");
        if (statusDifference) return statusDifference;
        const priorityDifference = PRIORITY_ORDER[left.priority] - PRIORITY_ORDER[right.priority];
        if (priorityDifference) return priorityDifference;
        return new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime();
      });
  }, [category, handovers, priority, query, region, sort, statusFilter]);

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
      const response = mode === "edit" && editing
        ? await updateHandover(editing.id, revision, values)
        : await createHandover(revision, values);
      setListing((current) => current && { ...current, revision: response.revision });
      setMode(null);
      setEditing(null);
      markDirty(false);
      await load();
      try {
        await refresh();
      } catch {
        setError("홈 화면 건수를 새로고침하지 못했습니다. 목록의 저장 내용은 반영되었습니다.");
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) await load();
      throw cause;
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: RegionalHandover) {
    setDeleting(row.id);
    setError("");
    setBusy(true);
    try {
      const response = await deleteHandover(row.id, revision);
      setListing((current) => current && { ...current, revision: response.revision });
      setConfirmDelete(null);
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

  const allCounts = regionCounts(handovers, "all");
  const largeView = handovers.find((row) => row.id === largeViewId);

  return (
    <div className="handover-page">
      <section className="handover-overview" aria-label="권역별 핸드오버 현황">
        <article className="handover-intro-card">
          <span className="handover-intro-mark" aria-hidden="true"><Icon name="layers" size={40} /></span>
          <div className="handover-intro-copy">
            <h1>권역별 핸드오버</h1>
            <p>다음 권역이 바로 확인해야 할 이슈와 작업 내용을 공유합니다.</p>
          </div>
          <footer>
            <div>
              <span className="handover-total-count">전체 {allCounts.total}건</span>
              <span>미완료 {allCounts.active}건</span>
            </div>
            {canWrite && (
              <button className="btn btn-primary handover-create" disabled={monthLoading} onClick={() => { setMode("create"); setEditing(null); }}>
                <span aria-hidden="true">＋</span> 핸드오버 등록
              </button>
            )}
          </footer>
        </article>

        {REGIONS.map((item) => {
          const counts = regionCounts(handovers, item);
          return (
            <button
              type="button"
              key={item}
              className={`handover-region-card${region === item ? " is-active" : ""}`}
              aria-pressed={region === item}
              onClick={() => setRegion((current) => current === item ? "all" : item)}
            >
              <span className="handover-region-card-head"><span>{item} 핸드오버</span><Icon name="globe" size={17} /></span>
              <strong>{counts.total}<small>건</small></strong>
              <span className="handover-region-active">미완료 <b>{counts.active}</b>건</span>
              <span className="handover-region-breakdown">
                <span>이슈 <b>{counts.issues}</b></span>
                <span>공지 <b>{counts.notices}</b></span>
              </span>
              <span className="handover-region-priorities">
                <span className="high"><i aria-hidden="true" />중요 <b>{counts.high}</b></span>
                <span className="normal"><i aria-hidden="true" />일반 <b>{counts.normal}</b></span>
              </span>
            </button>
          );
        })}
      </section>

      <section className="handover-toolbar" aria-label="핸드오버 필터">
        <div className="handover-priority-filters" role="group" aria-label="중요도 선택">
          <button className={priority === "all" ? "is-active" : ""} onClick={() => setPriority("all")}>전체</button>
          {PRIORITIES.map((item) => (
            <button
              key={item}
              className={`${item}${priority === item ? " is-active" : ""}`}
              onClick={() => setPriority(item)}
            >
              <i aria-hidden="true" />{PRIORITY_LABELS[item]}
            </button>
          ))}
        </div>
        <div className="handover-toolbar-fields">
          <select aria-label="상태 필터" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
            <option value="all">전체 상태</option>
            <option value="in_progress">진행 중</option>
            <option value="completed">완료</option>
          </select>
          <select aria-label="구분 필터" value={category} onChange={(event) => setCategory(event.target.value as CategoryFilter)}>
            <option value="all">전체 구분</option>
            <option value="issue">이슈</option>
            <option value="notice">공지</option>
          </select>
          <label className="handover-search">
            <Icon name="search" size={15} />
            <input aria-label="핸드오버 검색" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="제목, 본문, 작성자 검색" />
          </label>
          <button className="icon-button handover-refresh" aria-label="목록 새로고침" title="목록 새로고침" disabled={monthLoading} onClick={() => void load()}>
            <Icon name="refresh" size={15} />
          </button>
        </div>
      </section>

      <div className="handover-list-heading">
        <h2 id="handover-list-title">핸드오버 목록</h2>
        <span>{monthLabel(month)} · {monthLoading ? "불러오는 중" : `${visibleHandovers.length}건`}</span>
      </div>

      {error && <ErrorMessage message={error} />}
      {monthLoading ? (
        <div className="panel handover-empty" role="status">핸드오버를 불러오고 있습니다…</div>
      ) : visibleHandovers.length === 0 ? (
        <div className="panel handover-empty">
          <Icon name="layers" size={30} />
          <strong>조건에 맞는 핸드오버가 없습니다.</strong>
        </div>
      ) : (
        <div className="handover-list-scroll">
          <table className="handover-list-table" aria-labelledby="handover-list-title">
            <thead>
              <tr>{LIST_COLUMNS.map(([column, label]) => {
                const direction = sort?.column === column ? sort.direction : undefined;
                return (
                  <th key={column} scope="col" aria-sort={direction}>
                    <button type="button" className="handover-column-sort" onClick={() => sortBy(column)}
                      title={`${label} ${direction === "ascending" ? "내림차순" : "오름차순"} 정렬`}>
                      {label}
                      {direction ? <span aria-hidden="true">{direction === "ascending" ? "↑" : "↓"}</span> : <Icon name="sort" size={12} />}
                    </button>
                  </th>
                );
              })}</tr>
            </thead>
            <tbody>
              {visibleHandovers.map((row) => {
                const expanded = expandedId === row.id;
                const bodyId = `handover-body-${row.id}`;
                return (
                  <Fragment key={row.id}>
                    <tr className={`handover-summary-row priority-${row.priority}${expanded ? " is-expanded" : ""}`}>
                      <td className="handover-row-region">{row.region}</td>
                      <th scope="row">
                        <button
                          type="button"
                          className="handover-row-toggle"
                          aria-expanded={expanded}
                          aria-controls={bodyId}
                          onClick={() => { setExpandedId(expanded ? null : row.id); setConfirmDelete(null); }}
                        >
                          <span>{row.title}</span>
                          <Icon name="chevron" size={14} />
                        </button>
                      </th>
                      <td>{row.category_label}</td>
                      <td>{row.priority_label}</td>
                      <td className={`handover-row-status ${row.status}`}>{row.status_label}</td>
                      <td>{row.author_name}</td>
                      <td className="handover-row-date"><time dateTime={row.handover_date}>{row.handover_date}</time></td>
                    </tr>
                    <tr className="handover-detail-row" id={bodyId} hidden={!expanded}>
                      <td colSpan={LIST_COLUMNS.length}>
                        {expanded && (
                          <div className="handover-card-body">
                            <div className="handover-body-tools">
                              <button type="button" className="btn handover-large-button" onClick={() => setLargeViewId(row.id)}>
                                <Icon name="eye" size={15} /> 크게 보기
                              </button>
                            </div>
                            <HandoverBody row={row} />
                            <footer className="handover-card-footer">
                              <div>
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
                                <div><strong>이 핸드오버를 삭제할까요?</strong><span>본문 이미지도 함께 삭제됩니다.</span></div>
                                <div>
                                  <button className="btn" disabled={deleting === row.id} onClick={() => setConfirmDelete(null)}>취소</button>
                                  <button className="btn btn-danger" disabled={deleting === row.id} onClick={() => void remove(row)}>
                                    {deleting === row.id ? "삭제 중…" : "삭제"}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {largeView && (
        <Modal title={largeView.title} className="handover-modal handover-reading-modal" onClose={() => setLargeViewId(null)}>
          <div className="handover-reading-meta">
            <HandoverBadges row={largeView} />
            <time dateTime={largeView.handover_date}>{largeView.handover_date}</time>
            <span>{largeView.author_name}</span>
          </div>
          <HandoverBody row={largeView} />
          <div className="actions"><button type="button" className="btn" onClick={() => setLargeViewId(null)}>닫기</button></div>
        </Modal>
      )}

      {mode && (
        <Modal
          title={mode === "create" ? "핸드오버 등록" : `핸드오버 #${editing?.id} 수정`}
          className="handover-modal"
          onClose={closeForm}
        >
          <HandoverForm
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
