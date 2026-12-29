const Health = (() => {
    const get = id => document.getElementById(id);
    function day(date = new Date()) {
        return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    }
    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text != null) node.textContent = text;
        return node;
    }
    function anchor(text, href, cls = 'link') {
        const node = el('a', cls, text);
        node.href = href;
        node.target = '_top';
        return node;
    }
    function action(text, onClick, cls = 'soft') {
        const node = el('button', cls, text);
        node.type = 'button';
        node.addEventListener('click',onClick);
        return node;
    }
    function error(node, message, retry) {
        const box = el('div','card state');
        box.setAttribute('role','alert');
        box.append(el('p','',message),action('重新加载',retry));
        node.replaceChildren(box);
    }
    function toast(message) {
        const label = el('div','toast',message);
        label.setAttribute('role','status');
        document.body.append(label);
        setTimeout(() => label.remove(),2600);
    }
    function hasProfile(data) {
        return data && data.sex && data.disease && ['height','weight','age'].every(key => Number(data[key]) > 0);
    }
    function steps(active) {
        const steps = el('ol','steps');
        steps.setAttribute('aria-label','制定计划进度');
        ['健康档案','生活习惯','确认生成'].forEach((name,i)=>{
            const item = el('li',i+1<active?'done':'',(i+1)+' '+name);
            if (active===i+1) item.setAttribute('aria-current','step');
            steps.append(item);
        });
        return steps;
    }
    function tabs(tab, views, selected, month) {
        const bar = el('nav','segments');
        bar.setAttribute('aria-label','切换内容');
        for (const [key,label] of Object.entries(views)) {
            const params = new URLSearchParams({tab});
            if (key !== 'default') params.set('view',key);
            if (month) params.set('month',month);
            const link = anchor(label,'../index.html?'+params,'');
            link.dataset.view = key;
            if (key === selected) link.setAttribute('aria-current','page');
            bar.append(link);
        }
        return bar;
    }
    function recordTabs(selected) {
        return tabs('records',{default:'打卡记录',analysis:'健康分析',profile:'健康档案'},
            selected,new URLSearchParams(location.search).get('month'));
    }
    function askAbout(userId,title,content) {
        return action('就此问 AI',()=>{
            try {
                sessionStorage.setItem('topic_'+userId,JSON.stringify({title,content:content.slice(0,600)}));
                top.location.href = new URL('../index.html?tab=assistant&topic=1',location.href);
            } catch { toast('无法带入内容，请检查浏览器存储设置'); }
        },'primary');
    }
    try {
        const id = JSON.parse(localStorage.getItem('user') || 'null')?.user_id;
        if (id && localStorage.getItem('largeText_'+id)==='1') document.documentElement.classList.add('large-text');
    } catch { /* Keep the default font size when storage is unavailable. */ }
    return {tabs,recordTabs,askAbout,get, day, el, anchor, action, error, toast, hasProfile, steps};
})();
