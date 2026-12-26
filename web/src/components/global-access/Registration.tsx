/**
 * @purpose Inline application-registration, metadata and login decisions.
 * @invariants Bind the native client through the server directory only.
 * Review decisions never grant members access or replay an uncertain write.
 */
import * as React from "react";
import {useTranslation} from "react-i18next";
import {Button} from "@/components/ui/button";
import {Checkbox} from "@/components/ui/checkbox";
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger} from "@/components/ui/dialog";
import {SearchableSelect} from "@/components/common/SearchableSelect";
import {AccessError, errorKey} from "@/backend/GlobalAccessBackend";
import {Status, useResource} from "./Shared";

type Section = "applications" | "requests" | "catalog" | "runtime" | "operations" | "events";
type Session = {environment: string; readOnly: boolean; projects: string[]; catalogProjects?: string[]; runtimeProjects?: string[]};
type Row = {
  application: string; project: string; environment: string; clientId?: string; event?: string;
  state?: string; requestId?: string; operationId?: string; action?: string; at?: number; actor?: string; reference?: string;
};
type Actual = {state: string; disableSignin?: boolean; differences?: string[]};
type Entry = {application: string; origin: string; displayName: string; namespace: string; revision: number};
type Detail = Row & {
  canApprove?: boolean; canReject?: boolean; version: number; targetHash?: string; baselineHash?: string;
  fields?: {label: string; after: string[]}[]; proposal?: Entry; candidate?: Entry; previousEntry?: Entry;
  current?: Actual; recordedOutcome?: string; readback?: Actual;
  runtime?: {actual?: Actual; readiness?: {state: string; missing?: string[]}};
};
type Page = {items: Row[]; total: number; nextCursor?: string};
type Path = "session" | `${Section}/list` | `${Section}/detail` | "operations/recheck" |
  "requests/approve" | "requests/reject" | "catalog/decide" | "runtime/decide";
async function call<T>(path: Path, data: object): Promise<T> {
  const result = await fetch("/application-management/api/v2/" + path, {
    method: "POST", credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
    headers: {"Content-Type": "application/json"}, body: JSON.stringify(data), signal: AbortSignal.timeout(20000),
  });
  if (!result.ok) throw new AccessError([401, 403].includes(result.status) ? "strongAdmin" :
    result.status === 409 ? "revision_conflict" : "unavailable");
  return result.json();
}

async function resolve(clientId?: string) {
  const session = await call<Session>("session", {});
  if (!clientId) return {session};
  const matches: Row[] = [];
  let cursor: string | undefined;
  const visited = new Set<string>();
  do {
    const page = await call<Page>("applications/list", {cursor, limit: 100});
    matches.push(...page.items.filter(r => r.clientId === clientId));
    cursor = page.nextCursor;
    if (cursor && visited.has(cursor)) throw new AccessError("unavailable");
    if (cursor) visited.add(cursor);
  } while (cursor);
  const item = matches[0];
  if (matches.length !== 1 || item.environment !== session.environment || !session.projects.includes(item.project)) {
    throw new AccessError("noBinding");
  }
  return {session, item};
}

export function RegistrationEntry() {
  const {t} = useTranslation("globalAccess");
  const [open, setOpen] = React.useState(false);
  const [busy, lock] = React.useState(false);
  return <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
    <DialogTrigger asChild><Button variant="outline">{t("registration")}</Button></DialogTrigger>
    {open && <DialogContent className="max-h-[90dvh] w-[96vw] max-w-5xl overflow-y-auto" hideClose={busy}>
      <DialogHeader><DialogTitle>{t("registration")}</DialogTitle></DialogHeader>
      <Registration lock={lock} />
    </DialogContent>}
  </Dialog>;
}

export function Registration({clientId, lock}: {clientId?: string; lock?: (v: boolean) => void}) {
  const {t} = useTranslation("globalAccess");
  const source = useResource([clientId], () => resolve(clientId));
  const [selected, setProject] = React.useState("");
  const [section, setSection] = React.useState<Section>(clientId ? "applications" : "requests");
  const [busy, setBusy] = React.useState(false);
  if (!source.data) return <Status error={source.error} retry={source.retry} />;
  const {session, item} = source.data;
  const project = item?.project || selected || (session.projects.length === 1 ? session.projects[0] : "");
  const sections: Section[] = ["applications", "requests", "operations", "events"];
  if (session.catalogProjects?.includes(project)) sections.push("catalog");
  if (session.runtimeProjects?.includes(project)) sections.push("runtime");
  return <div className="space-y-4 py-3 text-sm">
    <p>{session.environment} · {item?.application || t("application")} · {project} {session.readOnly ? t("readonly") : ""}</p>
    {!item && session.projects.length > 1 && <SearchableSelect value={project} placeholder={t("pickProject")} disabled={busy}
      options={session.projects.map(value => ({value, label: value}))} onChange={v => { setProject(v); setSection("requests"); }} />}
    {project && <>
      <div className="flex flex-wrap gap-2">{sections.map(s => <Button key={s} size="sm" disabled={busy}
        variant={section === s ? "default" : "outline"} onClick={() => setSection(s)}>{t(s)}</Button>)}</div>
      <Records key={JSON.stringify([project, section, item?.application])} section={section} session={session}
        application={item?.application} project={project} busy={busy}
        lock={v => { setBusy(v); lock?.(v); }} />
    </>}
  </div>;
}

type TableProps = {section: Section; session: Session; project: string; application?: string; busy: boolean; lock: (b: boolean) => void};
function Records(props: TableProps) {
  const {t} = useTranslation("globalAccess");
  const {section, session, project, application, busy} = props;
  const [pages, setPages] = React.useState<string[]>([]);
  const [chosen, select] = React.useState<Row>();
  const page = useResource([pages], async() => {
    const result = await call<Page>(section + "/list" as Path, {
      project, application, cursor: pages[pages.length - 1], limit: 20,
    });
    if (result.items.some(row => row.project !== project || row.environment && row.environment !== session.environment ||
        application && row.application !== application)) throw new AccessError("revision_conflict");
    return result;
  });
  if (chosen) return <Decision {...props} row={chosen} back={() => { select(undefined); page.retry(); }} />;
  if (!page.data) return <Status error={page.error} retry={page.retry} />;
  const data = page.data;
  return <div className="space-y-2">
    {!data.items.length && <p>{t("noRequests")}</p>}
    {data.items.map((r, i) => <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
      <div className="min-w-0 space-y-1 break-all">
        <strong>{r.application} · {r.event || t(r.state || "unknown", {defaultValue: t("unknown")})}</strong>
        <p className="text-xs text-muted-foreground">{r.clientId || r.requestId || r.operationId || r.reference} {r.actor} {r.at ? new Date(r.at).toLocaleString() : ""}</p>
      </div>
      {section !== "events" && <Button size="sm" variant="outline" disabled={busy} onClick={() => select(r)}>{t("details")}</Button>}
    </div>)}
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" disabled={!pages.length} onClick={() => setPages(pages.slice(0, -1))}>{t("prev")}</Button>
      <Button variant="outline" disabled={!data.nextCursor} onClick={() => setPages([...pages, data.nextCursor!])}>{t("next")}</Button>
      <Button variant="outline" onClick={page.retry}>{t("reload")}</Button>
    </div>
  </div>;
}

function Decision({section, session, row, project, busy, lock, back}: TableProps & {row: Row; back: () => void}) {
  const {t} = useTranslation("globalAccess");
  const [reason, setReason] = React.useState("");
  const [checked, setChecked] = React.useState(false);
  const [error, setError] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const desk = section === "catalog" || section === "runtime";
  const read = async() => {
    const d = await call<Detail>(section === "operations" ? "operations/recheck" : section + "/detail" as Path,
      section === "applications" ? {application: row.application} : section === "operations" ? {operationId: row.operationId} :
        {requestId: row.requestId, project: desk ? project : undefined});
    if (d.application !== row.application || d.project && d.project !== project || d.environment && d.environment !== session.environment ||
        row.requestId && d.requestId !== row.requestId || desk && row.action !== d.action ||
        d.proposal && d.proposal.application !== d.application) throw new AccessError("revision_conflict");
    return d;
  };
  const detail = useResource([row], read);
  const reload = () => { setChecked(false); setReason(""); setError(""); detail.retry(); };
  const d = detail.data;
  const cancel = <Button variant="outline" disabled={busy} onClick={back}>{t("back")}</Button>;
  if (!d || error) return <>{cancel}<Status error={error || detail.error} retry={reload} /></>;
  const candidate = d.proposal || d.candidate;
  const actual = d.runtime?.actual ?? d.current;
  const hashes = [d.targetHash, d.baselineHash].every(v => v && /^[a-f0-9]{64}$/.test(v));
  const ready = section === "catalog" ? !!(candidate?.origin && candidate?.namespace && candidate?.displayName &&
    candidate.application === row.application && candidate.revision > 0) :
    section === "runtime" ? d.action === "enable" ? actual?.state === "matches" && actual.disableSignin === true &&
      d.runtime?.readiness?.state === "ready" : d.action === "pause" && actual?.disableSignin === false : !!d.fields?.length;
  const writable = !session.readOnly && !sent && !!d.requestId && Number.isSafeInteger(d.version) &&
    d.version > 0 && (section === "requests" || desk && hashes);
  const decision = async(approve: boolean) => {
    if (busy || !writable || !checked || (approve ? !d.canApprove || !hashes || !ready : !d.canReject || !desk && !reason)) return;
    lock(true);
    try {
      const current = await read();
      if (current.version !== d.version || current.targetHash !== d.targetHash || current.baselineHash !== d.baselineHash ||
          (approve ? !current.canApprove : !current.canReject)) throw new AccessError("revision_conflict");
      const key = {requestId: d.requestId, expectedVersion: d.version, decisionKey: crypto.randomUUID()};
      const digest = {targetHash: d.targetHash, baselineHash: d.baselineHash};
      if (desk) await call(section === "runtime" ? "runtime/decide" : "catalog/decide",
        {...key, ...digest, project, decision: approve ? "approve" : "reject"});
      else if (approve) await call("requests/approve", {...key, ...digest});
      else await call("requests/reject", {...key, reason});
      setSent(true);
      reload();
    } catch (e) {
      setError(errorKey(e));
    } finally {
      lock(false);
    }
  };
  return <div className="space-y-3 break-words">
    <div className="flex flex-wrap items-center gap-3">{cancel}<strong>{project} · {d.application} · {t(d.state || "unknown", {defaultValue: t("unknown")})}</strong>
      <Button variant="outline" disabled={busy} onClick={reload}>{t("reload")}</Button></div>
    <p className="break-all text-xs">{d.requestId || d.operationId} {d.action ? t(d.action) : ""}</p>
    {d.fields?.map(field => <p key={field.label}>{field.label} · {field.after.join(" · ")}</p>)}
    {candidate && <p>{candidate.displayName} · {candidate.namespace} · {candidate.origin} · {candidate.revision}</p>}
    {d.previousEntry && <p>{t("previous")} · {d.previousEntry.displayName} · {d.previousEntry.namespace} · {d.previousEntry.origin}</p>}
    {actual && <p>{t("current")} · {t(actual.state)} · {actual.differences?.join(" · ")}
      {typeof actual.disableSignin === "boolean" && t(actual.disableSignin ? "paused" : "enabled")}</p>}
    {d.runtime?.readiness && <p>{t(d.runtime.readiness.state)} · {d.runtime.readiness.missing?.join(" · ")}</p>}
    {d.readback && <p>{t("current")} · {t(d.readback.disableSignin ? "paused" : "enabled")}</p>}
    {d.recordedOutcome && <p>{t("recorded")} · {t(d.recordedOutcome)}</p>}
    {sent && <p role="status">{t("decisionSent")}</p>}
    {writable && (d.canApprove || d.canReject) && <>
      <p>{t(section + "Hint")}</p>
      <label className="flex items-center gap-2"><Checkbox checked={checked} disabled={busy}
        onCheckedChange={v => setChecked(v === true)} />{t("acknowledge")}</label>
      {d.canApprove && <Button disabled={busy || !checked || !hashes || !ready} onClick={() => decision(true)}>{t("approve")}</Button>}
      {d.canReject && <div className="flex flex-wrap gap-2">
        {!desk && <SearchableSelect disabled={busy} value={reason} placeholder={t("reason")} onChange={setReason} className="w-64"
          options={["incorrect", "duplicate", "withdrawn", "out_of_scope"].map(value => ({value, label: t(value)}))} />}
        <Button variant="destructive" disabled={busy || !checked || !desk && !reason} onClick={() => decision(false)}>{t("reject")}</Button>
      </div>}
    </>}
  </div>;
}
