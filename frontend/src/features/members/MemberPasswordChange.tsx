import { useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/client";
import { useAuth } from "../../shared/auth/AuthContext";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Modal from "../../shared/components/Modal";
import { errorMessage } from "../../shared/errors";

export default function MemberPasswordChange({ onClose, onSaved }: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (password !== confirm) {
      setError("비밀번호 확인이 일치하지 않습니다.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await changePassword(password, confirm, current);
      onSaved();
    } catch (cause) {
      const fieldError = cause instanceof ApiError && Object.values(cause.fieldErrors).flat()[0];
      setError(fieldError || errorMessage(cause));
      setSaving(false);
    }
  }

  return <Modal title="내 비밀번호 변경" className="members-modal" onClose={() => { if (!saving) onClose(); }}>
    <form className="members-form" onSubmit={submit}>
      <fieldset className="members-fields" disabled={saving}>
        <label>현재 비밀번호<input type="password" autoComplete="current-password" required maxLength={128}
          value={current} onChange={event => setCurrent(event.target.value)} /></label>
        <label>새 비밀번호<input type="password" autoComplete="new-password" required minLength={4} maxLength={128}
          value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label>새 비밀번호 확인<input type="password" autoComplete="new-password" required minLength={4} maxLength={128}
          value={confirm} onChange={event => setConfirm(event.target.value)} /></label>
      </fieldset>
      <ErrorMessage message={error} />
      <div className="actions">
        <button type="button" className="btn" disabled={saving} onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "변경 중…" : "비밀번호 변경"}</button>
      </div>
    </form>
  </Modal>;
}
