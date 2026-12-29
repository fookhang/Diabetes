(() => {
    const user = getUserInfo();
    if (!user) return;
    const {get,el,day,anchor,error,action}=Health;
    document.querySelector('.bar').after(Health.recordTabs('analysis'));
    const week=get('week');
    const report=get('report');
    const dates=Array.from({length:7},(_,i)=>{
        const d=new Date();
        d.setDate(d.getDate()+i-6);
        return day(d);
    });
    const styles={
        '已完成':['done','check'],
        '部分完成':['partial','circle-half-stroke'],
        '未完成':['miss','xmark'],
        '已记录':['','circle-dot'],
        '未记录':['','minus']
    };
    function chart(records) {
        const card=el('section','card stack');
        const title=el('div','between');
        title.append(el('h2','','近七天打卡'),el('small','',dates[0].slice(5)+' 至 '+dates[6].slice(5)));
        const grid=el('div','week');
        grid.append(el('span'));
        for (const d of dates) grid.append(el('small','',d===dates[6]?'今天':Number(d.slice(-2))+'日'));
        const totals=[];
        const seen=new Set();
        for (const kind of ['饮食','运动']) {
            grid.append(el('b','',kind));
            let done=0;
            for (const d of dates) {
                const entry=records.get(d)?.get(kind);
                const status=entry?Checkins.normalize(entry.completion_status):'未记录';
                const [cls,icon]=styles[status]||styles['已记录'];
                seen.add(styles[status]?status:'已记录');
                if (status==='已完成') done++;
                const cell=el('span','cell '+cls);
                cell.title=d+' '+kind+' '+status;
                cell.setAttribute('role','img');
                cell.setAttribute('aria-label',cell.title);
                cell.append(el('i','fas fa-'+icon));
                grid.append(cell);
            }
            totals.push(kind+'完成 '+done+' 天');
        }
        const legend=el('div','legend');
        for (const status of Object.keys(styles)) {
            if (!seen.has(status)) continue;
            const [cls,icon]=styles[status];
            const item=el('span','',status);
            item.prepend(el('i',cls+' fas fa-'+icon));
            legend.append(item);
        }
        card.append(title,el('p','sub',totals.join('　·　')),grid,legend);
        week.replaceChildren(card);
    }
    async function analyze() {
        report.replaceChildren(el('p','card state busy','正在分析近七天的打卡记录…'));
        try {
            const result=await fetchAnalysisWorkflow({userId:user.user_id});
            const page=el('section','card stack');
            page.append(el('h2','','AI 周报'),el('p','sub','基于生活计划和打卡记录生成，仅供参考。'));
            for (const [field,label] of [['completionStatus','完成情况'],['evaluate','执行回顾'],['suggestion','下一步建议']]) {
                const body=el('div');
                renderModelMarkdown(body,result[field]);
                page.append(el('h3','',label),body);
            }
            page.append(anchor('浏览生活建议','../index.html?tab=advice','soft'));
            report.replaceChildren(page);
        } catch { error(report,'周报暂时无法生成，你仍可查看上方打卡情况。',analyze); }
    }
    async function load() {
        week.replaceChildren(el('p','card state busy','正在整理打卡记录…'));
        try {
            const months=[...new Set(dates.map(d=>d.slice(0,7)))];
            const data=await Promise.all(months.map(m=>fetchMonthlyCheckins(user.user_id,m,AbortSignal.timeout(15000))));
            const records=Checkins.group(data.flat());
            chart(records);
            if (dates.some(d=>['饮食','运动'].some(k=>records.get(d)?.has(k)))) {
                report.replaceChildren(action('生成 AI 周报',analyze,'primary'));
            } else {
                report.replaceChildren(el('p','card state','近七天暂无打卡记录，打卡后可以生成周报。'),anchor('回到今日打卡','../index.html?tab=home','soft'));
            }
        } catch {error(week,'无法读取近七天记录。',load);}
    }
    load();
})();
