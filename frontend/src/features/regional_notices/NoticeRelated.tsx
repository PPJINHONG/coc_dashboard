import { useEffect, useState } from "react";
import Icon from "../../shared/components/Icon";
import Modal from "../../shared/components/Modal";
import { getHandover, type RegionalHandover } from "../regional_handovers/api";
import { getNotice, listRelatedOptions, type RegionalNotice, type RelatedItem } from "./api";
import NoticeBody from "./NoticeBody";
import { noticeSchedule } from "./NoticeTimeline";

const labels = { notice: "작업 공지", request: "요청 작업", incident: "장애 현황" };
const keyOf = (item: RelatedItem) => `${item.kind}-${item.id}`;
const reference = (item: RelatedItem) => `#${item.ticket ?? item.id}`;
const description = (item: RelatedItem) =>
  `${labels[item.kind]} ${reference(item)} · ${item.region} · ${item.date}`;

export function RelatedPicker({ month, noticeId, selected, onChange }: {
  month: string;
  noticeId?: number;
  selected: RelatedItem[];
  onChange: (items: RelatedItem[]) => void;
}) {
  const [period, setPeriod] = useState(month);
  const [kind, setKind] = useState<RelatedItem["kind"]>("notice");
  const [options, setOptions] = useState<RelatedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    setOptions([]);
    listRelatedOptions(period).then(rows => {
      if (current) setOptions(rows);
    }).catch(() => {
      if (current) setError("관련 항목을 불러오지 못했습니다.");
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [period, retry]);

  function move(delta: number) {
    const [year, month] = period.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1 + delta, 1));
    setPeriod(date.toISOString().slice(0, 7));
  }
  const available = options.filter(item => item.kind === kind &&
    !(kind === "notice" && item.id === noticeId) && !selected.some(row => keyOf(row) === keyOf(item)));
  const full = selected.filter(item => item.kind === kind).length >= 50;

  return <section className="notice-related-picker" aria-label="관련 항목">
    <strong>RELATED <small>선택</small></strong>
    <div className="notice-related-filters">
      <select aria-label="관련 항목 유형" value={kind} onChange={e => setKind(e.target.value as RelatedItem["kind"])}>
        {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <div className="notice-related-month">
        <button className="btn" type="button" aria-label="관련 항목 이전 달" onClick={() => move(-1)}><Icon name="chevron" size={16} /></button>
        <input type="month" aria-label="관련 항목 기준 월" value={period}
          onChange={e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) setPeriod(e.target.value); }} />
        <button className="btn" type="button" aria-label="관련 항목 다음 달" onClick={() => move(1)}><Icon name="chevron" size={16} /></button>
      </div>
    </div>
    <select aria-label="관련 항목 추가" aria-busy={loading} value="" disabled={loading || full || !available.length}
      onChange={e => {
        const item = available.find(row => keyOf(row) === e.target.value);
        if (item) onChange([...selected, item]);
      }}>
      <option value="" disabled>{loading ? "불러오는 중…" : full ? "유형별 최대 50개까지 연결할 수 있습니다."
        : error ? "조회 실패" : available.length ? `${labels[kind]} 선택 (${available.length})` : "이 달에 추가할 항목이 없습니다."}</option>
      {available.map(item => <option key={item.id} value={keyOf(item)}>
        {reference(item)} · {item.region} · {item.title} · {item.date}
      </option>)}
    </select>
    {error && <div role="alert">{error} <button type="button" className="btn" onClick={() => setRetry(retry + 1)}>다시 시도</button></div>}
    {selected.map(item => <div className="notice-linked-item" key={keyOf(item)}>
      <span><small>{description(item)}</small>{item.title}</span>
      <button type="button" className="btn" aria-label={`${labels[item.kind]} ${item.title} 연결 해제`}
        onClick={() => onChange(selected.filter(row => keyOf(row) !== keyOf(item)))}>연결 해제</button>
    </div>)}
  </section>;
}

export function RelatedLinks({ notice, notices, onRelated }: {
  notice: RegionalNotice;
  notices: RegionalNotice[];
  onRelated: (row: RegionalNotice) => void;
}) {
  const [preview, setPreview] = useState<RelatedItem | null>(null);
  return <section className="notice-resources notice-related">
    <h3>Related</h3>
    {notice.related_items?.map(item => {
      const className = `is-${item.region.toLowerCase()}`;
      const content = <><strong>{item.title}</strong><small>{description(item)}</small></>;
      if (item.kind === "request") return <a key={keyOf(item)} className={className}
        href={`#tab=regional_requests&view=request-${item.id}`} target="_blank" rel="noopener noreferrer">{content}</a>;
      const local = item.kind === "notice" && notices.find(row => row.id === item.id);
      return <button type="button" key={keyOf(item)} className={className}
        onClick={() => local ? onRelated(local) : setPreview(item)}>{content}</button>;
    })}
    {notice.related_url && <a href={notice.related_url} target="_blank" rel="noopener noreferrer">{notice.related_url}</a>}
    {!notice.related_url && !notice.related_items?.length && <span>none</span>}
    {preview && <RelatedPreview item={preview} close={() => setPreview(null)} />}
  </section>;
}

function RelatedPreview({ item, close }: { item: RelatedItem; close: () => void }) {
  const [row, setRow] = useState<RegionalNotice | RegionalHandover>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    const load = item.kind === "notice" ? getNotice(item.id) : getHandover(item.id);
    load.then(result => { if (current) setRow(result); }).catch(() => {
      if (current) setError("연결한 항목을 열 수 없습니다.");
    });
    return () => { current = false; };
  }, [item]);
  return <Modal title={labels[item.kind]} className="notice-related-modal" onClose={close} closeOnBackdrop>
    <article>
      {error ? <p role="alert">{error}</p> : !row ? <p role="status">불러오는 중…</p> : <>
        <h3>{row.title}</h3>
        {"content_html" in row ? <>
          <p>{row.region} · {row.handover_date} · {row.status_label} · {row.author_name}</p>
          <div className="handover-rich-content" dangerouslySetInnerHTML={{ __html: row.content_html }} />
        </> : <>
          <p>{row.region_name} · {noticeSchedule(row)} · {row.author}</p>
          <NoticeBody notice={row} />
        </>}
      </>}
    </article>
  </Modal>;
}
