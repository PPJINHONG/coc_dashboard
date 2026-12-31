import { useEffect, useState, type ReactNode } from "react";
import {
  sectionRows,
  type Bootstrap,
  type Snapshot,
} from "../../shared/api/operations";
import Icon, { type IconName } from "../../shared/components/Icon";
import Modal from "../../shared/components/Modal";
import { monthAt } from "../../shared/month";
import { listRequests } from "../../features/regional_requests/api";
import { listNotices } from "../../features/regional_notices/api";
import { listHandovers } from "../../features/regional_handovers/api";
import { staffTrend } from "../../features/staff/api";
import {
  amountText,
  difference,
  groupResourcesByArea,
  measure,
  signed,
  type Quantity,
} from "../../features/resources/resourceMetrics";
import { useResourceHistory } from "../../features/resources/useResourceHistory";
import {
  categories,
  regions,
  workResultCounts,
} from "../../features/work_results/workResults";
import {
  World,
  Activity,
  RequestBreakdown,
  Capacity,
  History,
} from "./Visuals";
import { OperationsDonut } from "./Charts";
import { GridLayout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import { gridConfig, useCardLayout } from "./useCardLayout";
import StaffEvents from "./StaffEvents";
import "./dashboard.css";

type Props = {
  userId: number;
  data: Bootstrap;
  snapshot: Snapshot;
  navigate: (tab: string, view?: string) => void;
  canViewLogs: boolean;
};

function useFeed<T>(load: () => Promise<T>, source: Snapshot) {
  const [result, setResult] = useState<{ source: Snapshot; value?: T }>();
  useEffect(() => {
    let live = true;
    load()
      .then((value) => {
        if (live) setResult({ source, value });
      })
      .catch(() => {
        if (live) setResult({ source });
      });
    return () => {
      live = false;
    };
  }, [source]);
  const ready = result?.source === source;
  return {
    value: ready ? result.value : undefined,
    message: ready ? "불러오지 못했습니다" : "불러오는 중…",
  };
}

type Card = {
  id: string;
  title: string;
  icon: IconName;
  tab?: string;
  view?: string;
  content: ReactNode;
  size?: "wide" | "stat";
  detail?: string;
  minHeight?: number;
};

function Entries({
  items,
  empty,
}: {
  items: { title: string; tag: string; note: string }[];
  empty: string;
}) {
  return items.length ? (
    <ul className="dash-list">
      {items.slice(0, 4).map(({ title, tag, note }, i) => (
        <li key={i}>
          <span data-area={tag}>{tag}</span>
          <div>
            <strong title={title}>{title}</strong>
            <small>{note}</small>
          </div>
        </li>
      ))}
    </ul>
  ) : (
    <p className="dash-empty">{empty}</p>
  );
}

function Picker({
  cards,
  hidden,
  close,
  save,
}: {
  cards: Card[];
  hidden: string[];
  close: () => void;
  save: (v: string[]) => void;
}) {
  const [draft, setDraft] = useState(hidden);
  return (
    <Modal title="대시보드 카드 선택" className="dash-picker" onClose={close}>
      <div>
        {cards.map(({ id, title, icon }) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={!draft.includes(id)}
              onChange={(e) =>
                setDraft(
                  e.target.checked
                    ? draft.filter((x) => x !== id)
                    : [...draft, id],
                )
              }
            />
            <Icon name={icon} size={15} />
            {title}
          </label>
        ))}
      </div>
      <footer>
        <button className="btn" onClick={() => setDraft([])}>
          전체 선택
        </button>
        <button className="btn" onClick={close}>
          취소
        </button>
        <button
          className="btn btn-primary"
          disabled={cards.every((c) => draft.includes(c.id))}
          onClick={() => save(draft)}
        >
          적용
        </button>
      </footer>
    </Modal>
  );
}

export default function Dashboard({
  userId,
  data,
  snapshot,
  navigate,
  canViewLogs,
}: Props) {
  const storageKey = "coc.dashboard.hidden." + userId;
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  });
  const [editing, setEditing] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const { month, revision } = snapshot;
  const requests = useFeed(() => listRequests(month), snapshot);
  const notices = useFeed(() => listNotices(month), snapshot);
  const issues = useFeed(
    async () =>
      (await listHandovers(month)).rows.filter((r) => r.category === "issue"),
    snapshot,
  );
  const people = useFeed(() => staffTrend(), snapshot);
  const resources = sectionRows(snapshot, "resources");
  const history = useResourceHistory(monthAt(month, -1), 6, revision);
  const previous = history.months?.[monthAt(month, -1)];
  const byArea = groupResourcesByArea(resources, data.regions);
  const results = sectionRows(snapshot, "work_results");
  const pending = requests.value?.filter((r) => r.status !== "completed");
  const completed =
    requests.value?.filter((r) => r.status === "completed").length ?? 0;
  const active = issues.value?.filter((r) => r.status !== "completed");
  const operations =
    notices.value && requests.value && issues.value
      ? [
          {
            label: "작업 공지",
            areas: notices.value.map((n) => n.country_code),
            color: "#fa7b2c",
          },
          {
            label: "요청 작업",
            areas: requests.value.map((r) => r.region),
            color: "#3565db",
          },
          {
            label: "장애",
            areas: issues.value.map((r) => r.region),
            color: "#04b0af",
          },
        ]
      : null;
  const feedMessage = [notices, requests, issues].find(
    (feed) => !feed.value,
  )?.message;
  const cards: Card[] = [];
  function metric(key: Quantity, title: string, icon: IconName, unit: string) {
    const amount = measure(resources, key);
    const delta = previous ? difference(amount, measure(previous, key)) : null;
    cards.push({
      id: key,
      title,
      icon,
      tab: "resources",
      view: "comparison",
      size: "stat",
      content: (
        <>
          <strong>{amountText(amount, unit)}</strong>
          <small>
            {delta === null ? (
              history.error ? (
                "비교 조회 실패"
              ) : history.months ? (
                "전월 비교 자료 없음"
              ) : (
                "전월 비교 중…"
              )
            ) : (
              <>
                <b data-sign={Math.sign(delta)}>
                  {signed(delta)}
                  {unit}
                </b>{" "}
                전월 대비
              </>
            )}
          </small>
        </>
      ),
    });
  }
  metric("host_count", "Host", "server", "대");
  metric("vm_count", "VM", "cloud", "대");
  metric("rack", "전체 Rack", "layers", "개");
  cards.push(
    {
      id: "pending",
      title: "미완료 요청",
      icon: "work",
      tab: "regional_requests",
      size: "stat",
      content: pending ? (
        <>
          <strong>{pending.length}건</strong>
          <small>
            진행 중 {pending.filter((r) => r.status === "in_progress").length}건
          </small>
        </>
      ) : (
        requests.message
      ),
    },
    {
      id: "active",
      title: "진행 중 장애",
      icon: "flag",
      tab: "regional_handovers",
      size: "stat",
      content: active ? (
        <>
          <strong>{active.length}건</strong>
          <small>전체 장애 {issues.value?.length}건</small>
        </>
      ) : (
        issues.message
      ),
    },
    {
      id: "completion",
      title: "요청 완료율",
      icon: "grid",
      tab: "regional_requests",
      size: "stat",
      content: requests.value ? (
        <>
          <strong>
            {requests.value.length
              ? Math.round((completed / requests.value.length) * 100) + "%"
              : "—"}
          </strong>
          <small>
            전체 {requests.value.length}건 중 {completed}건 완료
          </small>
        </>
      ) : (
        requests.message
      ),
    },
    {
      id: "operations",
      title: "업무 유형별 비중",
      icon: "grid",
      detail: month.replace("-", "년 ") + "월",
      content: operations ? (
        <OperationsDonut categories={operations} regional={false} />
      ) : (
        feedMessage
      ),
    },
    {
      id: "distribution",
      title: "리전별 업무 분포",
      icon: "globe",
      detail: month.replace("-", "년 ") + "월",
      content: operations ? (
        <OperationsDonut categories={operations} regional />
      ) : (
        feedMessage
      ),
    },
    {
      id: "world",
      title: "글로벌 운영 인력",
      icon: "globe",
      tab: "staff",
      view: "overview",
      size: "wide",
      detail: "현재",
      content: people.value ? (
        <World counts={people.value.current_headcounts} />
      ) : (
        people.message
      ),
    },
    {
      id: "status",
      title: "요청 작업 현황",
      icon: "grid",
      tab: "regional_requests",
      content: requests.value ? (
        <RequestBreakdown rows={requests.value} />
      ) : (
        requests.message
      ),
    },
    {
      id: "notices",
      title: "작업 공지",
      icon: "calendar",
      tab: "regional_notices",
      content: notices.value ? (
        <Entries
          empty="등록된 작업 공지가 없습니다"
          items={[...notices.value]
            .sort((a, b) => b.id - a.id)
            .map((n) => ({
              title: n.title,
              tag: n.country_code === "COMMON" ? "공통" : n.country_code,
              note:
                new Date(n.scheduled_at).toLocaleString("ko-KR", {
                  timeZone: "Asia/Seoul",
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                }) + " KST",
            }))}
        />
      ) : (
        notices.message
      ),
    },
    {
      id: "resources",
      title: "리전별 Host",
      icon: "server",
      tab: "resources",
      view: "inventory",
      content: <Capacity groups={byArea} />,
    },
    {
      id: "issues",
      title: "장애 현황",
      icon: "shield",
      tab: "regional_handovers",
      content: issues.value ? (
        <Entries
          empty="등록된 장애가 없습니다"
          items={issues.value.map((r) => ({
            title: r.title,
            tag: r.region,
            note: r.handover_date + " · " + r.status_label,
          }))}
        />
      ) : (
        issues.message
      ),
    },
    {
      id: "history",
      title: "자원 추이",
      icon: "history",
      tab: "resources",
      view: "comparison",
      detail: "최근 6개월",
      size: "wide",
      content: history.months ? (
        <History
          month={month}
          months={{ ...history.months, [month]: resources }}
        />
      ) : (
        history.error || "불러오는 중…"
      ),
    },
    {
      id: "tasks",
      title: "미완료 요청 목록",
      icon: "work",
      tab: "regional_requests",
      content: pending ? (
        <Entries
          empty="미완료 요청이 없습니다"
          items={pending.map((r) => ({
            title: r.title,
            tag: r.region,
            note: r.status_label + " · " + r.requester,
          }))}
        />
      ) : (
        requests.message
      ),
    },
    {
      id: "calendar",
      title: "일별 요청 접수",
      icon: "calendar",
      tab: "regional_requests",
      content: requests.value ? (
        <Activity month={month} rows={requests.value} />
      ) : (
        requests.message
      ),
    },
    {
      id: "results",
      title: "수행 내역",
      icon: "check",
      tab: "work_results",
      content: (
        <div className="dash-lines">
          {Object.entries(categories).map(([code, label]) => {
            const recorded = results
              .filter((r) => r.category === code)
              .map(workResultCounts)
              .filter((x) => x !== null);
            return (
              <div key={code}>
                {label}
                <b>
                  {recorded.length
                    ? recorded.reduce((s, x) => s + x.total, 0) + "건"
                    : "미등록"}
                </b>
              </div>
            );
          })}
        </div>
      ),
    },
    {
      id: "rackmix",
      title: "Rack 구성",
      icon: "database",
      tab: "resources",
      view: "inventory",
      content: (
        <div className="dash-lines">
          {regions.map((area) => {
            const rows = byArea.get(area) ?? [];
            return (
              <div key={area}>
                <b data-area={area}>{area}</b>
                <span>
                  Compute{" "}
                  {amountText(measure(rows, "compute_rack_count"), "개")}
                </span>
                <span>
                  Storage {amountText(measure(rows, "storage_count"), "개")}
                </span>
              </div>
            );
          })}
        </div>
      ),
    },
  );
  const staff = sectionRows(snapshot, "staff");
  const baseYear = month.slice(0, 4);
  const [staffYear, setStaffYear] = useState({ baseYear, year: baseYear });
  const [staffHeight, setStaffHeight] = useState(0);
  cards.push({
    id: "staff-events",
    title: "년도별 입퇴사자 명단",
    icon: "users",
    tab: "staff",
    view: "overview",
    minHeight: staffHeight,
    content: (
      <StaffEvents
        rows={staff}
        baseYear={baseYear}
        year={staffYear.baseYear === baseYear ? staffYear.year : baseYear}
        setYear={year => setStaffYear({ baseYear, year })}
        onHeight={setStaffHeight}
      />
    ),
  });
  if (canViewLogs)
    cards.push({
      id: "logs",
      title: "최근 변경 이력",
      icon: "history",
      tab: "logs",
      content: (
        <Entries
          empty="변경 이력이 없습니다"
          items={snapshot.logs.map((l) => ({
            tag: l.action,
            title: l.summary,
            note: l.actor_name + " · " + l.created_at.slice(0, 10),
          }))}
        />
      ),
    });
  const selected = cards.filter((c) => !hidden.includes(c.id));
  const visible = selected.length ? selected : cards;
  const grid = useCardLayout(userId, visible);
  const spotlight = visible.find((c) => c.id === "history");
  const stats = visible.filter((c) => c.size === "stat");
  const renderCard = (c: Card) => (
    <section
      key={c.id}
      className={"dash-card " + (c.size ?? "")}
      data-id={c.id}
    >
      <h2>
        {grid.editing ? (
          <button
            className="dash-grip"
            aria-label={c.title + " 위치와 크기 조절"}
            title="방향키로 이동 · Shift + 방향키로 크기 조절"
            onKeyDown={(event) => grid.adjust(event, c.id)}
          >
            <i aria-hidden="true" />
            {c.title}
          </button>
        ) : c.tab ? (
          <button onClick={() => c.tab && navigate(c.tab, c.view)}>
            <Icon name={c.icon} size={16} />
            {c.title}
            <small>{c.detail}</small>
            <Icon name="arrow" size={15} />
          </button>
        ) : (
          <span>
            {c.title}
            <small>{c.detail}</small>
          </span>
        )}
      </h2>
      {c.content}
    </section>
  );
  return (
    <div className="dash" ref={grid.containerRef}>
      <header>
        <div>
          <small>{month.replace("-", "년 ")}월</small>
          <h1>운영 대시보드</h1>
        </div>
        <nav className="dash-actions" aria-label="대시보드 설정">
          {grid.editing ? (
            <>
              <button className="btn" onClick={grid.reset}>기본 배치</button>
              <button className="btn" onClick={grid.cancel}>취소</button>
              <button className="btn btn-primary" onClick={grid.save}>배치 저장</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => setEditing(true)}>
                <Icon name="settings" size={15} />
                카드 선택
              </button>
              {!grid.mobile && (
                <button className="btn" onClick={grid.start}>
                  <Icon name="grid" size={15} />
                  배치 편집
                </button>
              )}
            </>
          )}
        </nav>
      </header>
      {grid.editing && (
        <p className="dash-help">제목을 끌어 이동하고 오른쪽 아래 모서리를 끌어 크기를 조절하세요.</p>
      )}
      {(temporary || grid.temporary) && (
        <p role="status">
          브라우저 저장소를 사용할 수 없어 이번 화면에만 적용했습니다.
        </p>
      )}
      {editing && (
        <Picker
          cards={cards}
          hidden={hidden}
          close={() => setEditing(false)}
          save={(value) => {
            setHidden(value);
            setEditing(false);
            try {
              localStorage.setItem(storageKey, JSON.stringify(value));
              setTemporary(false);
            } catch {
              setTemporary(true);
            }
          }}
        />
      )}
      {grid.active ? (
        <GridLayout
          className={grid.editing ? "dash-grid editing" : "dash-grid"}
          width={grid.width}
          gridConfig={gridConfig}
          layout={grid.layout}
          dragConfig={{ enabled: grid.editing, handle: ".dash-grip" }}
          resizeConfig={{ enabled: grid.editing }}
          onDragStop={grid.change}
          onResizeStop={grid.change}
        >
          {visible.map(c => <div key={c.id}>{renderCard(c)}</div>)}
        </GridLayout>
      ) : (
        <>
          {(spotlight || stats.length > 0) && (
            <div className="dash-lead">
              {spotlight && renderCard(spotlight)}
              {stats.length > 0 && (
                <div className="dash-stat">{stats.map(renderCard)}</div>
              )}
            </div>
          )}
          <div className="dash-body">
            {visible
              .filter((c) => c.size !== "stat" && c !== spotlight)
              .map(renderCard)}
          </div>
        </>
      )}
    </div>
  );
}
