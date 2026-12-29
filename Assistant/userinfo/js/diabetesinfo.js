(() => {
    const {get, steps, error} = Health;
    const user = getUserInfo();
    if (!user) return;
    const params = new URLSearchParams(location.search);
    const flow = params.get('flow') === 'plan';
    const form = get('profile');
    const save = get('save');
    const fields = form.elements;
    const adjust = params.has('adjust') ? '&adjust=1' : params.get('from')==='advice' ? '&from=advice' : '';
    if (flow) {
        form.before(steps(1));
        get('back').href = params.has('edit') ? '../scheme/getScheme.html?resume=1'+adjust : '../index.html?tab=home';
        save.textContent = '保存档案并继续';
    }
    const key = 'profileDraft_' + user.user_id;
    function sync() {
        fields.kind.disabled = get('typeRow').hidden = fields.diagnosed.value !== '是';
        get('pregnancy').disabled = get('pregnancy').hidden = fields.sex.value !== '女';
    }
    function values() {
        const data = new FormData(form);
        const history = data.getAll('familyHistory');
        if (fields.other.value.trim()) history.push(fields.other.value.trim());
        return {
            age: fields.age.value, sex: fields.sex.value, height: fields.height.value,
            weight: fields.weight.value, familyHistory: history.join('，') || '无',
            waistline: fields.waistline.value, systolicPressure: fields.systolicPressure.value,
            isPregnancy: data.get('isPregnancy'),
            disease: fields.diagnosed.value === '否' ? '否' : fields.kind.value,
            diagnosed: fields.diagnosed.value
        };
    }
    function fill(data) {
        for (const name of ['age','sex','height','weight','waistline','systolicPressure','isPregnancy']) {
            fields[name].value = data[name] ?? '';
        }
        const disease = data.disease || params.get('disease');
        fields.diagnosed.value = data.diagnosed || (disease ? disease === '否' ? '否' : '是' : '');
        fields.kind.value = disease || '';
        const history = new Set(String(data.familyHistory || data.family_history || '').split(/[,，、]/).map(t=>t.trim()));
        for (const check of fields.familyHistory) check.checked = history.delete(check.value);
        history.delete('无');
        fields.other.value = [...history].filter(Boolean).join('，');
        sync();
    }
    async function init() {
        get('loading').textContent = '正在读取档案…';
        try {
            const draft = JSON.parse(sessionStorage.getItem(key) || 'null');
            const saved = draft || await getUserRiskInfo({strict:true});
            fill(saved || {});
            get('loading').hidden = true;
            form.hidden = false;
        } catch { error(get('loading'),'无法读取档案，请检查连接后重试。',init); }
    }
    form.addEventListener('input',()=>{
        sync();
        sessionStorage.setItem(key, JSON.stringify(values()));
    });
    form.onsubmit = async event => {
        event.preventDefault();
        if (save.disabled || getUserInfo()?.user_id !== user.user_id) return;
        const data = values();
        delete data.diagnosed;
        const payload = {...data, userid:user.user_id, age:Number(data.age),height:Number(data.height),
            weight:Number(data.weight),waistline:Number(data.waistline)||null,
            systolicPressure:Number(data.systolicPressure)||null};
        const original = save.textContent;
        save.disabled = true;
        form.inert = true;
        form.setAttribute('aria-busy','true');
        save.textContent = '正在保存档案…';
        get('issue').textContent = '';
        try {
            const result = await fetchDiabetesDetectionWorkflow(payload);
            if (!result || result.disease !== data.disease) throw new Error();
            sessionStorage.removeItem(key);
            sessionStorage.setItem('risk_info_'+user.user_id,JSON.stringify({
                data:{...payload,userId:user.user_id,message:result.ret},timestamp:Date.now()
            }));
            sessionStorage.setItem('riskInfo',JSON.stringify(result));
            if (flow) location.replace('../scheme/getScheme.html?resume=1'+adjust);
            else location.replace(result.disease === '否' ? 'riskOutcome.html' : '../index.html?tab=records&view=profile');
        } catch {
            get('issue').textContent = '保存失败，已保留填写内容，请重试。';
            save.textContent = original;
            save.disabled = false;
            form.inert = false;
            form.removeAttribute('aria-busy');
        }
    };
    init();
})();
