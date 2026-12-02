import type { FeatureDefinition } from "../../shared/feature";
import ReportPage from "./ReportPage";

const feature: FeatureDefinition = {
  id: "report",
  label: "구 리포트",
  icon: "layers",
  order: 11,
  english: "LEGACY OPERATIONS REPORT",
  Page: ReportPage,
};

export default feature;
