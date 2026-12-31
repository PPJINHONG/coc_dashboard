import { useEffect, useState } from "react";
import type { AccountRole } from "../../shared/api/auth";
import { useAuth } from "../../shared/auth/AuthContext";
import type { FeaturePageProps } from "../../shared/feature";
import Modal from "../../shared/components/Modal";
import Panel from "../../shared/components/Panel";
import ErrorMessage from "../../shared/components/ErrorMessage";
import { errorMessage } from "../../shared/errors";
import { deleteMember, getMembers, resetMemberPassword, saveMember, type Member, type MemberList } from "./api";
import ProfileAvatar from "../../shared/components/ProfileAvatar";
import AvatarPicker from "../../shared/components/AvatarPicker";
import MemberProfileEdit from "./MemberProfileEdit";

const ROLES = { admin: "관리자", user: "사용자", readonly: "옵저버" } satisfies Record<AccountRole, string>;
const date = (value: string | null) => value ? new Date(value).toLocaleString("ko-KR") : "—";
const PAGE_SIZE = 30;
interface Draft { id?: number; name: string; email: string; role: AccountRole; is_active: boolean; can_edit: boolean }

export default function MembersPage({ user, refresh, setBusy, setDirty }: FeaturePageProps) {
  const { updateProfile } = useAuth();
  const [result, setResult] = useState<MemberList>({ accounts: [], assignable_roles: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [deleteName, setDeleteName] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);
  const isAdmin = Boolean(user?.is_staff);
  const allowed = isAdmin;
  const editing = result.accounts.find(member => member.id === draft?.id);

  async function load() {
    setLoading(true);
    try { setResult(await getMembers()); setError(""); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setLoading(false); }
  }
  useEffect(() => { if (allowed) void load(); else setLoading(false); }, [allowed, user?.id]);
  if (!allowed) return <ErrorMessage message="회원정보에 접근할 권한이 없습니다." />;

  const filtered = result.accounts.filter((member) =>
    (!role || member.role === role)
    && (!status || String(member.is_active) === status)
    && `${member.name} ${member.email}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function open(member?: Member) {
    setFormError(""); setConfirmReset(false);
    setDraft(member ? { id: member.id, name: member.name, email: member.email, role: member.role, is_active: member.is_active, can_edit: member.can_edit }
      : { name: "", email: "", role: "user", is_active: true, can_edit: true });
  }
  function close() { if (!saving) { setDraft(null); setConfirmReset(false); setDirty(false); } }
  function change(values: Partial<Draft>) { if (draft) { setDraft({ ...draft, ...values }); setDirty(true); } }

  async function save() {
    if (!draft || !draft.can_edit || saving) return;
    setSaving(true); setBusy(true); setFormError("");
    try {
      const updated = await saveMember(draft.id, { name: draft.name, email: draft.email,
        ...(isAdmin && { role: draft.role, is_active: draft.is_active }),
      });
      updateProfile(updated);
      setDraft(null); setDirty(false);
      const [value] = await Promise.all([getMembers(), refresh()]);
      setResult(value); setError("");
    } catch (cause) {
      setFormError(errorMessage(cause));
    } finally { setSaving(false); setBusy(false); }
  }

  async function resetPassword() {
    if (!isAdmin || !draft?.id || !draft.can_edit || saving) return;
    setSaving(true); setBusy(true); setFormError("");
    try {
      await resetMemberPassword(draft.id);
      setConfirmReset(false);
      const value = await getMembers();
      setResult(value);
      setFormError("비밀번호 초기화 완료 · 초기 비밀번호 1111 · 다음 로그인 시 변경 필요");
    } catch (cause) { setFormError(errorMessage(cause)); }
    finally { setSaving(false); setBusy(false); }
  }

  function openDelete(member: Member) {
    setDeleteTarget(member);
    setDeleteName("");
    setDeleteError("");
  }

  async function removeMember() {
    if (!isAdmin || !deleteTarget?.can_edit || deleteName.trim() !== deleteTarget.username || saving) return;
    setSaving(true);
    setBusy(true);
    setDeleteError("");
    try {
      await deleteMember(deleteTarget.id, deleteName.trim());
      setDeleteTarget(null);
      const results = await Promise.allSettled([load(), refresh()]);
      if (results[1].status === "rejected") setError("회원은 삭제되었습니다. 최신 데이터 불러오기로 화면을 갱신하세요.");
    } catch (cause) {
      setDeleteError(errorMessage(cause));
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }

  return <div className="members-page report-sections">
    <header className="section-head"><div><span className="eyebrow">MEMBERS</span><h1>회원정보</h1><p className="section-sub">{isAdmin ? "이름 로그인·이메일·역할·계정 상태 관리" : "회원 목록을 조회하고 내 계정 정보를 관리하세요."}</p></div>
      {isAdmin && <button className="btn btn-primary" disabled={loading || saving} onClick={() => open()}>회원 추가</button>}</header>

    <ErrorMessage message={error} />
    <Panel title="필터"><div className="members-filters">
      <label>이름 / 이메일<input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="회원 검색" /></label>
      <label>역할<select className="select-picker" value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}><option value="">전체 역할</option>{Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>계정 상태<select className="select-picker" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">전체 상태</option><option value="true">활성</option><option value="false">비활성</option></select></label>
      <button className="btn" onClick={() => { setSearch(""); setRole(""); setStatus(""); setPage(1); }}>초기화</button>
    </div></Panel>
    <Panel title="회원 목록" action={<span className="members-count">{filtered.length}명</span>}>
      {loading ? <p className="members-empty" role="status">회원 불러오는 중…</p> : <div className="report-table-scroll" role="region" aria-label="회원 목록" tabIndex={0}><table className="report-table members-table">
        <thead><tr>{["이름 (로그인)", "이메일", "역할", "계정 상태", ...(isAdmin ? ["비밀번호", "로그인 상태", "최근 로그인"] : []), "관리"].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{visible.map((member) => <tr key={member.id}>
          <td><button className="members-account-link" onClick={() => open(member)}><ProfileAvatar name={member.name} value={member.avatar} size={26} />{member.name}</button></td>
          <td data-label="이메일">{member.email}</td><td data-label="역할">{ROLES[member.role]}</td>
          <td data-label="계정 상태"><span className="report-badge" data-active={member.is_active}>{member.is_active ? "활성" : "비활성"}</span></td>
          {isAdmin && <><td data-label="비밀번호">{member.must_change_password ? "변경 필요" : "설정 완료"}</td>
          <td data-label="로그인 상태">{member.is_online ? `로그인 중 (${member.active_sessions})` : "로그아웃"}</td>
          <td data-label="최근 로그인">{date(member.last_login ?? null)}</td></>}<td><div className="members-row-actions">
            <button className="btn btn-sm" onClick={() => open(member)}>{member.can_edit ? "수정" : "조회"}</button>
            {isAdmin && member.can_edit && <button type="button" className="btn btn-sm btn-danger" disabled={saving}
              aria-label={`${member.name} 삭제`} onClick={() => openDelete(member)}>삭제</button>}
          </div></td>
        </tr>)}{!visible.length && <tr><td colSpan={isAdmin ? 8 : 5} className="members-empty">조건에 맞는 회원 없음</td></tr>}</tbody>
      </table></div>}
      <div className="members-pagination"><span>{filtered.length}명 중 {visible.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentPage * PAGE_SIZE, filtered.length)}명</span><div className="actions"><button className="btn btn-sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>이전</button><span>{currentPage} / {pages}</span><button className="btn btn-sm" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>다음</button></div></div>
    </Panel>

    {user && editingProfile && <MemberProfileEdit user={user} setBusy={setBusy} onClose={() => setEditingProfile(false)}
      onEmailSaved={(email) => setResult((current) => ({ ...current,
        accounts: current.accounts.map((member) => member.id === user.id ? { ...member, email } : member),
      }))} />}

    {deleteTarget && <Modal title="회원 삭제" className="members-modal" closeOnBackdrop onClose={() => { if (!saving) setDeleteTarget(null); }}>
      <form className="members-form" onSubmit={(event) => { event.preventDefault(); void removeMember(); }}>
        <p><strong>{deleteTarget.name}</strong> 계정을 삭제하려면 로그인 이름을 입력하세요.</p>
        <div className="members-fields">
          <label>삭제할 회원의 로그인 이름<input value={deleteName} autoComplete="off" required disabled={saving}
            onChange={(event) => setDeleteName(event.target.value)} /></label>
        </div>
        <ErrorMessage message={deleteError} />
        <div className="actions">
          <button type="button" className="btn" disabled={saving} onClick={() => setDeleteTarget(null)}>취소</button>
          <button type="submit" className="btn btn-danger" disabled={saving || deleteName.trim() !== deleteTarget.username}>
            {saving ? "삭제 중…" : "회원 삭제"}
          </button>
        </div>
      </form>
    </Modal>}

    {draft && <Modal title={draft.id ? "회원 정보" : "회원 추가"} className="members-modal" onClose={close}>
      {editing?.can_edit && <AvatarPicker account={editing} disabled={saving} setBusy={setBusy}
        onSaved={avatar => setResult(current => ({ ...current, accounts: current.accounts.map(member =>
          member.id === editing.id ? { ...member, avatar } : member) }))} />}
      <form onSubmit={(event) => { event.preventDefault(); void save(); }} className="members-form">
        <fieldset disabled={saving || !draft.can_edit} className="members-fields">
          <label>이름 (로그인 이름)<input value={draft.name} required maxLength={150} placeholder="고유한 이름" onChange={(event) => change({ name: event.target.value })} /></label>
          <label>이메일<input type="email" value={draft.email} required maxLength={254} placeholder="name@company.com" onChange={(event) => change({ email: event.target.value })} /></label>
          {isAdmin && <><label>역할<select className="select-picker" value={draft.role} onChange={(event) => change({ role: event.target.value as Draft["role"] })}>{result.assignable_roles.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>계정 상태<select className="select-picker" value={String(draft.is_active)} onChange={(event) => change({ is_active: event.target.value === "true" })}><option value="true">활성</option><option value="false">비활성</option></select></label></>}
          {!draft.id && <p className="field-hint">초기 비밀번호 1111 · 첫 로그인 시 새 비밀번호 설정</p>}
        </fieldset>
        {isAdmin && draft.id && draft.can_edit && <section className="member-password-reset">
          <div><strong>비밀번호 초기화</strong><p>초기 비밀번호 1111로 변경 후 기존 로그인 세션 종료</p></div>
          {!confirmReset ? <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>비밀번호 초기화</button>
            : <div className="actions"><button type="button" className="btn" onClick={() => setConfirmReset(false)}>취소</button><button type="button" className="btn btn-danger" onClick={() => void resetPassword()}>1111로 초기화</button></div>}
        </section>}
        <ErrorMessage message={formError} />
        <div className="actions"><button type="button" className="btn" onClick={close} disabled={saving}>{draft.can_edit ? "취소" : "닫기"}</button>{draft.can_edit && <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "저장 중…" : draft.id ? "저장" : "등록"}</button>}</div>
      </form>
    </Modal>}
  </div>;
}
