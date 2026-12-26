import * as React from "react";
import {useTranslation} from "react-i18next";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {SearchableSelect} from "@/components/common/SearchableSelect";
import {AccessError, errorKey, post, type Policy} from "@/backend/GlobalAccessBackend";
import {Status, useResource} from "./Shared";

export function ApplicationPolicy({app}: {app: string}) {
  const source = useResource([app], async() => {
    const result = await post<{apps: {id: string}[]}>("application-access/list", {});
    if (result.apps.filter(a => a.id === app).length !== 1) throw new AccessError("noBinding");
    return post<Policy>("application-access/policy", {app});
  });
  const {t} = useTranslation("globalAccess");
  const [saved, setSaved] = React.useState(false);
  if (!source.data) return <Status error={source.error} retry={source.retry} />;
  return <div className="space-y-2 border-b pb-4 text-sm">
    <h3 className="font-semibold">{t("loginPolicy")}</h3>
    {saved && <p role="status">{t("saved")}</p>}
    <PolicyForm key={source.data.revision} app={app} initial={source.data}
      refresh={ok => { setSaved(ok); source.retry(); }} />
  </div>;
}

function PolicyForm({app, initial, refresh}: {app: string; initial: Policy; refresh: (ok: boolean) => void}) {
  const {t} = useTranslation("globalAccess");
  const [mode, setMode] = React.useState<string>(initial.mode);
  const [hours, setHours] = React.useState(initial.hours || 24);
  const [busy, setBusy] = React.useState(false);
  const [review, setReview] = React.useState(false);
  const [error, setError] = React.useState("");
  const value = mode === "remember" ? hours : 0;
  const save = async() => {
    if (busy || !review || error) return;
    setBusy(true);
    try {
      await post("application-access/save", {app, mode, hours: value, revision: initial.revision});
      const fresh = await post<Policy>("application-access/policy", {app});
      if (fresh.mode !== mode || fresh.hours !== value || fresh.revision <= initial.revision) throw new AccessError("operation_uncertain");
      refresh(true);
    } catch (e) {
      setError(errorKey(e));
    } finally {
      setBusy(false);
    }
  };
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <SearchableSelect value={mode} disabled={review || busy} className="w-60"
        options={["required", "single", "remember"].map(value => ({value, label: t(value)}))} onChange={setMode} />
      {mode === "remember" && <label className="flex items-center gap-2">
        <Input className="w-24" value={hours} type="number" min={1} max={168} disabled={review || busy}
          onChange={e => setHours(Number(e.target.value))} />{t("hours")}
      </label>}
      {review && <Button variant="outline" disabled={busy || !!error} onClick={() => setReview(false)}>{t("back")}</Button>}
      <Button disabled={busy || !!error || mode === initial.mode && value === initial.hours ||
          mode === "remember" && (!Number.isInteger(hours) || hours < 1 || hours > 168)}
        onClick={review ? save : () => setReview(true)}>{t(review ? "confirm" : "preview")}</Button>
    </div>
    <p className="text-xs text-muted-foreground">{t("adminMfa")}</p>
    {review && <p>{app} · {t(initial.mode)} ({initial.hours}) → {t(mode)} ({value})</p>}
    {error && <Status error={error} retry={() => refresh(false)} />}
  </>;
}
