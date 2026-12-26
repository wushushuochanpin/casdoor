import * as React from "react";
import {useTranslation} from "react-i18next";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {post, type App, type Members, type Role, type Scope} from "@/backend/GlobalAccessBackend";
import {MemberSources} from "./MemberSources";
import {Membership} from "./Membership";
import {Status, useResource} from "./Shared";

interface Props {
  app: App; scope: Scope; roles: Role[]; roleId?: string;
  busy: boolean; lock: (busy: boolean) => void;
}

function MemberList({app, scope, roles, roleId, busy, select, nonce}: Props & {select: (v: string) => void; nonce: number}) {
  const {t} = useTranslation("globalAccess");
  const [page, setPage] = React.useState(1);
  const [keyword, setKeyword] = React.useState("");
  const [filter, setFilter] = React.useState("");
  const result = useResource([app.id, scope.context, roleId, page, filter, nonce], () => post<Members>("members", {
    application: app.id, context: scope.context, roleId, page, pageSize: 50, keyword: filter || undefined,
  }));
  const data = result.data;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-0 max-w-sm" value={keyword} disabled={busy} maxLength={150} placeholder={t("keyword")}
          onChange={e => setKeyword(e.target.value)} />
        <Button variant="outline" disabled={busy} onClick={() => { setPage(1); setFilter(keyword.trim()); }}>{t("search")}</Button>
      </div>
      {!data ? <Status error={result.error} retry={result.retry} /> : <>
        <MemberSources heading={t("assignedUsers")} t={key => t(key)}
          onOpenUser={value => { if (!busy) select(value); }}
          rows={data.items.map(m => ({subject: m.username, direct: true, groups: [], scopeLabel: scope.label,
            label: m.username + " · " + m.roleIds.map(id => roles.find(r => r.id === id)?.label ?? id).join(" · ")}))} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span>{t("members")} · {data.total}</span>
          <Button variant="outline" size="sm" disabled={busy || page === 1} onClick={() => setPage(page - 1)}>{t("prev")}</Button>
          <span>{page}</span>
          <Button variant="outline" size="sm" disabled={busy || !data.hasMore} onClick={() => setPage(page + 1)}>{t("next")}</Button>
        </div>
      </>}
    </div>
  );
}

export function MemberAccess(props: Props) {
  const {app, scope, roleId, busy, lock} = props;
  const {t} = useTranslation("globalAccess");
  const [input, setInput] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [nonce, refresh] = React.useReducer(n => n + 1, 0);
  const select = (name: string) => { setInput(name); setUsername(name); };
  return (
    <div className="space-y-3">
      <h4 className="font-semibold">{t("members")} · {scope.label}</h4>
      <div className="flex flex-wrap gap-2">
        <Input placeholder={t("username")} className="min-w-0 max-w-sm" disabled={busy}
          maxLength={150} value={input} onChange={e => { setUsername(""); setInput(e.target.value); }} />
        <Button onClick={() => select(input.trim())} disabled={busy || !/^[^/\s]+$/.test(input.trim())}>{t("lookup")}</Button>
        {username && <Button variant="outline" disabled={busy} onClick={() => select("")}>{t("back")}</Button>}
      </div>
      {username && <Membership app={app} scopes={[scope]} username={username} roleId={roleId} lock={lock} onSaved={refresh} />}
      {!app.external && <MemberList {...props} select={select} nonce={nonce} />}
    </div>
  );
}
