import type { ReportSource } from "../../shared/featureReport";
import { listHandovers } from "./api";

export const handoverReport: ReportSource = async ({ snapshot, user }) => {
  if (!user) return null;
  const { rows } = await listHandovers(snapshot.month);
  return {
    scope: `${snapshot.month} 기준 핸드오버`,
    entries: rows.map((row) => ({
      id: row.id,
      region: row.region,
      title: row.title,
      content: row.report_headline,
      facts: [
        ["권역", row.region], ["상태", row.status_label],
        ["우선순위", row.priority_label], ["분류", row.category_label],
      ],
    })),
  };
};
