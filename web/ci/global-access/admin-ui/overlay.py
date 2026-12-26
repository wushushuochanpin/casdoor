"""Apply after global-access/overlay.py. Native sign-in and MFA are the default."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sys

here = Path(__file__).resolve().parent
web = Path(sys.argv[1]).resolve()
if (web / "build").exists() or not (web / "src/components/global-access").is_dir():
    raise RuntimeError("Requires an unbuilt copy after the global access overlay")
for line in (here / "baseline.sha256").read_text().splitlines():
    expected, path = line.split("  ", 1)
    if sha256((web / path).read_bytes()).hexdigest() != expected:
        raise RuntimeError("Unexpected baseline " + path)
src = web / "src"
shutil.copyfile(here / "adminMode.ts", src / "components/global-access/adminMode.ts")


def edit(file, old, new):
    path = src / file
    text = path.read_text()
    if text.count(old) != 1:
        raise RuntimeError("Unexpected overlay anchor: " + file + " " + old[:90])
    path.write_text(text.replace(old, new))


messages = json.loads((here / "messages.json").read_text())
for lang in ["zh", "en"]:
    path = src / "locales" / lang / "data.json"
    data = json.loads(path.read_text())
    if not all(k in data["globalAccess"] for k in ("strongAdmin", "adminMfa")):
        raise RuntimeError("Missing global access messages")
    data["globalAccess"].update({key: pair[lang] for key, pair in messages.items()})
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")

backend = "backend/OrganizationBackend.ts"
edit(backend, '''export function getDefaultApplication(owner, name) {
  return fetch(`${Setting.ServerUrl}/api/get-default-application?id=${owner}/${encodeURIComponent(name)}`, {
    method: "GET",''', '''export function getDefaultApplication(owner, name, signal?: AbortSignal) {
  return fetch(`${Setting.ServerUrl}/api/get-default-application?id=${owner}/${encodeURIComponent(name)}`, {
    ...(owner === "admin" && name === "identity" ? {cache: "no-store", redirect: "error", signal} as const : {}),
    method: "GET",''')
edit(backend, '''  }).then(res => res.json());
}

export function getOrganizationNames''', '''  }).then(async res => {
    const result = await res.json();
    if (owner === "admin" && name === "identity" && !res.ok) return {...result, data2: null};
    return result;
  });
}

export function getOrganizationNames''')

login = "pages/auth/LoginPage.tsx"
edit(login, 'import {useAccount} from "@/hooks/use-account";', '''import {useAccount} from "@/hooks/use-account";
import {Navigate as LoginRedirect} from "react-router-dom";
import {legacyCenterAdmin, useLegacyCenterAdmin} from "@/components/global-access/adminMode";''')
edit(login, 'export default function LoginPage({type = "login", application: applicationProp, preview, centerAdmin = false}: LoginPageProps) {', '''/** The legacy URL is only an alias until the server explicitly opts in. */
function CenterAdminEntry() {
  const enabled = useLegacyCenterAdmin(true);
  const {search} = useLocation();
  if (enabled === null) return <Loading className="min-h-screen" />;
  if (enabled) return <NativeLoginPage type="login" centerAdmin />;
  const from = new URLSearchParams(search).getAll("from").length === 1
    ? centerAdminReturnPath(search) : "/applications";
  return <LoginRedirect replace to="/login/identity" state={{from}} />;
}

export default function LoginPage(props: LoginPageProps) {
  if (props.centerAdmin && !props.preview) return <CenterAdminEntry />;
  return <NativeLoginPage {...props} />;
}

function NativeLoginPage({type = "login", application: applicationProp, preview, centerAdmin = false}: LoginPageProps) {
  const [showAdminLink, setShowAdminLink] = React.useState(false);''')
edit(login, '''      OrganizationBackend.getDefaultApplication("admin", owner)
        .then((res: any) => {
          if (res.status === "ok") {''', '''      OrganizationBackend.getDefaultApplication("admin", owner)
        .then((res: any) => {
          if (!cancelled) setShowAdminLink(owner === "identity" && legacyCenterAdmin(res));
          if (res.status === "ok") {''')
edit(login, '{!centerAdminLogin && type === "login" && owner === "identity" ? (() => {',
     '{showAdminLink && !centerAdminLogin && type === "login" && owner === "identity" ? (() => {')

user = "pages/UserEditPage.tsx"
edit(user, 'import {UserAccess}', '''import {useLegacyCenterAdmin} from "@/components/global-access/adminMode";
import {UserAccess}''')
edit(user, 'React.useRef<{name: string; subject: string; owner: string} | undefined>',
     'React.useRef<{name: string; subject: string; owner: string; admin: boolean} | undefined>')
edit(user, 'persisted.current = {owner: record.owner, name: record.name, subject: record.id};',
     'persisted.current = {owner: record.owner, name: record.name, subject: record.id, admin: record.isAdmin === true};')
edit(user, '  const affiliation = useAffiliation(application, user);', '''  const affiliation = useAffiliation(application, user);
  const legacyAdmin = useLegacyCenterAdmin(organizationName === "identity" && mode !== "add" &&
    persisted.current?.owner === organizationName && persisted.current.name === userName &&
    !!persisted.current.subject && persisted.current.admin);''')
edit(user, '  const deleteMfa = () => {', '''  const deleteMfa = () => {
    if (legacyAdmin !== false) return Promise.resolve();''')
edit(user, '            {mfaItems.some((item: any) => item.enabled) ? (', '''            {legacyAdmin === true ? (
              <p role="status" className="text-sm text-muted-foreground">{i18next.t("globalAccess:centerAdminMfaLocked")}</p>
            ) : legacyAdmin === false && mfaItems.some((item: any) => item.enabled) ? (''')
