(() => {
    if (!Advice) return;
    const {get,el,action,anchor,error} = Health;
    const {params,base,generate} = Advice;
    const topics = [
        ['饮食搭配','三餐与外食',['在外面吃饭，怎么搭配一餐？','早餐时间紧，可以提前准备什么？','怎样看懂食品营养成分表？']],
        ['运动安排','活动与休息',['上班时可以怎样安排活动？','运动前需要做哪些准备？','下雨天有哪些室内活动可选？']],
        ['睡眠作息','入睡与起床',['怎样记录自己的睡眠情况？','怎样逐步调整不规律的作息？','睡前可以做哪些放松准备？']],
        ['日常习惯','出行与生活',['旅行前可以准备哪些物品？','怎样坚持做健康记录？','复诊前怎样整理近期记录？']]
    ];
    let category = Number(params.get('category')) || 0;
    if (!Number.isInteger(category) || !topics[category]) category = 0;

    function showQuestions(i) {
        category = i;
        Array.from(get('categories').children).forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
        get('caption').textContent = topics[i][0];
        if (top!==window) {
            const destination = new URL(base+'&category='+i,location.href);
            top.history.replaceState(null,'',destination);
        }
        for (const link of get('recommend').children) {
            if (link.dataset.prompt) link.href=detailLink(link.dataset.prompt);
        }
        get('questions').replaceChildren(...topics[i][2].map(q=>{
            const link = anchor(q,detailLink(q),'line-link');
            link.append(el('i','fas fa-chevron-right chev'));
            return link;
        }));
    }
    function detailLink(title) {
        return base+'&view=detail&category='+category+'&tag='+encodeURIComponent(title.slice(0,48));
    }
    async function recommendations(refresh=false) {
        const box = get('recommend');
        get('refresh').disabled = true;
        box.replaceChildren(el('p','card state wide busy','正在整理建议，可先浏览上方主题…'));
        try {
            const {tags,userInfo} = await generate('标签','',refresh);
            const cards = [];
            if (userInfo==='无信息') cards.push(anchor('完善健康档案，获取个性化建议 ›','../index.html?tab=records&view=profile','wide note'));
            for (const [group,label] of [['daily','日常习惯'],['popularization','健康常识'],['eat','饮食搭配'],['sport','运动安排']]) {
                for (const item of tags[group]) {
                    const title = typeof item==='string'?item:item?.title;
                    if (!title) continue;
                    const link = anchor('',detailLink(title),'card lift');
                    link.dataset.prompt=title;
                    link.append(el('span','chip',label),el('h3','',title+'  ›'));
                    if (item.content) link.append(el('p','sub',item.content));
                    cards.push(link);
                }
            }
            if (!cards.length) throw new Error();
            box.replaceChildren(...cards);
        } catch {
            const message = el('div','wide');
            error(message,'推荐暂时无法加载，仍可选择上方问题。',()=>recommendations(true));
            box.replaceChildren(message);
        } finally { get('refresh').disabled=false; }
    }
    topics.forEach(([label,caption],i)=>{
        const button = action('',()=>showQuestions(i),'category lift');
        button.append(el('i','picture'),el('strong','',label),el('span','',caption));
        get('categories').append(button);
    });
    showQuestions(category);
    get('refresh').onclick=()=>recommendations(true);
    recommendations();
})();
