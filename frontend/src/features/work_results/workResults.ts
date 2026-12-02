export const regions = ["KR", "NA", "EU"] as const;
export const categories = { ticket: "티켓 처리 결과", change: "변경요청 처리 결과", incident: "장애 발생 건수" };
export type Category = keyof typeof categories;
export const countLabels = { total: "전체 건수", completed: "완료 건수", human_error_count: "휴먼에러 건수" };
const standardCounts = ["total", "completed"] as const;
const incidentCounts = [...standardCounts, "human_error_count"] as const;

export function countFields(category: Category) {
  return category === "incident" ? incidentCounts : standardCounts;
}

export function countValue(value: string) {
  const count = Number(value);
  return value !== "" && Number.isInteger(count) && count >= 0 ? count : null;
}

export function workResultCounts(row?: Record<string, unknown>) {
  const total = countValue(String(row?.total ?? ""));
  const completed = countValue(String(row?.completed ?? ""));
  return total !== null && completed !== null && completed <= total ? { total, completed } : null;
}

export function formatCount(count: number | null) {
  return count === null ? "—" : count.toLocaleString("ko-KR");
}

export function sumCounts(values: (number | null)[]) {
  const recorded = values.filter(value => value !== null);
  return recorded.length ? recorded.reduce((sum, value) => sum + value, 0) : null;
}

export function rate(total: number, completed: number) {
  return total ? (100 * completed / total).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "%" : "—";
}
