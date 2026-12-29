(() => {
    const params = new URLSearchParams(location.search);
    const tabs = [...document.querySelectorAll('nav a')];
    const pages = new Map([
        ['records:analysis','checkcard/AIAnalysis.html'],
        ['records:profile','userinfo/userinfo.html'],
        ['knowledge:type','main/diabetes.html'],
        ['knowledge:article','main/article.html'],
        ['advice:saved','lifeadvice/lifeAdviceList.html'],
        ['advice:detail','lifeadvice/lifeAdviceInfo.html']
    ]);
    if (params.get('tab') === 'mine') return location.replace('mine/mine.html');
    const current = tabs.find(t=>t.dataset.tab===params.get('tab')) || tabs[0];
    current.setAttribute('aria-current','page');
    const frame = document.querySelector('iframe');
    frame.title = current.textContent.trim();
    document.title = frame.title + ' · 糖尿病智能助手';
    const page = new URL(pages.get(current.dataset.tab+':'+params.get('view')) || current.dataset.target,location.href);
    for (const key of ['view','month','created','id','topic','tag','category','saved','q','filter','from']) {
        if (params.has(key)) page.searchParams.set(key,params.get(key));
    }
    if (['#eat','#sport'].includes(location.hash)) page.hash = location.hash;
    if (params.has('created') || params.get('tab')==='scheme') {
        params.delete('created');
        params.set('tab','home');
        history.replaceState(null,'','?'+params+location.hash);
    }
    frame.src = page.href;
})();
