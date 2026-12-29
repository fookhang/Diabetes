(() => {
    const user = getUserInfo();
    if (!user) return;
    const {get, el, day, action, anchor, error, hasProfile} = Health;
    const root = get('dashboard');
    const today = day();
    const month = today.slice(0,7);
    const now = new Date();
    const calendar = get('calendar');
    calendar.textContent = now.toLocaleDateString('zh-CN',{ month:'long',day:'numeric',weekday:'long' });
    {
        const h = now.getHours();
        const greeting = h < 6 ? '夜深了' : h < 12 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
        get('hello').textContent = greeting + '，' + (user.username || '朋友');
        get('avatar').src = resolveAsset(user.avatar_url,'../img/user2.png');
    }
    function loading(text) {
        const banner = el('section','hero');
        banner.setAttribute('role','status');
        const copy=el('div');
        copy.append(el('h2','','今日安排'),el('strong','busy',text));
        banner.append(copy);
        root.replaceChildren(banner);
    }
    let plans = [];
    let entries;
    let streak;
    let request = 0;

    function intro(profile) {
        const ready = hasProfile(profile);
        const banner = el('section','hero');
        const copy = el('div');
        copy.append(el('h2','','今日 · 开始使用'),
            el('strong','',ready ? '制定第一份计划' : '先完善健康档案'),
            el('p','',ready ? '告诉我们你的作息、饮食和运动习惯。' : '根据你的身体情况，制定饮食和运动计划。'),
            anchor(ready ? '开始制定计划' : profile ? '完善健康档案' : '建立健康档案',
                ready ? '../scheme/getScheme.html' : '../userinfo/diabetesinfo.html?flow=plan','primary'));
        banner.append(copy);
        const guide = el('section','card guide');
        guide.append(el('h2','','从这里开始'));
        for (const [icon,title,desc] of [
            ['fa-address-card','健康档案',ready?'已填写，可在下一步核对':'填写基本信息和身体情况'],
            ['fa-mug-hot','生活习惯','选择作息、口味和运动习惯'],
            ['fa-calendar-check','确认计划','查看每日安排，在这里打卡']
        ]) {
            const row = el('div','row');
            const text = el('div');
            text.append(el('h3','',title),el('p','sub',desc));
            row.append(el('i','tile fas '+icon),text);
            guide.append(row);
        }
        root.replaceChildren(banner,guide);
    }
    function overview(kinds) {
        const done = kinds.filter(kind=>Checkins.normalize(entries?.get(kind)?.completion_status)==='已完成').length;
        const allLogged = kinds.every(kind=>entries?.has(kind));
        const banner = el('a','hero');
        banner.target = '_top';
        banner.href = '../index.html?tab=records';
        const copy = el('div');
        copy.append(el('h2','','今日进度'),
            el('strong','',!entries ? '记录暂不可用' : done === kinds.length ? '今日计划已完成' :
                allLogged ? '今日已全部记录' : '还有 ' + (kinds.filter(kind=>!entries.has(kind)).length) + ' 项待打卡'),
            el('p','',Number.isInteger(streak) ? '连续打卡 ' + streak + ' 天  ›' : '查看健康记录  ›'));
        const ring = el('div','ring center');
        ring.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/><circle class="arc" cx="50" cy="50" r="44" pathLength="100"/></svg>';
        const arc = ring.querySelector('.arc');
        arc.setAttribute('stroke-dasharray', (100*done/kinds.length)+' 100');
        if (!done) arc.remove();
        const count = el('div');
        count.append(el('b','',entries ? done + '/' + kinds.length : '—'),el('small','','已完成'));
        ring.append(count);
        banner.append(copy,ring);
        return banner;
    }
    let meal;
    const expanded = new Set([0]);
    function currentMeal(items) {
        const now = new Date();
        const mins = now.getHours()*60 + now.getMinutes();
        let closest = 0, distance = Infinity;
        items.forEach((item,i)=>{
            const match = item.time?.match(/(\d{1,2})[:：](\d\d)/);
            const start = match ? Number(match[1])*60+Number(match[2]) : [450,720,1080,900][i];
            if (Math.abs(start-mins)<distance) {
                distance = Math.abs(start-mins);
                closest = i;
            }
        });
        return closest;
    }
    function meals(block,items) {
        const tabs = el('div','segments meals');
        const panel = el('div','meal-detail');
        function select(i) {
            meal = i;
            const item = items[i];
            Array.from(tabs.children).forEach((btn,j)=>btn.setAttribute('aria-pressed',String(i===j)));
            const detail = el('div','detail');
            const head = el('div','between');
            head.append(el('strong','',item.title),el('time','',item.time));
            renderModelMarkdown(detail,item.content);
            panel.replaceChildren(head,detail);
        }
        items.forEach((item,i)=>{
            const name = item.title.match(/早餐|午餐|晚餐|加餐|早饭|午饭|晚饭/)?.[0] || '第'+(i+1)+'餐';
            tabs.append(action(name,()=>select(i),''));
        });
        select(meal<items.length ? meal : currentMeal(items));
        block.append(tabs,panel);
    }
    function exercise(block,items) {
        items.forEach((item,i)=>{
            const entry = el('details','exercise');
            entry.open = expanded.has(i);
            const title = el('summary');
            title.append(el('strong','',item.title),el('time','',item.time),el('i','fas fa-chevron-down'));
            const detail = el('div','detail');
            renderModelMarkdown(detail,item.content);
            entry.append(title,detail);
            entry.ontoggle = ()=>entry.open ? expanded.add(i) : expanded.delete(i);
            block.append(entry);
        });
    }
    function task(kind) {
        const food = kind === '饮食';
        const saved = entries?.get(kind);
        const block = el('section','card plan-card');
        block.id = food ? 'eat' : 'sport';
        const head = el('header','between');
        const title = el('div','row');
        title.append(el('span',(food ? 'tile gold fas fa-utensils' : 'tile fas fa-person-running')),
            el('h2','',kind+'计划'));
        head.append(title);
        head.append(el('small','',food?'按餐次查看':'展开查看'));
        block.append(head);
        const items = plans.filter(item=>item.type===kind);
        if (food) meals(block,items);
        else exercise(block,items);
        if (entries) {
            const footer = el('footer','between divider');
            if (saved) footer.append(Checkins.badge(saved.completion_status));
            const edit = action(saved ? '修改记录' : kind+'打卡',()=>{
                if (today !== day()) return location.reload();
                Checkins.edit(user.user_id,kind,saved,record=>{
                    entries.set(kind,record);
                    paint();
                    refreshStreak();
                });
            },saved?'soft':'primary');
            edit.setAttribute('aria-label',saved?'修改'+kind+'记录':kind+'打卡');
            footer.append(edit);
            block.append(footer);
        }
        return block;
    }
    function kinds() {
        return ['饮食','运动'].filter(k=>plans.some(p=>p.type===k));
    }
    function paint() {
        const grid = el('div','plan-grid');
        const categories = kinds();
        grid.append(...categories.map(task));
        root.replaceChildren();
        const row = el('div','between');
        row.append(el('h2','','今日安排'),anchor('调整计划 ›','../scheme/getScheme.html?adjust=1'));
        root.append(overview(categories),row);
        if (new URLSearchParams(location.search).has('created')) {
            Health.toast('新计划已保存');
            history.replaceState(null,'',location.pathname+location.hash);
        }
        if (!entries) {
            const warning = el('div','between card');
            warning.append(el('p','','未能读取今天的打卡状态。'),action('重试',load));
            root.append(warning);
        }
        root.append(grid,el('p','sub','饮食和运动每天各打卡一次，记录可在当天修改。AI 生成的计划仅供参考。'));
    }
    async function refreshStreak() {
        const version = ++request;
        try {
            const summary = await fetchPersonalSummary(user.user_id,today,AbortSignal.timeout(12000));
            if (version !== request) return;
            streak = summary.streak_days;
            root.querySelector('a.hero')?.replaceWith(overview(kinds()));
        } catch { /* The link to history remains available. */ }
    }
    async function load() {
        loading('正在读取计划…');
        try {
            const records = fetchMonthlyCheckins(user.user_id,month,AbortSignal.timeout(12000))
                .then(rows=>Checkins.group(rows).get(today)||new Map()).catch(()=>null);
            const result = await fetchSavedLifePlan(user.user_id,today,AbortSignal.timeout(12000));
            plans = result.plans;
            if (!plans.length) {
                loading('正在核对档案…');
                try { intro(await getUserRiskInfo({strict:true})); }
                catch { error(root,'暂时无法读取健康档案，请稍后重试。',load); }
                return;
            }
            if (!kinds().length) throw new Error();
            entries = await records;
            paint();
            refreshStreak();
            if (['#eat','#sport'].includes(location.hash)) get(location.hash.slice(1))?.scrollIntoView();
        } catch { error(root,'暂时无法读取生活计划，请检查连接。',load); }
    }
    load();
    addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
    document.addEventListener('visibilitychange',()=>{
        if (!document.hidden && day() !== today) location.reload();
    });
})();
