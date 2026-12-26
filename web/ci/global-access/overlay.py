"""Replay the native integration on a verified tenant-06 web tree outside the working sources."""
from pathlib import Path
import json,sys,shutil
src=Path(__file__).resolve().parents[2]/'src'
target=Path(sys.argv[1]).resolve()/'src'
assert target!=src and (target/'components/tenant-access/TenantPanel.tsx').is_file()
for f in ['components/global-access','backend/GlobalAccessBackend.ts']:
    if (src/f).is_dir(): shutil.copytree(src/f,target/f,dirs_exist_ok=True)
    else: shutil.copyfile(src/f,target/f)
def patch(f,a,b):
    file=target/f
    data=file.read_text()
    if data.count(a)!=1: raise ValueError((file,a,data.count(a)))
    file.write_text(data.replace(a,b))
def prepend(f,text):
    p=target/f
    p.write_text(text+'\n'+p.read_text())
for lang in ['zh','en']:
    p=target/'locales'/lang/'data.json'
    data=json.loads(p.read_text())
    data['globalAccess']=json.loads((Path(__file__).parent/(lang+'.json')).read_text())
    p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
user="pages/UserEditPage.tsx"
prepend(user,'''import {UserAccess} from "@/components/global-access/Membership";
import {isCenterAdmin} from "@/backend/GlobalAccessBackend";''')
patch(user,'  const params = useParams();','''  const params = useParams();
  const persisted = React.useRef<{name: string; subject: string; owner: string}>();'''.replace('}>();','} | undefined>(undefined);'))
patch(user,'    fetch: () => UserBackend.getUser(organizationName, userName),','''    fetch: () => UserBackend.getUser(organizationName, userName),
    transform: record => {
      persisted.current = {owner: record.owner, name: record.name, subject: record.id};
      return record;
    },''')
patch(user,'  const isAdmin = Setting.isLocalAdminUser(account);','''  const target = persisted.current;
  const managed = !self && mode === "edit" && organizationName === "identity" && isCenterAdmin(account) &&
    target?.name === userName && target?.owner === organizationName && !!target?.subject &&
    user.owner === organizationName && user.name === userName && user.id === target.subject;
  const access = managed && activeTab === "managed-access";
  const isAdmin = Setting.isLocalAdminUser(account);''')
patch(user,'      record: Setting.deepCopy(user),','''      record: organizationName === "identity" ?
        {...Setting.deepCopy(user), roles: undefined, permissions: undefined} : Setting.deepCopy(user),''')
patch(user,'      mode={mode}\n      backTo={self','      mode={access ? "view" : mode}\n      backTo={self')
patch(user,'      <AccountItemsProvider','''      {managed && <Tabs value={access ? "managed-access" : "profile"} onValueChange={value =>
        selectTab(value === "profile" ? DEFAULT_TAB : value)} className="mb-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="profile">{i18next.t("globalAccess:profile")}</TabsTrigger>
          <TabsTrigger value="managed-access">{i18next.t("globalAccess:managed")}</TabsTrigger>
        </TabsList>
        <TabsContent value="managed-access">
          {access && (user.isForbidden || user.isDeleted ? <p>{i18next.t("globalAccess:member_not_found")}</p> :
            <UserAccess key={JSON.stringify([account?.id, account?.name, userName, target!.subject])}
              username={userName} subject={target!.subject} />)}
        </TabsContent>
      </Tabs>}
      <div hidden={!!access}>
      <AccountItemsProvider''')
patch(user,'      </AccountItemsProvider>','      </AccountItemsProvider>\n      </div>')
app="pages/ApplicationEditPage.tsx"
prepend(app,'''import {DirectoryPanel} from "@/components/global-access/Directory";
import {Registration} from "@/components/global-access/Registration";
import {isCenterAdmin} from "@/backend/GlobalAccessBackend";''')
patch(app,'  "basic",','  "basic",\n  "managed-access",\n  "registration",')
patch(app,'  const organizations = useOrganizationOptions();','''  const persisted = React.useRef<{name: string; clientId: string} | undefined>(undefined);
  const organizations = useOrganizationOptions();''')
patch(app,'    transform: (app) => ({...app, enableDarkLogo: !!app.logoDark}),','''    transform: (app) => {
      persisted.current = {name: app.name, clientId: app.clientId};
      return {...app, enableDarkLogo: !!app.logoDark};
    },''')
patch(app,'  const tabClassName = cn(','''  const managed = isCenterAdmin(account) && mode === "edit" && applicationName === persisted.current?.name &&
    applicationName === application.name && !!application.clientId && application.clientId === persisted.current?.clientId;
  const access = activeTab === "managed-access" || activeTab === "registration";
  const key = JSON.stringify([account?.id, account?.name, applicationName, application.clientId]);
  const tabClassName = cn(''')
patch(app,'      mode={mode}\n      backTo=', '      mode={access && managed ? "view" : mode}\n      backTo=')
patch(app,'        value={activeTab}', '        value={!managed && access ? "basic" : activeTab}')
patch(app,'          <TabsTrigger value="authentication">','''          {managed && <>
            <TabsTrigger value="managed-access">{i18next.t("globalAccess:managed")}</TabsTrigger>
            <TabsTrigger value="registration">{i18next.t("globalAccess:registration")}</TabsTrigger>
          </>}
          <TabsTrigger value="authentication">''')
patch(app,'        <TabsContent value="basic"', '''        {managed && <>
          <TabsContent value="managed-access"><DirectoryPanel key={key} clientId={application.clientId} /></TabsContent>
          <TabsContent value="registration"><Registration key={key} clientId={application.clientId} /></TabsContent>
        </>}
        <TabsContent value="basic"''')
patch(app,' : "mb-2 flex-wrap"', ' : "mb-2 h-auto flex-wrap"')
for kind in ["Role","Permission"]:
    k=kind.lower()
    p=f"pages/{kind}EditPage.tsx"
    prepend(p,'''import {ResourceEditor} from "@/components/global-access/Directory";''')
    patch(p,f'export default function {kind}EditPage() {{',f'''export default function {kind}EditPage() {{
  const {{organizationName = "", {k}Name = ""}} = useParams();
  return <ResourceEditor kind="{k}" owner={{organizationName}} name={{{k}Name}}><Native{kind} /></ResourceEditor>;
}}

function Native{kind}() {{''')
    p=f"backend/{kind}Backend.ts"
    patch(p,'import * as Setting from "@/lib/setting";','''import * as Setting from "@/lib/setting";
import {isReserved} from "@/backend/GlobalAccessBackend";
import i18next from "i18next";
function rejectNative(record: any, owner?: string, name?: string) {
  return owner === "identity" || record.owner === "identity" || isReserved(name || "") ||
    isReserved(record.name, record.description) || (record.roles ?? []).some((id: string) => id.startsWith("identity/") || isReserved(id));
}''')
    for action in ['add','update','delete']:
        prefix='owner, name, ' if action=='update' else ''
        suffix=', owner, name' if action=='update' else ''
        expr=f'export function {action}{kind}({prefix}{k}) {{'
        patch(p,expr,expr+f'''\n  if (rejectNative({k}{suffix})) return Promise.resolve({{status:"error", msg:i18next.t("globalAccess:protected")}});''')
    l=f"pages/{kind}ListPage.tsx"
    prepend(l,'''import {DirectoryEntry} from "@/components/global-access/Entry";
import {isCenterAdmin, isReserved} from "@/backend/GlobalAccessBackend";''')
    patch(l,'        <XlsxImport',f'''        <>
        {{isCenterAdmin(account) && <DirectoryEntry key={{account?.id}} kind="{k}" />}}
        {{organizationName !== "identity" && <XlsxImport''')
    patch(l,'          onUploaded={refresh}\n        />','          onUploaded={refresh}\n        />}\n        </>')
    patch(l,'      remove={(r) =>','''      deleteDisabled={(r) => r.owner === "identity" || isReserved(r.name, r.description)}
      remove={(r) =>''')
for page in ['AppListPage','ApplicationListPage']:
    file=f'pages/{page}.tsx'
    patch(file,'import {PeopleAccessEntry} from "@/components/people-access/PeopleAccessEntry";',
      'import {RegistrationEntry} from "@/components/global-access/Registration";')
    patch(file,'<PeopleAccessEntry />','<RegistrationEntry key={accountKey} />')
