(() => {
    if (!Knowledge) return;
    const {id,user,href,cover,plain,group,saved,key}=Knowledge;
    const {get,el,anchor,error,toast}=Health;
    const box=get('reader');
    const button=get('bookmark');
    function update() {
        const active=saved().has(id);
        button.hidden=false;
        button.setAttribute('aria-pressed',String(active));
        button.textContent=active?'取消收藏':'收藏';
    }
    button.onclick=()=>{
        const list=saved();
        if (list.has(id)) list.delete(id);
        else list.add(id);
        try {
            localStorage.setItem(key,JSON.stringify([...list]));
            update();
            toast(list.has(id)?'已加入本机收藏':'已取消收藏');
        } catch {toast('本机无法保存收藏');}
    };
    async function related(article) {
        try {
            const {articles}=await Knowledge.index();
            const current=articles.find(a=>String(a.article_id)===id)||article;
            const list=articles.filter(a=>String(a.article_id)!==id && group(a)===group(current)).slice(0,3);
            if (!list.length) return;
            const more=el('section','card');
            more.append(el('h2','','同类文章'));
            for (const a of list) more.append(anchor(a.title+'  ›',href('article',a.article_id),'line-link'));
            box.append(more);
        } catch { /* The article stays readable if the index is unavailable. */ }
    }
    async function load() {
        box.replaceChildren(el('div','card state busy','正在读取文章…'));
        try {
            if (!/^\d+$/.test(id)) throw new Error();
            const a=await Knowledge.article(id);
            if (!a?.title || a.article_id!=null && String(a.article_id)!==id) throw new Error();
            const page=el('article','card stack');
            const img=cover({...a,article_id:id});
            img.className='cover';
            const body=el('div','reading');
            const text=plain(a.content);
            renderModelMarkdown(body,text||'暂无正文');
            page.append(el('h2','headline',a.title),el('p','sub',[a.category,a.author,a.publish_time].filter(Boolean).join(' · ')),img,body);
            box.replaceChildren(page,Health.askAbout(user.user_id,a.title,text));
            update();
            related(a);
        } catch {error(box,'暂时无法读取这篇文章。',load);}
    }
    load();
})();
