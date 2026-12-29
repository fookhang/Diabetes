const Advice = (() => {
    const user = getUserInfo();
    if (!user) return;
    const id = user.user_id;
    const {el,action,toast} = Health;
    const params = new URLSearchParams(location.search);
    const base = '../index.html?tab=advice';
    async function profile() {
        const info = await getUserRiskInfo({strict:true});
        if (!info) return '无信息';
        const {age,sex,height,weight,disease,message}=info;
        return JSON.stringify({age,sex,height,weight,disease,message}).slice(0,3000);
    }
    async function generate(type,title='',refresh=false) {
        const userInfo = await profile();
        const key = 'lifeAdvice:v2:'+id;
        const date = Health.day();
        let cache=[];
        try {
            cache=JSON.parse(sessionStorage.getItem(key)||'[]')
                .filter(item=>item.date===date && item.userInfo===userInfo);
        } catch {}
        const matches=item=>item.type===type && item.title===title;
        const previous=cache.find(matches);
        if (!refresh && previous) return previous;
        const result=await fetchLifeAdviceWorkflow({type,title,userInfo});
        const item={userInfo,date,type,title,...result};
        const entries=[item,...cache.filter(entry=>!matches(entry))];
        const tags=entries.filter(entry=>entry.type==='标签');
        const articles=entries.filter(entry=>entry.type==='详情').slice(0,12);
        try { sessionStorage.setItem(key,JSON.stringify([...tags,...articles])); } catch {}
        return item;
    }
    function actions(article) {
        const bar = el('div','actions');
        const plan = action('用于生活计划',()=>{
            const key = 'planDraft_'+id;
            try {
                const draft = JSON.parse(sessionStorage.getItem(key)||'{}');
                const topic = '希望计划考虑「'+article.title+'」';
                if (!draft.suggestion?.includes(topic)) {
                    const next = [draft.suggestion,topic].filter(Boolean).join('。');
                    if (next.length>500) return toast('其他需求已满，请先缩短原有内容');
                    draft.suggestion = next;
                    sessionStorage.setItem(key,JSON.stringify(draft));
                }
                top.location.href = new URL('../scheme/getScheme.html?from=advice',location.href);
            } catch { toast('无法暂存需求，请检查浏览器设置'); }
        });
        bar.append(Health.askAbout(id,article.title,article.content),plan);
        return bar;
    }
    async function savedItems() {
        const {result} = await fetchSQLWorkflow('查询用户id为'+id+'的所有life_advice数据，返回完整记录',id,AbortSignal.timeout(18000));
        if (!Array.isArray(result) || result.some(row=>row?.user_id==null || row.id==null)) throw new Error();
        return result.filter(row=>String(row.user_id)===String(id));
    }
    return {id,params,base,generate,actions,savedItems};
})();
