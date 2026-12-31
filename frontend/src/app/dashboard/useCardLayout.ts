import { useState, type KeyboardEvent } from "react";
import {
  moveElement, useContainerWidth, verticalCompactor, type Layout, type LayoutItem,
} from "react-grid-layout";
import useMediaQuery from "../../shared/useMediaQuery";

type Tile = { id: string; size?: "stat" | "wide"; minHeight?: number };
export const gridConfig = {
  cols: 16, rowHeight: 32, margin: [16, 16], containerPadding: [0, 0],
} as const;
const { cols } = gridConfig;
const maxH = 20;

function readLayout(key: string): Layout {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(value)) return value.filter(item =>
      typeof item?.i === "string" &&
      [item.x, item.y, item.w, item.h].every(Number.isInteger) &&
      item.x >= 0 && item.y >= 0 && item.y < 1000 &&
      item.w > 0 && item.x + item.w <= cols && item.h > 0 && item.h <= maxH
    );
  } catch {
    // The default layout also works without browser storage.
  }
  return [];
}

function arrange(cards: Tile[], width: number, saved: Layout) {
  const stats = cards.filter(c => c.size === "stat");
  const history = cards.find(c => c.id === "history");
  const body = cards.filter(c => c !== history && c.size !== "stat");
  const split = width >= 980 && history && stats.length > 0;
  const items: LayoutItem[] = [];

  function place(card: Tile, x: number, y: number, w: number, h: number) {
    const minPixels = card.size === "stat" ? 164 : card === history ? 400 : 308;
    const minW = Math.min(cols, Math.ceil((minPixels + 16) * cols / (width + 16)));
    const gap = gridConfig.margin[1];
    const contentRows = Math.ceil(((card.minHeight ?? 0) + gap) / (gridConfig.rowHeight + gap));
    const minH = Math.max(contentRows, card.size === "stat" ? 3 : card === history ? 8 : 6);
    const previous = saved.find(p => p.i === card.id);
    const span = Math.max(minW, previous?.w ?? w);
    items.push({
      i: card.id, minW, minH, maxH: Math.max(minH, maxH),
      x: Math.min(previous?.x ?? x, cols - span), y: previous?.y ?? y,
      w: span, h: Math.max(minH, previous?.h ?? h),
    });
  }

  if (history) place(history, 0, 0, split ? 10 : cols, 9);
  const perRow = split || width < 720 ? 2 : 4;
  const statWidth = split ? 3 : cols / perRow;
  stats.forEach((card, index) => place(card,
    (split ? 10 : 0) + index % perRow * statWidth,
    (history && !split ? 9 : 0) + Math.floor(index / perRow) * 3,
    statWidth, 3,
  ));
  // Add newly available cards below the saved layout without moving existing cards.
  const start = Math.max(0, ...items.map(p => p.y + p.h), ...saved.map(p => p.y + p.h));
  body.forEach((card, index) => {
    const single = card.minHeight !== undefined || width < 720 || (index % 2 === 0 && index === body.length - 1);
    const wide = width >= 980 && body[index - index % 2].size === "wide";
    const half = wide ? 10 : 8;
    const x = single || index % 2 === 0 ? 0 : half;
    place(card, x, start + index * 8, single || x ? cols - x : half, 8);
  });
  return verticalCompactor.compact(items, cols);
}

export function useCardLayout(userId: number, cards: Tile[]) {
  const key = "coc.dashboard.layout." + userId;
  const [saved, setSaved] = useState(() => readLayout(key));
  const [draft, setDraft] = useState<Layout | null>(null);
  const [temporary, setTemporary] = useState(false);
  const mobile = useMediaQuery("screen and (max-width: 800px)");
  const { width, containerRef, mounted } = useContainerWidth();
  const editing = !mobile && draft !== null;
  const active = !mobile && mounted && width > 0 && (editing || saved.length > 0);
  const layout = active ? arrange(cards, width, draft ?? saved) : [];

  function save() {
    // Keep the user's sizes for cards currently hidden in the picker.
    const next = draft?.length ? [
      ...layout, ...saved.filter(p => !cards.some(c => c.id === p.i)),
    ].map(({ i, x, y, w, h, minH }) => ({
      i, x, y, w,
      // Automatic roster growth belongs to the displayed year, not the saved size.
      h: i === "staff-events" && h === minH ? 6 : h,
    })) : [];
    setSaved(next);
    setDraft(null);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  function adjust(event: KeyboardEvent, id: string) {
    const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
    const dy = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
    if (!dx && !dy) return;
    event.preventDefault();
    const next = layout.map(item => ({ ...item }));
    const item = next.find(p => p.i === id)!;
    if (event.shiftKey) {
      item.w = Math.min(cols - item.x, Math.max(item.minW!, item.w + dx));
      item.h = Math.min(item.maxH!, Math.max(item.minH!, item.h + dy));
    } else {
      const x = Math.max(0, Math.min(cols - item.w, item.x + dx));
      const y = Math.max(0, item.y + dy * item.h);
      setDraft(verticalCompactor.compact(moveElement(next, item, x, y, true, false, "vertical", cols), cols));
      return;
    }
    setDraft(verticalCompactor.compact(next, cols));
  }

  return {
    mobile, containerRef, width, active, editing, layout, temporary, adjust, save,
    start: () => setDraft(saved), cancel: () => setDraft(null),
    reset: () => setDraft([]), change: (next: Layout) => setDraft(next),
  };
}
