import homeLogo from "./home-logo.svg";
import "./resources.css";
import "./resources.desktop.css";
import { sectionRows, type Bootstrap, type DataRow } from "../../shared/api/operations";
import DataTable from "../../shared/components/DataTable";
import type { FeatureDefinition, FeaturePageProps } from "../../shared/feature";
import type { Field } from "../../shared/fields";
import type { SectionConfig } from "../../shared/sections/types";
import { resourceFields } from "./fields";
import ResourceComparison from "./ResourceComparison";
import ResourceTopology from "./ResourceTopology";
import { resourceReport } from "./report";
import ResourcesPage from "./ResourcesPage";

/** DB 관리 조회 표: 수량 열 아래에 합계를 붙입니다. 빈 값은 합계에서 빼고 "+ 미입력"으로 알립니다. */
function totalsFooter(rows: DataRow[], columns: Field[]) {
  return (
    <tfoot>
      <tr>
        <td className="row-number">합계</td>
        <td colSpan={3}>합계</td>
        {columns.slice(3).map((field) => (
          <td
            key={field.key}
            className={field.type === "number" ? "numeric" : ""}
          >
            {field.type === "number" ? (
              <>
                {rows
                  .reduce(
                    (sum, row) => sum + Number(row[field.key] ?? 0),
                    0,
                  )
                  .toLocaleString("ko-KR")}
                {rows.some((row) => row[field.key] == null) && (
                  <small> + 미입력</small>
                )}
              </>
            ) : (
              ""
            )}
          </td>
        ))}
      </tr>
    </tfoot>
  );
}

const section: SectionConfig = {
  key: "resources",
  label: "인프라 자원",
  fields: resourceFields,
  filterKey: "region",
  searchPlaceholder: "이름, 분류, 비고 검색",
  Table: ({ rows, data }: { rows: DataRow[]; data: Bootstrap }) => (
    <DataTable columns={resourceFields(data)} rows={rows} footer={totalsFooter} />
  ),
};

function ResourceOverview({ data, snapshot }: FeaturePageProps) {
  return <ResourceTopology
    key={snapshot.month}
    rows={sectionRows(snapshot, "resources")}
    data={data}
    month={snapshot.month}
    revision={snapshot.revision}
  />;
}

function ResourceInventory({
  data,
  snapshot,
  loading,
  user,
  refresh,
  setDirty,
  setBusy,
}: FeaturePageProps) {
  return (
    <ResourcesPage
      key={snapshot.month}
      month={snapshot.month}
      revision={snapshot.revision}
      rows={sectionRows(snapshot, "resources")}
      data={data}
      canManage={Boolean(user?.is_staff && data.can_manage)}
      loading={loading}
      refresh={refresh}
      setDirty={setDirty}
      setBusy={setBusy}
    />
  );
}

const resourcePages = [
    { id: "", label: "권역별 자원 구성도", mobileLabel: "구성도", Page: ResourceOverview },
    { id: "inventory", label: "자원 목록표", mobileLabel: "자원 목록", Page: ResourceInventory },
    { id: "comparison", label: "자원 증감 추이", mobileLabel: "증감 추이", Page: ResourceComparison },
 ];

const feature: FeatureDefinition = {
  id: "resources",
  report: resourceReport,
  label: "인프라 자원",
  icon: "server",
  order: 20,
  keepDraftOnRefresh: true,
  english: "INFRASTRUCTURE",
  homeCard: { logo: homeLogo, tone: "mist" },
  description: "리전·서비스별 Host, VM, Storage 현황을 확인하세요.",
  homeCount: (snapshot) => `${sectionRows(snapshot, "resources").length}개 자원`,
  subpages: resourcePages,
  Page: ResourceOverview,
};

export default feature;
