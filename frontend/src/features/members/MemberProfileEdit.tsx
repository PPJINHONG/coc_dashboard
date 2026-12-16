import { useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/client";
import type { User } from "../../shared/api/auth";
import { useAuth } from "../../shared/auth/AuthContext";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Modal from "../../shared/components/Modal";
import { errorMessage } from "../../shared/errors";
import { saveMember } from "./api";

type Action = "email" | "password";

export default function MemberProfileEdit({ user, onClose, onEmailSaved, setBusy }: {
  user: User;
  onClose: () => void;
  onEmailSaved: (email: string) => void;
  setBusy: (value: boolean) => void;
}) {
  const { changePassword, updateProfile } = useAuth();
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState<Action | null>(null);
  const [feedback, setFeedback] = useState<{ action: Action; message: string; error: boolean } | null>(null);

  async function save(action: Action, change: () => Promise<string>) {
    setSaving(action);
    setBusy(true);
    setFeedback(null);
    try {
      setFeedback({ action, message: await change(), error: false });
    } catch (cause) {
      const fieldError = cause instanceof ApiError && Object.values(cause.fieldErrors).flat()[0];
      setFeedback({ action, message: fieldError || errorMessage(cause), error: true });
    } finally {
      setSaving(null);
      setBusy(false);
    }
  }

  function submitEmail(event: FormEvent) {
    event.preventDefault();
    if (saving || email.trim() === user.email) return;
    void save("email", async () => {
      const updated = await saveMember(user.id, { email: email.trim() });
      updateProfile(updated);
      setEmail(updated.email);
      onEmailSaved(updated.email);
      return "이메일을 변경했습니다.";
    });
  }

  function submitPassword(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (password !== confirm) {
      setFeedback({ action: "password", message: "비밀번호 확인이 일치하지 않습니다.", error: true });
      return;
    }
    void save("password", async () => {
      await changePassword(password, confirm);
      setPassword("");
      setConfirm("");
      return "비밀번호를 변경했습니다. 다른 기기의 로그인 세션은 종료했습니다.";
    });
  }

  function message(action: Action) {
    if (feedback?.action !== action) return null;
    return feedback.error ? <ErrorMessage message={feedback.message} />
      : <p className="members-notice" role="status">{feedback.message}</p>;
  }

  return <Modal title="내 정보 수정" className="members-modal" onClose={() => { if (!saving) onClose(); }}>
    <div className="members-profile-editor">
      <form onSubmit={submitEmail} aria-label="이메일 변경">
        <fieldset className="members-fields" disabled={Boolean(saving)}>
          <label>이메일<input type="email" autoComplete="email" required maxLength={254}
            value={email} onChange={event => setEmail(event.target.value)} /></label>
          {message("email")}
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={email.trim() === user.email}>
              {saving === "email" ? "변경 중…" : "이메일 변경"}
            </button>
          </div>
        </fieldset>
      </form>
      <form onSubmit={submitPassword} aria-label="비밀번호 변경">
        <fieldset className="members-fields" disabled={Boolean(saving)}>
          <label>새 비밀번호<input type="password" autoComplete="new-password" required minLength={4} maxLength={128}
            value={password} onChange={event => setPassword(event.target.value)} /></label>
          <label>새 비밀번호 확인<input type="password" autoComplete="new-password" required minLength={4} maxLength={128}
            value={confirm} onChange={event => setConfirm(event.target.value)} /></label>
          {message("password")}
          <div className="actions">
            <button type="submit" className="btn btn-primary">{saving === "password" ? "변경 중…" : "비밀번호 변경"}</button>
          </div>
        </fieldset>
      </form>
    </div>
  </Modal>;
}
