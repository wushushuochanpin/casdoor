/**
 * @purpose Explicit project delegation from a single saved application.
 * @invariants No implicit action, scope, permission or duration. Issue/revoke
 * once per reviewed grant, then compare against a fresh server-side list.
 */
import * as React from "react";
import {useTranslation} from "react-i18next";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Checkbox} from "@/components/ui/checkbox";
import {SearchableSelect} from "@/components/common/SearchableSelect";
import {AccessError, equalSets, errorKey, post} from "@/backend/GlobalAccessBackend";
import {Status, useResource} from "./Shared";

type Point = {code: string; dataScope: string};
type Grant = {grantId: string; actions: string[]; permissions: Point[]; validUntil: number};
type Route = {
  id: string; application: string; project: string; environment: string; enterpriseId: string;
  context: string; memberRef: string; username?: string; revision?: string; canIssue: boolean;
  permissions: Point[]; active?: Grant; reason?: string;
};
const pair = (p: Point) => JSON.stringify([p.code, p.dataScope]);
async function list(application: string) {
  const {items} = await post<{items: Route[]}>("project/list", {application});
  if (!Array.isArray(items) || items.some(item => item.application !== application) ||
      new Set(items.map(item => item.id)).size !== items.length) throw new AccessError("revision_conflict");
  return items;
}

export function Projects({application}: {application: string}) {
  const {t} = useTranslation("globalAccess");
  const source = useResource([application], () => list(application));
  const [success, setSuccess] = React.useState("");
  const [busy, lock] = React.useState(false);
  if (!source.data) return <Status error={source.error} retry={source.retry} />;
  return <div className="space-y-3">
    <p className="text-sm text-muted-foreground">{t("projectHint")}</p>
    {success && <p role="status" className="text-sm text-primary">{t(success)}</p>}
    {!source.data.length && <p className="text-sm">{t("noProject")}</p>}
    {source.data.map(route => <GrantForm key={route.id} route={route} lock={lock} busy={busy}
      refresh={result => { setSuccess(result); source.retry(); }} />)}
  </div>;
}

function GrantForm({route, busy, lock, refresh}: {route: Route; busy: boolean; lock: (busy: boolean) => void; refresh: (key: string) => void}) {
  const {t} = useTranslation("globalAccess");
  const [mode, setMode] = React.useState("");
  const [minutes, setMinutes] = React.useState("");
  const [selection, select] = React.useState<string[]>([]);
  const [review, setReview] = React.useState(false);
  const [error, setError] = React.useState("");
  const {active, application, revision, id} = route;
  const permissions = active?.permissions ?? route.permissions.filter(p => selection.includes(pair(p)));
  const actions = active?.actions ?? (mode === "save" ? ["view", "save"] : mode === "view" ? ["view"] : []);
  const ready = !!active || route.canIssue && !!revision && !!actions.length && !!permissions.length &&
    permissions.length <= 100 && /^[1-9][0-9]?$/.test(minutes) && Number(minutes) <= 60;
  const submit = async() => {
    if (!ready || !review || busy || error) return;
    lock(true);
    try {
      const command = {application, key: crypto.randomUUID(), confirm: true};
      const result = await post<{ok: boolean; grantId: string; validUntil: number; revokedAt?: number}>(
        active ? "project/revoke" : "project/issue", active ? {...command, grantId: active.grantId} :
          {...command, id, revision, minutes: Number(minutes), actions, permissions});
      const fresh = (await list(application)).find(row => row.id === id)?.active;
      const matches = active ? !!result.revokedAt && result.grantId === active.grantId && !fresh :
        !!fresh && fresh.grantId === result.grantId && result.validUntil === fresh.validUntil &&
        equalSets(fresh.actions, actions) && equalSets(fresh.permissions.map(pair), permissions.map(pair));
      if (!result.ok || !matches) throw new AccessError("operation_uncertain");
      refresh(active ? "revoked" : "issued");
    } catch (e) {
      setError(errorKey(e));
    } finally {
      lock(false);
    }
  };
  return (
    <section className="space-y-3 rounded-md border p-4 text-sm">
      <h4 className="break-words font-semibold">{route.project} · {route.environment} · {application}</h4>
      <p className="break-all">{route.enterpriseId} · {route.context} · {route.username} ({route.memberRef})</p>
      {active && <p>{t("expires")} · {new Date(active.validUntil).toLocaleString()}</p>}
      {!active && !route.canIssue && <p>{t("noProject")}</p>}
      {!active && route.canIssue && !review && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <SearchableSelect disabled={busy} value={mode} onChange={setMode} placeholder={t("projectAction")}
            options={["view", "save"].map(value => ({value, label: t("project_" + value)}))} />
          <Input disabled={busy} type="number" min={1} max={60} value={minutes} placeholder={t("minutes")}
            aria-label={t("minutes")} onChange={e => setMinutes(e.target.value)} />
        </div>
        {route.permissions.map(p => <label key={pair(p)} className="flex items-center gap-2">
          <Checkbox disabled={busy} checked={selection.includes(pair(p))}
            onCheckedChange={checked => select(checked ? [...selection, pair(p)] : selection.filter(key => key !== pair(p)))} />
          {p.code} · {t(p.dataScope)}
        </label>)}
      </>}
      {(active || review) && <div className="space-y-1 rounded-md bg-muted p-3">
        <strong>{t(active ? "activeGrant" : "issue")} · {t(actions.includes("save") ? "project_save" : "project_view")}</strong>
        {!active && <p>{t("duration")} · {minutes}</p>}
        {permissions.map(p => <p key={pair(p)}>{p.code} · {t(p.dataScope)}</p>)}
      </div>}
      {error && <Status error={error} retry={() => refresh("")} />}
      {(active || route.canIssue) && <div className="flex flex-wrap justify-end gap-2">
        {review && <Button variant="outline" disabled={busy || !!error} onClick={() => setReview(false)}>{t("back")}</Button>}
        <Button variant={active ? "destructive" : "default"} disabled={busy || !ready || !!error}
          onClick={review ? submit : () => setReview(true)}>
          {t(active ? review ? "confirmRevoke" : "revokeGrant" : review ? "confirmIssue" : "preview")}
        </Button>
      </div>}
    </section>
  );
}
