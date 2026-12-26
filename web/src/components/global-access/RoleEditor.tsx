/**
 * @purpose Review one in-scope role's permission changes and member impact.
 * @invariants Only a server preview of the exact immutable draft enables save.
 */
import * as React from "react";
import {useTranslation} from "react-i18next";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {MultiSelect} from "@/components/common/MultiSelect";
import {SearchableSelect} from "@/components/common/SearchableSelect";
import {AccessError, equalSets, errorKey, post, type Draft, type Directory, type Preview, type Role} from "@/backend/GlobalAccessBackend";
import {Status} from "./Shared";

interface Props {
  application: string;
  context: string;
  directory: Directory;
  role?: Role;
  close: (saved?: boolean) => void;
  lock: (busy: boolean) => void;
}

export function RoleEditor({application, context, directory, role, close, lock}: Props) {
  const {t} = useTranslation("globalAccess");
  const [label, setLabel] = React.useState(role?.label ?? "");
  const [code, setCode] = React.useState(role?.roleCode ?? "");
  const [dataScope, setScope] = React.useState(role?.dataScope ?? "");
  const [codes, setCodes] = React.useState(role?.permissionCodes ?? []);
  const [review, setReview] = React.useState<{draft: Draft; preview: Preview}>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const usesScope = !!directory.dataScopes?.length;
  const ready = label.trim() && codes.length > 0 && codes.length <= 100 &&
    (!usesScope || (/^[a-zA-Z0-9_-]{1,64}$/.test(code) && directory.dataScopes.includes(dataScope))) &&
    (!role || role.editable && !role.administrator && !role.template &&
      (label.trim() !== role.label || dataScope !== role.dataScope && usesScope || !equalSets(codes, role.permissionCodes ?? [])));
  const previewChanges = async() => {
    if (!ready || busy || review) return;
    setBusy(true);
    lock(true);
    setError("");
    const draft: Draft = {application, context, roleId: role?.id, label: label.trim(), permissionCodes: codes,
      ...(usesScope ? {roleCode: code, dataScope} : {})};
    try {
      const preview = await post<Preview>("previewRole", draft);
      if (!preview.roleId || role && preview.roleId !== role.id || !preview.revision ||
          !Array.isArray(preview.add) || !Array.isArray(preview.remove) || !Number.isInteger(preview.memberCount)) {
        throw new AccessError("revision_conflict");
      }
      setReview({draft, preview});
    } catch (e) {
      setError(errorKey(e));
    } finally {
      setBusy(false);
      lock(false);
    }
  };
  const submit = async() => {
    if (busy || !review || error) return;
    setBusy(true);
    lock(true);
    try {
      const {draft, preview} = review;
      const result = await post<{ok: boolean; roleId: string}>("saveRole",
        {...draft, revision: preview.revision, key: crypto.randomUUID()});
      const fresh = await post<Directory>("roles", {application, context});
      const current = fresh.roles.find(r => r.id === result.roleId);
      if (!result.ok || result.roleId !== preview.roleId || !current || current.label !== draft.label ||
          !equalSets(current.permissionCodes ?? [], draft.permissionCodes) ||
          usesScope && (current.dataScope !== draft.dataScope || current.roleCode !== draft.roleCode)) {
        throw new AccessError("operation_uncertain");
      }
      close(true);
    } catch (e) {
      setError(errorKey(e));
    } finally {
      setBusy(false);
      lock(false);
    }
  };
  return (
    <div className="space-y-3 rounded-md border p-4 text-sm">
      <h4 className="font-semibold">{t(role ? "editRole" : "newRole")} · {application} · {context}</h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span>{t("name")}</span>
          <Input value={label} maxLength={80} disabled={busy || !!review} onChange={e => setLabel(e.target.value)} />
        </label>
        {usesScope && <>
          <label className="space-y-1">
            <span>{t("code")}</span>
            <Input value={code} maxLength={64} disabled={busy || !!review || !!role} onChange={e => setCode(e.target.value)} />
          </label>
          <div className="space-y-1">
            <span>{t("dataScope")}</span>
            <SearchableSelect value={dataScope} placeholder={t("dataScope")} disabled={busy || !!review}
              options={directory.dataScopes.map(value => ({value, label: t(value)}))} onChange={setScope} />
          </div>
        </>}
      </div>
      <div className="space-y-1">
        <span>{t("permissions")}</span>
        <MultiSelect value={codes} disabled={busy || !!review} placeholder={t("permissions")}
          options={directory.permissions.filter(p => p.code !== "enter" && !p.code.includes("*")).map(p => ({value: p.code, label: p.label + " · " + p.code, keywords: p.label}))}
          onChange={next => { if (!busy && !review) setCodes(next); }} />
      </div>
      {review && <div className="space-y-2 break-words rounded-md bg-muted p-3">
        <p>{t("affected")} · {review.preview.memberCount}</p>
        <p>{t("add")} · {review.preview.add.join(" · ") || "—"}</p>
        <p className="text-destructive">{t("remove")} · {review.preview.remove.join(" · ") || "—"}</p>
      </div>}
      {error && <Status error={error} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button disabled={busy} variant="outline" onClick={() => {
          if (review && !error) setReview(undefined);
          else close();
        }}>{t("back")}</Button>
        <Button loading={busy} disabled={busy || !ready || !!(review && error)} onClick={review ? submit : previewChanges}>
          {t(review ? "confirm" : "preview")}
        </Button>
      </div>
    </div>
  );
}
