import { useEffect, useRef, useState } from "react";
import type { User } from "../shared/api/auth";
import Icon from "../shared/components/Icon";
import ProfileAvatar from "../shared/components/ProfileAvatar";

type Props = {
  user: User;
  busy: boolean;
  onProfile?: () => void;
  onLogout: () => void;
};

export default function AccountMenu({ user, busy, onProfile, onLogout }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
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

  return (
    <div className="account-menu" ref={root}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => { if (open && event.key === "Escape") close(); }}>
      <button type="button" className="account-trigger" ref={trigger} disabled={busy}
        aria-label={`${user.name} 계정 메뉴`} aria-expanded={open} aria-controls="account-options"
        title={user.email || user.name} onClick={() => setOpen(!open)}>
        <ProfileAvatar name={user.name} value={user.avatar} size={30} />
        <span className="account-identity"><strong>{user.name}</strong><small>{user.email}</small></span>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="m5 6 3-3 3 3m-6 4 3 3 3-3" />
        </svg>
      </button>
      <div id="account-options" hidden={!open}>
        {onProfile && <button type="button" disabled={busy} onClick={() => { close(); onProfile(); }}>
          <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="10" cy="10" r="8.4" /><circle cx="10" cy="7.8" r="2.4" /><path d="M5.6 17a4.4 4.4 0 0 1 8.8 0" />
          </svg>
          Profile
        </button>}
        <button type="button" className="account-logout" disabled={busy} onClick={() => { close(); onLogout(); }}>
          <Icon name="logout" size={17} />Log out
        </button>
      </div>
    </div>
  );
}
