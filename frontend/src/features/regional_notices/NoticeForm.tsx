import RegionalDateTime from "../../shared/components/RegionalDateTime";
import { useEffect, useState, type FormEvent } from "react";
import { changeScheduleRegion, nextHour, regionalInput } from "../../shared/regionalTime";
import { NOTICE_COUNTRIES, noticeTimeRegion, type NoticeCountry, type RegionalNotice, type RegionalNoticeInput } from "./api";


export default function NoticeForm({
  notices,
  notice,
  template,
  month,
  initialCountry,
  busy,
  error,
  onSubmit,
  onCancel,
  onDirty,
}: {
  notices: RegionalNotice[];
  notice: RegionalNotice | null;
  template?: RegionalNotice | null;
  month: string;
  initialCountry: NoticeCountry;
  busy: boolean;
  error: string;
  onSubmit: (values: RegionalNoticeInput) => Promise<void>;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [initial] = useState<RegionalNoticeInput>(() => {
    const source = notice ?? template;
    const country = source?.country_code ?? initialCountry;
    const timeRegion = noticeTimeRegion(country);
    const next = regionalInput(nextHour(), timeRegion);
    return {
      country_code: country,
      scheduled_local: source ? regionalInput(source.scheduled_at, timeRegion)
        : next.startsWith(month) ? next : `${month}-01T09:00`,
      scheduled_end_local: source?.scheduled_end_at ? regionalInput(source.scheduled_end_at, timeRegion) : "",
      title: source?.title ?? "",
      content: source?.content ?? "",
      category: source?.category ?? "",
      ...({ related_ids: source?.related_ids ?? [], files: [], remove_files: [] }),
    };
  });
  const [values, setValues] = useState(initial);
  const timeRegion = noticeTimeRegion(values.country_code);
  const { files = [], remove_files: removed = [], related_ids: related = [] } = values;
  const kept = notice?.attachments?.filter(file => !removed.includes(file.id)) ?? [];
  const fileError = files.length + kept.length > 10 || files.reduce((sum, file) => sum + file.size, 0) > 20 * 1024 * 1024;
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

      {template && <p className="notice-copy-info">공지 #{template.id}의 내용을 복사했습니다. 일정을 확인하고 첨부파일은 새로 선택해 주세요.</p>}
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
          {(["scheduled_local", "scheduled_end_local"] as const).map(key => {
            const start = key === "scheduled_local";
            const label = start ? "작업 시작" : "작업 종료";
            const original = (start ? notice?.scheduled_at : notice?.scheduled_end_at) ?? undefined;
            return (
              <RegionalDateTime key={key} label={label} region={timeRegion} original={original}
                value={values[key]} fallback={values.scheduled_local} onChange={value => update(key, value)} />
            );
          })}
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
          <div className="notice-optional">
            <strong>ATTACHMENTS <small>선택 · 최대 10개, 한 번에 20MB</small></strong>
            <input aria-label="첨부파일 추가" type="file" multiple onChange={event => {
              update("files", [...files, ...Array.from(event.target.files ?? [])]);
              event.target.value = "";
            }} />
            {fileError && <p role="alert">파일 개수 또는 용량을 줄여 주세요.</p>}
            {kept.map(file => <div key={file.id}>{file.name}
              <button type="button" className="btn" onClick={() => update("remove_files", [...removed, file.id])}>제외</button>
            </div>)}
            {files.map((file, index) => <div key={index}>{file.name}
              <button type="button" className="btn" onClick={() => update("files", files.filter((_, i) => i !== index))}>제외</button>
            </div>)}
            <strong>RELATED <small>선택</small></strong>
            <select aria-label="관련 공지 추가" value="" onChange={event => update("related_ids", [...related, Number(event.target.value)])}>
              <option value="" disabled>같은 달의 작업 공지 연결</option>
              {notices.filter(row => row.id !== notice?.id && !related.includes(row.id)).map(row =>
                <option key={row.id} value={row.id}>#{row.id} {row.title}</option>)}
            </select>
            {related.map(id => <div key={id}>#{id} {notices.find(row => row.id === id)?.title}
              <button type="button" className="btn" onClick={() => update("related_ids", related.filter(key => key !== id))}>연결 해제</button>
            </div>)}
          </div>
        </div>
      </fieldset>

      <div className="regional-notice-form-actions">
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={busy || fileError || (!dirty && !template) || !values.scheduled_local || !values.scheduled_end_local}>
          {busy ? "저장 중…" : notice ? "수정사항 저장" : "작업 공지 등록"}
        </button>
      </div>
    </form>
  );
}
