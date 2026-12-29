// Shared transport and reading position for the assistant and doctor screens.
const LiveChat = (() => {
    async function read(response, onDelta) {
        if (!response.ok) throw new Error('连接失败');
        if (!response.headers.get('content-type')?.includes('application/x-ndjson')) {
            // An older backend ignores the stream query and returns a single JSON reply.
            const data = await response.json();
            if (!data.answer?.trim()) throw new Error('没有回复');
            return data;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let pending = '';
        let answer = '';
        try {
            while (true) {
                const {done,value} = await reader.read();
                pending += decoder.decode(value,{stream:!done});
                const lines = pending.split('\n');
                pending = done ? '' : lines.pop();
                for (const line of lines) {
                    if (!line.trim()) continue;
                    const event = JSON.parse(line);
                    if (event.type==='error') throw new Error('回复中断');
                    if (event.type==='delta' && event.text) {
                        answer += event.text;
                        onDelta(answer);
                    }
                    if (event.type==='done' && event.answer?.trim()) return event;
                }
                if (done) throw new Error('连接中断');
            }
        } finally { reader.releaseLock(); }
    }

    // Follow the new message only while its first line is still below the viewport top.
    function position(container, row) {
        const offset = row.getBoundingClientRect().top - container.getBoundingClientRect().top;
        container.scrollTop = Math.max(0, container.scrollTop + offset - 54);
    }
    async function reply(path, payload, container, row, bubble) {
        const controller = new AbortController();
        let auto = true;
        let latest = '';
        let timer;
        const stop = ()=>{auto=false;};
        const inputs = ['touchstart','wheel','pointerdown','keydown'];
        for (const event of inputs) container.addEventListener(event,stop,{passive:true});
        const limit = setTimeout(()=>controller.abort(),180000);
        const paint = async text=>{
            await renderModelMarkdown(bubble,text);
            if (auto && row.isConnected) position(container,row);
        };
        bubble.classList.add('live-reply');
        bubble.textContent='正在准备回复…';
        position(container,row);
        try {
            const response = await fetch(LOCAL_WORKFLOW_API+path+'?stream=true',{
                method:'POST',headers:{'Content-Type':'application/json'},
                body:JSON.stringify(payload), signal:controller.signal
            });
            const result = await read(response,text=>{
                latest=text;
                if (!timer) timer=setTimeout(()=>{
                    timer=null;
                    paint(latest);
                },75);
            });
            clearTimeout(timer);
            await paint(result.answer);
            return result;
        } finally {
            clearTimeout(timer);
            clearTimeout(limit);
            bubble.classList.remove('live-reply');
            for (const event of inputs) container.removeEventListener(event,stop);
        }
    }
    return {read,reply,position};
})();
