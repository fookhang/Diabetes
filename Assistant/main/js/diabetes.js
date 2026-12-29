(() => {
    if (!Knowledge) return;
    const {id,user,plain,image}=Knowledge;
    const {get,el,error}=Health;
    const box=get('reader');
    async function load() {
        box.replaceChildren(el('div','card state busy','正在读取类型详情…'));
        try {
            if (!/^\d+$/.test(id)) throw new Error();
            const {result}=await Knowledge.types();
            const data=result.find(row=>String(row.type_id)===id);
            if (!data?.type_name || data.type_id!=null && String(data.type_id)!==id) throw new Error();
            const img=image(data.img,'../img/t1.jpg');
            img.className='cover';
            const page=el('article','card stack');
            page.append(el('h2','headline',data.type_name),img);
            for (const [name,key] of [['发病机制','pathogenesis'],['临床表现','manifestation'],['治疗方法','treatment']]) {
                const body=el('div','reading');
                renderModelMarkdown(body,plain(data[key])||'暂无说明');
                page.append(el('h3','',name),body);
            }
            box.replaceChildren(page,Health.askAbout(user.user_id,data.type_name,page.textContent));
        } catch {error(box,'暂时无法读取类型详情。',load);}
    }
    load();
})();
