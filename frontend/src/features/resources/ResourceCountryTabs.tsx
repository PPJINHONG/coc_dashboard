import type { DataRow } from "../../shared/api/operations";
import { areaOrder } from "./resourceMetrics";

export default function ResourceCountryTabs({ groups, total, country, onChange }: {
  groups: Map<string, DataRow[]>;
  total: number;
  country: string;
  onChange: (country: string) => void;
}) {
  return <div className="inventory-country-tabs resource-country-tabs" role="group" aria-label="국가별 자원">
    <button type="button" aria-pressed={!country} onClick={() => onChange("")}>
      전체 자원 <span>{total}</span>
    </button>
    {areaOrder([...groups.keys()]).map(code => (
      <button type="button" key={code} data-region={code} aria-pressed={country === code} onClick={() => onChange(code)}>
        {code} <span>{groups.get(code)?.length ?? 0}</span>
      </button>
    ))}
  </div>;
}
