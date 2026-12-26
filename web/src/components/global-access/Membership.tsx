/**
 * @purpose Edit a single account across independently selected company scopes.
 * @invariants Each save uses its own immutable target, revision and reviewed role set.
 * No unselected enterprise is touched. Any uncertain result requires a new query.
 */
import * as React from "react";
import {useTranslation} from "react-i18next";
import {Button} from "@/components/ui/button";
import {Checkbox} from "@/components/ui/checkbox";
import {MultiSelect} from "@/components/common/MultiSelect";
import {SearchableSelect} from "@/components/common/SearchableSelect";
import {assigned, catalog, diff, errorKey, post, save, view, type App, type Scope, type View} from "@/backend/GlobalAccessBackend";
import {RoleDetails, Status, useResource} from "./Shared";

type Row = {scope: Scope; data?: View; selected: string[]; error?: string; saved?: boolean};
type Props = {
  app: App; scopes: Scope[]; username: string; subject?: string; roleId?: string;
  lock: (busy: boolean) => void; onSaved?: () => void;
};

function ScopeEditor({app, scopes, username, roleId, lock, onSaved, subject}: Props) {
  const {t} = useTranslation("globalAccess");
  const [rows, setRows] = React.useState<Row[]>([]);
  const [review, setReview] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const active = React.useRef(true);
  const [nonce, retry] = React.useReducer(n => n + 1, 0);
  const target = (scope: Scope) => ({application: app.id, context: scope.context, username});
  React.useEffect(() => {
    active.current = true;
    let live = true;
    setRows([]);
    setReview(false);
    // Bound the number of simultaneous requests even for a large selection.
    const load = async() => {
      const next: Row[] = [];
      for (let i = 0; i < scopes.length && live; i += 5) {
        next.push(...await Promise.all(scopes.slice(i, i + 5).map(async(scope): Promise<Row> => {
          try {
            const data = await view(target(scope));
            return {scope, data, selected: assigned(data)};
          } catch (e) {
            return {scope, error: errorKey(e), selected: []};
          }
        })));
      }
      if (live) setRows(next);
    };
    void load();
    return () => { live = false; active.current = false; };
    // Parent remounts this editor for every immutable selection.
  }, [nonce]);

  if (!rows.length) return <Status />;
  const conflicting = rows.some(r => r.data && subject && r.data.subject !== subject) || new Set(rows.map(r => r.data?.subject).filter(Boolean)).size > 1;
  if (conflicting) return <Status error="revision_conflict" retry={retry} />;
  const changes = rows.filter(r => r.data && diff(r.data, r.selected).changed);
  const invalid = rows.some(r => r.error);
  const submit = async() => {
    if (busy || !review || invalid) return;
    setBusy(true);
    lock(true);
    const next = [...rows];
    let completed = false;
    try {
      for (const row of changes) {
        if (!active.current) break;
        const index = rows.indexOf(row);
        try {
          const fresh = await save(target(row.scope), row.data!, row.selected);
          next[index] = {scope: row.scope, data: fresh, saved: true, selected: assigned(fresh)};
          completed = true;
        } catch (e) {
          next[index] = {...row, error: errorKey(e)};
          // Never continue the batch with an expired session or an unknown outcome.
          for (const rest of changes.slice(changes.indexOf(row) + 1)) {
            next[rows.indexOf(rest)] = {...rest, error: "notSubmitted"};
          }
          break;
        }
      }
    } finally {
      if (active.current) {
        setRows(next);
        setReview(false);
        setBusy(false);
        lock(false);
        if (completed) onSaved?.();
      }
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm">
        <strong className="break-all">{username} · {app.label} ({app.id})</strong>
        <Button size="sm" variant="outline" disabled={busy} onClick={retry}>{t("reload")}</Button>
      </div>
      {(review ? changes : rows).map(row => {
        const delta = row.data && diff(row.data, row.selected);
        const roles = row.data?.roles.filter(r => !roleId || roleId === r.id) ?? [];
        return (
          <section key={row.scope.context} className="space-y-3 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <h4 className="font-semibold">{row.scope.label} · {row.scope.context}</h4>
              {row.saved && <span role="status" className="font-medium text-primary">{t("saved")}</span>}
            </div>
            {row.error && <Status error={row.error} />}
            {!review && row.data && <>
              {!roles.length && <p className="text-sm text-muted-foreground">{t("noRoles")}</p>}
              <div className="grid gap-2 lg:grid-cols-2">
                {roles.map(role => (
                  <label key={role.id} className="flex min-w-0 items-start gap-3 rounded-md bg-muted/40 p-3">
                    <Checkbox aria-label={role.label} className="mt-0.5" checked={row.selected.includes(role.id)}
                      disabled={invalid || busy || (!role.assigned && role.grantable === false)}
                      onCheckedChange={checked => setRows(rows.map(r => r !== row ? r : {...r, saved: false,
                        selected: checked ? [...r.selected, role.id] : r.selected.filter(id => id !== role.id)}))} />
                    <RoleDetails role={role} />
                  </label>
                ))}
              </div>
            </>}
            {delta && !!delta.changed && <div className="space-y-2 text-sm">
              {(["add", "remove"] as const).map(op => delta[op].map(role => (
                <div key={role.id} className="flex flex-wrap items-start gap-2">
                  <strong className={op === "remove" ? "text-destructive" : "text-primary"}>{t(op)}</strong>
                  {review ? <RoleDetails role={role} /> : <span>{role.label}</span>}
                </div>
              )))}
              {!row.selected.length && <p className="text-destructive">{t("emptyWarning")}</p>}
            </div>}
          </section>
        );
      })}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {review && <Button variant="outline" disabled={busy} onClick={() => setReview(false)}>{t("back")}</Button>}
        <Button disabled={busy || invalid || !changes.length} loading={busy}
          onClick={review ? submit : () => setReview(true)}>
          {t(review ? "confirm" : "preview")} ({changes.length})
        </Button>
      </div>
    </div>
  );
}

export function Membership(props: Props) {
  return <ScopeEditor key={JSON.stringify([props.app.id, props.username, props.subject, props.roleId, props.scopes.map(s => s.context)])} {...props} />;
}

// The native summary is bound to Casdoor's saved identity. Group-derived
// grants remain in the existing source summary and never enter a direct save.
type Summary = {rows: {application: string; context: string; roles: {id: string; label: string}[]}[]; total: number; hasMore: boolean};
export function UserAccess({username, subject}: {username: string; subject: string}) {
  const {t} = useTranslation("globalAccess");
  const apps = useResource([], catalog);
  const [page, setPage] = React.useState(1);
  const summary = useResource([username, subject, page], () =>
    post<Summary>("overview", {username, subject, page, pageSize: 50}));
  const [adding, setAdding] = React.useState(false);
  const [appId, setAppId] = React.useState("");
  const [contexts, setContexts] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  if (!apps.data) return <Status error={apps.error} retry={apps.retry} />;
  const app = apps.data.find(a => a.id === appId);
  const scopes = app?.scopes.filter(s => app.scopes.length === 1 || contexts.includes(s.context)) ?? [];
  return (
    <div className="space-y-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t("direct")} · {username}</h3>
        <Button variant="outline" disabled={busy} onClick={() => {
          setAdding(!adding); setAppId(""); setContexts([]);
        }}>{t(adding ? "back" : "addApp")}</Button>
      </div>
      {!adding && !summary.data && <Status error={summary.error} retry={summary.retry} />}
      {!adding && summary.data && <>
        {!summary.data.total && <p className="text-sm text-muted-foreground">{t("emptyDirect")}</p>}
        {summary.data.rows.map(row => {
          const a = apps.data!.find(item => item.id === row.application);
          const scope = a?.scopes.find(s => s.context === row.context);
          return <div key={JSON.stringify([row.application, row.context])} className="flex flex-wrap items-center gap-3 border-t pt-3 text-sm">
            <strong>{a?.label || row.application}</strong>
            <span>{scope?.label || row.context}</span>
            <span className="min-w-0 flex-1 break-words">{row.roles.map(r => r.label).join(" · ")}</span>
            <Button variant="outline" size="sm" disabled={!a || !scope} onClick={() => {
              setAppId(row.application); setContexts([row.context]); setAdding(true);
            }}>{t("editAccess")}</Button>
          </div>;
        })}
        <div className="flex gap-2">
          {page > 1 && <Button variant="outline" onClick={() => setPage(page - 1)}>{t("prev")}</Button>}
          {summary.data.hasMore && <Button variant="outline" onClick={() => setPage(page + 1)}>{t("next")}</Button>}
        </div>
        <p className="text-xs text-muted-foreground">{t("inherited")}</p>
      </>}
      {adding && <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 text-sm">
          <span>{t("application")}</span>
          <SearchableSelect value={appId} disabled={busy} placeholder={t("pickApp")}
            options={apps.data.map(a => ({value: a.id, label: a.label + " · " + a.id, keywords: a.label}))}
            onChange={id => { setAppId(id); setContexts([]); }} />
        </div>
        {app && app.scopes.length > 1 && <div className="space-y-2 text-sm">
          <span>{t("companies")}</span>
          <MultiSelect value={contexts} disabled={busy} placeholder={t("pickScope")}
            options={app.scopes.map(s => ({value: s.context, label: s.label + " · " + s.context, keywords: s.label}))}
            onChange={next => { if (!busy) setContexts(next); }} />
        </div>}
      </div>}
      {app && !app.scopes.length && <Status error="noScope" />}
      {app && scopes.length > 0 && <Membership app={app} username={username} subject={subject} scopes={scopes} lock={setBusy} onSaved={summary.retry} />}
    </div>
  );
}
