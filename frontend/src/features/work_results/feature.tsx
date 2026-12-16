import type { FeatureDefinition } from "../../shared/feature";
import WorkResultsPage, { workResultsTitle } from "./WorkResultsPage";

export default {
  id: "work_results",
  label: workResultsTitle,
  parentTab: "regional_handovers",
  icon: "work",
  order: 65,
  english: "WORK RESULTS",
  description: "리전별 티켓·변경요청·장애의 처리 건수 및 완료율을 확인하세요.",
  Page: WorkResultsPage,
} satisfies FeatureDefinition;
