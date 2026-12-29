(() => {
    if (!Advice) return;
    const {get,el,anchor,error,toast} = Health;
    const {id,params,base,generate,actions,savedItems} = Advice;
    const category = Number(params.get('category')) || 0;
    async function save(article) {
        const button = get('save');
        button.disabled=true;
        button.textContent='收藏中…';
        try {
            const exists = (await savedItems()).some(item=>item.title===article.title && item.content===article.content);
            if (!exists) {
                const values = {user_id:id,title:article.title,content:article.content,tags:article.tags.join('、')};
                const {result} = await fetchSQLWorkflow('为用户ID为'+id+'的用户在life_advice中添加一条数据，字段值为'+JSON.stringify(values),id);
                if (Number(result?.[0]?.result)!==1) throw new Error();
            }
            button.textContent='已收藏';
            toast(exists?'已经收藏过这条建议':'已加入收藏');
        } catch {
            button.disabled=false;
            button.textContent='收藏';
            toast('未能确认收藏结果，请查看收藏列表');
        }
    }
    async function detail() {
        const box = get('detail');
        get('back').href = base+'&category='+category;
        const tag = params.get('tag')?.trim().slice(0,48);
        if (!tag) return box.replaceChildren(anchor('请选择一个生活主题 ›',base,'card'));
        const status=el('div','card state busy','正在读取「'+tag+'」…');
        box.replaceChildren(status);
        const timer=setTimeout(()=>{
            status.textContent='首次生成「'+tag+'」需要一些时间，完成后会暂存在本次会话中。';
        },3000);
        try {
            const {content:article} = await generate('详情',tag);
            const page = el('article','card stack');
            const tags = el('div','filters');
            tags.append(...article.tags.map(t=>el('span','chip',t)));
            const body = el('div','reading');
            renderModelMarkdown(body,article.content);
            page.append(tags,el('h2','',article.title),body);
            box.replaceChildren(page,actions(article),el('p','sub','AI 生成内容仅供参考。用于生活计划时，只带入主题，确认后才会生成计划。'));
            get('save').hidden=false;
            get('save').onclick=()=>save(article);
        } catch {
            error(box,'建议暂时无法生成，请稍后再试。',detail);
            box.append(Health.askAbout(id,tag,tag));
        } finally { clearTimeout(timer); }
    }
    detail();
})();
