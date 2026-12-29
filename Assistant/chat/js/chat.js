tailwind.config = {
    theme: {
        extend: {
            colors: { primary: '#087a70', secondary: '#10B981' },
            borderRadius: {
                none: '0px', sm: '2px', DEFAULT: '4px', md: '8px',
                lg: '12px', xl: '16px', '2xl': '20px', '3xl': '24px',
                full: '9999px', button: '4px'
            }
        }
    }
};

const doctors = {
    li: { name: '赵晓峰', workflow: 'zhao-xiaofeng', image: '../img/doc1.png' },
    sun: { name: '孙雅琴', workflow: 'sun-yaqin', image: '../img/doc2.png' },
    zhou: { name: '周伟', workflow: 'zhou-wei', image: '../img/doc3.png' }
};

window.addEventListener('DOMContentLoaded', async () => {
    const user = getUserInfo();
    if (!user) return;

    const messages = document.getElementById('messages-container');
    const messageInput = document.getElementById('messageInput');
    const sendBtn = document.getElementById('sendBtn');
    const clearChatBtn = document.getElementById('clearChatBtn');
    const tabs = [...document.querySelectorAll('.doctor-tab')];
    let doctor = doctors.li;
    let history = [];
    let sending = false;
    let profile = { userId: String(user.user_id) };

    function historyKey() {
        return 'doctor_chat_' + user.user_id + '_' + doctor.workflow;
    }

    function appendMessage(role, content, timestamp = new Date().toISOString()) {
        const isUser = role === 'user';
        const row = document.createElement('div');
        row.className = isUser ? 'flex items-start justify-end' : 'flex items-start';
        row.innerHTML = isUser
            ? '<div class="mr-2 text-right"><div class="flex items-center justify-end"><time class="text-xs text-gray-400"></time><span class="ml-2 text-sm font-medium text-gray-900">我</span></div><p class="message-text mt-1 bg-primary rounded-lg shadow-sm px-3 py-2 chat-bubble text-sm text-white"></p></div><img src="../img/user.jpg" class="message-avatar object-cover" alt="我的头像">'
            : '<img class="message-avatar object-cover" alt="AI 医生头像"><div class="ml-2" style="width:82%"><div class="flex items-center"><span class="doctor-name text-sm font-medium text-gray-900"></span><time class="ml-2 text-xs text-gray-400"></time></div><div class="message-text mt-1 bg-white rounded-lg shadow-sm px-3 py-2 msg text-sm text-gray-800"></div></div>';
        if (!isUser) {
            row.querySelector('img').src = doctor.image;
            row.querySelector('.doctor-name').textContent = doctor.name + ' · AI 咨询';
        }
        row.querySelector('time').textContent = new Date(timestamp).toLocaleTimeString('zh-CN', {
            hour: '2-digit', minute: '2-digit'
        });
        const message = row.querySelector('.message-text');
        message.textContent = content;
        if (!isUser && content) renderModelMarkdown(message,content);
        messages.append(row);
        return row;
    }

    function showConversation() {
        messages.replaceChildren();
        if (history.length === 0) {
            appendMessage('assistant', '您好，我是' + doctor.name + '医生。您想了解什么糖尿病相关问题？');
        }
        history.forEach(turn => appendMessage(turn.role, turn.content, turn.timestamp));
        const last = messages.lastElementChild;
        requestAnimationFrame(()=>{ if (last.isConnected) LiveChat.position(messages,last); });
    }

    function selectDoctor(id) {
        doctor = doctors[id];
        localStorage.setItem('currentDoctor', JSON.stringify({ doctor_name: doctor.name }));
        for (const tab of tabs) {
            const selected = tab.dataset.doctor === id;
            for (const name of ['active', 'bg-primary', 'text-white']) tab.classList.toggle(name, selected);
            for (const name of ['bg-gray-200', 'text-gray-700']) tab.classList.toggle(name, !selected);
            tab.setAttribute('aria-pressed', String(selected));
            document.getElementById(tab.dataset.doctor + '-doctor-info').classList.toggle('hidden', !selected);
        }
        try {
            const saved = JSON.parse(localStorage.getItem(historyKey()));
            history = Array.isArray(saved) ? saved : [];
        } catch {
            history = [];
        }
        showConversation();
    }

    messageInput.addEventListener('input', () => sendBtn.classList.toggle('hidden', !messageInput.value.trim()));
    for (const tab of tabs) tab.addEventListener('click', () => selectDoctor(tab.dataset.doctor));

    clearChatBtn.addEventListener('click', async () => {
        const choice = await Swal.fire({
            title: '确定要清空聊天记录吗？',
            text: '此操作无法撤销。',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: '确定',
            cancelButtonText: '取消'
        });
        if (!choice.isConfirmed || sending) return;
        localStorage.removeItem(historyKey());
        history = [];
        showConversation();
    });

    async function sendMessage() {
        const query = messageInput.value.trim();
        if (!query || sending) return;
        sending = true;
        messageInput.value = '';
        sendBtn.classList.add('hidden');
        const controls = [messageInput, sendBtn, clearChatBtn, ...tabs];
        for (const control of controls) control.disabled = true;
        const question = appendMessage('user',query);
        const responseRow = appendMessage('assistant','');
        const bubble = responseRow.querySelector('.message-text');
        bubble.textContent='正在准备回复…';
        LiveChat.position(messages,responseRow);
        try {
            await profileReady;
            const previousTurns = history.slice(-20).map(({role,content})=>({role,content:content.slice(0,20000)}));
            const {answer} = await LiveChat.reply('/api/doctors/'+doctor.workflow,
                {query,inputs:profile,history:previousTurns},messages,responseRow,bubble);
            const timestamp = new Date().toISOString();
            history.push({role:'user',content:query,timestamp},{role:'assistant',content:answer,timestamp});
            try { localStorage.setItem(historyKey(),JSON.stringify(history)); }
            catch { responseRow.querySelector('time').textContent+=' · 本机未保存'; }
        } catch {
            question.remove();
            responseRow.remove();
            messageInput.value=query;
            sendBtn.classList.remove('hidden');
            appendMessage('assistant','本次咨询未完成，问题已保留，请稍后重试。');
            LiveChat.position(messages,messages.lastElementChild);
        } finally {
            for (const control of controls) control.disabled=false;
            sending=false;
        }
    }

    let selected = 'li';
    try {
        const saved = JSON.parse(localStorage.getItem('currentDoctor'));
        selected = Object.keys(doctors).find(id => doctors[id].name === saved?.doctor_name) || selected;
    } catch { /* 使用默认医生 */ }
    selectDoctor(selected);

    const profileReady = getUserRiskInfo().then(risk=>{
        const fields = ['sex', 'age', 'height', 'weight', 'familyHistory', 'waistline', 'systolicPressure', 'isPregnancy', 'disease'];
        for (const field of fields) {
            if (risk?.[field] != null) profile[field] = risk[field];
        }
    }).catch(()=>{});

    sendBtn.addEventListener('click', sendMessage);
    messageInput.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing) sendMessage();
    });
});
