import * as React from "react";
import {useTranslation} from "react-i18next";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {errorKey, type Role} from "@/backend/GlobalAccessBackend";

// Render only the result for the current resource, even before the next effect
// runs. Old requests are harmless when changing an account or scope rapidly.
export function useResource<T>(identity: unknown[], read: () => Promise<T>) {
  const [nonce, retry] = React.useReducer(n => n + 1, 0);
  const key = JSON.stringify([...identity, nonce]);
  const [state, setState] = React.useState<{key: string; data?: T; error?: string}>();
  const latest = React.useRef(read);
  latest.current = read;
  React.useEffect(() => {
    let current = true;
    latest.current().then(data => {
      if (current) setState({key, data});
    }).catch(error => {
      if (current) setState({key, error: errorKey(error)});
    });
    return () => { current = false; };
  }, [key]);
  return {data: state?.key === key ? state.data : undefined, error: state?.key === key ? state.error : undefined, retry};
}

export function Status({error, retry}: {error?: string; retry?: () => void}) {
  const {t} = useTranslation("globalAccess");
  return (
    <div role={error ? "alert" : "status"} className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <span className={error ? "text-destructive" : "text-muted-foreground"}>{t(error || "loading")}</span>
      {error && retry && <Button size="sm" variant="outline" onClick={retry}>{t("reload")}</Button>}
    </div>
  );
}

export function RoleDetails({role}: {role: Role}) {
  const {t} = useTranslation("globalAccess");
  return (
    <div className="min-w-0 space-y-1 break-words text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{role.label}</span>
        {role.dataScope && <Badge variant="secondary">{t(role.dataScope, {defaultValue: role.dataScope})}</Badge>}
        {role.administrator && <Badge variant="destructive">{t("admin")}</Badge>}
        {role.template && <Badge variant="outline">{t("template")}</Badge>}
        {role.grantable === false && <Badge variant="outline">{t("revokeOnly")}</Badge>}
      </div>
      <div className="break-all text-xs text-muted-foreground">{role.id}</div>
      {!!role.permissions?.length && <div className="text-xs">{role.permissions.join(" · ")}</div>}
    </div>
  );
}
