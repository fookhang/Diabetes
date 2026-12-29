const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname,'../app/build/mobileAssets');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
for (const name of fs.readdirSync(root,{recursive:true}).filter(f=>f.endsWith('.js'))) {
    new vm.Script(read(name),{filename:name});
}
// Only the connected admin account should receive a live management link.
assert.match(read('mine/mine.html'), /<template id="adminMenuTemplate">\s*<a [^>]*id="adminMenu"[^>]*>.*?<\/a>\s*<\/template>/);
for (const [user,expected] of [
    [{username:'member'},'removed'], [{username:'Admin'},'removed'],
    [{username:'admin',offline:true},'removed'], [{offline:true},'removed'],
    [{username:'admin'},'visible']
]) {
    let state = 'inert';
    const menu = {
        content: {},
        remove() { state = 'removed'; },
        replaceWith(node) { assert.equal(node,this.content); state = 'visible'; }
    };
    const document = {
        addEventListener(event,init) { if(event==='DOMContentLoaded') init(); },
        getElementById(id) { return id==='adminMenuTemplate' ? menu : {addEventListener(){}}; },
        querySelector() { return {}; },
        documentElement: {classList:{contains(){return false;}}}
    };
    vm.runInNewContext(read('mine/js/mine.js'),{document,getUserInfo:()=>user,resolveAsset:()=>''});
    assert.equal(state,expected,JSON.stringify(user));
}
console.log('Admin menu visibility passed');
const data=new Map();
const localStorage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
localStorage.setItem('user',JSON.stringify({user_id:-1,offline:true}));
const page={localStorage, location:{origin:'http://127.0.0.1:8788'}, document:{documentElement:{classList:{add(){}}}}};
const context=vm.createContext(page);
const run=src=>vm.runInContext(src,context);
for (const file of ['js/api.js','js/health.js','js/checkins.js']) run(read(file));
(async()=>{
    assert.equal((await page.fetchSavedLifePlan(-1)).plans.length,0);
    localStorage.setItem('mobile.plan',JSON.stringify([{type:'饮食',title:'早餐'}]));
    assert.equal((await page.fetchSavedLifePlan(-1)).plans[0].title,'早餐');
    for (const [day,kind,status] of [['2026-12-31','运动','已完成'],['2027-01-01','饮食','部分完成'],
            ['2027-01-01','饮食','已完成'],['2027-01-01','运动','未完成']]) {
        page.entry={day,kind,status,message:''};
        run('LocalDiary.save(entry)');
    }
    const rows=await page.fetchMonthlyCheckins(-1,'2027-01');
    assert.equal(rows.length,2);
    assert.equal(rows.find(row=>row.punch_type==='饮食').completion_status,'已完成');
    assert.equal((await page.fetchPersonalSummary(-1,'2027-01-01')).streak_days,2);
    assert.equal((await page.fetchPersonalSummary(-1,'2027-01-02')).streak_days,2);
    assert.equal((await page.fetchPersonalSummary(-1,'2027-01-03')).streak_days,0);
    assert.equal((await page.fetchMonthlyCheckins(-1,'2027-02',null,true)).length,2);
    console.log('Local plan, check-in, edit, streak, month and year boundary OK');
    localStorage.setItem('user',JSON.stringify({user_id:42}));
    let url;
    const network=vm.createContext({...page, URLSearchParams,fetch:async u=>{url=u;return {ok:true,json:async()=>[]}}});
    vm.runInContext(read('js/api.js'),network);
    assert.equal((await network.fetchMonthlyCheckins(42,'2027-01')).length,0);
    assert.match(url,/^http:\/\/127\.0\.0\.1:8788\/api\/checkins\?userId=42&month=2027-01/);
    console.log('Connected mode uses FastAPI, no local records returned');
    const calls=[];
    Object.assign(network,{AbortController,setTimeout,clearTimeout});
    let version={app:'diabetes-daily',streaming:true};
    network.fetch=async (url,options)=>{
        if (url.endsWith('/api/mobile/status')) {
            assert.equal(options.cache,'no-store');
            return {ok:true,json:async()=>version};
        }
        calls.push([url,JSON.parse(options.body).query]);
        return {ok:true,json:async()=>({sections:['基本信息','健康档案']})};
    };
    const query='查询用户名为 demo 的健康档案';
    await assert.rejects(network.fetchAdminAssistant(query), /旧版.*connect\.cmd/);
    assert.equal(calls.length,0);
    version.adminSections=true;
    assert.equal((await network.fetchAdminAssistant(query)).sections.length,2);
    assert.deepEqual(calls, [['http://127.0.0.1:8788/api/admin_assistant',query]]);
    network.fetch=async()=>{throw new Error('offline')};
    await assert.rejects(network.fetchAdminAssistant(query), /USB.*connect\.cmd/);
    console.log('Admin version check, single submit and USB prompt passed');
})().catch(e=>{console.error(e);process.exitCode=1});
