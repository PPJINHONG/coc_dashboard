import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../shared/api/client";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Modal from "../../shared/components/Modal";
import type { FeaturePageProps } from "../../shared/feature";
import useMediaQuery from "../../shared/useMediaQuery";
import {
  COUNTRY_LABELS,
  NOTICE_COUNTRIES,
  createNotice,
  deleteNotice,
  listNotices,
  updateNotice,
  type NoticeCountry,
  type RegionalNotice,
  type RegionalNoticeInput,
} from "./api";
import NoticeDetail from "./NoticeDetail";
import NoticeForm from "./NoticeForm";
import MonthlyNoticeBoard from "./MonthlyNoticeBoard";
import {
  isToday,
  MonthlyTimeline,
  TodayNotices,
} from "./NoticeTimeline";


export type ViewMode = "timeline" | "today";
type RegionFilter = "all" | NoticeCountry;
type FormMode = "create" | "edit" | null;

export default function RegionalNoticesPage({
  user,
  snapshot,
  refresh,
  setDirty,
  setBusy: setPageBusy,
  view,
}: FeaturePageProps & { view: ViewMode }) {
  const [notices, setNotices] = useState<RegionalNotice[]>([]);
  const [region, setRegion] = useState<RegionFilter>("all");
  const [selected, setSelected] = useState<RegionalNotice | null>(null);
  const [formMode, setFormMode] = useState<FormMode>(null);
  const [editing, setEditing] = useState<RegionalNotice | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const mobile = useMediaQuery("screen and (max-width: 680px)");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const rows = await listNotices(snapshot.month);
      setNotices(rows);
      setSelected((current) => current ? rows.find((row) => row.id === current.id) ?? null : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "작업 공지를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [snapshot.month]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => setDirty(false), [setDirty]);

  const filtered = useMemo(
    () => region === "all" ? notices : notices.filter((notice) => notice.country_code === region),
    [notices, region],
  );
  const todayRows = useMemo(
    () => notices.filter(isToday),
    [notices],
  );

  const onFormDirty = useCallback((value: boolean) => {
    setFormDirty(value);
    setDirty(value);
  }, [setDirty]);

  function closeForm() {
    if (formDirty && !window.confirm("입력 중인 내용을 취소하시겠습니까?")) return;
    setFormMode(null);
    onFormDirty(false);
  }

  function openEdit(notice: RegionalNotice) {
    setSelected(notice);
    setEditing(notice);
    setFormMode("edit");
    setError("");
  }

  async function save(values: RegionalNoticeInput) {
    setBusy(true);
    setPageBusy(true);
    setError("");
    try {
      const response = formMode === "edit" && editing
        ? await updateNotice(editing.id, values)
        : await createNotice(values);
      setSelected(response.row.month === snapshot.month ? response.row : null);
      setFormMode(null);
      onFormDirty(false);
      await Promise.all([load(), refresh()]);
    } catch (cause) {
      const fieldError = cause instanceof ApiError && Object.values(cause.fieldErrors).flat()[0];
      setError(fieldError || (cause instanceof Error ? cause.message : "작업 공지를 저장하지 못했습니다."));
    } finally {
      setBusy(false);
      setPageBusy(false);
    }
  }

  async function remove() {
    if (!selected) return;
    setBusy(true);
    setPageBusy(true);
    setError("");
    try {
      await deleteNotice(selected.id, selected.updated_at);
      setSelected(null);
      setConfirmDelete(false);
      await Promise.all([load(), refresh()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "작업 공지를 삭제하지 못했습니다.");
    } finally {
      setBusy(false);
      setPageBusy(false);
    }
  }

  function selectFromTimeline(notice: RegionalNotice) {
    setSelected(notice);
    setConfirmDelete(false);
    if (!mobile) window.requestAnimationFrame(() => {
      boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  return (
    <div className="regional-notice-page">
      <span className="eyebrow">WORK NOTICES</span>
      <header className="regional-notice-heading">
        <div>
          <h1>작업 공지</h1>
          <p>한 달의 작업 일정을 리전 타임라인으로 확인하고 오늘 작업을 빠르게 구분합니다.</p>
        </div>
        {user && (
          <button
            type="button"
            className="btn btn-primary regional-notice-create"
            onClick={() => { setSelected(null); setFormMode("create"); setError(""); }}
          >
            <span aria-hidden="true">＋</span> 작업 공지 생성
          </button>
        )}
      </header>

      {view === "timeline" && (
        <section className="regional-notice-controls" aria-label="작업 공지 리전 필터">
        <div className="regional-notice-region-filter" role="group" aria-label="리전 선택">
          <button
            type="button"
            className={region === "all" ? "is-active" : ""}
            aria-pressed={region === "all"}
            onClick={() => setRegion("all")}
          >
            <span>전체 리전</span><b>{notices.length}</b>
          </button>
          {NOTICE_COUNTRIES.map((country) => {
            const count = notices.filter((notice) => notice.country_code === country).length;
            return (
              <button
                type="button"
                className={`is-${country.toLowerCase()}${region === country ? " is-active" : ""}`}
                aria-pressed={region === country}
                onClick={() => setRegion(country)}
                key={country}
              >
                <i />
                <span>{country === "COMMON" ? "공통" : country}<small>{COUNTRY_LABELS[country]}</small></span>
                <b>{count}</b>
              </button>
            );
          })}
        </div>
        </section>
      )}

      {error && !formMode && <ErrorMessage message={error} />}
      {loading ? (
        <div className="regional-notice-loading" role="status">작업 공지를 불러오고 있습니다…</div>
      ) : view === "timeline" ? (
        <>
          <MonthlyTimeline rows={filtered} month={snapshot.month} onSelect={selectFromTimeline} />
          <div ref={boardRef} className="regional-notice-month-board-anchor">
            <MonthlyNoticeBoard
              rows={filtered}
              month={snapshot.month}
              selected={selected}
              previewInline={!mobile}
              busy={busy}
              confirmDelete={confirmDelete}
              onSelect={setSelected}
              onEdit={openEdit}
              onRequestDelete={(notice) => { setSelected(notice); setConfirmDelete(true); }}
              onCancelDelete={() => setConfirmDelete(false)}
              onDelete={() => void remove()}
            />
          </div>
        </>
      ) : (
        <TodayNotices rows={todayRows} onSelect={setSelected} />
      )}

      {selected && (view === "today" || mobile) && !formMode && (
        <Modal
          title="작업 공지 상세"
          className="regional-notice-detail-modal"
          closeOnBackdrop
          onClose={() => { if (!busy) { setSelected(null); setConfirmDelete(false); } }}
        >
          <NoticeDetail
            notice={selected}
            busy={busy}
            confirmDelete={confirmDelete}
            onEdit={openEdit}
            onRequestDelete={() => setConfirmDelete(true)}
            onCancelDelete={() => setConfirmDelete(false)}
            onDelete={() => void remove()}
          />
        </Modal>
      )}

      {formMode && (
        <Modal
          title={formMode === "create" ? "작업 공지 생성" : "작업 공지 수정"}
          className="regional-notice-form-modal"
          onClose={closeForm}
        >
          <NoticeForm
            notice={formMode === "edit" ? editing : null}
            month={snapshot.month}
            initialCountry={region === "all" ? "KR" : region}
            busy={busy}
            error={error}
            onSubmit={save}
            onCancel={closeForm}
            onDirty={onFormDirty}
          />
        </Modal>
      )}
    </div>
  );
}
