(() => {
    if (!Knowledge) return;
    const {params,href,saved,group,plain,cover,image}=Knowledge;
    const {get,el,action,anchor,error}=Health;
    const search=get('search');
    const collection=get('collection');
    const box=get('articles');
    let articles;
    let filter=params.get('filter')||'全部';
    let onlySaved=params.has('saved');
    search.value=params.get('q')||'';
    function render() {
        const q=search.value.trim().toLowerCase();
        get('types').hidden=!!q || onlySaved;
        collection.setAttribute('aria-pressed',String(onlySaved));
        get('collection-label').textContent=onlySaved?'全部文章':'本机收藏';
        get('heading').textContent=onlySaved?'本机收藏':q?'搜索结果':'科普文章';
        for (const [key,value] of [['q',q],['saved',onlySaved?'1':''],['filter',filter==='全部'?'':filter]]) {
            if (value) params.set(key,value);
            else params.delete(key);
        }
        if (top!==window) top.history.replaceState(null,'',new URL(href(),location.href));
        if (!articles) return;
        const favorites=saved();
        const choices=['全部',...new Set(articles.map(group))];
        if (!choices.includes(filter)) filter='全部';
        get('filters').replaceChildren(...choices.map(label=>{
            const button=action(label,()=>{filter=label;render();},'');
            button.setAttribute('aria-pressed',String(label===filter));
            return button;
        }));
        const list=articles.filter(a=>(!onlySaved||favorites.has(String(a.article_id))) &&
            (filter==='全部'||filter===group(a)) && (a.title+plain(a.summary)).toLowerCase().includes(q));
        get('count').textContent=list.length+' 篇';
        box.replaceChildren();
        for (const a of list) {
            const link=anchor('',href('article',a.article_id),'card article lift');
            const text=el('div');
            text.append(el('span','chip',group(a)+(favorites.has(String(a.article_id))?' · 已收藏':'')),el('h3','',a.title));
            if (plain(a.summary)) text.append(el('p','sub',plain(a.summary)+(a.has_excerpt?'…':'')));
            link.append(cover(a),text);
            box.append(link);
        }
        if (!list.length) {
            const none=el('div','card state');
            none.append(el('p','',onlySaved&&!favorites.size?'本机还没有收藏的文章':articles.length?'没有匹配的文章':'暂无文章'));
            if (articles.length) none.append(action('查看全部文章',()=>{filter='全部';onlySaved=false;search.value='';render();}));
            box.append(none);
        }
    }
    async function loadArticles() {
        box.replaceChildren(el('div','card state busy','正在读取文章…'));
        try {
            articles=(await Knowledge.index()).articles;
            render();
        } catch {error(box,'文章暂时无法加载。',loadArticles);}
    }
    async function types() {
        const root=get('type-list');
        root.replaceChildren(el('p','busy sub','正在读取类型…'));
        try {
            const {result}=await Knowledge.types();
            if (!result.length || !result.every(type=>type.type_name && (type.type_id??type.info_id)!=null)) throw new Error();
            root.replaceChildren();
            result.forEach((type,i)=>{
                const link=anchor('',href('type',type.type_id??type.info_id),'type-card card lift');
                link.append(image(type.img,'../img/t'+(i%4+1)+'.jpg'),el('h3','',type.type_name+'  ›'));
                root.append(link);
            });
        } catch {error(root,'糖尿病类型暂时无法加载。',types);}
    }
    search.oninput=render;
    collection.onclick=()=>{onlySaved=!onlySaved;filter='全部';search.value='';render();};
    addEventListener('pageshow',e=>{if(e.persisted) render();});
    render();
    loadArticles();
    types();
})();
