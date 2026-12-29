(() => {
    if (!Advice) return;
    const {get,el,action,anchor,error,toast} = Health;
    const {id,base,actions,savedItems} = Advice;
    async function saved() {
        const box = get('saved');
        box.replaceChildren(el('div','card state busy','正在读取收藏…'));
        try {
            const rows = await savedItems();
            box.replaceChildren();
            for (const item of rows) {
                const card = el('details','card');
                const summary = el('summary');
                const title = el('div','between');
                title.append(el('h2','',item.title),el('i','chev fas fa-chevron-down'));
                summary.append(title,el('p','sub preview',item.content));
                const body = el('div','reading');
                card.addEventListener('toggle',()=>{
                    if (card.open && !body.hasChildNodes()) renderModelMarkdown(body,item.content);
                });
                const bar = actions(item);
                const remove = action('取消收藏',async()=>{
                    if (!confirm('取消收藏「'+item.title+'」？')) return;
                    remove.disabled=true;
                    try {
                        if (!/^\d+$/.test(String(item.id))) throw new Error();
                        const {result} = await fetchSQLWorkflow('仅删除user_id为'+id+'且id为'+item.id+'的life_advice数据',id);
                        if (Number(result?.[0]?.result)!==1) throw new Error();
                        await saved();
                    } catch { toast('未能取消收藏');remove.disabled=false; }
                },'plain');
                bar.append(remove);
                card.append(summary,body,bar);
                box.append(card);
            }
            if (!rows.length) box.append(el('p','state card','还没有收藏的建议'),anchor('浏览生活建议',base,'soft'));
        } catch { error(box,'暂时无法读取收藏。',saved); }
    }
    saved();
})();
