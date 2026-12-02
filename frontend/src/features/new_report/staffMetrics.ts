import type { DataRow } from "../../shared/api/operations";
import { regionalInput } from "../../shared/regionalTime";
import { regions } from "../work_results/workResults";

export function staffMetrics(people: DataRow[], month: string, now = new Date()) {
  const first = `${month}-01`;
  const monthStart = new Date(`${first}T00:00:00Z`);
  const previousEnd = new Date(monthStart);
  previousEnd.setUTCDate(0);
  const openingDate = previousEnd.toISOString().slice(0, 10);
  const monthEnd = new Date(monthStart);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  const closingDate = monthEnd.toISOString().slice(0, 10);
  const today = regionalInput(now, "KR").slice(0, 10);
  const cutoff = today < closingDate ? today : closingDate;
  const hasStarted = cutoff >= first;
  const inMonth = (date: string) => first <= date && date <= cutoff;
  const changes: { region: string; note: string }[] = [];

  const metrics = regions.map(region => {
    const events: { date: string; description: string }[] = [];
    let headcount = 0, periodHeadcount = 0, opening = 0, changed = 0, entries = 0, exits = 0, departures = 0;

    for (const person of people.filter(row => row.country_code === region && row.deployment_date)) {
      const start = String(person.deployment_date);
      const assignmentEnd = String(person.assignment_end_date ?? "");
      const resignation = String(person.resignation_date ?? "");
      const end = assignmentEnd && (!resignation || assignmentEnd < resignation) ? assignmentEnd : resignation;
      const activeOn = (date: string) => start <= date && (!assignmentEnd || assignmentEnd > date)
        && (!resignation || resignation >= date);
      const joined = inMonth(start);
      const left = Boolean(end && start <= end && inMonth(end));
      headcount += Number(activeOn(today));
      periodHeadcount += Number(activeOn(cutoff));
      opening += Number(activeOn(openingDate));
      entries += Number(joined);
      departures += Number(left);
      changed += Number(joined || left);
      exits += Number(Boolean(assignmentEnd && start <= assignmentEnd && inMonth(assignmentEnd)));
      if (joined) events.push({ date: start, description: `${person.staff_name} 투입` });
      if (left) events.push({ date: end, description: `${person.staff_name} ${end === resignation ? "퇴사" : "업무 종료"}` });
    }

    if (events.length) {
      const note = events.sort((a, b) => a.date.localeCompare(b.date))
        .map(({ date, description }) => `${date.slice(5).replace("-", "/")} ${description}`).join("\n");
      changes.push({ region, note });
    }
    return { region, headcount, periodHeadcount, opening, changed, entries, exits, departures };
  });


  return { metrics, changes, hasStarted };
}
