const Knowledge = (() => {
    const user = getUserInfo();
    if (!user) return;
    const {get,el} = Health;
    const params = new URLSearchParams(location.search);
    const id = params.get('id');
    const key = 'articleBookmarks_'+user.user_id;
    const filters = [
        ['饮食',/饮食|食品|食物|主食|营养|吃|食谱|水果/],
        ['运动',/运动|锻炼|健身|步行/],
        ['监测',/监测|检测|测量|指标|血糖仪/],
        ['用药',/用药|药物|胰岛素注射/]
    ];
    function plain(value) {
        return String(value||'').replace(/<br\s*\/?>|<\/(?:p|h[1-6]|li|div)>/gi,'\n')
            .replace(/<[/a-zA-Z!][^>]*(?:>|$)/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').trim();
    }
    function group(article) {
        return filters.find(([,pattern])=>pattern.test(article.title+plain(article.summary)))?.[0] || '综合';
    }
    function href(view,articleId) {
        const out = new URLSearchParams({tab:'knowledge'});
        for (const k of ['filter','q','saved']) if (params.has(k)) out.set(k,params.get(k));
        if (view) { out.set('view',view);out.set('id',articleId); }
        return '../index.html?'+out;
    }
    function image(src,fallback) {
        const img=el('img');
        img.alt='';
        img.loading='lazy';
        img.onerror=()=>{img.onerror=null;img.src=fallback;};
        img.src=resolveAsset(src,fallback);
        return img;
    }
    function cover(article) {
        return image(article.cover_url,'../img/art'+(Number(article.article_id)%3 || 3)+'.jpg');
    }
    function saved() {
        try {
            const data = JSON.parse(localStorage.getItem(key));
            if (Array.isArray(data)) return new Set(data);
        } catch {}
        return new Set();
    }
    // The index and types are shared between the list and reader during this session.
    const pending = new Map();
    function cached(name,load,ttl=300000) {
        const cacheKey='knowledge:v2:'+name;
        try {
            const hit=JSON.parse(sessionStorage.getItem(cacheKey));
            if (hit?.expires>Date.now()) return Promise.resolve(hit.value);
        } catch {}
        if (!pending.has(name)) {
            const request = load().then(value=>{
                try {
                    if (name.startsWith('article-')) {
                        const recent=JSON.parse(sessionStorage.getItem('recentArticles')||'[]')
                            .filter(k=>k!==cacheKey);
                        recent.unshift(cacheKey);
                        while (recent.length>12) sessionStorage.removeItem(recent.pop());
                        sessionStorage.setItem('recentArticles',JSON.stringify(recent));
                    }
                    sessionStorage.setItem(cacheKey,JSON.stringify({value,expires:Date.now()+ttl}));
                } catch { /* Caching is optional. */ }
                return value;
            }).finally(()=>pending.delete(name));
            pending.set(name,request);
        }
        return pending.get(name);
    }
    const index=()=>cached('index',()=>fetchHomeArticles(true),90000);
    const types=()=>cached('types',()=>getLocalWorkflow('/api/diabetes-types',{},AbortSignal.timeout(12000)));
    const article=number=>cached('article-'+number,()=>getLocalWorkflow('/api/article',{id:number},AbortSignal.timeout(12000)));
    if (get('back')) get('back').href=href();
    return {index,types,article,user,params,id,key,plain,group,href,image,cover,saved};
})();
