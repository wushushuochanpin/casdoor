/** Browser regression of the actual built pages. All traffic is intercepted, no live accounts or servers. */
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(process.env.HOSTED_PLAYWRIGHT_PACKAGE||import.meta.url)('@playwright/test')
const output=resolve(process.argv[2]),build=resolve(output,'web/build')
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']})
const page=await browser.newPage({locale:'zh-CN',viewport:{width:1400,height:950},serviceWorkers:'block'})
const origin='http://127.0.0.1:43001'
const failures=[],posts=[]
page.setDefaultTimeout(5000)
page.on('pageerror',e=>failures.push(e.message))
page.on('console',msg=>{if(msg.type()==='error'&&!msg.text().includes('Failed to load')) console.log('console',msg.text().slice(0,160))})
const org={owner:'admin',name:'identity',displayName:'Identity',enableTour:false,accountItems:[{name:'Name',visible:true}],enableSignIn:true}
const user={owner:'identity',name:'alice',id:'acct-1',displayName:'Alice',groups:[],roles:[],permissions:[]}
const actor={owner:'identity',name:'reviewer',id:'op-1',displayName:'Reviewer',isAdmin:true,language:'zh'}
const app={owner:'admin',organization:'identity',name:'app-a',clientId:'clientA',displayName:'Product A',providers:[],signupItems:[],signinItems:[],signinMethods:[]}
const applications=[{id:'productA',label:'Product A',clientId:'clientA',scopes:[{context:'east',label:'East'},{context:'west',label:'West'}]},
 {id:'productB',label:'Product B',external:true,scopes:[{context:'application',label:'Global'}]}]
const role1='sdk.productA.east.r1',revisions={east:'a'.repeat(64),west:'b'.repeat(64),application:'c'.repeat(64)}
const assigned={east:[],west:[],application:[]}
const roles=ctx=>['Agent','Config','Blocked'].map((label,i)=>({id:'sdk.productA.'+ctx+'.r'+(i+1),label,
  administrator:false,editable:true,grantable:i!==2,permissions:['See calls'],permissionCodes:['view'],dataScope:'SELF',roleCode:'AGENT',memberCount:0,
  template:false,assigned:assigned[ctx]?.includes('sdk.productA.'+ctx+'.r'+(i+1))??false}))
let conflict='',active=null,wrongSubject=false,forbidden=false,changedRole,createdRole
let readOnly=true,requestState='pending',policy={revision:0,mode:'required',hours:0}
const detailHash='d'.repeat(64)
const points=[{code:'view',dataScope:'SELF'},{code:'edit',dataScope:'ALL'}]
const routeInfo={application:'productA',context:'east',id:'e'.repeat(64),revision:'d'.repeat(64),project:'Project-A',environment:'test',
  enterpriseId:'east',memberRef:'member1',username:'alice',permissions:points}
const json=(route,data,status=200)=>route.fulfill({status,json:data})
await page.addInitScript(()=>localStorage.setItem('language','zh'))
await page.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url()),path=url.pathname
 if(url.origin!==origin)return route.abort()
 if(path.startsWith('/assets/')||path.startsWith('/brand/'))return route.fulfill({path:build+path})
 if(path.startsWith('/api/')){
   if(req.method()!=='GET') failures.push('unexpected native request '+path)
   const api={'get-account':actor,'get-user':user,'get-organization':org,'get-user-application':app,'get-application':url.searchParams.get('id')?.endsWith('/app-b')?{...app,name:'app-b',clientId:'productB',displayName:'Product B'}:app,
    'get-default-application':app,'get-users':[user],'get-organizations':[org],'get-applications':[app]}
   return json(route,{status:'ok',data:api[path.slice(5)]??[],data2:path==='/api/get-account'?org:0})
 }
 if(path.startsWith('/delegation/')||path.startsWith('/application-management/')){
   const data=req.postDataJSON(),op=path.split('/').slice(4).join('/')
   posts.push({path,op,data})
   if(req.method()!=='POST'||url.search||req.headers()['authorization']||req.headers()['x-actor-token']||
     req.headers()['content-type']!=='application/json'||data.accountId||data.tenantId)failures.push('transport contract')
   if(forbidden)return json(route,{error:'strong_admin_required'},403)
   if(path.startsWith('/delegation/v1/application-access/')){
     if(op==='list')return json(route,{apps:[{id:'productB'}]})
     if(data.app!=='productB')failures.push('incorrect policy binding')
     if(op==='policy')return json(route,policy)
     if(op==='save'){
       if(data.revision!==policy.revision)failures.push('stale policy')
       policy={mode:data.mode,hours:data.hours,revision:policy.revision+1}
       return json(route,policy)
     }
   }
   if(path.startsWith('/application-management/')){
    const row={application:'productA',clientId:'clientA',project:'Project-A',environment:'test'}
    if(op==='session')return json(route,{projects:['Project-A'],environment:'test',readOnly})
    if(op==='applications/list')return json(route,{items:[{...row,state:'registered_paused'}],total:1})
    if(op==='requests/list')return json(route,{items:[{...row,requestId:'req1',state:requestState}],total:1})
    if(op==='requests/approve'){
      if(readOnly||data.targetHash!==detailHash||data.baselineHash!==detailHash||data.expectedVersion!==1)failures.push('invalid decision')
      requestState='approved'
      return json(route,{ok:true})
    }
    if(op==='requests/detail')return json(route,{...row,requestId:'req1',version:1,state:requestState,targetHash:detailHash,baselineHash:detailHash,canApprove:true,canReject:true,fields:[{label:'Origin',after:['example.test']}]})
   }
   if(op==='catalog')return json(route,{applications})
   if(op==='overview')return json(route,{rows:[],total:0,hasMore:false})
   if(op==='view')return json(route,{username:data.username,subject:wrongSubject?'changed':user.id,revision:revisions[data.context],roles:roles(data.context)})
   if(op==='save'){
     if(data.context===conflict)return json(route,{error:'revision_conflict'},409)
     assigned[data.context]=data.roleIds
     return json(route,{ok:true})
   }
   if(op==='previewRole'){
     return json(route,{revision:detailHash,roleId:data.roleId||'demo-new',add:['edit'],remove:[],memberCount:0})
   }
   if(op==='saveRole'){
     if(data.revision!==detailHash||data.context!=='east'||data.application!=='productA')failures.push('wrong role binding')
     const saved={id:data.roleId||'demo-new',label:data.label,roleCode:data.roleCode,dataScope:data.dataScope,
       permissionCodes:data.permissionCodes,permissions:['Edit calls'],editable:true,memberCount:0,administrator:false}
     if(data.roleId)changedRole=saved;else createdRole=saved
     return json(route,{ok:true,roleId:saved.id})
   }
   if(op==='roles')return json(route,{roles:[...roles(data.context).map(r=>changedRole&&r.id===changedRole.id?changedRole:r),...(createdRole?[createdRole]:[])],permissions:[{code:'view',label:'See calls'},{code:'edit',label:'Edit calls'}],dataScopes:['SELF','ALL']})
   if(op==='describe')return json(route,{managed:true,protected:true,application:'productA',context:'east',
     ...(data.kind==='role'?{roleId:role1}:{permission:'view'})})
   if(op==='members')return json(route,{items:[{username:'alice',roleIds:[role1]}],total:1,page:1,pageSize:50,hasMore:false})
   if(op==='project/list')return json(route,{items:[{...routeInfo,active,canIssue:!active}]})
   if(op==='project/issue'){active={actions:data.actions,permissions:data.permissions,grantId:'grant1',validUntil:Date.now()+60000}
     return json(route,{ok:true,...active})}
   if(op==='project/revoke'){active=null;return json(route,{ok:true,grantId:'grant1',revokedAt:Date.now()})}
   failures.push('unknown operation '+path);return json(route,{error:'unknown'},400)
 }
 return route.fulfill({path:build+'/index.html'})
})
const go=path=>page.goto(origin+path)
const button=(name)=>page.getByRole('button',{name,exact:typeof name==='string'})
const text=(value)=>page.getByText(value,{exact:true})
const click=async name=>button(name).first().click()
const checkbox=name=>page.getByRole('checkbox',{name,exact:true})
const visible=locator=>locator.first().waitFor({state:'visible'})
const screenshot=name=>page.screenshot({path:output+'/'+name+'.png'})
const select=async(label,value,close=false)=>{
  await text(label).first().click()
  await page.getByRole('option',{name:value}).first().click()
  if(close)await page.keyboard.press('Escape')
}
try {
 await go('/users/identity/alice#managed-access')
 await click('添加应用')
 await select('选择应用',/Product A/)
 await text('选择企业或范围').click()
 await page.getByRole('option',{name:/East/}).click()
 await page.getByRole('option',{name:/West/}).click()
 await page.keyboard.press('Escape')
 await visible(checkbox('Agent'))
 assert.equal(await checkbox('Agent').count(),2)
 assert(await checkbox('Blocked').first().isDisabled())
 await checkbox('Agent').first().click()
 await checkbox('Config').first().click()
 await checkbox('Agent').last().click()
 await click(/预览变更/)
 await screenshot('users-review')
 conflict='west'
 await click(/确认保存/)
 await visible(text('已保存并回读核对'))
 await visible(text('账号、范围或版本已变化，请重新读取并核对。'))
 const saves=posts.filter(v=>v.op==='save').map(v=>v.data)
 assert.deepEqual(saves.map(v=>v.roleIds),[[role1,'sdk.productA.east.r2'],['sdk.productA.west.r1']])
 assert.equal(saves[0].subject,user.id)
 assert.equal(saves[1].revision,revisions.west)
 assert.notEqual(saves[0].key,saves[1].key)
 conflict=''
 await click('重新读取')
 await visible(checkbox('Agent'))
 await checkbox('Agent').first().click()
 await checkbox('Config').first().click()
 await click(/预览变更/)
 await visible(text('将清空此人在当前应用、当前范围的直接角色。其他企业、员工关系及账号不变。'))
 await click(/确认保存/)
 await visible(text('已保存并回读核对'))
 assert.deepEqual(assigned.east,[])
 wrongSubject=true
 await click('重新读取')
 await visible(text('账号、范围或版本已变化，请重新读取并核对。'))
 assert.equal(await checkbox('Agent').count(),0)
 wrongSubject=false
 await go('/roles/identity/'+role1)
 await visible(button('编辑角色权限'))
 await visible(button(/alice/))
 await screenshot('role')
 await click('编辑角色权限')
 await page.getByLabel('角色名称').fill('Updated')
 await page.getByRole('combobox').filter({hasText:'See calls'}).click()
 await page.getByRole('option',{name:/Edit calls/}).click()
 await page.keyboard.press('Escape')
 await click('预览变更')
 await visible(text('影响成员人数 · 0'))
 await click('确认保存')
 await visible(text('已保存并回读核对'))
 assert.equal(changedRole.label,'Updated')
 assert.deepEqual(changedRole.permissionCodes,['view','edit'])

 await go('/permissions/identity/view')
 await click(/展开/)
 await visible(button('Updated'))
 await screenshot('permission')
 await go('/applications/identity/app-a#managed-access')
 await click('项目委派')
 await visible(text('选择允许的操作'))
 assert(await button('预览变更').isDisabled())
 await select('选择允许的操作',/查看并修改/)
 await page.getByLabel('有效分钟数（1–60）').fill('10')
 assert(await button('预览变更').isDisabled())
 await page.getByRole('checkbox').first().click()
 await click('预览变更')
 await screenshot('project')
 await click('确认项目委派')
 await visible(text('已授权并核对委派'))
 assert.deepEqual(active.permissions,[points[0]])
 await click('撤销委派')
 await click('确认撤销委派')
 await visible(text('已撤销并核对委派'))
 await page.getByRole('tab',{name:'应用登记与审批'}).click()
 await click('注册审批')
 await click('查看详情')
 await visible(text('Origin · example.test'))
 assert.equal(await button('批准申请').count(),0)
 await screenshot('registration')
 readOnly=false
 await go('/applications/identity/app-a#registration')
 await page.reload()
 await click('注册审批')
 await click('查看详情')
 await visible(button('批准申请'))
 assert(await button('批准申请').isDisabled())
 await page.getByRole('checkbox').first().click()
 await click('批准申请')
 await visible(text('已提交决定并回读，请核对当前状态。'))
 assert.equal(requestState,'approved')
 await go('/applications/identity/app-b#managed-access')
 await visible(text('应用登录验证'))
 await select('每次验证',/记住设备/)
 await click('预览变更')
 await click('确认保存')
 await visible(text('已保存并回读核对'))
 assert.deepEqual(policy,{mode:'remember',hours:24,revision:1})
 await screenshot('application-policy')
 await go('/applications/identity/app-a#managed-access')
 await select('选择企业或范围',/East/)
 await click('角色')
 await click('新建角色')
 await page.getByLabel('角色名称').fill('New role')
 await page.getByLabel('角色编码').fill('CALL_TEST')
 await page.getByRole('combobox').filter({hasText:'数据范围'}).click()
 await page.getByRole('option',{name:/仅本人/}).click()
 await page.getByRole('combobox').filter({hasText:'权限点'}).click()
 await page.getByRole('option',{name:/Edit calls/}).click()
 await page.keyboard.press('Escape')
 await click('预览变更')
 await click('确认保存')
 await visible(text('已保存并回读核对'))
 assert.equal(createdRole.label,'New role')
 assert.equal(createdRole.dataScope,'SELF')
 assert.equal(createdRole.roleCode,'CALL_TEST')
 assert.deepEqual(createdRole.permissionCodes,['edit'])

 forbidden=true
 await go('/roles/identity/'+role1)
 await visible(page.getByRole('alert'))
 assert.equal(await button('编辑角色权限').count(),0)
 forbidden=false
 await go('/account')
 await page.waitForLoadState('networkidle')
 assert.equal(await page.getByRole('tab',{name:'应用与角色'}).count(),0)
 assert.deepEqual(failures,[])
 console.log('PASS native edit pages, multi-company, partial success, withdrawal, stale subject, role, permission, project issue/revoke, read-only approvals, session, self',posts.length)
} catch(error) {
 await screenshot('failure')
 console.log('last UI:',(await page.locator('body').innerText()).slice(-560),'last calls',posts.slice(-4).map(v=>v.path),'errors',failures.slice(-5))
 throw error
} finally {await browser.close()}
