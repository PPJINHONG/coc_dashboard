import "../../shared/components/RegionalPageHeading.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "../../shared/api/client";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Icon from "../../shared/components/Icon";
import StatusMark from "../../shared/components/StatusMark";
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
import type { ScheduleRegion } from "../../shared/regionalTime";
import GroupedNoticeList from "./GroupedNoticeList";
import NoticeWeek from "./NoticeWeek";
import NoticeFeed, { NoticePreview, noticePeriod, periodLabels, periodMarks, periodNames } from "./NoticeFeed";
import NoticeForm from "./NoticeForm";

export type ViewMode = "timeline" | "list" | "new";
const PERIODS = ["all", "ongoing", "upcoming", "ended"] as const;
type RegionFilter = "all" | NoticeCountry;
type FormMode = "create" | "copy" | "edit" | null;

export default function RegionalNoticesPage({
  user,
  snapshot,
  changeMonth,
  navigate,
  refresh,
  setDirty,
  setBusy: setPageBusy,
  view,
}: FeaturePageProps & { view: ViewMode }) {
  const [notices, setNotices] = useState<RegionalNotice[]>([]);
  const [zone, setZone] = useState<ScheduleRegion>("KR");
  const [period, setPeriod] = useState<typeof PERIODS[number]>("all");
  const [region, setRegion] = useState<RegionFilter>("all");
  const [selected, setSelected] = useState<RegionalNotice | null>(null);
  const [formMode, setFormMode] = useState<FormMode>(null);
  const [editing, setEditing] = useState<RegionalNotice | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const mobile = useMediaQuery("screen and (max-width: 800px)");

  const calendar = view === "timeline";
  const grouped = view === "new";
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const rows = await listNotices(snapshot.month, calendar);
      setNotices(rows);
      setSelected((current) => current ? rows.find((row) => row.id === current.id) ?? null : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "작업 공지를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [snapshot.month, calendar]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => setDirty(false), [setDirty]);

  const [now, setNow] = useState(Date.now);
  const periodCounts = useMemo(() => {
    const counts = { all: 0, ongoing: 0, upcoming: 0, ended: 0 };
    for (const notice of notices) {
      if (region !== "all" && notice.country_code !== region) continue;
      counts.all++;
      counts[noticePeriod(notice, now)]++;
    }
    return counts;
  }, [notices, region, now]);
  const periodRows = useMemo(
    () => view === "list" && period !== "all"
      ? notices.filter(notice => noticePeriod(notice, now) === period)
      : notices,
    [view, period, notices, now],
  );
  const filtered = useMemo(
    () => region === "all" ? periodRows : periodRows.filter((notice) => notice.country_code === region),
    [periodRows, region],
  );
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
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

  function openCopy(notice: RegionalNotice) {
    setEditing(notice);
    setConfirmDelete(false);
    setFormMode("copy");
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
  }

  const createButton = user && (
    <button
      type="button"
      className="btn btn-primary regional-notice-create"
      onClick={() => { setSelected(null); setConfirmDelete(false); setFormMode("create"); setError(""); }}
    >
      <span aria-hidden="true">＋</span> 작업 공지 생성
    </button>
  );

  const viewTabs = (
    <nav className="notice-view-tabs" aria-label="공지 보기 방식">
      <button type="button" aria-current={!grouped ? "page" : undefined} disabled={busy}
        onClick={() => navigate("regional_notices")}>
        <Icon name="panel" size={16} />분할 보기
      </button>
      <button type="button" aria-current={grouped ? "page" : undefined} disabled={busy}
        onClick={() => navigate("regional_notices", "new")}>
        <Icon name="layers" size={16} />상태별 보기
      </button>
    </nav>
  );

  return (
    <div className={grouped ? "regional-notice-page notice-new-page" : "regional-notice-page"}>
      <span className="eyebrow">WORK NOTICES</span>
      {view === "list" && <header className="regional-notice-heading regional-page-heading">
        {mobile && <h1>공지 목록</h1>}
        {createButton}
      </header>}

      {view === "list" && viewTabs}
      {error && !formMode && <ErrorMessage message={error} />}
      {calendar && changeMonth && (
        <NoticeWeek month={snapshot.month} changeMonth={changeMonth} rows={filtered} now={now}
          zone={zone} onZone={setZone} region={region} onRegion={setRegion} onSelect={selectFromTimeline} loading={loading} />
      )}
      {grouped && (
        <GroupedNoticeList rows={notices} now={now} loading={loading} onSelect={selectFromTimeline}
          viewTabs={viewTabs} createButton={createButton} />
      )}
      {view === "list" && (
        <div className="notice-list-card">
          <section className="regional-notice-controls" aria-label="작업 공지 필터">
            <div className="notice-period-filter" role="group" aria-label="상태 선택">
              {PERIODS.map(value => (
                <button key={value} type="button" className={`is-${value}`} aria-pressed={period === value}
                  onClick={() => { setPeriod(value); setConfirmDelete(false); }}>
                  {!mobile && value !== "all" && <StatusMark status={periodMarks[value]} />}
                  {mobile ? (value === "all" ? "전체" : periodLabels[value]) : (value === "all" ? "All" : periodNames[value])}
                  {!mobile && <b>{periodCounts[value]}</b>}
                </button>
              ))}
            </div>
            <div className="regional-notice-region-filter" role="group" aria-label="리전 선택">
              <button
                type="button"
                className={region === "all" ? "is-active" : ""}
                aria-pressed={region === "all"}
                onClick={() => setRegion("all")}
              >
                {!mobile && <Icon name="globe" size={15} />}
                <span>전체 리전</span><b>{periodRows.length}</b>
              </button>
              {NOTICE_COUNTRIES.map((country) => {
                const count = periodRows.filter((notice) => notice.country_code === country).length;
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
          {loading ? (
            <div className="regional-notice-loading" role="status">작업 공지를 불러오고 있습니다…</div>
          ) : (
            <NoticeFeed
              inline={!mobile}
              onCopy={user ? openCopy : undefined}
              notices={notices}
              onRelated={notice => {
                setRegion("all");
                setPeriod("all");
                setSelected(notice);
                setConfirmDelete(false);
                requestAnimationFrame(() => document.querySelector('.notice-feed-row[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" }));
              }}
              now={now}
              rows={filtered}
              selected={selected}
              busy={busy}
              confirmDelete={confirmDelete}
              onSelect={notice => { setSelected(notice); setConfirmDelete(false); }}
              onEdit={openEdit}
              onRequestDelete={notice => { setSelected(notice); setConfirmDelete(true); }}
              onCancelDelete={() => setConfirmDelete(false)}
              onDelete={() => void remove()}
            />
          )}
        </div>
      )}
      {selected && (mobile || calendar || grouped) && !formMode && (
        <Modal
          title="작업 공지 상세"
          className="regional-notice-detail-modal"
          closeOnBackdrop
          onClose={() => { if (!busy) { setSelected(null); setConfirmDelete(false); } }}
        >
            <NoticePreview onCopy={user ? openCopy : undefined} active={selected} notices={notices} now={now} zone={calendar ? zone : "KR"}
              onRelated={selectFromTimeline} busy={busy} confirmDelete={confirmDelete}
              onEdit={openEdit} onRequestDelete={() => setConfirmDelete(true)}
              onCancelDelete={() => setConfirmDelete(false)} onDelete={() => void remove()} />
        </Modal>
      )}

      {formMode && (
        <Modal
          title={formMode === "edit" ? "작업 공지 수정" : "작업 공지 생성"}
          className="regional-notice-form-modal"
          onClose={closeForm}
        >
          <NoticeForm
            notice={formMode === "edit" ? editing : null}
            template={formMode === "copy" ? editing : null}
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
