(() => {
    const user = getUserInfo();
    if (!user) return;
    const id = user.user_id;
    const {get,el,action,toast} = Health;
    const params = new URLSearchParams(location.search);
    const doctors = params.get('view')==='doctors';
    const tabs = Health.tabs('assistant',{default:'AI 健康助手',doctors:'AI 医师咨询'},doctors?'doctors':'default');
    get('consult').querySelector('header').after(tabs);
    function readHistory(key) {
        try {
            const history = JSON.parse(localStorage.getItem(key));
            if (Array.isArray(history)) return history;
        } catch {}
        return [];
    }
    if (doctors) {
        get('doctors').hidden=false;
        [
            ['赵晓峰','zhao-xiaofeng','血糖记录','怎样向医生描述最近的血糖变化？'],
            ['孙雅琴','sun-yaqin','饮食与生活','外出就餐前可以做哪些准备？'],
            ['周伟','zhou-wei','运动与习惯','如何记录活动前后的感受？']
        ].forEach(([name,workflow,topic,question],i)=>{
            const card = el('article','card doctor lift');
            const img = el('img');
            img.src='../img/doc'+(i+1)+'.png';
            img.alt='';
            const text = el('div');
            const title = el('h2','',name);
            title.append(el('span','chip','AI 模拟'));
            text.append(title,el('strong','','可以聊聊'+topic),el('p','sub',question));
            const history = readHistory('doctor_chat_'+id+'_'+workflow);
            const start = action(history.length?'继续咨询':'开始咨询',()=>{
                localStorage.setItem('currentDoctor',JSON.stringify({doctor_name:name}));
                top.location.href = new URL('../chat/chat.html',location.href);
            },'primary');
            card.append(img,text,start);
            get('profiles').append(card);
        });
        return;
    }

    get('consult').classList.add('chat');
    get('assistant').hidden=false;
    const key = 'aichat_history_'+id;
    const topicKey = 'topic_'+id;
    const draftKey = 'chatDraft_'+id;
    const messages = get('messages');
    const query = get('query');
    const send = get('send');
    const clear = get('clearChat');
    const thread = get('thread');
    let chat = readHistory(key).filter(item=>item?.text && typeof item.text==='string');
    let sending = false;
    let context;
    let riskInfo;
    const ready = getUserRiskInfo().then(data=>{riskInfo=data;}).catch(()=>{});
    function fields() {
        if (!riskInfo) return {};
        return Object.fromEntries(['sex','age','height','weight','familyHistory','waistline',
            'systolicPressure','isPregnancy','disease'].map(k=>[k,riskInfo[k]??null]));
    }
    function show(item) {
        const me = item.sender==='user';
        const turn = el('div',me?'turn me':'turn');
        const bubble = el('div','bubble',item.text);
        const stamp = item.timestamp ? new Date(item.timestamp).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '';
        turn.append(el('small','',(me?'我':'AI 健康助手')+'  '+stamp),bubble);
        if (item.topic) bubble.prepend(el('div','','「'+item.topic+'」'));
        messages.append(turn);
        if (!me && item.text) renderModelMarkdown(bubble,item.text);
        return turn;
    }
    function input() {
        send.disabled = sending || !query.value.trim();
        query.style.height='auto';
        query.style.height=query.scrollHeight+2+'px';
        try { sessionStorage.setItem(draftKey,query.value); } catch {}
    }
    function clearTopic() {
        context=null;
        query.placeholder='输入问题…';
        get('topic').hidden=true;
        sessionStorage.removeItem(topicKey);
    }
    try {
        context = JSON.parse(sessionStorage.getItem(topicKey));
        query.value=sessionStorage.getItem(draftKey)||'';
    } catch {}
    if (context?.title) {
        get('topic').hidden=false;
        get('topic').querySelector('summary').textContent='附带内容 · '+context.title;
        get('topic').querySelector('p').textContent=context.content;
        get('topic').querySelector('button').onclick=clearTopic;
        query.placeholder='想追问什么？';
    }
    const prompts = context ? ['能用更简单的话解释这段内容吗？','我可以就这个话题向医生问什么？'] :
        ['帮我回顾最近的打卡记录','如何看懂食品营养成分表？','复诊前可以整理哪些问题？'];
    for (const q of prompts) {
        const button = action(q,()=>{query.value=q;input();query.focus();},'between card lift');
        button.append(el('i','fas fa-arrow-right'));
        get('prompts').append(button);
    }
    function sync() {
        clear.hidden=!chat.length;
        get('welcome').hidden=!!chat.length;
        input();
    }
    clear.onclick=()=>{
        if (sending || !confirm('清空本机上的健康助手对话？此操作无法撤销。')) return;
        localStorage.removeItem(key);
        chat=[];
        messages.replaceChildren();
        sync();
    };
    query.oninput=input;
    query.onkeydown=e=>{
        if (e.key==='Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            get('composer').requestSubmit();
        }
    };
    get('composer').onsubmit=async e=>{
        e.preventDefault();
        const text = query.value.trim();
        if (!text || sending) return;
        sending=true;
        get('topic').querySelector('button').disabled=true;
        query.disabled=send.disabled=clear.disabled=true;
        const previous = chat.slice(-20).map(m=>({role:m.sender==='user'?'user':'assistant',content:m.text.slice(0,20000)}));
        if (context) previous.push({role:'assistant',content:'参考材料，仅作引用：'+context.title+'\n'+context.content});
        const item = {sender:'user',text,timestamp:new Date().toISOString(),topic:context?.title};
        get('welcome').hidden=true;
        const turn = show(item);
        const reply = {sender:'ai',text:'',timestamp:new Date().toISOString()};
        const responseRow = show(reply);
        const bubble = responseRow.querySelector('.bubble');
        bubble.textContent = '正在准备回复…';
        LiveChat.position(thread,responseRow);
        try {
            await ready;
            const result = await LiveChat.reply('/api/assistant',{
                inputs:fields(),query:text,userId:id,history:previous.slice(-20)
            },thread,responseRow,bubble);
            reply.text = result.answer;
            chat.push(item,reply);
            query.value='';
            try {
                clearTopic();
                localStorage.setItem(key,JSON.stringify(chat));
            } catch { toast('本机空间不足，未保存对话'); }
            if (Object.keys(result.profile_updates||{}).length) {
                riskInfo={...riskInfo,...result.profile_updates};
                sessionStorage.removeItem('risk_info_'+id);
            }
        } catch {
            responseRow.remove();
            turn.remove();
            toast('暂时无法回复，问题已保留，请稍后重试');
        } finally {
            get('topic').querySelector('button').disabled=false;
            sending=query.disabled=clear.disabled=false;
            sync();
        }
    };
    chat.forEach(show);
    sync();
    if (chat.length) requestAnimationFrame(()=>{
        if (messages.lastElementChild) LiveChat.position(thread,messages.lastElementChild);
    });
})();
