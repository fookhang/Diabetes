(() => {
    const {get,el,steps,hasProfile,anchor,error} = Health;
    const user = getUserInfo();
    if (!user) return;
    const params = new URLSearchParams(location.search);
    const adjust = params.has('adjust');
    const draftKey = 'planDraft_'+user.user_id;
    const form = get('habits');
    const generate = get('generate');
    const previous = get('previous');
    const questions = {
        作息时间:['早睡早起','晚睡晚起','早睡晚起','晚睡早起','不规律'],
        做饭频率:['经常','偶尔','很少'],
        饮食口味:['清淡','适中','重口味'],
        运动习惯:['经常运动','偶尔运动','很少运动'],
        饮酒习惯:['从不','偶尔','经常']
    };
    let profile;
    let facts;
    if (adjust) {
        get('heading').textContent = '调整生活计划';
        get('edit').href += '&adjust=1';
        get('tip').textContent = '确认后会生成新计划并替换原有计划，保留历史打卡记录。建议仅供日常管理参考。';
        generate.textContent = '确认替换计划';
    }
    if (params.get('from')==='advice') {
        get('heading').textContent='将建议用于生活计划';
        get('tip').textContent='请核对其他需求。保存会替换已有计划，历史打卡记录会保留。';
        get('edit').href += '&from=advice';
    }
    function populate(node, values) {
        node.replaceChildren();
        for (const [key,value] of Object.entries(values)) {
            const row = el('div');
            row.append(el('dt','',key),el('dd','',value));
            node.append(row);
        }
    }
    function switchStep(review) {
        get('progress').replaceChildren(steps(review?3:2));
        form.hidden = review;
        get('review').hidden = !review;
        get('issue').textContent = '';
        window.scrollTo(0,0);
    }
    function setup() {
        const draft = JSON.parse(sessionStorage.getItem(draftKey)||'{}');
        facts = {年龄:profile.age+' 岁',性别:profile.sex,身高:profile.height+' cm',
            体重:profile.weight+' kg',糖尿病情况:profile.disease === '否'?'未确诊':profile.disease};
        populate(get('profileSummary'),facts);
        if (profile.message && !/^\d+\.result$/.test(profile.message)) {
            get('assessment').hidden=false;
            get('assessment').querySelector('p').textContent=profile.message;
        }
        for (const [name,choices] of Object.entries(questions)) {
            const group = el('fieldset');
            const row = el('div','row');
            group.append(el('legend','',name),row);
            for (const value of choices) {
                const label = el('label','choice');
                const radio = el('input');
                Object.assign(radio,{name,type:'radio',required:true,value,checked:draft[name]===value});
                label.append(radio,value);
                row.append(label);
            }
            get('questions').lastElementChild.before(group);
        }
        form.elements.suggestion.value = draft.suggestion || '';
        form.oninput = () => sessionStorage.setItem(draftKey,JSON.stringify(Object.fromEntries(new FormData(form))));
        get('loading').hidden = true;
        switchStep(false);
    }
    async function init() {
        const loading = get('loading');
        loading.replaceChildren(el('p','card state busy','正在读取健康档案…'));
        try {
            profile = await getUserRiskInfo({strict:true});
            if (!hasProfile(profile)) {
                get('progress').replaceChildren(steps(1));
                const empty = el('section','card state');
                empty.append(el('h2','','请先完善健康档案'),el('p','','保存后可继续填写生活习惯。'),
                    anchor('填写健康档案',get('edit').href.replace('&edit=1',''),'primary'));
                loading.replaceChildren(empty);
                return;
            }
            setup();
        } catch { error(loading,'无法读取健康档案，请稍后重试。',init); }
    }
    const lines = values => Object.entries(values).map(([key,value])=>key+'：'+value).join('\n');
    form.onsubmit = event => {
        event.preventDefault();
        if (!hasProfile(profile)) return;
        const {suggestion,...habits} = Object.fromEntries(new FormData(form));
        populate(get('summary'),{...facts,...habits,其他需求:suggestion.trim()||'无'});
        switchStep(true);
    };
    previous.onclick = () => switchStep(false);
    get('back').onclick = event => {
        if (generate.disabled || !get('review').hidden) {
            event.preventDefault();
            if (!generate.disabled) switchStep(false);
        }
    };
    generate.onclick = async () => {
        if (generate.disabled || !hasProfile(profile) || !form.checkValidity() ||
            get('review').hidden || getUserInfo()?.user_id !== user.user_id) return;
        const {suggestion,...habits} = Object.fromEntries(new FormData(form));
        const label = generate.textContent;
        generate.disabled = previous.disabled = true;
        generate.textContent = '正在生成…';
        get('status').textContent = '正在生成饮食和运动计划，请稍候。';
        get('issue').textContent = '';
        try {
            const plans = await fetchLifePlansWorkflow({userInfo:lines(facts),habit:lines(habits),
                suggestion:suggestion.trim(),userId:user.user_id});
            if (!Array.isArray(plans) || !plans.length) throw new Error();
            sessionStorage.removeItem(draftKey);
            location.replace('../index.html?tab=home&created=1');
        } catch {
            generate.disabled = previous.disabled = false;
            generate.textContent = label;
            get('issue').textContent = '暂时无法确认计划已保存。请返回今日页核对，或重试。';
            get('status').textContent = '';
        }
    };
    init();
})();
