import RegionalDateTime from "../../shared/components/RegionalDateTime";
import { useState, type FormEvent } from "react";
import { changeScheduleRegion, nextHour, regionalInput, scheduleZoneLabel } from "../../shared/regionalTime";
import { ApiError } from "../../shared/api/client";
import Icon from "../../shared/components/Icon";
import ErrorMessage from "../../shared/components/ErrorMessage";
import type {
  AssigneeRegion,
  RegionalRequest,
  RegionalRequestInput,
  RequestStatus,
} from "./api";
import RichTextEditor from "./RichTextEditor";


const REGIONS: AssigneeRegion[] = ["KR", "NA", "EU"];

type Mode = "create" | "content" | "assignment";

function defaults(): RegionalRequestInput {
  const start = nextHour();
  const end = new Date(start.getTime() + 60 * 60_000);
  return {
    region: "KR",
    title: "",
    content_html: "<p></p>",
    requester: "",
    requested_date: regionalInput(new Date(), "KR").slice(0, 10),
    schedule_start_local: regionalInput(start, "KR"),
    schedule_end_local: regionalInput(end, "KR"),
    status: "open",
    assignee_regions: [],
    assignee_name: "",
  };
}

function fromTicket(ticket: RegionalRequest): RegionalRequestInput {
  return {
    region: ticket.region,
    title: ticket.title,
    content_html: ticket.content_html,
    requester: ticket.requester,
    requested_date: regionalInput(ticket.requested_at, "KR").slice(0, 10),
    schedule_start_local: regionalInput(ticket.schedule_start, ticket.region),
    schedule_end_local: regionalInput(ticket.schedule_end, ticket.region),
    status: ticket.status,
    assignee_regions: ticket.assignee_regions,
    assignee_name: ticket.assignee_name,
  };
}

function StaffSelect({ id, names, value, onChange, disabled = false }: {
  id: string;
  names: string[];
  value: string;
  onChange: (name: string) => void;
  disabled?: boolean;
}) {
  const listed = names.includes(value);
  const placeholder = disabled ? "담당자 미지정" : !names.length ? "등록된 인력 없음"
    : value && !listed ? "인력 현황에서 다시 선택" : "인원 선택";
  return (
    <select id={id} className="select-picker" value={listed ? value : ""} required disabled={disabled}
      onChange={event => onChange(event.target.value)}>
      <option value="" disabled>{placeholder}</option>
      {names.map(name => <option key={name} value={name}>{name}</option>)}
    </select>
  );
}

export default function RequestForm({
  names,
  mode,
  ticket,
  onSubmit,
  onCancel,
  onDirty,
}: {
  names: string[];
  mode: Mode;
  ticket?: RegionalRequest;
  onSubmit: (values: RegionalRequestInput) => Promise<void>;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [values, setValues] = useState(() => ticket ? fromTicket(ticket) : defaults());
  const [unassigned, setUnassigned] = useState(() => !ticket?.assignee_name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const assignmentOnly = mode === "assignment";


  function change<K extends keyof RegionalRequestInput>(key: K, value: RegionalRequestInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    onDirty(true);
  }

  function changeRequestRegion(region: AssigneeRegion) {
    setValues((current) => ({
      ...current, region,
      schedule_start_local: changeScheduleRegion(current.schedule_start_local, current.region, region, ticket?.schedule_start),
      schedule_end_local: changeScheduleRegion(current.schedule_end_local, current.region, region, ticket?.schedule_end),
    }));
    onDirty(true);
  }

  function toggleRegion(value: AssigneeRegion) {
    change(
      "assignee_regions",
      values.assignee_regions.includes(value)
        ? values.assignee_regions.filter((region) => region !== value)
        : [...values.assignee_regions, value],
    );
  }

  function setNoAssignee(checked: boolean) {
    setUnassigned(checked);
    if (checked) change("assignee_name", "");
    else onDirty(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit({ ...values, assignee_name: unassigned ? "" : values.assignee_name });
      onDirty(false);
    } catch (cause) {
      const fieldError = cause instanceof ApiError && Object.values(cause.fieldErrors).flat()[0];
      setError(fieldError || (cause instanceof Error ? cause.message : "요청 작업을 저장하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  }

  const ticketNumber = ticket && <span className="regional-request-ticket-number">#{ticket.ticket_number ?? ticket.id}</span>;
  const startZone = scheduleZoneLabel(values.schedule_start_local, values.region, ticket?.schedule_start);
  const endZone = scheduleZoneLabel(values.schedule_end_local, values.region, ticket?.schedule_end);
  return (
    <form className={`regional-request-form${assignmentOnly ? " is-assignment-only" : ""}`} onSubmit={submit}>
      <fieldset className="request-layout" disabled={saving}>
        {!assignmentOnly && (
          <div className="request-form-main">
            <section className="request-info">
              <h3><Icon name="work" size={17} />요청 정보 {ticketNumber}</h3>
              <label className="request-field">
                <span>제목 *</span>
                <input value={values.title} placeholder="요청할 작업의 제목을 입력하세요" maxLength={200}
                  onChange={(event) => change("title", event.target.value)} required />
              </label>
              <div className="request-origin-fields">
                <label className="request-field">
                  <span>요청권역 *</span>
                  <select className="select-picker" value={values.region} onChange={(event) => changeRequestRegion(event.target.value as AssigneeRegion)} required>
                    {REGIONS.map((region) => <option key={region}>{region}</option>)}
                  </select>
                </label>
                <label className="request-field">
                  <span>요청자 *</span>
                  <StaffSelect id="request-requester" names={names} value={values.requester}
                    onChange={name => change("requester", name)} />
                </label>
                <RegionalDateTime dateOnly label="요청일" region="KR" value={values.requested_date}
                  onChange={value => change("requested_date", value)} />
              </div>
            </section>
            <div className="request-field">
              <span>작업 내용 *</span>
              <RichTextEditor value={values.content_html} disabled={saving} onChange={(value) => change("content_html", value)} />
            </div>
          </div>
        )}
        <div className="request-properties">
          {!assignmentOnly && (
            <section>
              <h3>
                <Icon name="calendar" size={17} />작업 일정
                <span aria-live="polite">{values.region} · {startZone === endZone ? startZone : `${startZone} → ${endZone}`}</span>
              </h3>
              {(["schedule_start_local", "schedule_end_local"] as const).map(key => {
                const start = key === "schedule_start_local";
                const label = start ? "시작 시간" : "종료 시간";
                return (
                  <RegionalDateTime key={key} label={label} region={values.region} value={values[key]}
                    original={start ? ticket?.schedule_start : ticket?.schedule_end}
                    onChange={value => change(key, value)} />
                );
              })}
            </section>
          )}
          <section>
            {!assignmentOnly && <h3><Icon name="users" size={17} />상태 및 담당</h3>}
            <label className="request-field">
              <span>상태 {assignmentOnly && ticketNumber}</span>
              <select className="select-picker" value={values.status} onChange={(event) => change("status", event.target.value as RequestStatus)}>
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </label>
            <fieldset className="request-assignee-regions">
              <legend>담당권역</legend>
              <div className="regional-request-choice-row">
                {REGIONS.map((region) => (
                  <label key={region}>
                    <input type="checkbox" checked={values.assignee_regions.includes(region)} onChange={() => toggleRegion(region)} />
                    {region}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="request-field">
              <div className="regional-request-assignee-label">
                <label htmlFor="request-assignee">담당자</label>
                <label className="regional-request-unassigned">
                  <input type="checkbox" checked={unassigned} onChange={(event) => setNoAssignee(event.target.checked)} />
                  미지정
                </label>
              </div>
              <StaffSelect id="request-assignee" names={names} value={values.assignee_name}
                disabled={unassigned} onChange={name => change("assignee_name", name)} />
            </div>
          </section>
        </div>
      </fieldset>
      {error && <ErrorMessage message={error} />}
      <div className="actions regional-request-form-actions">
        <button type="button" className="btn" disabled={saving} onClick={onCancel}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "저장 중…" : mode === "create" ? "요청 작업 생성" : "변경 저장"}</button>
      </div>
    </form>
  );
}
