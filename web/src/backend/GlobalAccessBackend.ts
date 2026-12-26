/**
 * @purpose Session-only requests for the embedded Casdoor access controls.
 * @invariants Never send a tenant account ID, actor, bearer token, or client-selected host.
 * A write is never retried. A new read must confirm its scope, subject and complete role set.
 */
export type Scope = {context: string; label: string};
export type App = {id: string; label: string; clientId?: string; external?: boolean; scopes: Scope[]};
export type Target = {application: string; context: string; username: string};
export type Role = {
  id: string; label: string; administrator: boolean; template?: boolean;
  permissions?: string[]; dataScope?: string; roleCode?: string; permissionCodes?: string[];
  memberCount?: number; editable?: boolean; grantable?: boolean;
};
export type Directory = {roles: Role[]; permissions: {code: string; label: string}[]; dataScopes: string[]};
export type View = {subject: string; username: string; revision: string; roles: (Role & {assigned: boolean})[]};
export type Members = {items: {username: string; roleIds: string[]}[]; page: number; pageSize: number; total: number; hasMore: boolean};
export type Description = {
  managed: boolean; protected: boolean; application?: string; context?: string;
  roles?: Role[]; roleId?: string; permission?: string;
};
export type Draft = {
  application: string; context: string; roleId?: string; label: string;
  permissionCodes: string[]; dataScope?: string; roleCode?: string;
};
export type Preview = {revision: string; roleId: string; memberCount: number; add: string[]; remove: string[]};
export type Policy = {revision: number; mode: "single" | "remember" | "required"; hours: number};
export type Kind = "role" | "permission" | "application";
type Operation = "project/list" | "project/issue" | "project/revoke" | "overview" | "catalog" | "view" | "save" | "roles" | "members" | "describe" | "previewRole" | "saveRole";
type PolicyOperation = "application-access/list" | "application-access/policy" | "application-access/save";

const errors = new Set(["custom_restrictions_enabled", "revision_conflict", "member_not_found", "last_administrator",
  "administrator_policy_unavailable", "membership_not_active", "enterprise_binding_missing", "product_binding_required",
  "scope_operation_pending", "operation_uncertain", "role_scope_mismatch", "permission_ceiling", "role_protected", "role_exists", "data_scope_ceiling", "membership_pending", "invalid_command", "invalid_roles"]);
export class AccessError extends Error {}
export function errorKey(e: unknown) {
  return e instanceof AccessError ? e.message : "unavailable";
}

export async function post<T>(action: Operation | PolicyOperation, body: object): Promise<T> {
  const path = action.startsWith("application-access/") ? action : "global-access/" + action;
  const response = await fetch("/delegation/v1/" + path, {
    method: "POST", credentials: "same-origin", mode: "same-origin", cache: "no-store", redirect: "error",
    headers: {"Content-Type": "application/json"}, body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AccessError(errors.has(data?.error) ? data.error : [401, 403].includes(response.status) ? "strongAdmin"
      : response.status === 409 ? "revision_conflict" : "unavailable");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new AccessError("unavailable");
  return data;
}

export async function describe(kind: Kind, name: string) {
  const item = await post<Description>("describe", {kind, name});
  if (typeof item.managed !== "boolean" || typeof item.protected !== "boolean") throw new AccessError("unavailable");
  return item;
}

export function isCenterAdmin(account?: Record<string, any> | null) {
  if (!account || account.owner !== "identity" || !account.name || account.isAdmin !== true ||
      account.isForbidden || account.isDeleted || account.impersonateUser || account.isImpersonating || account.needUpdatePassword) return false;
  try {
    return !/(?:^|;)\s*impersonateUser\s*=/.test(document.cookie);
  } catch {
    return false;
  }
}

export function isReserved(name: string, description?: string) {
  return /^(?:identity\/)?sdk\./i.test(name) || /"identitySdk"\s*:/.test(description || "");
}

const unique = (values: string[]) => values.every(v => typeof v === "string" && !!v) && new Set(values).size === values.length;
export const equalSets = (a: string[], b: string[]) => a.length === b.length && unique(a) && unique(b) && b.every(x => a.includes(x));

export async function catalog() {
  const {applications} = await post<{applications: App[]}>("catalog", {});
  if (!unique(applications.map(a => a.id)) || applications.some(a => !unique(a.scopes.map(s => s.context)))) {
    throw new AccessError("unavailable");
  }
  return applications;
}

export async function view({application, context, username}: Target) {
  const data = await post<View>("view", {application, context, username});
  if (data.username !== username || typeof data.subject !== "string" || !data.subject ||
      !/^[a-f0-9]{64}$/.test(data.revision) || !unique(data.roles.map(r => r.id)) ||
      data.roles.some(r => typeof r.assigned !== "boolean" || typeof r.administrator !== "boolean")) {
    throw new AccessError("revision_conflict");
  }
  return data;
}

export const assigned = (data: View) => data.roles.filter(r => r.assigned).map(r => r.id);
export function diff(data: View, selected: string[]) {
  if (!unique(selected) || selected.some(id => !data.roles.some(r => r.id === id && (r.assigned || r.grantable !== false)))) throw new AccessError("invalid_roles");
  const changed = data.roles.filter(r => selected.includes(r.id) !== r.assigned);
  return {add: changed.filter(r => !r.assigned), remove: changed.filter(r => r.assigned), changed: changed.length};
}

export async function save(target: Target, data: View, roleIds: string[]) {
  const {application, context, username} = target;
  if (data.username !== username || !diff(data, roleIds).changed) throw new AccessError("invalid_roles");
  const result = await post<{ok: boolean}>("save", {
    application, context, username, subject: data.subject, revision: data.revision, key: crypto.randomUUID(), roleIds,
  });
  const fresh = await view(target);
  if (!result.ok || fresh.subject !== data.subject || !equalSets(assigned(fresh), roleIds)) throw new AccessError("operation_uncertain");
  return fresh;
}
