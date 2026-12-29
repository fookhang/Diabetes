const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../app/build/mobileAssets');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

function moduleFrom(file, name, context={}) {
    return vm.runInNewContext(read(file)+'\n;'+name,context,{filename:file});
}
const store=new Map();
const sessionStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
function fragmented(text) {
    const bytes=Buffer.from(text);
    return new Response(new ReadableStream({
        start(c) { for (const b of bytes) c.enqueue(Uint8Array.of(b)); c.close(); }
    }),{headers:{'Content-Type':'application/x-ndjson'}});
}
const item=v=>JSON.stringify(v)+'\n';
async function main() {
    const ctx={TextDecoder,AbortController,setTimeout,clearTimeout,LOCAL_WORKFLOW_API:'http://127.0.0.1:8788',
        renderModelMarkdown:async (bubble,content)=>{bubble.textContent=content;}};
    const live=moduleFrom('js/live-chat.js','LiveChat',ctx);
    const events=[{type:'start'},{type:'delta',text:'中文'},{type:'delta',text:'🧭\n下一段'},
                  {type:'done',answer:'中文🧭\n下一段'}];
    const seen=[];
    const value=await live.read(fragmented(events.map(item).join('')),t=>seen.push(t));
    assert.deepEqual(seen,['中文','中文🧭\n下一段']);
    assert.equal(value.answer,seen.at(-1));
    await assert.rejects(live.read(fragmented(item({type:'start'})),()=>{}));
    await assert.rejects(live.read(fragmented(item({type:'error'})),()=>{}));
    const old=await live.read(new Response('{"answer":"ok"}'),()=>{});
    assert.equal(old.answer,'ok');
    const container=new EventTarget();
    container.scrollTop=0;
    container.getBoundingClientRect=()=>({top:50});
    const row={isConnected:true,getBoundingClientRect:()=>({top:1050-container.scrollTop})};
    const bubble={classList:{add(){},remove(){}}};
    ctx.fetch=async()=>fragmented(events.map(item).join(''));
    await live.reply('/api/assistant',{},container,row,bubble);
    assert.equal(container.scrollTop,946);
    ctx.fetch=async()=>{
        container.dispatchEvent(new Event('touchstart'));
        container.scrollTop=124;
        return fragmented(events.map(item).join(''));
    };
    await live.reply('/api/doctors/zhou-wei',{},container,row,bubble);
    assert.equal(container.scrollTop,124);
    console.log('Incremental UTF-8, interrupted stream, legacy JSON, anchor and touch scroll passed');
    const markdownit=require(path.join(root,'js/markdown-it.min.js'));
    const window={markdownit};
    moduleFrom('js/model-markdown.js','window',{URL,window,document:{
        baseURI:'https://example.test/js/',querySelectorAll:()=>[{href:'https://example.test/css/model-markdown.css'}]}});
    const node={classList:{contains:k=>k==='reading',add(){}}};
    await window.renderModelMarkdown(node,'### 小标题\n\n'+'这是原有正文内容，数字 5.7 保留不变。'.repeat(12));
    assert.match(node.innerHTML,/<h3>小标题<\/h3>/);
    assert.ok(node.innerHTML.split('<p>').length>=4);
    assert.equal(node.innerHTML.match(/5\.7/g).length,12);
    await window.renderModelMarkdown(node,'<script>bad()</script>');
    assert.ok(!node.innerHTML.includes('<script>'));
    console.log('Article formatting, number preservation and HTML escaping passed');
    let count=0, profile='示例';
    const setup={sessionStorage,AbortSignal,URLSearchParams,location:{search:''},Health:{get:()=>null,day:()=>'2026-12-27'},
        getUserInfo:()=>({user_id:8}),getUserRiskInfo:async()=>({message:profile}),
        fetchLifeAdviceWorkflow:async ({title})=>({content:{title,content:String(++count)}}),
        getLocalWorkflow:async (p,{id})=>({article_id:id,content:String(++count)})};
    const advice=moduleFrom('lifeadvice/js/common.js','Advice',setup);
    await advice.generate('详情','A');
    await advice.generate('详情','B');
    await advice.generate('详情','A');
    assert.equal(count,2);
    profile='更新后';
    await advice.generate('详情','A');
    assert.equal(count,3);
    const knowledge=moduleFrom('main/js/knowledge.js','Knowledge',setup);
    await Promise.all([knowledge.article(6),knowledge.article(6)]);
    await knowledge.article(6);
    assert.equal(count,4);
    console.log('Personalized cache reuse, invalidation, public read coalescing passed');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
