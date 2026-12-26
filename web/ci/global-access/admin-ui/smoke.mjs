/** Run the compiled native login and account pages offline. No live requests or credentials. */
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(process.env.HOSTED_PLAYWRIGHT_PACKAGE||import.meta.url)('@playwright/test');
const out=resolve(process.argv[2]), build=resolve(out,'web/build');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
const origin='http://127.0.0.1:43003';
const org={owner:'admin',name:'identity',displayName:'Identity',enableTour:false,enableSignIn:true,passwordObfuscatorType:'Plain',
  accountItems:['Name','Multi-factor authentication'].map(name=>({name,visible:true,viewRule:'Self',modifyRule:'Self'}))};
const user={owner:'identity',name:'sample',id:'synthetic-admin',displayName:'Test administrator',isAdmin:true,
  groups:[],roles:[],permissions:[],multiFactorAuths:[{mfaType:'app',enabled:true,isPreferred:true}]};
const app={owner:'admin',organization:'identity',name:'app-account-center',clientId:'account-center-prod',
  displayName:'Example account center',enablePassword:true,organizationObj:org,providers:[],signupItems:[],
  signinItems:['Username','Password','Login button'].map(name=>({name,visible:true})),
  signinMethods:[{name:'Password',rule:'All'}]};
const builtIn={...app,name:'app-built-in',organization:'built-in',clientId:'built-in',organizationObj:{...org,name:'built-in'}};
const ok=(route,data,data2=null)=>route.fulfill({json:{status:'ok',data,data2}});
const fail=(route,msg)=>route.fulfill({json:{status:'error',msg,data:'Please login first'}});
async function check(label,scenario,run){
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1360,height:880},serviceWorkers:'block'});
  const trace={logins:[],reads:0,afterLogin:0,applications:0,errors:[],builtIn:0};
  let signedIn=!!scenario.loggedIn;
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>trace.errors.push(e.message));
  await page.addInitScript(language=>{
    localStorage.setItem('language',language);
    localStorage.setItem('CASDOOR_IDC_CENTER_ADMIN_LOGIN_ENABLED','true');
  },scenario.language??'zh');
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==origin)return route.abort();
    if(path.startsWith('/assets/')||path.startsWith('/brand/'))return route.fulfill({path:build+path});
    if(path==='/api/get-default-application'){
      trace.reads++;
      if(url.searchParams.get('id')!=='admin/identity')trace.errors.push('unexpected default organization');
      if(scenario.failFirst&&trace.reads===1)return route.abort();
      if(scenario.httpError&&trace.reads===1)
        return route.fulfill({status:503,json:{status:'ok',data:app,data2:{idcCenterAdminLoginEnabled:true}}});
      return ok(route,app,scenario.absent?undefined:{idcCenterAdminLoginEnabled:scenario.mode});
    }
    if(path==='/api/get-account'){
      if(!signedIn)return fail(route,'');
      if(trace.logins.length)trace.afterLogin++;
      return ok(route,{...user,idcCenterAdminAuth:{method:scenario.mode===true?'pwd-totp':'native'}},org);
    }
    if(path==='/api/login'){
      const body=req.postDataJSON();
      const center=url.searchParams.get('idcCenterAdmin')==='1';
      const step=body.passcode?'code':'password';
      trace.logins.push({center,step,application:body.application,organization:body.organization});
      if(req.method()!=='POST'||body.type!=='login'||body.signinMethod!=='Password'||
         !!body.idcCenterAdmin!==center || (center?body.application!=='app-built-in':
         body.application!=='app-account-center'||body.organization!=='identity'))trace.errors.push('unexpected login request');
      if(scenario.denied)return fail(route,'Example sign-in was rejected');
      if(step==='password'&&(scenario.mfa||scenario.mode===true))return ok(route,'NextMfa',[{mfaType:'app',isPreferred:true}]);
      signedIn=true;
      return ok(route,'identity/sample');
    }
    if(path==='/api/email-binding-status' && req.method()==='POST' && req.postData()==='{}'){
      return route.fulfill({json:{ready:false,bound:'',legacyVerified:false}});
    }
    if(path.startsWith('/api/')){
      if(req.method()!=='GET')trace.errors.push('unexpected write '+path);
      if(path==='/api/get-organization-applications' && signedIn && url.searchParams.get('organization')==='identity')trace.applications++;
      if(path==='/api/get-application'&&url.searchParams.get('id')==='admin/app-built-in')trace.builtIn++;
      const api={'get-user':{...user,...scenario.target},'get-organization':org,'get-user-application':app,
        'get-application':url.searchParams.get('id')==='admin/app-built-in'?builtIn:app,
        'get-users':[user],'get-organizations':[org],'get-applications':[app],'get-organization-applications':[app]};
      return ok(route,api[path.slice(5)]??[],1);
    }
    if(path.startsWith('/delegation/')||path.startsWith('/application-management/'))return route.fulfill({status:403,json:{error:'access_denied'}});
    return route.fulfill({path:build+'/index.html'});
  });
  try {
    await run(page,trace);
    assert.deepEqual(trace.errors,[]);
    console.log('PASS',label);
  } catch(error) {
    console.error(label,page.url(),JSON.stringify(trace), (await page.locator('body').innerText()).slice(-380));
    throw error;
  } finally { await page.close(); }
}
const goto=async(page,path)=>page.goto(origin+path);
const login=async(page,trace,legacy=false)=>{
  await page.locator('#username').fill('sample');
  assert.equal(await page.locator('#center-admin-login-notice').count(),legacy?1:0);
  if(!legacy) {
    assert.equal(new URL(page.url()).pathname,'/login/identity');
    assert.equal(await page.locator('#center-admin-login-link').count(),0);
    assert.equal(trace.builtIn,0);
  }
  await page.locator('#password').fill('fixture-only');
  await page.locator('.login-button').click();
};
const complete=async(page,trace,legacy=false,mfa=false)=>{
  await login(page,trace,legacy);
  if(mfa){
    await page.locator('input[inputmode="numeric"]').fill('000000');
    assert.equal(trace.afterLogin,0);
    assert.equal(trace.applications,0);
    await page.locator('input[inputmode="numeric"]').press('Enter');
  }
  await page.waitForURL(origin+'/applications');
  await page.getByText('Example account center',{exact:true}).first().waitFor();
  assert.ok(trace.afterLogin>=1 && trace.applications>=1);
  assert.deepEqual(trace.logins.map(row=>[row.center,row.step]),mfa?
    [[legacy,'password'],[legacy,'code']]:[[legacy,'password']]);
};
try {
  await check('default alias completes native password login, with no request-controlled opt-in',
    {mode:false},async(page,trace)=>{
      await goto(page,'/login/center-admin?idcCenterAdmin=1&from=%2F%2Fother.invalid');
      await complete(page,trace);
    });
  await check('original MFA challenge must complete before the session and application list',
    {absent:true,mfa:true},async(page,trace)=>{
      await goto(page,'/login/center-admin');
      await complete(page,trace,false,true);
    });
  for(const state of [{failFirst:true},{mode:'true'},{httpError:true}]){
    await check('fallback to native mode '+Object.keys(state)[0],state,async(page,trace)=>{
      await goto(page,'/login/center-admin');
      await complete(page,trace);
    });
  }
  await check('existing native login displays server errors without confirming a session',{mode:false,denied:true},async(page,trace)=>{
    await goto(page,'/login/identity');
    await login(page,trace);
    await page.getByText(/Example sign-in was rejected/).first().waitFor();
    assert.equal(trace.afterLogin,0);assert.equal(trace.applications,0);
  });
  await check('the approved old return target is preserved without accepting another origin',{mode:false},async page=>{
    const from='/applications/identity/app-superchat-ops#session-policy';
    await goto(page,'/login/center-admin?from='+encodeURIComponent(from));
    await page.locator('#username').waitFor();
    assert.equal(await page.evaluate(()=>sessionStorage.getItem("from")),from);
  });
  await check('only strict server opt-in keeps the old verification route',{mode:true},async(page,trace)=>{
    await goto(page,'/login/identity');
    await page.locator('#center-admin-login-link').click();
    await complete(page,trace,true,true);
  });
  for(const path of ['/account','/users/identity/sample']){
    for(const mode of [false,true]){
      await check('native MFA '+path+' custom mode '+mode,{mode,loggedIn:true,language:'en'},async(page,trace)=>{
        await goto(page,path);
        await page.locator('a[href="/mfa/setup?mfaType=app"]').first().waitFor();
        const remove=page.getByRole('button',{name:'Disable',exact:true});
        if(mode){
          await page.getByText(/Multi-factor authentication cannot be disabled/).first().waitFor();
          assert.equal(await remove.count(),0);
        }else{
          await remove.first().waitFor();
          assert.equal(await page.getByText(/Multi-factor authentication cannot be disabled/).count(),0);
        }
        assert.equal(trace.logins.length,0);
      });
    }
  }
  await check('custom mode leaves other identity members on native MFA controls',{
    mode:true, loggedIn:true, language:'en',target:{id:'other-sample',name:'employee',isAdmin:false}
  }, async page=>{
    await goto(page,'/users/identity/employee');
    await page.getByRole('button',{name:'Disable',exact:true}).first().waitFor();
    assert.equal(await page.getByText(/Multi-factor authentication cannot be disabled/).count(),0);
  });
} finally {await browser.close();}
