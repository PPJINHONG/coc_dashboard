import { useEffect, useState } from "react";
import { request } from "../api/client";
import { errorMessage } from "../errors";
import ErrorMessage from "./ErrorMessage";
import Modal from "./Modal";
import ProfileAvatar, { presets } from "./ProfileAvatar";

type Props = {
  account: { id: number; name: string; avatar?: string | null };
  onSaved: (avatar: string) => void;
  setBusy: (busy: boolean) => void;
  disabled: boolean;
};

export default function AvatarPicker({ account, onSaved, setBusy, disabled }: Props) {
  const [open, setOpen] = useState(false);
  return <div className="avatar-picker">
    <button type="button" className="avatar-trigger" disabled={disabled} onClick={() => setOpen(true)}
      aria-label={account.name + " 프로필 사진 변경"} aria-haspopup="dialog">
      <ProfileAvatar value={account.avatar} name={account.name} size={72} />
      <span>사진 변경</span>
    </button>
    {open && <AvatarDialog account={account} setBusy={setBusy} onSaved={onSaved} close={() => setOpen(false)} />}
  </div>;
}

function AvatarDialog({ account, onSaved, setBusy, close }: Omit<Props, "disabled"> & { close: () => void }) {
  const [choice, setChoice] = useState(account.avatar);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => () => { if (choice?.startsWith("blob:")) URL.revokeObjectURL(choice); }, [choice]);

  async function save() {
    if (saving || !choice) return;
    setSaving(true);
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      if (file) body.append("photo", file);
      else body.append("preset", choice);
      const result = await request<{ avatar: string }>("PUT", `/api/members/${account.id}/avatar/`, body);
      onSaved(result.avatar);
      close();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
      setSaving(false);
    }
  }

  return <Modal title="프로필 사진 변경" className="avatar-dialog" closeOnBackdrop onClose={() => { if (!saving) close(); }}>
    <div className="avatar-preview">
      <ProfileAvatar name={account.name} value={choice} size={80} />
      <div>
        <input type="file" hidden accept="image/jpeg,image/png,image/webp" id="profile-photo" disabled={saving}
          onChange={event => {
            const photo = event.target.files?.[0];
            event.target.value = "";
            if (!photo) return;
            if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type) || photo.size > 5 * 1024 * 1024) {
              setError("5MB 이하의 JPG, PNG, WebP 사진을 선택하세요.");
              return;
            }
            setError("");
            setFile(photo);
            setChoice(URL.createObjectURL(photo));
          }} />
        <button type="button" className="btn" disabled={saving} onClick={() => document.getElementById("profile-photo")?.click()}>사진 업로드</button>
        <small>JPG, PNG, WebP · 최대 5MB</small>
      </div>
    </div>
    <strong>기본 색상</strong>
    <div className="avatar-colors" role="group" aria-label="기본 색상">
      {presets.map(code => <button type="button" key={code} aria-label={`색상 ${code}`} disabled={saving}
        aria-pressed={choice === code} onClick={() => { setFile(undefined); setChoice(code); setError(""); }}>
        <ProfileAvatar value={code} name="" size={48} />
        <span>{code}</span>
      </button>)}
    </div>
    <ErrorMessage message={error} />
    <div className="actions">
      <button type="button" className="btn" disabled={saving} onClick={close}>취소</button>
      <button type="button" className="btn btn-primary" disabled={saving || !choice || choice === account.avatar}
        onClick={() => void save()}>{saving ? "저장 중…" : "사진 저장"}</button>
    </div>
  </Modal>;
}
