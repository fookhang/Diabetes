const Checkins = (() => {
    const {day, el, toast} = Health;
    const statuses = ['已完成','部分完成','未完成'];
    function normalize(status) {
        if (['已达成','超额完成','已完成'].includes(status)) return '已完成';
        if (status === '未达成') return '未完成';
        return status || '已记录';
    }
    function badge(status) {
        const text = normalize(status);
        return el('span','chip' + (text === '已完成' ? '' : text === '部分完成' ? ' partial' : ' missed'),text);
    }
    // The API returns newest first. Count one result per category and day.
    function group(records) {
        const byDate = new Map();
        for (const item of records) {
            const key = item.punch_time.slice(0,10);
            if (!byDate.has(key)) byDate.set(key,new Map());
            const entries = byDate.get(key);
            if (!entries.has(item.punch_type)) entries.set(item.punch_type,item);
        }
        return byDate;
    }
    function edit(userId, kind, previous, onSaved) {
        if (document.querySelector('dialog[open]')) return;
        const today = day();
        const modal = el('dialog');
        modal.setAttribute('aria-labelledby','check-title');
        modal.innerHTML = `
          <form class="stack">
            <div><h2 id="check-title"></h2><p class="sub"></p></div>
            <fieldset class="stack"><legend>完成情况</legend></fieldset>
            <label>备注 <small>选填，最多 300 字</small>
              <textarea rows="3" maxlength="300" placeholder="记录今天的实际情况"></textarea>
            </label>
            <p class="issue" role="alert"></p>
            <div class="actions">
              <button type="button" class="plain">取消</button>
              <button type="submit" class="primary">保存记录</button>
            </div>
          </form>`;
        const form = modal.querySelector('form');
        const submit = form.querySelector('[type=submit]');
        const cancel = form.querySelector('[type=button]');
        const note = form.querySelector('textarea');
        const options = form.querySelector('fieldset');
        const issue = form.querySelector('.issue');
        form.querySelector('h2').textContent = (previous ? '修改' : '') + kind + '打卡';
        form.querySelector('.sub').textContent = today;
        note.value = previous?.message || '';
        for (const value of statuses) {
            const label = el('label','choice');
            const radio = el('input');
            Object.assign(radio,{type:'radio',name:'status',value,required:true,
                checked:normalize(previous?.completion_status) === value});
            label.append(radio,value);
            options.append(label);
        }
        cancel.onclick = () => modal.close();
        modal.oncancel = event => { if (submit.disabled) event.preventDefault(); };
        modal.onclick = event => {
            if (event.target !== modal || submit.disabled) return;
            const r = modal.getBoundingClientRect();
            if (event.clientX < r.left || event.clientX > r.right ||
                event.clientY < r.top || event.clientY > r.bottom) modal.close();
        };
        modal.onclose = () => modal.remove();
        form.onsubmit = async event => {
            event.preventDefault();
            if (submit.disabled) return;
            if (today !== day() || getUserInfo()?.user_id !== userId) {
                issue.textContent = '日期或账号已变化，请刷新后再打卡。';
                return;
            }
            const status = form.elements.status.value;
            if (!statuses.includes(status)) return;
            submit.disabled = cancel.disabled = options.disabled = note.disabled = true;
            submit.textContent = '保存中…';
            issue.textContent = '';
            let saved;
            try {
                const response = await fetch(LOCAL_WORKFLOW_API + '/api/checkins',{
                    method:'POST', headers:{'Content-Type':'application/json'},
                    body:JSON.stringify({userId,kind,day:today,status,message:note.value.trim()}),
                    signal:AbortSignal.timeout(20000)
                });
                saved = await response.json();
                if (!response.ok || saved.punch_time !== today || saved.punch_type !== kind ||
                    saved.completion_status !== status) throw new Error();
            } catch {
                issue.textContent = '未能确认保存结果。已保留输入，请重试或刷新核对。';
                submit.disabled = cancel.disabled = options.disabled = note.disabled = false;
                submit.textContent = '重新保存';
                return;
            }
            modal.close();
            toast(previous ? '记录已更新' : '打卡已保存');
            onSaved(saved);
        };
        document.body.append(modal);
        modal.showModal();
    }
    return {normalize, badge, group, edit};
})();
