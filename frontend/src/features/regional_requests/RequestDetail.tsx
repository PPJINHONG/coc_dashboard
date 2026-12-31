import { useState, type ReactNode } from "react";
import ErrorMessage from "../../shared/components/ErrorMessage";
import { PersonAvatar } from "../../shared/components/ProfileAvatar";
import StatusMark from "../../shared/components/StatusMark";
import { regionalInput } from "../../shared/regionalTime";
import { ApiError } from "../../shared/api/client";
import type { RegionalRequest, RequestStatus, AssigneeRegion } from "./api";

const creationDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const labels = {
  open: "Open",
  in_progress: "In Progress",
  completed: "Completed",
};

function WorkTime({
  schedules,
  field,
}: {
  schedules: RegionalRequest["assignee_schedules"];
  field: "start" | "end";
}) {
  return (
    <dd className="request-time-lines">
      {schedules.map((row) => (
        <time key={row.region} dateTime={row[field]}>
          {row[field].slice(0, 16).replace("T", " ")}{" "}
          {field === "start" ? row.start_zone : row.end_zone}
        </time>
      ))}
    </dd>
  );
}

export type DetailPatch = Partial<
  Pick<
    RegionalRequest,
    "requester" | "assignee_name" | "region" | "assignee_regions" | "status"
  >
>;
const regions: AssigneeRegion[] = ["KR", "NA", "EU"];
type Props = {
  ticket: RegionalRequest;
  actions: ReactNode;
  confirmation: ReactNode;
  children: ReactNode;
  today: boolean;
  names: string[];
  onUpdate: (patch: DetailPatch) => Promise<void>;
};

export default function RequestDetail({
  ticket,
  actions,
  confirmation,
  children,
  today,
  names,
  onUpdate,
}: Props) {
  const [changes, setChanges] = useState<DetailPatch>({});
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const draft = { ...ticket, ...changes };
  function change<K extends keyof DetailPatch>(
    key: K,
    value: RegionalRequest[K],
  ) {
    const updated = { ...changes, [key]: value };
    if (JSON.stringify(ticket[key]) === JSON.stringify(value))
      delete updated[key];
    setChanges(updated);
    setError("");
  }
  function toggleEditor() {
    setChanges({});
    setError("");
    setEditing(!editing);
  }
  async function applyChange() {
    if (saving || !Object.keys(changes).length) return;
    setSaving(true);
    setError("");
    try {
      await onUpdate(changes);
      setChanges({});
      setEditing(false);
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 409
          ? "다른 사용자가 먼저 수정했습니다. 최신 내용을 확인한 뒤 다시 선택하세요."
          : cause instanceof Error
            ? cause.message
            : "변경 사항을 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  }

  function staff(field: "requester" | "assignee_name") {
    const value = draft[field];
    return (
      <select
        className="select-picker"
        aria-label={field === "requester" ? "요청자 선택" : "담당자 선택"}
        value={value}
        disabled={saving}
        onChange={(e) => change(field, e.target.value)}
      >
        {field === "assignee_name" && <option value="">미지정</option>}
        {!names.includes(value) && value && (
          <option disabled value={value}>
            {value}
          </option>
        )}
        {names.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    );
  }
  const badge = (
    <span className={`ticket-badge ${ticket.status}`}>
      <StatusMark status={ticket.status} />
      {labels[ticket.status]}
    </span>
  );
  const requester = (
    <>
      <PersonAvatar name={ticket.requester} value={ticket.requester_avatar} />
      {ticket.requester}
    </>
  );
  return (
    <article className="regional-request-detail request-sheet">
      <div className="ticket-heading">
        <h2>
          {ticket.title} <span>#{ticket.ticket_number ?? ticket.id}</span>
        </h2>
        <div>
          {badge}
          <span className="ticket-creator">
            <strong>{ticket.author_name}</strong> created this request
            {ticket.created_at && (
              <> on <time dateTime={ticket.created_at}>{creationDate.format(new Date(ticket.created_at))}</time></>
            )}
          </span>
          {today && <span className="request-today-label">오늘</span>}
        </div>
      </div>
      <div className="request-sheet-main">
        <div className="regional-request-content">
          <div className="regional-request-content-heading">
            {requester}
            <span>
              마지막 수정{" "}
              {regionalInput(ticket.updated_at, "KR").replace("T", " ")} KST
            </span>
          </div>
          <section
            aria-label="작업 내용"
            className="regional-request-rich-content"
            dangerouslySetInnerHTML={{ __html: ticket.content_html }}
          />
          {ticket.images.length > 0 && (
            <section className="request-files">
              <h3>첨부 이미지 ({ticket.images.length})</h3>
              <div>
                {ticket.images.map((image) => (
                  <a
                    key={image.id}
                    href={image.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <img src={image.url} alt="" loading="lazy" />
                    <span>{image.original_name}</span>
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>
        {children}
      </div>
      <aside className="request-status-card" aria-label="작업 상세 정보">
        <div className="ticket-fields">
          <div className="ticket-edit-row">
            <span>요청자</span>
            {ticket.can_update_assignment && (
              <button
                type="button"
                aria-label="상세 정보 수정"
                title="상세 정보 수정"
                aria-expanded={editing}
                disabled={saving || Boolean(confirmation)}
                onClick={toggleEditor}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 21l5-1L21 7a2.83 2.83 0 0 0-4-4L4 16zM14 6l4 4" />
                </svg>
              </button>
            )}
          </div>
          {editing && ticket.can_edit_content ? (
            staff("requester")
          ) : (
            <div className="ticket-person">{requester}</div>
          )}
          <dl>
            <dt>담당자</dt>
            <dd>
              {editing ? (
                staff("assignee_name")
              ) : ticket.assignee_name ? (
                <>
                  <PersonAvatar
                    name={ticket.assignee_name}
                    value={ticket.assignee_avatar}
                  />
                  {ticket.assignee_name}
                </>
              ) : (
                "미지정"
              )}
            </dd>
            <dt>상태</dt>
            <dd>
              {editing ? (
                <div className="request-status-value">
                  <StatusMark status={draft.status} />
                  <select
                    aria-label="작업 상태"
                    className="select-picker"
                    disabled={saving}
                    value={draft.status}
                    onChange={(e) =>
                      change("status", e.target.value as RequestStatus)
                    }
                  >
                    {Object.entries(labels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                badge
              )}
            </dd>
            <dt>요청 권역</dt>
            <dd>
              {editing && ticket.can_edit_content ? (
                <select
                  className="select-picker"
                  aria-label="요청 권역"
                  value={draft.region}
                  disabled={saving}
                  onChange={(e) =>
                    change("region", e.target.value as AssigneeRegion)
                  }
                >
                  {regions.map((region) => (
                    <option key={region}>{region}</option>
                  ))}
                </select>
              ) : (
                ticket.region
              )}
            </dd>
            <dt>담당 권역</dt>
            <dd>
              {editing ? (
                <div
                  className="ticket-regions"
                  role="group"
                  aria-label="담당 권역"
                >
                  {regions.map((region) => {
                    const active = draft.assignee_regions.includes(region);
                    return (
                      <button
                        type="button"
                        key={region}
                        disabled={saving}
                        aria-pressed={active}
                        onClick={() =>
                          change(
                            "assignee_regions",
                            active
                              ? draft.assignee_regions.filter(
                                  (r) => r !== region,
                                )
                              : [...draft.assignee_regions, region],
                          )
                        }
                      >
                        {region}
                      </button>
                    );
                  })}
                </div>
              ) : (
                ticket.assignee_regions.join(" · ") || "미지정"
              )}
            </dd>
          </dl>
          {error && <ErrorMessage message={error} />}
          {editing && (
            <div className="ticket-save">
              <button className="btn" disabled={saving} onClick={toggleEditor}>
                취소
              </button>
              <button
                className="btn btn-primary"
                disabled={
                  saving ||
                  !Object.keys(changes).length ||
                  Boolean(confirmation)
                }
                onClick={applyChange}
              >
                {saving ? "저장 중…" : "저장"}
              </button>
            </div>
          )}
        </div>
        <section>
          <h3>작업 일정</h3>
          <dl>
            <dt>요청일</dt>
            <dd>{regionalInput(ticket.requested_at, "KR").slice(0, 10)}</dd>
            <dt>시작</dt>
            <WorkTime schedules={ticket.assignee_schedules} field="start" />
            <dt>종료</dt>
            <WorkTime schedules={ticket.assignee_schedules} field="end" />
          </dl>
        </section>
      </aside>
      {(ticket.can_edit_content ||
        ticket.can_update_assignment ||
        ticket.can_delete) && (
        <div className="request-sheet-toolbar">
          {confirmation || (
            <fieldset disabled={saving || editing}>{actions}</fieldset>
          )}
        </div>
      )}
    </article>
  );
}
