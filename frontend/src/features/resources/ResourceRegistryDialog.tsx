import { useState } from "react";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Modal from "../../shared/components/Modal";
import { errorMessage } from "../../shared/errors";
export type ResourceRegistryKind = "region" | "service";
export type ResourceRegistryEntry = { id: string | number; value: string; code?: string };
export const registryLabels = { region: "리전", service: "서비스" };
const maxLength = { region: 80, service: 40 };

export default function ResourceRegistryDialog({ kind, codes, entries, onClose, onSave, onDelete }: {
  kind: ResourceRegistryKind;
  codes: string[];
  entries: ResourceRegistryEntry[];
  onClose: () => void;
  onSave: (entry: ResourceRegistryEntry | null, value: string, code: string) => Promise<void>;
  onDelete: (entry: ResourceRegistryEntry) => Promise<void>;
}) {
  const [draft, setDraft] = useState<ResourceRegistryEntry | null>(null);
  const [deleting, setDeleting] = useState<ResourceRegistryEntry | null>(null);
  const [value, setValue] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = registryLabels[kind];

  function open(entry: ResourceRegistryEntry = { id: "", value: "" }) {
    setDraft(entry);
    setValue(entry.value);
    setCode(entry.code ?? codes[0] ?? "");
    setDeleting(null);
    setError("");
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      setDraft(null);
      setDeleting(null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`${label} 관리`} className="resource-registry-dialog" onClose={() => { if (!busy) onClose(); }}>
      <div className="resource-registry-toolbar">
        <button type="button" className="btn btn-primary" disabled={busy || (kind === "region" && !codes.length)}
          onClick={() => open()}>{label} 추가</button>
      </div>
      <ul className="resource-registry-list">
        {entries.map(entry => (
          <li key={entry.id}>
            <span>{entry.value}{entry.code && <small>{entry.code}</small>}</span>
            <div className="resource-row-actions">
              <button type="button" className="btn btn-sm" disabled={busy} aria-label={`${entry.value} 수정`}
                onClick={() => open(entry)}>수정</button>
              <button type="button" className="btn btn-sm btn-danger" disabled={busy} aria-label={`${entry.value} 삭제`}
                onClick={() => { setDraft(null); setDeleting(entry); setError(""); }}>삭제</button>
            </div>
          </li>
        ))}
      </ul>
      {!entries.length && <p>등록된 {label} 없음</p>}
      {draft && <form className="resource-region-form" key={draft.id} onSubmit={(event) => {
        event.preventDefault();
        if (busy || !value.trim() || (kind === "region" && !code)) return;
        void run(() => onSave(draft.id === "" ? null : draft, value.trim(), code));
      }}>
        <label>
          {`${label} 이름`}
          <input value={value} disabled={busy} required autoFocus maxLength={maxLength[kind]}
            onChange={event => setValue(event.target.value)} />
        </label>
        {kind === "region" && <label>
          리전 코드
          <select className="select-picker" value={code} disabled={busy} required onChange={event => setCode(event.target.value)}>
            {draft.code && !codes.includes(draft.code) &&
              <option value={draft.code} disabled>{draft.code} (기존)</option>}
            {codes.map(option => <option key={option}>{option}</option>)}
          </select>
        </label>}
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={() => { setDraft(null); setError(""); }}>취소</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !value.trim()}>
            {busy ? "저장 중…" : draft.id === "" ? "등록" : "수정 저장"}
          </button>
        </div>
      </form>}
      {deleting && <div className="resource-registry-confirm">
        <p><strong>{deleting.value}</strong> 항목을 삭제하시겠습니까?</p>
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={() => { setDeleting(null); setError(""); }}>취소</button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void run(() => onDelete(deleting))}>
            {busy ? "삭제 중…" : "삭제 확인"}
          </button>
        </div>
      </div>}
      <ErrorMessage message={error} />
    </Modal>
  );
}
