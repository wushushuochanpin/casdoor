/**
 * @purpose Embed one server-selected application and scope in Casdoor's edit pages.
 * @invariants An unknown or ambiguous protected record never renders the native writable form.
 */
import * as React from "react";
import {useTranslation} from "react-i18next";
import {useLocation} from "react-router-dom";
import {Button} from "@/components/ui/button";
import {EditPageShell} from "@/components/crud/EditPageShell";
import {SearchableSelect} from "@/components/common/SearchableSelect";
import {useAccount} from "@/hooks/use-account";
import {catalog, describe, isCenterAdmin, isReserved, post, type App, type Directory, type Scope} from "@/backend/GlobalAccessBackend";
import {MemberAccess} from "./Members";
import {RoleEditor} from "./RoleEditor";
import {PermissionUsage} from "./PermissionUsage";
import {Projects} from "./Projects";
import {ApplicationPolicy} from "./Policy";
import {Status, RoleDetails, useResource} from "./Shared";

type ContextProps = {initial?: string; app: App; scope: Scope; lock: (busy: boolean) => void; busy: boolean; roleId?: string; permission?: string};
function ScopeDirectory({app, scope, busy, lock, roleId, permission, initial}: ContextProps) {
  const {t} = useTranslation("globalAccess");
  const target = {application: app.id, context: scope.context};
  const source = useResource([target], () => post<Directory>("roles", target));
  const [focus, setFocus] = React.useState(roleId);
  const [edit, setEdit] = React.useState<"add" | "edit">();
  const [saved, setSaved] = React.useState(false);
  const [section, setSection] = React.useState(permission ? "permissions" : roleId ? "roles" : initial || "members");
  if (!source.data) return <Status error={source.error} retry={source.retry} />;
  const directory = source.data;
  const selected = directory.roles.find(r => r.id === focus);
  const points = directory.permissions.filter(p => !permission || permission === p.code);
  if (focus && !selected || permission && !points.length) return <Status error="revision_conflict" retry={source.retry} />;
  const openRole = (id: string) => {
    if (busy) return;
    setSection("roles");
    setEdit(undefined);
    setFocus(id);
    setSaved(false);
  };
  return (
    <div className="space-y-4">
      {!roleId && <div className="flex flex-wrap gap-2">
        {["members", "roles", "permissions"].map(id =>
          <Button size="sm" key={id} disabled={busy} variant={section === id ? "default" : "outline"}
            onClick={() => { setFocus(undefined); setEdit(undefined); setSection(id); setSaved(false); }}>{t(id)}</Button>)}
      </div>}
      {saved && <p role="status" className="text-sm text-primary">{t("saved")}</p>}
      {section === "permissions" && <PermissionUsage appLabel={app.label + " · " + scope.label} t={key => t(key)}
        points={points.map(p => ({...p, roles: directory.roles.filter(r => !r.template && r.permissionCodes?.includes(p.code))}))}
        onOpenRole={openRole} />}
      {section === "roles" && <>
        {!selected && !edit && <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-medium">{t("roles")} · {directory.roles.length}</h4>
            <Button size="sm" disabled={busy || !directory.permissions.length} onClick={() => { setEdit("add"); setSaved(false); }}>
              {t("newRole")}
            </Button>
          </div>
          {directory.roles.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <RoleDetails role={r} />
            <Button variant="outline" size="sm" disabled={busy} onClick={() => openRole(r.id)}>{t("details")} · {r.memberCount ?? 0}</Button>
          </div>)}
        </>}
        {selected && !edit && <div className="space-y-2">
          <RoleDetails role={selected} />
          <div className="flex flex-wrap items-center gap-2">
            {!roleId && <Button size="sm" variant="outline" disabled={busy} onClick={() => setFocus(undefined)}>{t("back")}</Button>}
            {selected.editable && !selected.administrator && !selected.template && selected.memberCount === 0 ?
              <Button size="sm" disabled={busy} onClick={() => { setEdit("edit"); setSaved(false); }}>{t("editRole")}</Button> :
              <span className="text-xs text-muted-foreground">{t("protectedRole")}</span>}
          </div>
        </div>}
        {edit && <RoleEditor {...target} lock={lock} directory={directory} role={selected}
          close={ok => { setEdit(undefined); setSaved(!!ok); source.retry(); }} />}
      </>}
      {!edit && (section === "members" || selected) &&
        <MemberAccess key={focus || ""} app={app} scope={scope} roleId={focus} roles={directory.roles} busy={busy} lock={lock} />}
    </div>
  );
}

type Binding = {initial?: string; application?: string; context?: string; roleId?: string; permission?: string; clientId?: string; name?: string};
export function DirectoryPanel(binding: Binding) {
  const {t} = useTranslation("globalAccess");
  const apps = useResource([], catalog);
  const [project, showProject] = React.useState(false);
  const [application, setApp] = React.useState(binding.application ?? "");
  const [context, setContext] = React.useState(binding.context ?? "");
  const [busy, lock] = React.useState(false);
  if (!apps.data) return <Status error={apps.error} retry={apps.retry} />;
  const options = apps.data.filter(a => binding.clientId
    ? a.clientId ? a.clientId === binding.clientId : a.external && a.id === binding.clientId
    : binding.application ? a.id === binding.application : !a.external);
  const fixed = !!(binding.clientId || binding.application);
  if (fixed && options.length !== 1) return <Status error="noBinding" />;
  const app = fixed ? options[0] : options.find(a => a.id === application);
  const scope = app?.scopes.find(s => s.context === context || !context && app.scopes.length === 1);
  return (
    <div className="space-y-4 py-3">
      {binding.clientId && app && !app.external && <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={!project ? "default" : "outline"} disabled={busy} onClick={() => showProject(false)}>{t("members")} · {t("roles")} · {t("permissions")}</Button>
        <Button size="sm" variant={project ? "default" : "outline"} disabled={busy} onClick={() => showProject(true)}>{t("projects")}</Button>
      </div>}
      {project && app ? <Projects key={app.id} application={app.id} /> : <>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        {fixed ? <strong>{app?.label} · {app?.id}</strong> :
          <SearchableSelect disabled={busy} value={application} placeholder={t("pickApp")}
            options={options.map(a => ({value: a.id, label: a.label + " · " + a.id, keywords: a.label}))}
            onChange={id => { setApp(id); setContext(""); }} />}
        {app && (!binding.context && app.scopes.length > 1 ?
          <SearchableSelect value={context} disabled={busy} placeholder={t("pickScope")}
            options={app.scopes.map(s => ({value: s.context, label: s.label + " · " + s.context, keywords: s.label}))}
            onChange={setContext} /> : scope && <strong>{scope.label} · {scope.context}</strong>)}
      </div>
      {app && (!app.scopes.length || binding.context && !scope) && <Status error="noScope" />}
      {app && scope && (app.external ?
        <div className="space-y-4">
          <ApplicationPolicy app={app.id} />
          <MemberAccess app={app} scope={scope} roles={[]} busy={busy} lock={lock} />
        </div> :
        <ScopeDirectory key={JSON.stringify([app.id, scope.context, binding.roleId, binding.permission])}
          app={app} scope={scope} lock={lock} busy={busy} roleId={binding.roleId} permission={binding.permission} initial={binding.initial} />)}
      </>}
    </div>
  );
}

type ResourceProps = {kind: "role" | "permission"; name: string; owner: string; children: React.ReactNode};
function ManagedRecord({kind, name, owner, children}: ResourceProps) {
  const {t} = useTranslation("globalAccess");
  const resource = useResource([kind, name], () => describe(kind, name));
  const item = resource.data;
  if (!item) return <Status error={resource.error} retry={resource.retry} />;
  if (!item.managed && !item.protected && !isReserved(name)) return <>
    <p className="mb-4 text-sm text-muted-foreground">{t("nativeOnly")}</p>
    <fieldset disabled className="min-w-0">{children}</fieldset>
  </>;
  const bound = !!item.managed && !!item.application && !!item.context &&
    (kind === "role" ? item.roleId === name : !!item.permission);
  return <EditPageShell mode="view" onSave={() => {}} title={t(kind === "role" ? "roles" : "permissions") + " · " + name}
    backTo={kind === "role" ? "/roles" : "/permissions"}>
    {bound ? <DirectoryPanel application={item.application} context={item.context} roleId={item.roleId} permission={item.permission} /> :
      <><Status error="protected" /><DirectoryPanel initial={kind === "role" ? "roles" : "permissions"} /></>}
  </EditPageShell>;
}

export function ResourceEditor(props: ResourceProps) {
  const {account} = useAccount();
  const {state} = useLocation();
  const {t} = useTranslation("globalAccess");
  if (props.owner !== "identity" && !isReserved(props.name)) return <>{props.children}</>;
  if (!isCenterAdmin(account)) return <Status error="strongAdmin" />;
  if (state?.mode === "add") return <EditPageShell mode="view" onSave={() => {}} title={t("managed")}
    backTo={props.kind === "role" ? "/roles" : "/permissions"}><DirectoryPanel initial={props.kind === "role" ? "roles" : "permissions"} /></EditPageShell>;
  return <ManagedRecord key={JSON.stringify([account?.id, account?.name, props.kind, props.owner, props.name])} {...props} />;
}
