import ProfileAvatar, {
  PersonAvatar,
} from "../../shared/components/ProfileAvatar";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../shared/api/client";
import ErrorMessage from "../../shared/components/ErrorMessage";
import {
  createRequestComment,
  listRequestComments,
  type RequestComment,
} from "./api";

export default function RequestComments({
  viewer,
  ticketId,
  canWrite,
  formatDate,
  onCreated,
}: {
  viewer?: { name: string; avatar?: string | null } | null;
  ticketId: number;
  canWrite: boolean;
  formatDate: (value: string) => string;
  onCreated: (count: number) => void;
}) {
  const [comments, setComments] = useState<RequestComment[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [content, setContent] = useState("");
  const [newest, setNewest] = useState(true);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void listRequestComments(ticketId).then(
      (rows) => {
        if (active) setComments(rows);
      },
      () => {
        if (active) setLoadFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [ticketId, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !comments || !content.trim()) return;
    setSaving(true);
    setError("");
    try {
      const { comment, comment_count } = await createRequestComment(
        ticketId,
        content,
      );
      setComments((current) => [...(current ?? []), comment]);
      setContent("");
      setPreview(false);
      onCreated(comment_count);
    } catch (cause) {
      const fieldError =
        cause instanceof ApiError && cause.fieldErrors.content?.[0];
      setError(
        fieldError ||
          (cause instanceof Error
            ? cause.message
            : viewer ? "Could not post comment." : "코멘트를 등록하지 못했습니다."),
      );
    } finally {
      setSaving(false);
    }
  }

  const form = canWrite && (
    <form className="regional-request-comment-form" onSubmit={submit}>
      {viewer && (
        <ProfileAvatar name={viewer.name} value={viewer.avatar} size={30} />
      )}
      {viewer && <strong>Add a comment</strong>}
      <div className="request-thread-editor">
        <div>
          <button
            type="button"
            aria-pressed={!preview}
            onClick={() => setPreview(false)}
          >
            Write
          </button>
          <button
            type="button"
            aria-pressed={preview}
            onClick={() => setPreview(true)}
          >
            Preview
          </button>
          <span>{content.length} / 2000</span>
        </div>
        {preview && <p>{content.trim() || "Nothing to preview."}</p>}
      </div>
      <textarea
        aria-label={viewer ? "Comment text" : "코멘트 내용"}
        placeholder={viewer ? "Write a comment…" : "코멘트를 입력하세요."}
        rows={3}
        maxLength={2000}
        value={content}
        disabled={!comments || saving}
        onChange={(event) => setContent(event.target.value)}
        required
      />
      {error && <ErrorMessage message={error} />}
      <button
        type="submit"
        className="btn btn-primary"
        disabled={!comments || !content.trim() || saving}
      >
        {viewer ? (saving ? "Posting…" : "Comment") : (saving ? "등록 중…" : "코멘트 등록")}
      </button>
    </form>
  );

  return (
    <section
      className="regional-request-comments"
      aria-labelledby="regional-request-comments-heading"
    >
      <h3 id="regional-request-comments-heading">
        {viewer ? "Comments" : "코멘트"}{comments && ` (${comments.length})`}
      </h3>
      {viewer && (
        <>
          {comments && comments.length > 1 && (
            <button
              className="request-comment-sort"
              onClick={() => setNewest(!newest)}
            >
              {newest ? "Newest first ↓" : "Oldest first ↑"}
            </button>
          )}
        </>
      )}
      {loadFailed ? (
        <div className="regional-request-comments-retry">
          <ErrorMessage message={viewer ? "Could not load comments." : "코멘트를 불러오지 못했습니다."} />
          <button
            type="button"
            className="btn"
            onClick={() => {
              setLoadFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            {viewer ? "Retry" : "다시 시도"}
          </button>
        </div>
      ) : !comments ? (
        <p className="regional-request-comments-empty" role="status">
          {viewer ? "Loading comments…" : "코멘트를 불러오는 중…"}
        </p>
      ) : comments.length === 0 ? (
        <p className="regional-request-comments-empty">
          {viewer ? "No comments yet." : "등록된 코멘트가 없습니다."}
        </p>
      ) : (
        <ul className="regional-request-comment-list">
          {(viewer
            ? [...comments].sort(
                (a, b) =>
                  (Date.parse(a.created_at) - Date.parse(b.created_at)) *
                  (newest ? -1 : 1),
              )
            : comments
          ).map((comment) => (
            <li key={comment.id}>
              <div>
                {viewer ? (
                  <ProfileAvatar
                    size={24}
                    name={comment.author_name}
                    value={comment.author_avatar}
                  />
                ) : (
                  <PersonAvatar
                    name={comment.author_name}
                    value={comment.author_avatar}
                  />
                )}
                <strong>{comment.author_name}</strong>
                <time dateTime={comment.created_at}>
                  {formatDate(comment.created_at)}
                </time>
              </div>
              <p>{comment.content}</p>
            </li>
          ))}
        </ul>
      )}
      {form}
    </section>
  );
}
