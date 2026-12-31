import type { DataRow } from "../../shared/api/operations";
import { categories, countValue, formatCount, rate, regions, sumCounts, workResultCounts, type Category } from "./workResults";

type Props = {
  category: Category;
  rows: DataRow[];
  editable: boolean;
  onEdit: () => void;
};

function note(value: unknown) {
  return typeof value === "string" && value.trim() ? value : "—";
}

export default function WorkResultsSection({ category, rows, editable, onEdit }: Props) {
  const incident = category === "incident";
  const title = categories[category];
  const results = regions.map(region => {
    const row = rows.find(item => item.category === category && item.country_code === region);
    const progress = workResultCounts(row);
    return {
      region,
      total: progress?.total ?? null,
      completed: progress?.completed ?? null,
      errors: countValue(String(row?.human_error_count ?? "")),
      notes: note(row?.notes),
      errorNotes: note(row?.human_error_notes),
    };
  });
  const totals = {
    region: "합계",
    total: sumCounts(results.map(row => row.total)),
    completed: sumCounts(results.map(row => row.completed)),
    errors: sumCounts(results.map(row => row.errors)),
  };

  function cells({total, completed, errors}: typeof totals) {
    const recorded = total !== null && completed !== null;
    return <>
      <td>{formatCount(total)}</td>
      <td>{formatCount(completed)}</td>
      <td>{recorded ? formatCount(total - completed) : "—"}</td>
      <td>{recorded ? rate(total, completed) : "—"}</td>
      {incident && <td>{formatCount(errors)}</td>}
    </>;
  }

  return <section className="result-section" aria-labelledby={category + "-heading"}>
    <div className="result-heading">
      <h2 id={category + "-heading"}>{title}</h2>
      <button type="button" className="btn" aria-label={title + " 수정"} disabled={!editable} onClick={onEdit}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21l5-1L21 7a2.83 2.83 0 0 0-4-4L4 16zM14 6l4 4"/>
        </svg>
        수정
      </button>
    </div>
    <div className="result-scroll" tabIndex={0} role="region" aria-label={title + " 표"}>
      <table aria-label={title}>
        <thead><tr>
          <th scope="col">리전</th>
          <th scope="col">전체 건수</th>
          <th scope="col">완료 건수</th>
          <th scope="col">미완료 건수</th>
          <th scope="col">완료율</th>
          {incident && <th scope="col">휴먼에러 건수</th>}
          <th scope="col" className="result-note">비고</th>
          {incident && <th scope="col" className="result-note">휴먼에러 비고</th>}
        </tr></thead>
        <tbody>{results.map(row => <tr key={row.region}>
          <th scope="row"><span className="result-region" style={{backgroundColor: `var(--region-${row.region.toLowerCase()})`}}/>{row.region}</th>
          {cells(row)}
          <td className="result-note">{row.notes}</td>
          {incident && <td className="result-note">{row.errorNotes}</td>}
        </tr>)}</tbody>
        <tfoot><tr>
          <th scope="row">합계</th>
          {cells(totals)}
          <td colSpan={incident ? 2 : 1} />
        </tr></tfoot>
      </table>
    </div>
  </section>;
}
