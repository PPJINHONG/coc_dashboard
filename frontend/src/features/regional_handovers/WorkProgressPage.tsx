import { useEffect, useState, type FormEvent } from "react";
import ErrorMessage from "../../shared/components/ErrorMessage";
import Panel from "../../shared/components/Panel";
import { errorMessage } from "../../shared/errors";
import type { FeaturePageProps } from "../../shared/feature";
import { getWorkProgress, saveWorkProgress } from "./api";
import WorkProgressDocument, { workProgressTitle as title } from "./WorkProgressDocument";
import WorkProgressEditor from "./WorkProgressEditor";
import "./work_progress.css";


export default function WorkProgressPage({ snapshot, loading = false, setDirty, setBusy }: FeaturePageProps) {
  const [document, setDocument] = useState<Awaited<ReturnType<typeof getWorkProgress>> | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const month = snapshot.month;

  useEffect(() => {
    let active = true;
    setPending(true);
    setDocument(null);
    setDraft(null);
    setDirty(false);
    setError("");
    getWorkProgress(snapshot.month)
      .then(data => { if (active) setDocument(data); })
      .catch(cause => { if (active) setError(errorMessage(cause)); })
      .finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [snapshot, attempt, setDirty]);

  function cancel() {
    setDraft(null);
    setDirty(false);
    setError("");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!document?.can_edit || draft === null || draft === document.content_html || saving || uploading || pending || loading) return;
    setSaving(true);
    setBusy(true);
    setError("");
    try {
      const saved = await saveWorkProgress(month, document.version, draft);
      setDocument(saved);
      cancel();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }

  return <section className="report-sections work-progress-page">
    <header className="section-head">
      <h1>{title}</h1>
      {document?.can_edit && draft === null && <button type="button" className="btn btn-primary"
        disabled={loading || pending} onClick={() => setDraft(document.content_html)}>편집</button>}
    </header>
    <Panel title={`${month} ${title}`}>
      <div className="work-progress-body">
        <ErrorMessage message={error} />
        {pending && <p role="status">추진현황을 불러오는 중입니다.</p>}
        {!pending && !document && error && <button type="button" className="btn" onClick={() => setAttempt(attempt + 1)}>다시 불러오기</button>}
        {document && (draft !== null ? <form onSubmit={save}>
          <WorkProgressEditor month={month} initial={document.content_html} disabled={saving || loading}
            onUploadState={busy => { setUploading(busy); setBusy(busy); }} onChange={value => {
            setDraft(value);
            setDirty(value !== document.content_html);
          }} />
          <div className="actions">
            <button type="button" className="btn" onClick={cancel} disabled={saving || uploading}>취소</button>
            <button type="submit" className="btn btn-primary" disabled={saving || uploading || loading || draft === document.content_html}>
              {saving ? "저장 중…" : "저장"}
            </button>
          </div>
        </form> : <WorkProgressDocument html={document.content_html} />)}
      </div>
    </Panel>
  </section>;
}
