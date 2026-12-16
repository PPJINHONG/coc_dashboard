import { useCallback, useEffect, useRef, useState } from "react";
// 공통 스타일을 기능 스타일보다 먼저 읽습니다.
import "./shell.css";
import "./home.css";
import "../shared/styles/sections.css";
import "./preferences.css";
import "./mobile.css";
import * as api from "../shared/api/operations";
import type { Bootstrap, NavigationPreference, Snapshot } from "../shared/api/operations";
import type { User } from "../shared/api/auth";
import AdminLogin from "../shared/auth/AdminLogin";
import { useAuth } from "../shared/auth/AuthContext";
import ErrorMessage from "../shared/components/ErrorMessage";
import Icon, { type IconName } from "../shared/components/Icon";
import Modal from "../shared/components/Modal";
import { errorMessage } from "../shared/errors";
import { currentMonth, monthAt } from "../shared/month";
import useMediaQuery from "../shared/useMediaQuery";
import { FEATURES } from "../features/registry";
import HomePage from "./HomePage";
import InviteDialog from "./InviteDialog";
import RegionClocks from "./RegionClocks";
import TabPreferences from "./TabPreferences";

/** 사이드바 첫 칸인 홈. 기능 목록은 features/registry.ts가 자동으로 모읍니다. */
const HOME = { id: "home", label: "홈", icon: "home" as IconName, adminOnly: false };
const TABS = [HOME, ...FEATURES];
const MOBILE_TABS = [
  { id: "home", label: "홈" },
  { id: "new_report", label: "리포트" },
  { id: "resources", label: "자원" },
  { id: "staff", label: "인력" },
];
const isManagementTab = (id: string) => Boolean(FEATURES.find((item) => item.id === id)?.management || TABS.find((item) => item.id === id)?.adminOnly);

const canAccessTab = (id: string, user: User | null) => {
  if (user?.role === "readonly") return id === "new_report";
  const item = FEATURES.find((feature) => feature.id === id);
  if (item?.management && !item.allowedRoles && !user?.is_staff) return false;
  if (item?.adminOnly && !user?.is_staff) return false;
  return !item?.allowedRoles || Boolean(user && item.allowedRoles.includes(user.is_staff ? "admin" : user.role ?? "user"));
};

function initialTab(): string {
  const value = new URLSearchParams(window.location.hash.slice(1)).get("tab");
  return value && TABS.some((tab) => tab.id === value) ? value : "home";
}
/** 기준 월 선택지: 이번 달부터 24개월 전까지(최근 월이 위). 고른 월이 범위 밖이면 함께 넣습니다. */
const MONTH_RANGE = 24;
function monthOptions(selected: string): string[] {
  const month = currentMonth();
  const months = Array.from({ length: MONTH_RANGE + 1 }, (_, index) => monthAt(month, -index));
  if (selected && !months.includes(selected)) months.push(selected);
  return months.sort().reverse();
}
const monthLabel = (value: string) => {
  const [year, month] = value.split("-");
  return `${year}년 ${Number(month)}월`;
};

const DEFAULT_PREFERENCE: NavigationPreference = {
  hidden_tabs: [],
  sidebar_collapsed: false,
};

function useMonthView() {
  const monthRef = useRef<string | undefined>(undefined);
  const requestRef = useRef(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  return { monthRef, requestRef, snapshot, setSnapshot, loading, setLoading, error, setError };
}

/** 로그인 후 공통 뼈대: 사이드바·상단바·탭 이동·저장 전 이동 확인. 기능 화면은 각 feature.tsx의 Page가 그립니다. */
export default function AppShell() {
  const { user, logout } = useAuth();
  const reportOnly = user?.role === "readonly";
  const [tab, setTab] = useState<string>(() => reportOnly ? "new_report" : initialTab());
  const [view, setView] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("view") ?? "");
  const [showMonthGuide, setShowMonthGuide] = useState(true);
  const [data, setData] = useState<Bootstrap | null>(null);
  const [preference, setPreference] = useState(DEFAULT_PREFERENCE);
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const mobile = useMediaQuery("screen and (max-width: 800px)");
  const sidebarCollapsed = collapsed && !mobile;
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!mobile) setMenuOpen(false);
    else if (menuOpen) menu.current?.showModal();
    else menu.current?.close();
  }, [mobile, menuOpen]);
  const [managementExpanded, setManagementExpanded] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [adminLogin, setAdminLogin] = useState(false),
    [manageTabs, setManageTabs] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [confirm, setConfirm] = useState<(() => void) | null>(null);
  const isReport = tab === "new_report";
  const workspaceMonth = useMonthView();
  const reportMonth = useMonthView();
  const { monthRef, requestRef, snapshot, setSnapshot, loading, setLoading, error, setError } = isReport ? reportMonth : workspaceMonth;
  const selectedMonth = useCallback(() => monthRef.current ?? (isReport ? monthAt(currentMonth(), -1) : undefined), [isReport, monthRef]);
  const refresh = useCallback(async (fromToolbar = false) => {
    const request = ++requestRef.current;
    if (fromToolbar) setLoading(true);
    try {
      const [bootstrap, current] = await Promise.all([api.bootstrap(), api.snapshot(selectedMonth())]);
      if (request !== requestRef.current) return;
      setData(bootstrap);
      setSnapshot(current);
      if (fromToolbar) setError(null);
    } catch (err) {
      if (!fromToolbar) throw err;
      if (request === requestRef.current) setError(errorMessage(err));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [requestRef, selectedMonth, setSnapshot, setLoading, setError]);
  useEffect(() => {
    const request = ++requestRef.current;
    let active = true;
    const isCurrent = () => active && request === requestRef.current;
    setLoading(true);
    Promise.all([api.bootstrap(), api.snapshot(selectedMonth()), reportOnly ? DEFAULT_PREFERENCE : api.navigationPreference()])
      .then(([bootstrap, current, preferences]) => {
        if (isCurrent()) {
          if (!isReport) monthRef.current ??= current.month;
          setData(bootstrap);
          setSnapshot(current);
          setPreference(preferences);
          setError(null);
        }
      })
      .catch((err) => {
        if (isCurrent()) setError(errorMessage(err));
      })
      .finally(() => {
        if (isCurrent()) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, reportOnly, isReport, monthRef, requestRef, selectedMonth, setSnapshot, setLoading, setError]);
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (dirty || busy) event.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty, busy]);
  useEffect(() => {
    if (
      !canAccessTab(tab, user) ||
      preference.hidden_tabs.includes(tab) ||
      (reportOnly && window.location.hash !== "#tab=new_report")
    ) {
      setTab(reportOnly ? "new_report" : "home");
      setView("");
      window.history.replaceState(null, "", reportOnly ? "#tab=new_report" : "#tab=home");
    }
  }, [tab, view, user, reportOnly, preference.hidden_tabs]);
  useEffect(() => {
    const back = () => {
      if (!dirty && !busy) {
        setTab(initialTab());
        setView(new URLSearchParams(window.location.hash.slice(1)).get("view") ?? "");
      }
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [dirty, busy]);
  function guarded(action: () => void) {
    if (busy) return;
    if (dirty) setConfirm(() => action);
    else action();
  }
  function navigate(next: string, nextView = "") {
    setMenuOpen(false);
    if (!canAccessTab(next, user) || (next === tab && nextView === view)) return;
    guarded(() => {
      setDirty(false);
      setTab(next);
      setView(nextView);
      window.history.pushState(null, "", `#tab=${next}${nextView ? `&view=${nextView}` : ""}`);
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }
  /** 리포트와 나머지 탭의 기준 월을 따로 기억합니다. 편집 중이면 먼저 확인합니다. */
  function changeMonth(next: string) {
    if (!next || next === snapshot?.month) return;
    guarded(() => {
      const request = ++requestRef.current;
      setLoading(true);
      api
        .snapshot(next)
        .then((current) => {
          if (request !== requestRef.current) return;
          monthRef.current = current.month;
          setSnapshot(current);
          setError(null);
          if (dirty) setDirty(false);
        })
        .catch((err) => {
          if (request === requestRef.current) setError(errorMessage(err));
        })
        .finally(() => {
          if (request === requestRef.current) setLoading(false);
        });
    });
  }
  if (!data || !snapshot)
    return (
      <main className="report-start">
        <span className="app-brand-mark">
          <Icon name="cloud" size={23} />
        </span>
        <h1>COC Dashboard</h1>
        {error ? (
          <>
            <ErrorMessage message={error} />
            <button className="btn" onClick={() => window.location.reload()}>
              다시 시도
            </button>
          </>
        ) : (
          <p role="status">워크스페이스를 불러오고 있습니다…</p>
        )}
      </main>
    );
  const current = TABS.find((item) => item.id === tab)!;
  const feature = FEATURES.find((item) => item.id === tab);
  const subpage = feature?.subpages?.find((item) => item.id === view);
  const Page = subpage?.Page ?? feature?.Page;
  const visibleTabs = TABS.filter(
    (item) =>
      item.id !== "report" &&
      (!user?.is_staff && isManagementTab(item.id) && !canAccessTab(item.id, user) ||
        !preference.hidden_tabs.includes(item.id) && (reportOnly || canAccessTab(item.id, user))),
  );
  const hiddenTabCount = preference.hidden_tabs.filter(id => id !== "report").length;
  const availableMobileTabs = visibleTabs.filter(item => canAccessTab(item.id, user));
  const menuTabs = mobile ? availableMobileTabs : visibleTabs;
  const parentTab = (item: (typeof TABS)[number]) => "parentTab" in item
    ? menuTabs.find(candidate => candidate.id === item.parentTab)
    : undefined;
  const primaryMenuTabs = menuTabs.filter(item => !parentTab(item));
  const currentParent = parentTab(current);
  const currentMenu = currentParent ?? current;
  const currentChildLabel = currentParent ? current.label : subpage?.label;
  const menuChildren = (item: (typeof TABS)[number]) => [
    ...("subpages" in item ? item.subpages ?? [] : []).map(child => ({
      tab: item.id, view: child.id, label: child.label, mobileLabel: child.mobileLabel,
    })),
    ...menuTabs.filter(child => parentTab(child)?.id === item.id).map(child => ({
      tab: child.id, view: "", label: child.label, mobileLabel: undefined,
    })),
  ];
  const isCurrentChild = (child: { tab: string; view: string }) =>
    child.tab === tab && child.view === (subpage?.id ?? "");
  const mobileChildren = mobile ? menuChildren(currentMenu) : [];
  const shortcuts = MOBILE_TABS.flatMap(item => {
    const target = availableMobileTabs.find(available => available.id === item.id);
    return target ? [{ ...item, icon: target.icon }] : [];
  });
  const navButton = (item: (typeof TABS)[number]) => {
    const children = menuChildren(item);
    const selected = currentMenu.id === item.id;
    const disabled = busy || !canAccessTab(item.id, user);
    return (
      <div className="sidebar-nav-entry" key={item.id}>
        <button
          className={`nav-item${selected ? " active" : ""}`}
          aria-label={item.label}
          aria-current={selected ? (currentChildLabel ? "location" : "page") : undefined}
          disabled={disabled}
          onClick={() => navigate(item.id)}
          title={sidebarCollapsed ? item.label : undefined}
        >
          <Icon name={item.icon} size={18} />
          <span>{item.label}</span>
          {isManagementTab(item.id) && <Icon name="shield" size={12} />}
        </button>
        {children.length > 0 && !sidebarCollapsed && !mobile ? (
          <div className="sidebar-subnav" role="group" aria-label={`${item.label} 하위 메뉴`}>
            {children.map((child) => (
              <button
                type="button"
                key={`${child.tab}:${child.view}`}
                className={`sidebar-subitem${isCurrentChild(child) ? " active" : ""}`}
                aria-current={isCurrentChild(child) ? "page" : undefined}
                title={child.label}
                disabled={disabled || !canAccessTab(child.tab, user)}
                onClick={() => navigate(child.tab, child.view)}
              >
                <i aria-hidden="true" />
                <span>{child.label}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  };
  const sidebarAction = sidebarCollapsed ? "사이드바 펼치기" : "사이드바 접기";
  const sidebar = (
    <aside className="sidebar" id="workspace-sidebar" aria-label="워크스페이스 탐색">
      <div className="sidebar-heading">
        {mobile && <strong className="mobile-menu-title">전체 메뉴</strong>}
        {!mobile && !sidebarCollapsed && (
          <button type="button" className="sidebar-brand" onClick={() => navigate("home")}
            disabled={reportOnly} title="홈">
            <span className="app-brand-mark">
              <Icon name="cloud" size={24} />
            </span>
            <strong className="sidebar-title">COC Dashboard</strong>
          </button>
        )}
        {mobile ? (
          <button className="icon-button" type="button" aria-label="메뉴 닫기"
            onClick={() => setMenuOpen(false)} autoFocus>
            <Icon name="close" size={18} />
          </button>
        ) : (
          <button
            type="button"
            className="icon-button sidebar-toggle"
            title={sidebarAction}
            aria-label={sidebarAction}
            aria-controls="workspace-sidebar"
            aria-expanded={!sidebarCollapsed}
            onClick={() => setCollapsed(value => !value)}
          >
            <Icon name="arrow" size={18} />
          </button>
        )}
      </div>
      <div className="sidebar-scroll">
        <nav className="sidebar-nav" aria-label="기능 탭">
          {primaryMenuTabs.filter((item) => !isManagementTab(item.id)).map(navButton)}
        </nav>
        {primaryMenuTabs.some((item) => isManagementTab(item.id)) && (
          <nav className="sidebar-admin-nav" aria-label="관리 메뉴">
            <button
              type="button"
              className="sidebar-admin-toggle"
              aria-expanded={managementExpanded}
              aria-controls="sidebar-management-items"
              aria-label="관리 메뉴"
              title={managementExpanded ? "관리 메뉴 접기" : "관리 메뉴 펼치기"}
              onClick={() => setManagementExpanded(value => !value)}
            >
              <Icon name="shield" size={16} />
              <span>관리</span>
              <Icon name="chevron" size={13} />
            </button>
            <div id="sidebar-management-items" className="sidebar-admin-items" hidden={!managementExpanded}>
              {managementExpanded && primaryMenuTabs.filter((item) => isManagementTab(item.id)).map(navButton)}
            </div>
          </nav>
        )}
        <div className="sidebar-utilities">
          {mobile && <RegionClocks />}
          {user?.is_staff && (
            <button
              className="nav-item"
              disabled={busy}
              onClick={() => { setMenuOpen(false); setInviteOpen(true); }}
              title={sidebarCollapsed ? "팀원 초대" : undefined}
            >
              <Icon name="users" size={18} />
              <span>팀원 초대</span>
            </button>
          )}
          <button
            className="nav-item"
            disabled={busy || dirty || reportOnly}
            onClick={() => { setMenuOpen(false); setManageTabs(true); }}
            title={sidebarCollapsed ? "탭 관리" : undefined}
          >
            <Icon name="eye" size={18} />
            <span>탭 관리</span>
            {hiddenTabCount > 0 && (
              <small>{hiddenTabCount}</small>
            )}
          </button>
        </div>
      </div>
      <div className="sidebar-foot">
        <div className="sidebar-user">
          <span className="user-avatar" title={user?.name || "Visitor"} aria-hidden="true">
            {(user?.name || "V").slice(0, 1).toUpperCase()}
          </span>
          <div>
            <strong>{user?.name || "Visitor"}</strong>
            <small>
              {user?.is_staff ? "관리자" : reportOnly ? "옵저버" : "사용자"}
            </small>
          </div>
          <button
            className="icon-button borderless"
            aria-label={user ? "로그아웃" : "관리자 로그인"}
            title={user ? "로그아웃" : "관리자 로그인"}
            disabled={busy}
            onClick={() => {
              setMenuOpen(false);
              user
                ? guarded(() => {
                    setDirty(false);
                    void logout();
                  })
                : setAdminLogin(true);
            }}
          >
            <Icon name={user ? "logout" : "shield"} size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
  return (
    <div className={`app-shell report-shell${sidebarCollapsed ? " sidebar-collapsed" : ""}${mobile ? " mobile-workspace" : ""}`}>
      {mobile ? (
        <dialog ref={menu} className="sidebar-drawer" aria-label="기능 메뉴"
          onCancel={(event) => { event.preventDefault(); setMenuOpen(false); }}
          onClick={(event) => { if (event.target === event.currentTarget) setMenuOpen(false); }}>
          {sidebar}
        </dialog>
      ) : sidebar}
      <div className="main-wrap">
        <header className="topbar">
          {mobile ? (
            <div className="mobile-app-name"><span><Icon name="cloud" size={21} /></span><strong>COC<span> Dashboard</span></strong></div>
          ) : (
            <nav className="breadcrumbs" aria-label="현재 위치">
              <button disabled={reportOnly} onClick={() => navigate("home")}>워크스페이스</button>
              <Icon name="chevron" size={12} />
              <strong aria-current={currentChildLabel ? undefined : "page"} title={currentMenu.label}>{currentMenu.label}</strong>
              {currentChildLabel && <><Icon name="chevron" size={12} /><strong aria-current="page" title={currentChildLabel}>{currentChildLabel}</strong></>}
            </nav>
          )}
          <div className="topbar-actions">
            {feature?.monthSelection !== false && (
              <div className="month-picker-slot" data-guide={showMonthGuide || undefined}>
                <MonthPicker value={snapshot.month} disabled={loading || busy} onChange={changeMonth}
                  mobile={mobile} descriptionId={showMonthGuide ? "month-guide-message" : undefined} />
                {showMonthGuide && (
                  <div className="month-guide">
                    <span id="month-guide-message">기준 월을 먼저 선택해 주세요.</span>
                    <button type="button" onClick={() => setShowMonthGuide(false)} aria-label="기준 월 안내 닫기">
                      <Icon name="close" size={15} />
                    </button>
                  </div>
                )}
              </div>
            )}
            <button
              className={`icon-button borderless${loading ? " is-loading" : ""}`}
              disabled={loading || busy}
              title="최신 데이터 불러오기"
              aria-label="최신 데이터 불러오기"
              onClick={() => {
                const reload = () => { void refresh(true); };
                if (feature?.keepDraftOnRefresh) reload();
                else guarded(reload);
              }}
            >
              <Icon name="refresh" size={16} />
            </button>
            {!mobile && <RegionClocks />}
          </div>
        </header>
        {mobileChildren.length > 0 && (
          <nav className="mobile-page-tabs" aria-label={`${currentMenu.label} 하위 메뉴`}>
            {mobileChildren.map(child => (
              <button key={`${child.tab}:${child.view}`} type="button" aria-current={isCurrentChild(child) ? "page" : undefined}
                disabled={busy || !canAccessTab(child.tab, user)} onClick={() => navigate(child.tab, child.view)}>
                {child.mobileLabel ?? child.label}
              </button>
            ))}
          </nav>
        )}
        <main
          className={`content report-main${tab === "home" ? " home-main" : ""}`}
        >
          {error && (
            <div className="page-error">
              <ErrorMessage message={error} />
            </div>
          )}
          {tab === "home" && !reportOnly && (
            <HomePage
              snapshot={snapshot}
              features={FEATURES.filter((item) => canAccessTab(item.id, user))}
              hiddenTabs={preference.hidden_tabs}
              isAdmin={Boolean(user?.is_staff)}
              mobile={mobile}
              navigate={navigate}
            />
          )}
          {Page && feature && canAccessTab(feature.id, user) && (
            <Page
              data={data}
              snapshot={snapshot}
              loading={loading}
              user={user}
              features={FEATURES.filter((item) => canAccessTab(item.id, user))}
              navigate={navigate}
              refresh={refresh}
              setDirty={setDirty}
              setBusy={setBusy}
            />
          )}
        </main>
      </div>
      {mobile && (
        <nav className="mobile-tab-bar" aria-label="주 메뉴">
          <div>
            {shortcuts.map(item => (
              <button type="button" key={item.id} aria-current={tab === item.id ? "page" : undefined}
                disabled={busy} onClick={() => { if (tab === item.id) window.scrollTo({ top: 0 }); else navigate(item.id); }}>
                <span><Icon name={item.icon} size={21} /></span>{item.label}
              </button>
            ))}
            <button type="button" aria-label="전체 메뉴" aria-haspopup="dialog" aria-expanded={menuOpen}
              aria-controls="workspace-sidebar" data-active={!shortcuts.some(item => item.id === tab)}
              onClick={() => setMenuOpen(true)}>
              <span><Icon name="grid" size={21} /></span>전체
            </button>
          </div>
        </nav>
      )}
      {inviteOpen && <InviteDialog onClose={() => setInviteOpen(false)} />}
      {manageTabs && (
        <TabPreferences
          preference={preference}
          features={FEATURES.filter((item) => item.id !== "report" && canAccessTab(item.id, user))}
          isAdmin={Boolean(user?.is_staff)}
          onClose={() => setManageTabs(false)}
          onSaved={setPreference}
        />
      )}
      {adminLogin && (
        <Modal title="관리자 로그인" onClose={() => setAdminLogin(false)}>
          <AdminLogin
            onSuccess={() => {
              setAdminLogin(false);
              navigate("database");
            }}
          />
        </Modal>
      )}
      {confirm && (
        <Modal title="저장하지 않은 변경 사항" onClose={() => setConfirm(null)}>
          <p>현재 편집 내용을 취소하고 이동하시겠습니까?</p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirm(null)}>
              계속 편집
            </button>
            <button
              className="btn btn-danger"
              onClick={() => {
                const action = confirm;
                setConfirm(null);
                action();
              }}
            >
              변경 취소 후 이동
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** 상단바 기준 월 선택. 이전·다음 달 버튼과 목록으로 고릅니다. 다음 달은 이번 달까지만 이동합니다. */
function MonthPicker({
  value,
  disabled,
  onChange,
  mobile,
  descriptionId,
}: {
  value: string;
  disabled: boolean;
  onChange: (month: string) => void;
  mobile: boolean;
  descriptionId?: string;
}) {
  const options = monthOptions(value);
  const index = options.indexOf(value);
  const older = options[index + 1];
  const newer = index > 0 ? options[index - 1] : undefined;
  if (mobile) return (
    <label className="mobile-month-picker">
      <Icon name="calendar" size={16} />
      <select aria-label="기준 월 선택" aria-describedby={descriptionId} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
        {options.map(month => <option key={month} value={month}>{monthLabel(month)}</option>)}
      </select>
      <Icon name="chevron" size={12} />
    </label>
  );
  return (
    <div className="month-picker" role="group" aria-label="기준 월">
      <button
        type="button"
        className="icon-button borderless"
        aria-label="이전 달"
        title="이전 달"
        disabled={disabled || !older}
        onClick={() => older && onChange(older)}
      >
        <Icon name="chevron" size={15} style={{ transform: "rotate(180deg)" }} />
      </button>
      <select
        className="select-picker"
        aria-label="기준 월 선택"
        aria-describedby={descriptionId}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((month) => (
          <option key={month} value={month}>
            {monthLabel(month)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="icon-button borderless"
        aria-label="다음 달"
        title="다음 달"
        disabled={disabled || !newer}
        onClick={() => newer && onChange(newer)}
      >
        <Icon name="chevron" size={15} />
      </button>
    </div>
  );
}
