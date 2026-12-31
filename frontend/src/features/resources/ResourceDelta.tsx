import Icon from "../../shared/components/Icon";
import { signed } from "./resourceMetrics";

export default function ResourceDelta({ change, unit, fallback = "비교 자료 부족" }: {
  change: number | null;
  unit: string;
  fallback?: string;
}) {
  return <b className="resource-delta-value" data-sign={Math.sign(change ?? 0)}>
    {change !== null && <Icon name="arrow" size={14} />}
    {change === null ? fallback : signed(change) + unit}
  </b>;
}
