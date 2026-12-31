import type { AccountRole } from "../../shared/api/auth";
import { request } from "../../shared/api/client";

export interface Member {
  id: number;
  avatar?: string | null;
  name: string;
  username: string;
  email: string;
  role: AccountRole;
  is_active: boolean;
  is_online?: boolean;
  active_sessions?: number;
  last_login?: string | null;
  last_activity?: string | null;
  date_joined?: string;
  can_edit: boolean;
  must_change_password?: boolean;
}
export interface MemberList {
  accounts: Member[];
  assignable_roles: { value: AccountRole; label: string }[];
}
export const getMembers = () => request<MemberList>("GET", "/api/members/");
export const saveMember = (id: number | undefined, values: Record<string, unknown>) =>
  request<Member>(id ? "PATCH" : "POST", `/api/members/${id ? `${id}/` : ""}`, values);
export const resetMemberPassword = (id: number) =>
  request<{ id: number; must_change_password: boolean }>("POST", `/api/members/${id}/reset-password/`, {});
export const deleteMember = (id: number, confirmName: string) =>
  request<void>("DELETE", `/api/members/${id}/`, { confirm_name: confirmName });
