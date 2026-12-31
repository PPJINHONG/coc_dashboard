import NoticeBody from "./NoticeBody";
import { regionalInput, scheduleZoneLabel, type ScheduleRegion } from "../../shared/regionalTime";
import Icon from "../../shared/components/Icon";
import { COUNTRY_LABELS, type RegionalNotice } from "./api";
import { noticeSchedule, scheduleDateTime } from "./NoticeTimeline";


export default function NoticeDetail(props: NoticeActionsProps & { zone?: ScheduleRegion }) {
  const { notice, zone } = props;
  function localTime(value: string) {
    if (!zone || zone === "KR") return scheduleDateTime(value);
    const local = regionalInput(value, zone);
    return local.replace("T", " ") + " " + scheduleZoneLabel(local, zone, value);
  }
  return (
    <div className="regional-notice-detail-body">
      <section className={`regional-notice-detail-hero is-${notice.country_code.toLowerCase()}`}>
        <h2>{notice.title}</h2>
        <p className="regional-notice-detail-meta">
          <strong>{notice.region_name || notice.country_code}</strong>
          <span>{notice.category}</span>
        </p>
        <p className="regional-notice-detail-schedule">{noticeSchedule(notice)}</p>
      </section>

      <section className="regional-notice-detail-facts">
        <div><span>리전</span><strong>{notice.region_name}</strong><small>{notice.country_code === "COMMON" ? COUNTRY_LABELS.COMMON : `${notice.country_code} · ${COUNTRY_LABELS[notice.country_code]}`}</small></div>
        <div>
          <span>작업 일정 · {zone === "NA" ? "북미" : zone === "EU" ? "유럽" : "KST"}</span>
          <strong>시작 {localTime(notice.scheduled_at)}</strong>
          <strong>종료 {notice.scheduled_end_at ? localTime(notice.scheduled_end_at) : "미등록"}</strong>
        </div>
        <div><span>작업 카테고리</span><strong>{notice.category}</strong><small>OPERATION TYPE</small></div>
        <div><span>작성자</span><strong>{notice.author}</strong><small>NOTICE OWNER</small></div>
      </section>

      <section className="regional-notice-detail-content">
        <header><h3>작업 내용</h3><span>NOTICE DETAIL</span></header>
        <div><NoticeBody notice={notice} /></div>
      </section>

      <NoticeActions {...props} />
    </div>
  );
}

type NoticeActionsProps = {
  notice: RegionalNotice;
  busy: boolean;
  confirmDelete: boolean;
  onEdit: (notice: RegionalNotice) => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
};

export function NoticeActions({
  notice,
  busy,
  confirmDelete,
  onEdit,
  onRequestDelete,
  onCancelDelete,
  onDelete,
  compact,
}: NoticeActionsProps & { compact?: boolean }) {
  return (
    <>
      {notice.can_delete && confirmDelete && (
        <div className="regional-notice-delete-confirm">
          <div><strong>이 작업 공지를 삭제하시겠습니까?</strong><span>삭제 후에는 목록에서 바로 사라집니다.</span></div>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={onCancelDelete}>취소</button>
          <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={onDelete}>{busy ? "삭제 중…" : "삭제"}</button>
        </div>
      )}

      <footer className="regional-notice-detail-actions">
        {!compact && <span><Icon name="person" size={15} /> {notice.author}</span>}
        {(notice.can_delete || notice.can_edit) && !confirmDelete && (
          <div>
            {notice.can_delete && <button type="button" className="btn btn-danger" disabled={busy} onClick={onRequestDelete}>삭제</button>}
            {notice.can_edit && <button type="button" className={compact ? "btn" : "btn btn-primary"} disabled={busy} onClick={() => onEdit(notice)}>{compact ? "수정" : "작업 공지 수정"}</button>}
          </div>
        )}
      </footer>
    </>
  );
}
