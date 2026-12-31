import { useCallback, useEffect, useState } from "react";
import {
  createInvite,
  getInviteLink,
  getInviteOptions,
  inviteLink,
  listInvites,
  revokeInvite,
  STATUS_LABELS,
  type Invite,
  type InviteOptions,
} from "../shared/api/invites";
import ErrorMessage from "../shared/components/ErrorMessage";
import Modal from "../shared/components/Modal";
import { errorMessage } from "../shared/errors";
import "./invite.css";

function shortDate(iso: string) {
  return new Date(iso).toLocaleString("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

type DisplayedLink = { id: number; url: string; copied: boolean | null };

function InviteLinkBox({ link, label, onCopy }: { link: DisplayedLink; label: string; onCopy: () => void }) {
  return (
    <div className="invite-created">
      <input readOnly value={link.url} aria-label={label} onFocus={(event) => event.target.select()} />
      <button type="button" className="btn" onClick={onCopy}>복사</button>
      {link.copied !== null && <small role="status">{link.copied
        ? "클립보드에 복사했습니다."
        : "자동 복사가 막혀 있습니다. 링크를 직접 복사해 주세요."}</small>}
    </div>
  );
}

// 선택지가 하나뿐이면(일반 팀원) 고정값으로, 여럿이면(관리자) 선택 상자로 보여 줍니다.
function OptionField({
  label,
  unit,
  choices,
  value,
  disabled,
  onChange,
}: {
  label: string;
  unit: string;
  choices: number[];
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label>
      <span>{label}</span>
      {choices.length <= 1 ? (
        <strong className="invite-fixed">
          {value}
          {unit}
        </strong>
      ) : (
        <select
          value={String(value)}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {choices.map((choice) => (
            <option key={choice} value={String(choice)}>
              {choice}
              {unit}
            </option>
          ))}
        </select>
      )}
    </label>
  );
}

// 관리자 전용 초대 링크 생성·공유.
export default function InviteDialog({ onClose }: { onClose: () => void }) {
  const [options, setOptions] = useState<InviteOptions | null>(null);
  const [expiresDays, setExpiresDays] = useState(1);
  const [maxUses, setMaxUses] = useState(10);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [created, setCreated] = useState<DisplayedLink | null>(null);
  const [revealed, setRevealed] = useState<DisplayedLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setInvites(await listInvites());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void reload();
    getInviteOptions()
      .then((loaded) => {
        setOptions(loaded);
        setExpiresDays(loaded.default_expires_days);
        setMaxUses(loaded.default_max_uses);
      })
      .catch((err) => setError(errorMessage(err)));
  }, [reload]);

  async function onCreate() {
    if (busy || !options) return;
    setBusy(true);
    setError(null);
    try {
      const invite = await createInvite(expiresDays, maxUses);
      const url = inviteLink(invite.token);
      setCreated({ id: invite.id, url, copied: await copyText(url) });
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onReveal(id: number) {
    if (busy) return;
    if (revealed?.id === id) {
      setRevealed(null);
      return;
    }
    setBusy(true);
    setError(null);
    setRevealed(null);
    try {
      const { token } = await getInviteLink(id);
      setRevealed({ id, url: inviteLink(token), copied: null });
    } catch (err) {
      setError(errorMessage(err));
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(link: DisplayedLink, setLink: typeof setCreated) {
    const copied = await copyText(link.url);
    setLink(current => current?.id === link.id ? { ...current, copied } : current);
  }

  async function onRevoke(id: number) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await revokeInvite(id);
      setCreated(current => current?.id === id ? null : current);
      setRevealed(current => current?.id === id ? null : current);
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal className="management-dialog" title="팀원 초대" onClose={() => !busy && onClose()}>
      <p className="invite-intro">
        관리자 초대 링크를 팀원에게 전달하면 이름·이메일·비밀번호로 가입 가능
      </p>
      <div className="invite-create">
        <OptionField
          label="사용 기간"
          unit="일"
          choices={options?.expires_days ?? []}
          value={expiresDays}
          disabled={busy}
          onChange={setExpiresDays}
        />
        <OptionField
          label="가입 인원"
          unit="명"
          choices={options?.max_uses ?? []}
          value={maxUses}
          disabled={busy}
          onChange={setMaxUses}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !options}
          onClick={onCreate}
        >
          {busy ? "처리 중…" : "링크 만들기"}
        </button>
      </div>

      {created && <InviteLinkBox link={created} label="새 초대 링크" onCopy={() => void copyLink(created, setCreated)} />}

      <ErrorMessage message={error} />

      <h3 className="invite-list-title">만든 링크</h3>
      {invites === null ? (
        <p className="invite-empty">불러오는 중…</p>
      ) : invites.length === 0 ? (
        <p className="invite-empty">아직 만든 초대 링크가 없습니다.</p>
      ) : (
        <ul className="invite-list">
          {invites.map((invite) => (
            <li key={invite.id} className={`invite-item invite-${invite.status}`}>
              <div className="invite-item-meta">
                <strong>…{invite.token_hint}</strong>
                <span className="invite-status">{STATUS_LABELS[invite.status]}</span>
                <small>
                  {invite.created_by_name} · {shortDate(invite.expires_at)}까지 · 가입{" "}
                  {invite.use_count}
                  {invite.max_uses === null ? "명" : `/${invite.max_uses}명`}
                </small>
                {invite.joined.length > 0 && <small>가입: {invite.joined.join(", ")}</small>}
                {invite.status === "active" && !invite.can_reveal && <small>이전에 발급된 링크는 다시 조회할 수 없습니다.</small>}
              </div>
              {invite.status === "active" && (
                <div className="invite-item-actions">
                  {invite.can_reveal && <button type="button" className="btn" disabled={busy}
                    aria-expanded={revealed?.id === invite.id} onClick={() => void onReveal(invite.id)}>
                    {revealed?.id === invite.id ? "링크 숨기기" : "링크 보기"}
                  </button>}
                  <button type="button" className="btn" disabled={busy} onClick={() => void onRevoke(invite.id)}>취소</button>
                </div>
              )}
              {invite.status === "active" && revealed?.id === invite.id &&
                <InviteLinkBox link={revealed} label="기존 초대 링크" onCopy={() => void copyLink(revealed, setRevealed)} />}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
