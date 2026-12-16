import { useEffect, useState, type FormEvent } from "react";
import { changeScheduleRegion, nextHour, regionalInput, scheduleZoneLabel } from "../../shared/regionalTime";
import { NOTICE_COUNTRIES, noticeTimeRegion, type NoticeCountry, type RegionalNotice, type RegionalNoticeInput } from "./api";


export default function NoticeForm({
  notice,
  month,
  initialCountry,
  busy,
  error,
  onSubmit,
  onCancel,
  onDirty,
}: {
  notice: RegionalNotice | null;
  month: string;
  initialCountry: NoticeCountry;
  busy: boolean;
  error: string;
  onSubmit: (values: RegionalNoticeInput) => Promise<void>;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [initial] = useState<RegionalNoticeInput>(() => {
    const country = notice?.country_code ?? initialCountry;
    const timeRegion = noticeTimeRegion(country);
    const next = regionalInput(nextHour(), timeRegion);
    return {
      country_code: country,
      scheduled_local: notice ? regionalInput(notice.scheduled_at, timeRegion)
        : next.startsWith(month) ? next : `${month}-01T09:00`,
      scheduled_end_local: notice?.scheduled_end_at ? regionalInput(notice.scheduled_end_at, timeRegion) : "",
      title: notice?.title ?? "",
      content: notice?.content ?? "",
      category: notice?.category ?? "",
    };
  });
  const [values, setValues] = useState(initial);
  const timeRegion = noticeTimeRegion(values.country_code);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  function update<K extends keyof RegionalNoticeInput>(key: K, value: RegionalNoticeInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    await onSubmit(values);
  }

  return (
    <form className="regional-notice-form" onSubmit={submit}>
      <div className="regional-notice-form-intro">
        <span>{notice ? "EDIT NOTICE" : "NEW NOTICE"}</span>
        <strong>{notice ? "작업 공지 내용을 수정합니다." : "월간 타임라인에 새 작업을 등록합니다."}</strong>
        {!notice && <p>작성자는 로그인한 계정의 이름으로 기록됩니다.</p>}
      </div>

      {error && <p className="error">{error}</p>}

      <fieldset disabled={busy}>
        <div className="regional-notice-form-grid">
          <label className="regional-notice-form-wide">
            <span>리전</span>
            <select
              className="select-picker"
              required
              value={values.country_code}
              onChange={(event) => {
                const country = event.target.value as NoticeCountry;
                setValues((current) => {
                  const from = noticeTimeRegion(current.country_code);
                  const to = noticeTimeRegion(country);
                  if (from === to) return { ...current, country_code: country };
                  return {
                    ...current, country_code: country,
                    scheduled_local: changeScheduleRegion(current.scheduled_local, from, to, notice?.scheduled_at),
                    scheduled_end_local: changeScheduleRegion(current.scheduled_end_local, from, to, notice?.scheduled_end_at ?? undefined),
                  };
                });
              }}
            >
              {NOTICE_COUNTRIES.map((country) => (
                <option value={country} key={country}>{country === "COMMON" ? "공통 공지 (Common)" : country}</option>
              ))}
            </select>
          </label>
          <label>
            <span>작업 시작 · {scheduleZoneLabel(values.scheduled_local, timeRegion, notice?.scheduled_at)}</span>
            <input
              required
              type="datetime-local"
              value={values.scheduled_local}
              onChange={(event) => update("scheduled_local", event.target.value)}
            />
          </label>
          <label>
            <span>작업 종료 · {scheduleZoneLabel(values.scheduled_end_local, timeRegion, notice?.scheduled_end_at ?? undefined)}</span>
            <input
              required
              type="datetime-local"
              value={values.scheduled_end_local}
              onChange={(event) => update("scheduled_end_local", event.target.value)}
            />
          </label>
          <label className="regional-notice-form-wide">
            <span>작업 카테고리</span>
            <input
              required
              maxLength={80}
              value={values.category}
              onChange={(event) => update("category", event.target.value)}
              placeholder="예: 정기점검"
            />
          </label>
          <label className="regional-notice-form-wide">
            <span>작업 제목</span>
            <input
              required
              maxLength={200}
              value={values.title}
              onChange={(event) => update("title", event.target.value)}
              placeholder="작업 목적이 드러나는 제목을 입력하세요"
            />
          </label>
          <label className="regional-notice-form-wide">
            <span>작업 내용</span>
            <textarea
              required
              rows={8}
              value={values.content}
              onChange={(event) => update("content", event.target.value)}
              placeholder="영향 범위와 작업 내용을 입력하세요"
            />
          </label>
        </div>
      </fieldset>

      <div className="regional-notice-form-actions">
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          {busy ? "저장 중…" : notice ? "수정사항 저장" : "작업 공지 등록"}
        </button>
      </div>
    </form>
  );
}
