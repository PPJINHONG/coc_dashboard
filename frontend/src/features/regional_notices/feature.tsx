import homeLogo from "./home-logo.svg";
import "./regional_notices.css";
import "./regional_notices.desktop.css";
import type { FeatureDefinition, FeaturePageProps } from "../../shared/feature";
import RegionalNoticesPage from "./RegionalNoticesPage";
import { noticeReport } from "./report";

function RegionalTimeline(props: FeaturePageProps) {
  return <RegionalNoticesPage {...props} view="timeline" />;
}

function RegionalList(props: FeaturePageProps) {
  const view = props.view === "new" ? "new" : "list";
  return <RegionalNoticesPage key={view} {...props} view={view} />;
}

const feature: FeatureDefinition = {
  id: "regional_notices",
  report: noticeReport,
  label: "작업 공지",
  icon: "flag",
  order: 55,
  english: "WORK NOTICES",
  homeCard: { logo: homeLogo, tone: "sage" },
  description: "공지 목록과 캘린더에서 리전별 작업 일정을 확인하세요.",
  homeCount: (snapshot) => `${Number(snapshot.totals.regional_notices ?? 0)}개 공지`,
  subpages: [
    { id: "", label: "공지 목록", Page: RegionalList },
    { id: "calendar", label: "캘린더", Page: RegionalTimeline },
  ],
  Page: RegionalList,
};

export default feature;
