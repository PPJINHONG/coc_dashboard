import { PersonAvatar } from "../../shared/components/ProfileAvatar";
import "../../shared/components/RegionalPageHeading.css";
import { useCallback, useEffect, useState } from "react";
import type { FeaturePageProps } from "../../shared/feature";
import { sectionRows } from "../../shared/api/operations";
import { ApiError } from "../../shared/api/client";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Icon from "../../shared/components/Icon";
import Modal from "../../shared/components/Modal";
import { regionalInput } from "../../shared/regionalTime";
import {
  createRequest,
  deleteRequest,
  getRequest,
  listRequests,
  updateRequest,
  type RegionalRequest,
  type RegionalRequestInput,
} from "./api";
import RequestComments from "./RequestComments";
import useMediaQuery from "../../shared/useMediaQuery";
import RequestDetail, { type DetailPatch } from "./RequestDetail";
import RequestForm from "./RequestForm";
import RequestList from "./RequestList";
import RequestTitle from "./RequestTitle";
import RequestSchedule from "./RequestSchedule";


type FormMode = "create" | "content" | "assignment" | null;
const KST = "Asia/Seoul";

function dateTime(value: string, timeZone = KST) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

function dayKey(value: string | Date) {
  return regionalInput(value, "KR").slice(0, 10);
}

export default function RegionalRequestsPage({ snapshot, user, setDirty, view }: FeaturePageProps) {
  const [tickets, setTickets] = useState<RegionalRequest[]>([]);
  const [selected, setSelected] = useState<RegionalRequest | null>(null);
  const [editUpdatedAt, setEditUpdatedAt] = useState("");
  const [mode, setMode] = useState<FormMode>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [linkError, setLinkError] = useState("");
  const [formDirty, setFormDirty] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const names = [...new Set(sectionRows(snapshot, "staff").map(person => String(person.staff_name ?? "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "ko"));
  const desktop = useMediaQuery("screen and (width > 800px)");
  const canWrite = Boolean(user);
  const requestedDate = selected ? dayKey(selected.requested_at) : "";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const rows = await listRequests(snapshot.month);
      setTickets(rows);
      setSelected((current) => current ? rows.find((row) => row.id === current.id) ?? current : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "요청 작업 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [snapshot.month]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => setDirty(false), [setDirty]);
  useEffect(() => {
    setLinkError("");
    const match = /^request-([1-9]\d*)$/.exec(view ?? "");
    if (!match) return;
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id)) return;

    let active = true;
    getRequest(id).then(
      (ticket) => { if (active) setSelected(ticket); },
      (cause: unknown) => {
        if (!active) return;
        setLinkError(cause instanceof ApiError && cause.status === 404
          ? "링크에 해당하는 요청 작업이 없습니다."
          : "링크의 요청 작업을 불러오지 못했습니다.");
      },
    );
    return () => { active = false; };
  }, [view]);

  function dirty(value: boolean) {
    setFormDirty(value);
    setDirty(value);
  }

  function closeModal() {
    if (formDirty && !window.confirm("입력 중인 내용을 취소하시겠습니까?")) return;
    setSelected(null);
    setMode(null);
    setConfirmDelete(false);
    dirty(false);
  }

  async function save(values: RegionalRequestInput) {
    if (mode === "create") {
      const response = await createRequest(values);
      setSelected(response.row);
    } else if (selected) {
      const { status: nextStatus, ...contentValues } = values;
      const payload: Partial<RegionalRequestInput> = mode === "assignment"
        ? { assignee_regions: values.assignee_regions, assignee_name: values.assignee_name }
        : contentValues;
      if (nextStatus !== selected.status) payload.status = nextStatus;
      try {
        const response = await updateRequest(selected.id, editUpdatedAt, payload);
        setSelected(response.row);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 409) await load();
        throw cause;
      }
    }
    setMode(null);
    dirty(false);
    await load();
  }

  async function remove() {
    if (!selected) return;
    setDeleting(true);
    setError("");
    try {
      await deleteRequest(selected.id, selected.updated_at);
      setSelected(null);
      setConfirmDelete(false);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "요청 작업을 삭제하지 못했습니다.");
    } finally {
      setDeleting(false);
    }
  }

  function openEdit(editMode: "content" | "assignment") {
    if (!selected) return;
    setConfirmDelete(false);
    setEditUpdatedAt(selected.updated_at);
    setMode(editMode);
  }

  function updateCommentCount(ticketId: number, comment_count: number) {
    const update = (ticket: RegionalRequest) => ticket.id === ticketId ? { ...ticket, comment_count } : ticket;
    setTickets((current) => current.map(update));
    setSelected((current) => current && update(current));
  }

  async function changeAssignment(patch: DetailPatch) {
    if (!selected?.can_update_assignment) return;
    try {
      const { row } = await updateRequest(selected.id, selected.updated_at, patch);
      setSelected(current => current?.id === row.id ? row : current);
      setTickets(current => current.map(ticket => ticket.id === row.id ? row : ticket));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) await load();
      throw cause;
    }
  }

  const actions = selected && (
    <div className="regional-request-detail-actions">
      {(selected.can_edit_content || selected.can_update_assignment) && <button className="btn" onClick={() => openEdit(selected.can_edit_content ? "content" : "assignment")}>수정</button>}
      {selected.can_delete && <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>삭제</button>}
    </div>
  );
  const confirmation = selected && confirmDelete && (
    <div className="regional-request-delete-confirm" role="alert">
      <div><strong>이 요청 작업을 삭제할까요?</strong><span>본문 이미지, 담당 정보, 코멘트도 함께 삭제됩니다.</span></div>
      <div><button className="btn" onClick={() => setConfirmDelete(false)}>취소</button><button className="btn btn-danger" disabled={deleting} onClick={() => void remove()}>{deleting ? "삭제 중…" : "삭제"}</button></div>
    </div>
  );
  const comments = selected && (
    <RequestComments viewer={desktop ? user : undefined} key={selected.id} ticketId={selected.id} canWrite={canWrite} formatDate={dateTime}
      onCreated={(count) => updateCommentCount(selected.id, count)} />
  );

  return (
    <div className="regional-request-page">
      <header className="regional-request-heading regional-page-heading">
        <h1>요청 작업</h1>
        {canWrite && (
          <button className="btn btn-primary regional-request-create" onClick={() => { setMode("create"); setSelected(null); }}>
            <span aria-hidden="true">＋</span> 요청 작업 생성
          </button>
        )}
      </header>
      {linkError && <ErrorMessage message={linkError} />}

      <RequestList
        desktop={desktop}
        tickets={tickets}
        loading={loading}
        error={error}
        onSelect={(ticket) => { setSelected(ticket); setMode(null); }}
      />

      {mode === "create" && (
        <Modal title="요청 작업 생성" className="regional-request-modal regional-request-form-modal" onClose={closeModal}>
          <RequestForm names={names} mode="create" onSubmit={save} onCancel={closeModal} onDirty={dirty} />
        </Modal>
      )}

      {selected && (
        <Modal
          title={mode ? (mode === "assignment" ? "상태 및 담당 수정" : "요청 작업 수정") : selected.title}
          className={`regional-request-modal ${mode === "assignment" ? "regional-request-assignment-modal" : mode === "content" ? "regional-request-form-modal" : "regional-request-detail-modal"}`}
          closeOnBackdrop={mode !== "content" && mode !== "assignment"}
          onClose={closeModal}
        >
          {mode === "content" || mode === "assignment" ? (
            <RequestForm names={names} mode={mode} ticket={selected} onSubmit={save} onCancel={() => { setMode(null); dirty(false); }} onDirty={dirty} />
          ) : desktop ? (
            <RequestDetail key={selected.id} ticket={selected} actions={actions} confirmation={confirmation}
              today={dayKey(selected.schedule_start) === dayKey(new Date())} names={names} onUpdate={changeAssignment}>
              {comments}
            </RequestDetail>
          ) : (
            <article className="regional-request-detail">
              <header className="regional-request-detail-heading">
                <h2><RequestTitle ticket={selected} /></h2>
                <div className="regional-request-detail-kicker">
                  <div className="request-thread-meta">
                    <span className={`regional-request-status ${selected.status}`}>
                      <Icon name={selected.status === "completed" ? "check" : selected.status === "in_progress" ? "clock" : "work"} size={16} />
                      {selected.status_label}
                    </span>
                    {dayKey(selected.schedule_start) === dayKey(new Date()) && <span className="request-today-label">오늘</span>}
                    <span>요청자 <b><PersonAvatar name={selected.requester} value={selected.requester_avatar} />{selected.requester}</b></span>
                    <time dateTime={requestedDate}>{requestedDate}</time>
                  </div>
                  {actions}
                </div>
              </header>

              {confirmation}

              <nav className="request-thread-nav" aria-label="요청 작업 바로가기">
                <button type="button" onClick={event => event.currentTarget.closest("article")?.scrollIntoView()}>
                  <Icon name="work" size={16} /> 작업 내용 <span>{selected.comment_count}</span>
                </button>
                {selected.can_update_assignment && (
                  <button type="button" onClick={() => openEdit("assignment")}>
                    <Icon name="refresh" size={16} /> 상태 변경
                  </button>
                )}
              </nav>
              <div className="request-layout">
                <section className="regional-request-content">
                  <header className="regional-request-content-heading">
                    <h3>작업 내용</h3>
                    <div className="request-thread-author"><PersonAvatar name={selected.author_name} value={selected.author_avatar} /><strong>{selected.author_name}</strong> <time>{requestedDate}</time><small>작성자</small></div>
                    <span><Icon name="person" size={15} />작성자 {selected.author_name}</span>
                  </header>
                  <div className="regional-request-rich-content" dangerouslySetInnerHTML={{ __html: selected.content_html }} />
                </section>
                <aside className="request-properties">
                  <section>
                    <h3><Icon name="calendar" size={17} />작업 일정</h3>
                    <RequestSchedule ticket={selected} />
                  </section>
                  <section>
                    <h3><Icon name="globe" size={17} />권역</h3>
                    <dl>
                      <dt>요청권역</dt><dd>{selected.region}</dd>
                      <dt>담당권역</dt><dd>{selected.assignee_regions.join(" · ") || "미지정"}</dd>
                    </dl>
                  </section>
                  <section>
                    <h3><Icon name="users" size={17} />담당자</h3>
                    <span className="request-owner"><PersonAvatar name={selected.assignee_name} value={selected.assignee_avatar} />{selected.assignee_name || "미지정"}</span>
                  </section>
                </aside>
                {comments}
              </div>
            </article>
          )}
        </Modal>
      )}
    </div>
  );
}
