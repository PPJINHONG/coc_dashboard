import { useEffect, useRef, useState } from "react";

type Props = {
  busy: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onCopy?: () => void;
};

export default function NoticeMenu({ busy, onEdit, onDelete, onCopy }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = [
    { label: "수정", action: onEdit },
    { label: "복사", action: onCopy },
    { label: "삭제", action: onDelete },
  ].filter(item => item.action);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  if (!items.length) return null;
  return (
    <div className="notice-menu" ref={root}
      onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        if (!open) return setOpen(true);
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();
      }}>
      <button ref={trigger} type="button" className="icon-button" disabled={busy}
        aria-label="공지 더보기" title="공지 더보기" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
          {[4, 9, 14].map(y => <circle key={y} cx="9" cy={y} r="1.35" />)}
        </svg>
      </button>
      {open && <div role="menu" aria-label="공지 작업">
        {items.map(({ label, action }) => (
          <button key={label} role="menuitem" type="button" disabled={busy} className={label === "삭제" ? "danger" : ""}
            onClick={() => { close(); action?.(); }}>{label}</button>
        ))}
      </div>}
    </div>
  );
}
