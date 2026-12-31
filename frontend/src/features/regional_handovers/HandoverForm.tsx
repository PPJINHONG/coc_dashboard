import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/client";
import ErrorMessage from "../../shared/components/ErrorMessage";
import RegionalDateTime from "../../shared/components/RegionalDateTime";
import Modal from "../../shared/components/Modal";
import { regionalInput } from "../../shared/regionalTime";
import { HANDOVER_PRIORITY_LABELS } from "./api";
import type {
  HandoverCategory,
  HandoverPriority,
  HandoverRegion,
  HandoverStatus,
  RegionalHandover,
  RegionalHandoverInput,
} from "./api";
import RichTextEditor from "./RichTextEditor";


function initialValues(month: string, handover?: RegionalHandover): RegionalHandoverInput {
  if (handover) {
    return {
      region: handover.region,
      priority: handover.priority,
      status: handover.status,
      category: handover.category,
      handover_date: handover.handover_date,
      title: handover.title,
      report_headline: handover.report_headline,
      content_html: handover.content_html,
    };
  }
  const today = regionalInput(new Date(), "KR").slice(0, 10);
  return {
    region: "KR",
    priority: "normal",
    status: "in_progress",
    category: "issue",
    handover_date: today.startsWith(month) ? today : `${month}-01`,
    title: "",
    report_headline: "",
    content_html: "<p></p>",
  };
}

export default function HandoverForm({
  incidentOnly,
  handover,
  month,
  onSubmit,
  onCancel,
  onDirty,
}: {
  incidentOnly: boolean;
  handover?: RegionalHandover;
  month: string;
  onSubmit: (values: RegionalHandoverInput) => Promise<void>;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [values, setValues] = useState(() => initialValues(month, handover));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showReportNotice, setShowReportNotice] = useState(false);
  const highlightRef = useRef<HTMLInputElement>(null);
  const dateLabel = incidentOnly ? "장애일자" : "생성일";
  const reportMonth = incidentOnly ? "장애일자가 속한 월" : "생성일이 속한 월";
  const isImportant = values.priority === "high";
  const highlightRequired = !handover || handover.priority !== "high" || Boolean(handover.report_headline);

  function change<K extends keyof RegionalHandoverInput>(key: K, value: RegionalHandoverInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    onDirty(true);
  }

  function changeCategory(category: HandoverCategory) {
    setValues((current) => ({
      ...current,
      category,
      priority: category === "notice" ? "normal" : current.priority,
    }));
    onDirty(true);
  }

  function changePriority(priority: HandoverPriority) {
    change("priority", priority);
    if (priority === "high") setShowReportNotice(true);
  }

  function closeReportNotice() {
    setShowReportNotice(false);
    requestAnimationFrame(() => highlightRef.current?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (incidentOnly && handover?.category === "notice") {
        setError("이 화면에서는 장애만 수정할 수 있습니다.");
        return;
      }
      await onSubmit(incidentOnly ? { ...values, category: "issue" } : values);
      onDirty(false);
    } catch (cause) {
      const fieldError = cause instanceof ApiError && Object.values(cause.fieldErrors).flat()[0];
      setError(fieldError || (cause instanceof Error ? cause.message : "핸드오버를 저장하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  }

  const titleField = (
    <label className="handover-form-title">
      <span>제목</span>
      <input
        value={values.title}
        maxLength={200}
        placeholder={incidentOnly ? "장애 제목을 입력하세요." : "다음 권역에 전달할 핵심 내용을 입력하세요."}
        onChange={(event) => change("title", event.target.value)}
        required
      />
    </label>
  );
  const contentField = (
    <div className="handover-content-field">
      <span>상세 내용</span>
      <RichTextEditor required={incidentOnly} value={values.content_html} onChange={(value) => change("content_html", value)} disabled={saving} />
    </div>
  );

  const incidentInfo = incidentOnly && (
    <section className="incident-info">
      <h3>장애 정보</h3>
      {titleField}
      {contentField}
    </section>
  );

  return <>
    <form className="handover-form" onSubmit={submit}>
      <fieldset disabled={saving}>
        {handover && incidentInfo}
        <div className="handover-form-grid">
          {incidentOnly && handover && <h3>발생 정보 및 상태</h3>}
          {incidentOnly ? (
            <RegionalDateTime dateOnly label={dateLabel} region="KR" value={values.handover_date}
              onChange={date => change("handover_date", date)} />
          ) : (
            <label>
              <span>{dateLabel}</span>
              <input type="date" value={values.handover_date} onChange={(event) => change("handover_date", event.target.value)} required />
            </label>
          )}
          <label>
            <span>{incidentOnly ? "리전" : "권역"}</span>
            <select className="select-picker" value={values.region} onChange={(event) => change("region", event.target.value as HandoverRegion)}>
              <option value="KR">KR</option>
              <option value="EU">EU</option>
              <option value="NA">NA</option>
            </select>
          </label>
          {!incidentOnly && <label>
            <span>구분</span>
            <select className="select-picker" value={values.category} onChange={(event) => changeCategory(event.target.value as HandoverCategory)}>
              <option value="issue">장애</option>
              <option value="notice">공지</option>
            </select>
          </label>}
          <label>
            <span>{incidentOnly ? "리포트 여부" : "중요도"}</span>
            <select className="select-picker" value={values.priority} onChange={(event) => changePriority(event.target.value as HandoverPriority)}>
              <option value="high" disabled={!incidentOnly && values.category === "notice"}>{HANDOVER_PRIORITY_LABELS.high}</option>
              <option value="normal">{HANDOVER_PRIORITY_LABELS.normal}</option>
            </select>
          </label>
          <label>
            <span>상태</span>
            <select className="select-picker" value={values.status} onChange={(event) => change("status", event.target.value as HandoverStatus)}>
              <option value="in_progress">진행 중</option>
              <option value="completed">완료</option>
            </select>
          </label>
          {!incidentOnly && titleField}
        </div>
        {isImportant && (
          <label className="handover-report-field">
            <span>리포트 하이라이트 {highlightRequired && !incidentOnly && <b>필수</b>}</span>
            <input
              ref={highlightRef}
              aria-describedby="handover-report-highlight-help"
              value={values.report_headline}
              maxLength={200}
              placeholder="리포트에서 전달할 핵심 내용을 한 줄로 입력하세요."
              onChange={(event) => change("report_headline", event.target.value)}
              required={highlightRequired}
            />
            <small id="handover-report-highlight-help">{reportMonth}의 리포트에 제목과 함께 표시됩니다.</small>
          </label>
        )}
        {!handover && incidentInfo}
        {!incidentOnly && contentField}
      </fieldset>
      {error && <ErrorMessage message={error} />}
      <div className="actions handover-form-actions">
        <button type="button" className="btn" disabled={saving} onClick={onCancel}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "저장 중…" : handover ? "변경 저장" : incidentOnly ? "장애 등록" : "핸드오버 등록"}
        </button>
      </div>
    </form>
    {showReportNotice && (
      <Modal title="월간 리포트에 올라갑니다" className="handover-report-modal" onClose={closeReportNotice}>
        <p>‘리포트’를 선택하면 {reportMonth}의 리포트에 제목과 하이라이트가 표시됩니다. 핵심 내용을 하이라이트에 입력해 주세요.</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={closeReportNotice}>하이라이트 작성</button>
        </div>
      </Modal>
    )}
  </>;
}
