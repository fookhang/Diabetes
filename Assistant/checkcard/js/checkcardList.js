(() => {
    const {get, day, el, anchor, action, error} = Health;
    const user = getUserInfo();
    if (!user) return;
    const tabs = Health.recordTabs('default');
    document.querySelector('.bar').after(tabs);
    const today = day();
    const current = today.slice(0,7);
    const picker = get('checkin-month');
    const previous = get('previous-month');
    const next = get('next-month');
    const latest = get('latest-checkins');
    const status = get('checkin-status');
    const list = get('cardList');
    const calendar = get('calendar');
    let month, selected, records, pending;
    const valid = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= '0001-01' && value <= current;
    function change(offset) {
        const date = new Date(month+'-01T12:00:00');
        date.setMonth(date.getMonth()+offset);
        return day(date).slice(0,7);
    }
    function sync() {
        picker.value=month;
        previous.disabled=month===picker.min;
        next.disabled=month===current;
        get('current').hidden=month===current;
        for (const link of tabs.children) {
            const target = new URL(link.href);
            target.searchParams.set('month',month);
            link.href=target.href;
        }
        const url=new URL(top.location.href);
        url.searchParams.set('month',month);
        top.history.replaceState(null,'',url);
    }
    function render() {
        get('overview').hidden=false;
        get('days').textContent = records.size+' 天';
        for (const kind of ['饮食','运动']) {
            const count = [...records.values()].filter(items=>
                Checkins.normalize(items.get(kind)?.completion_status)==='已完成').length;
            get(kind==='饮食'?'food':'sport').textContent=count+' 次';
        }
        calendar.replaceChildren(...[...'一二三四五六日'].map(name=>el('small','',name)));
        const date = new Date(month+'-01T12:00:00');
        const offset = (date.getDay()+6)%7;
        for (let i=0;i<offset;i++) calendar.append(el('span'));
        while (day(date).startsWith(month)) {
            const key = day(date);
            const button = action(date.getDate(),()=>{
                selected = selected === key ? null : key;
                render();
                calendar.querySelector('[data-day="'+key+'"]')?.focus({preventScroll:true});
            },'');
            button.dataset.day=key;
            button.disabled=key>today;
            button.setAttribute('aria-label',key+(records.has(key)?' 有记录':''));
            if (key===today) button.setAttribute('aria-current','date');
            button.setAttribute('aria-pressed',String(key===selected));
            if (records.has(key)) button.append(el('i','dot'));
            calendar.append(button);
            date.setDate(date.getDate()+1);
        }
        get('all').hidden=!selected;
        get('selected').textContent=selected ? Number(selected.slice(-2))+' 日的记录' : '打卡明细';
        list.replaceChildren();
        let count=0;
        for (const [key,items] of records) {
            if (selected && selected!==key) continue;
            const section=el('article','card');
            section.append(el('h3','',key===today?'今天':Number(key.slice(5,7))+'月'+Number(key.slice(-2))+'日'));
            for (const [kind,entry] of items) {
                count++;
                const box=el('div','entry');
                const row=el('div','between');
                const title=el('div','row');
                title.append(el('strong','',kind),Checkins.badge(entry.completion_status));
                row.append(title);
                if (key===today && ['饮食','运动'].includes(kind)) {
                    row.append(action('修改',()=>{
                        if (day()!==today) return location.reload();
                        Checkins.edit(user.user_id,kind,entry,saved=>{ items.set(kind,saved);render(); });
                    },'link'));
                }
                box.append(row);
                if (entry.message) box.append(el('p','',entry.message));
                section.append(box);
            }
            list.append(section);
        }
        status.textContent = count ? '共 '+count+' 条记录' : selected ? '当天没有打卡记录' : '这个月还没有打卡记录';
        if (!count && (!selected || selected===today)) list.append(anchor('回到今日打卡','../index.html?tab=home','soft'));
    }
    async function load(value, useLatest=false) {
        if (!valid(value)) { picker.value=month; return; }
        month=value;
        selected=null;
        sync();
        pending?.abort();
        const controller = new AbortController();
        pending=controller;
        const timer = setTimeout(()=>controller.abort(),15000);
        latest.hidden=get('overview').hidden=true;
        get('selected').textContent='打卡明细';
        status.textContent='正在读取打卡记录…';
        list.replaceChildren();
        try {
            const rows=await fetchMonthlyCheckins(user.user_id,month,controller.signal,useLatest);
            if (pending!==controller) return;
            if (useLatest && rows.length && valid(rows[0].punch_time.slice(0,7))) {
                month=rows[0].punch_time.slice(0,7);
                sync();
            }
            records=Checkins.group(rows);
            latest.hidden=Boolean(records.size) || useLatest;
            render();
            if (useLatest && !rows.length) status.textContent='还没有打卡记录';
        } catch {
            if (pending!==controller) return;
            get('overview').hidden=true;
            status.textContent='';
            error(list,'暂时无法读取打卡记录。',()=>load(value,useLatest));
        } finally { clearTimeout(timer); }
    }
    picker.min='0001-01';
    picker.max=current;
    picker.onchange=()=>load(picker.value);
    previous.onclick=()=>load(change(-1));
    next.onclick=()=>load(change(1));
    latest.onclick=()=>load(current,true);
    get('current').onclick=()=>load(current);
    get('all').onclick=()=>{selected=null;render();};
    const initial=new URLSearchParams(location.search).get('month');
    load(valid(initial)?initial:current);
    addEventListener('pageshow',e=>{ if(e.persisted) location.reload(); });
})();
