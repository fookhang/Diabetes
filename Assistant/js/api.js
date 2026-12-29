
/* =====================================================================
 * 全部后端地址与 Dify 应用 token 的唯一出处（2026-12-08 收口）
 *
 * 以前 token 散落在三个地方：本文件、chat/js/chat.js（三个医生）、
 * AI/js/adminAI.js（管理平台），还有几段历届开发者注释掉的旧 token。
 * 现在统一收在这里：
 *   - 换 VM / 换网段：只改 BASE_API
 *   - 重新签发应用 token：只改 APP_TOKENS 里对应的一项
 * 旧常量名（SQL_AUTH_TOKEN 等）在下面做别名，老代码不用动。
 * ===================================================================== */

// ---- 后端地址 ----
const BASE_API = "http://192.168.137.117";               // Dify（nginx:80）
const LOCAL_WORKFLOW_API = "http://127.0.0.1:8788";      // 本机 FastAPI
const SQL_EXECUTOR_API = "http://192.168.137.117:3000";  // 原版 Node SQL 执行器

// ---- Dify 接口路径 ----
const CHAT_API_PATH = "/v1/chat-messages";
const WORKFLOWS_API_PATH = "/v1/workflows/run";
const PARAMETERS_API_PATH = "/v1/parameters";

// ---- 应用 token（Dify 应用 API Key，统一带 "Bearer " 前缀）----
const APP_TOKENS = {
   
};

// ---- 旧常量名（向后兼容；新代码请直接用 APP_TOKENS.xxx）----
const SQL_AUTH_TOKEN   = APP_TOKENS.sql;

//-------------------------------------------------------------------------------
// 资源路径归一化（2026-12-07 修）

// 注意：不要对 http(s):// 开头的外链做处理。
function resolveAsset(path, fallback) {
    if (!path) return fallback || '';
    const p = String(path).trim();
    if (/^https?:\/\//i.test(p) || /^data:/i.test(p)) return p;
    if (p.charAt(0) === '/') return '..' + p;
    return p;
}




// 逐行读取 SSE 流。Dify 的事件格式是 "event: xxx\ndata: {...}\n\n"。
// 原实现直接对当前网络分片做 split('data: ')，一旦某个事件被 TCP 分片截断，
// JSON.parse 就会失败并被空 catch 吞掉 → 回答少几个字（长回答尤其明显）。
// 这里改成按行缓冲，凑齐整行才解析。
async function readSSEStream(response, onData) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const handleLine = (line) => {
        const text = line.replace(/\r$/, '');
        if (!text.startsWith('data:')) return;          // 跳过 event: / 空行 / 心跳
        const payload = text.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        let data;
        try { data = JSON.parse(payload); } catch (e) { return; }
        onData(data);
    };
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buffer.indexOf('\n')) !== -1) {
            handleLine(buffer.slice(0, nl));
            buffer = buffer.slice(nl + 1);
        }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleLine(buffer);
}

async function postLocalWorkflow(path, inputs) {
    const response = await fetch(LOCAL_WORKFLOW_API + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inputs)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || '请求失败，状态码：' + response.status);
    return data;
}

async function fetchAIChatflow(inputs, query, userId, history) {
    return postLocalWorkflow('/api/assistant', { inputs, query, userId, history });
}

async function fetchAdminAssistant(query) {
    // Check capability before sending the command. Never retry a write after an error.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    let status;
    try {
        const response = await fetch(LOCAL_WORKFLOW_API + '/api/mobile/status', {
            cache: 'no-store', signal: controller.signal
        });
        if (response.ok) status = await response.json();
    } catch {
        throw new Error('无法连接电脑后端，请运行项目目录中的“启动电脑版.cmd”。');
    } finally {
        clearTimeout(timer);
    }
    if (status?.app !== 'diabetes-daily' || status.adminSections !== true) {
        throw new Error('电脑后端仍为旧版。请在旧后端窗口按 Ctrl+C，再双击“启动电脑版.cmd”。');
    }
    return postLocalWorkflow('/api/admin_assistant', {query});
}

// 去掉推理模型（DeepSeek-R1/GLM 等）输出里的  thinking… 思考段，
// 否则聊天页会把整段思考过程原样显示给用户（实测医生咨询就是这么输出的）。
function stripThink(text) {
    if (!text) return '';
    return String(text)
        .replace(/<think[\s\S]*?<\/think>/gi, '')
        .replace(/<think[\s\S]*$/i, '')
        .replace(/<\/think>/gi, '')
        .trim();
}

// 打卡分析工作流
async function fetchAnalysisWorkflow(inputs) {
    return postLocalWorkflow('/api/card_analysis', inputs);
}

async function fetchMonthlyCheckins(userId, month, signal, latestIfEmpty) {
    const params = { userId, month };
    if (latestIfEmpty) params.latestIfEmpty = 'true';
    return getLocalWorkflow('/api/checkins', params, signal);
}

async function fetchPersonalSummary(userId, today, signal) {
    return getLocalWorkflow('/api/personal_summary', { userId, today }, signal);
}

async function fetchSavedLifePlan(userId, today, signal) {
    return getLocalWorkflow('/api/life_plan', { userId, today }, signal);
}

async function fetchHomeArticles(expanded) {
    return getLocalWorkflow('/api/articles', { expanded }, AbortSignal.timeout(12000));
}

async function getLocalWorkflow(path, params, signal) {
    const response = await fetch(LOCAL_WORKFLOW_API + path + '?' + new URLSearchParams(params), { signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || '请求失败，状态码：' + response.status);
    return data;
}



async function fetchWorkflowData(inputs, userId, AUTH_TOKEN) {
    console.log("检查输入",inputs,userId,AUTH_TOKEN);
    try {
        const headers = new Headers({
            "Authorization": AUTH_TOKEN,
            "Content-Type": "application/json"
        });
        
        const response = await fetch(`${BASE_API}${WORKFLOWS_API_PATH}`, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
                inputs: inputs,
                response_mode: "blocking",
                user: userId
            }),
            redirect: 'follow'
        });

        // 检查响应状态
        if (!response.ok) {
            // 把服务端返回的正文一并带出来：Dify 的 400 会说明是哪个变量缺失/类型不对，
            // 例如 {"code":"invalid_param","message":"userid is required in input form"}，
            // 页面直接显示这句比"状态码 400"有用得多。
            let detail = '';
            try {
                detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 300);
            } catch (e) { /* 读不到正文就不带 */ }
            throw new Error(`请求失败，状态码：${response.status}${detail ? '，' + detail : ''}`);
        }

        const responseText = await response.text();
       let responseData;

        try {
            responseData = JSON.parse(responseText);
        } catch (e) {
            throw new Error('响应不是有效的JSON格式');
        }

        // 检查工作流执行状态
        if (responseData.status === 'failed' || responseData.error) {
            throw new Error(`工作流执行失败: ${responseData.error || '未知错误'}`);
        }

        console.log("工作流执行状态",responseData.data);

        // 检查有效的输出数据
        if (!responseData.data?.outputs?.body) {
            throw new Error('工作流未返回有效数据');
        }

        // 处理嵌套的JSON字符串
        const outputBody = responseData.data.outputs.body;
        if (typeof outputBody === 'string') {
            try {                                

                return JSON.parse(outputBody);
            } catch (e) {
                console.warn('无法解析嵌套的JSON字符串，保留原始值');
                return outputBody;
            }
        }

        return outputBody;

    } catch (error) {
        console.error('请求处理失败:', error);
        throw new Error(`数据处理失败: ${error.message}`);
    }
}


// Text2sql工作流函数
async function fetchSQLWorkflow(intention, userId, signal) {
    const response = await fetch(`${LOCAL_WORKFLOW_API}/api/data_manage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intention, userId }),
        signal
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || `请求失败，状态码：${response.status}`);
    return data;
}

async function fetchDoctorChat(workflow, query, inputs, history) {
    const response = await fetch(`${LOCAL_WORKFLOW_API}/api/doctors/${encodeURIComponent(workflow)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, inputs, history })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || `请求失败，状态码：${response.status}`);
    return data;
}

// 智能体的调用，包括输入参数，输入信息，用户id、聊天智能体的token值
async function fetchChatflow(inputs, message, userId, CHAT_TOKEN, conversationId = "") {
    console.log("test2");

    try {
        const headers = new Headers({
            "Authorization": CHAT_TOKEN,
            "Content-Type": "application/json"
        });


        const response = await fetch(`${BASE_API}${CHAT_API_PATH}`, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
                inputs: inputs,
                query: message,
                conversation_id: conversationId,
                response_mode: "streaming",
                user: userId
            })
        });
        // 检查响应状态
        if (!response.ok) {
            let detail = '';
            try { detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 300); } catch (e) { /* 读不到就算了 */ }
            throw new Error(`HTTP ${response.status}${detail ? '，' + detail : ''}`);
        }

        // 逐行读取 SSE（见 readSSEStream 注释：按行缓冲才不会因分片丢字）
        let conversation_id = conversationId || null;
        let resultStr = '';
        await readSSEStream(response, (data) => {
            if (data.event === 'error') {
                throw new Error(data.message || '模型返回错误');
            }
            if (typeof data.answer === 'string' && data.answer) {
                resultStr += data.answer;
            }
            if (!conversation_id && data.conversation_id) {
                conversation_id = data.conversation_id;
            }
        });
        // 返回处理后的结果
        return {
            id: conversation_id,
            answer: stripThink(resultStr)
        };

    } catch (error) {
        console.error('请求处理失败:', error);
        throw new Error(`数据处理失败: ${error.message}`);
    }
}



// 生活方案定制
async function fetchLifePlansWorkflow(inputs) {
    const response = await fetch(`${LOCAL_WORKFLOW_API}/api/life_plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inputs)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || `请求失败，状态码：${response.status}`);
    return data;
}


// 糖尿病检测工作流函数
async function fetchDiabetesDetectionWorkflow(inputs) {
    const response = await fetch(`${LOCAL_WORKFLOW_API}/api/risk_assessment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inputs)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || `请求失败，状态码：${response.status}`);
    return data;
}

async function fetchLifeAdviceWorkflow(inputs) {
    return postLocalWorkflow('/api/health_news', inputs);
}
