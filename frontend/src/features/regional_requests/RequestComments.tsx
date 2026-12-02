import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/client";
import ErrorMessage from "../../shared/components/ErrorMessage";
import { createRequestComment, listRequestComments, type RequestComment } from "./api";

export default function RequestComments({
  ticketId,
  canWrite,
  formatDate,
  onCreated,
}: {
  ticketId: number;
  canWrite: boolean;
  formatDate: (value: string) => string;
  onCreated: (count: number) => void;
}) {
  const [comments, setComments] = useState<RequestComment[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void listRequestComments(ticketId).then(
      (rows) => { if (active) setComments(rows); },
      () => { if (active) setLoadFailed(true); },
    );
    return () => { active = false; };
  }, [ticketId, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !comments || !content.trim()) return;
    setSaving(true);
    setError("");
    try {
      const { comment, comment_count } = await createRequestComment(ticketId, content);
      setComments((current) => [...(current ?? []), comment]);
      setContent("");
      onCreated(comment_count);
    } catch (cause) {
      const fieldError = cause instanceof ApiError && cause.fieldErrors.content?.[0];
      setError(fieldError || (cause instanceof Error ? cause.message : "코멘트를 등록하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="regional-request-comments" aria-labelledby="regional-request-comments-heading">
      <h3 id="regional-request-comments-heading">코멘트{comments && ` (${comments.length})`}</h3>
      {loadFailed ? (
        <div className="regional-request-comments-retry">
          <ErrorMessage message="코멘트를 불러오지 못했습니다." />
          <button type="button" className="btn" onClick={() => { setLoadFailed(false); setAttempt((value) => value + 1); }}>다시 시도</button>
        </div>
      ) : !comments ? (
        <p className="regional-request-comments-empty" role="status">코멘트를 불러오는 중…</p>
      ) : comments.length === 0 ? (
        <p className="regional-request-comments-empty">등록된 코멘트가 없습니다.</p>
      ) : (
        <ul className="regional-request-comment-list">
          {comments.map((comment) => (
            <li key={comment.id}>
              <div><strong>{comment.author_name}</strong><time dateTime={comment.created_at}>{formatDate(comment.created_at)}</time></div>
              <p>{comment.content}</p>
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <form className="regional-request-comment-form" onSubmit={submit}>
          <textarea aria-label="코멘트 내용" placeholder="코멘트를 입력하세요." rows={3} maxLength={2000} value={content}
            disabled={!comments || saving} onChange={(event) => setContent(event.target.value)} required />
          {error && <ErrorMessage message={error} />}
          <button type="submit" className="btn btn-primary" disabled={!comments || !content.trim() || saving}>{saving ? "등록 중…" : "코멘트 등록"}</button>
        </form>
      )}
    </section>
  );
}
