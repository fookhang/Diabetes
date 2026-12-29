(() => {
    const {get,el,anchor,error}=Health;
    const root=get('userInfo');
    if(!getUserInfo()) return;
    root.before(Health.recordTabs('profile'));
    function add(title,fields) {
        const section=el('section','stack card');
        const list=el('dl','facts');
        section.append(el('h2','',title),list);
        for(const [name,value] of Object.entries(fields)){
            const row=el('div');
            row.append(el('dt','',name),el('dd','',value||'未填写'));
            list.append(row);
        }
        root.append(section);
    }
    async function load() {
        root.replaceChildren(el('div','state card busy','正在读取档案…'));
        get('edit').hidden=true;
        try {
            const data=await getUserRiskInfo({strict:true});
            root.replaceChildren();
            if(!data){
                const empty=el('section','card state');
                empty.append(el('h2','','还没有健康档案'),el('p','','填写健康档案后，可以制定个人生活计划。'),
                    anchor('建立健康档案','diabetesinfo.html','primary'));
                root.append(empty);
                return;
            }
            get('edit').hidden=false;
            add('基本信息',{年龄:data.age?data.age+' 岁':'',性别:data.sex,家族病史:data.familyHistory||data.family_history});
            add('身体数据',{'身高（cm）':data.height,'体重（kg）':data.weight,'腰围（cm）':data.waistline,'收缩压（mmHg）':data.systolicPressure});
            add('糖尿病情况',{是否确诊:data.disease});
            if(data.message && !/^\d+\.result$/.test(data.message)){
                const text=el('div');
                root.lastElementChild.append(el('h3','','风险筛查参考'),text);
                renderModelMarkdown(text,data.message);
            }

        } catch { error(root,'暂时无法读取健康档案。',load); }
    }
    load();
    addEventListener('pageshow',event=>{ if(event.persisted) load(); });
})();
