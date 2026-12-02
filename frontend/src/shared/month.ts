import { regionalInput } from "./regionalTime";

export const currentMonth = () => regionalInput(new Date(), "KR").slice(0, 7);

export function monthAt(month: string, offset: number) {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value - 1 + offset, 1)).toISOString().slice(0, 7);
}
