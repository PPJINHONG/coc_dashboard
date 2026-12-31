import homeLogo from "./home-logo.svg";
import "./staff.css";
import "./staff.desktop.css";
import { sectionRows } from "../../shared/api/operations";
import type { FeatureDefinition, FeaturePageProps } from "../../shared/feature";
import type { SectionConfig } from "../../shared/sections/types";
import { staffFields } from "./fields";
import StaffPage from "./StaffPage";
import StaffTable from "./StaffTable";

const section: SectionConfig = {
  key: "staff",
  label: "운영 인력",
  fields: () => staffFields(),
  filterKey: "country_code",
  searchPlaceholder: "성명, 직책, 업무, 근무지, IP·계정 검색",
  pageClassName: " staff-page",
  Table: StaffTable,
};

function StaffOverview(props: FeaturePageProps) {
  return <StaffPage {...props} section={section} view="people" />;
}

function StaffTrendPage(props: FeaturePageProps) {
  return <StaffPage {...props} section={section} view="trend" />;
}

const staffPages = [
  { id: "", label: "인력 추이", Page: StaffTrendPage },
  { id: "overview", label: "인력 현황", Page: StaffOverview },
];

const feature: FeatureDefinition = {
  id: "staff",
  label: "운영 인력",
  icon: "users",
  order: 30,
  monthSelection: false,
  english: "PEOPLE",
  report: ({ snapshot }) => {
    const people = sectionRows(snapshot, "staff");
    return {
      scope: "조회 시점의 권역별 등록 인원",
      figures: ["KR", "EU", "NA"].map((label) => ({
        label, value: people.filter((person) => person.country_code === label).length, unit: "명",
      })),
    };
  },
  homeCard: { logo: homeLogo, tone: "forest" },
  description: "운영 인력의 배치와 역할, 근무 현황을 확인하세요.",
  homeCount: (snapshot) => `${sectionRows(snapshot, "staff").length}명 배치`,
  subpages: staffPages,
  Page: StaffTrendPage,
};

export default feature;
