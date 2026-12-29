// 表格设置函数
tailwind.config = {
    theme: {
        extend: {
            colors: {
                primary: '#007AFF',
                secondary: '#5856D6'
            },
            borderRadius: {
                'none': '0px',
                'sm': '2px',
                DEFAULT: '4px',
                'md': '8px',
                'lg': '12px',
                'xl': '16px',
                '2xl': '20px',
                '3xl': '24px',
                'full': '9999px',
                'button': '4px'
            }
        }
    }
}
// Keep password-bearing requests out of model calls and local history.
const passwordField = /密\s*[码碼]|口令|(?:password|passwd|(?:^|[^a-z])pwd)(?![a-z])/i;
function renderObjectTable(data, section) {
    const container = document.getElementById('dataTableContainer');
    container.replaceChildren();
    const empty = !Array.isArray(data) || !data.length;
    document.getElementById('resultPanel').hidden = empty;
    if (empty) return;
    const display = value => value == null || value === '' ? '未设置' :
        typeof value === 'object' ? JSON.stringify(value) : String(value);
    function fields(record) {
        const list = document.createElement('dl');
        for (const [key, value] of Object.entries(record)) {
            const label = document.createElement('dt');
            const detail = document.createElement('dd');
            label.textContent = key;
            detail.textContent = display(value);
            list.append(label, detail);
        }
        return list;
    }
    if (data.length === 1) {
        container.appendChild(fields(data[0]));
        return;
    }
    if (section) {
        data.forEach((record, index) => {
            const detail = document.createElement('details');
            const summary = document.createElement('summary');
            summary.textContent = [record.日期 || record.执行时间, record.类别,
                record.标题 || record.完成状态].filter(Boolean).join(' · ') || '第 ' + (index + 1) + ' 条';
            detail.open = index === 0;
            detail.append(summary, fields(record));
            container.appendChild(detail);
        });
        return;
    }

    // Create table element
    const table = document.createElement('table');
    table.className = 'w-full';

    // Create table header
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headerRow.className = 'border-b border-gray-200';

    // Get headers from first object keys
    const keys = Object.keys(data[0]);
    keys.forEach(key => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = key;
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Create table body
    const tbody = document.createElement('tbody');
    data.forEach(item => {
        const row = document.createElement('tr');
        row.className = 'border-b border-gray-100';

        keys.forEach(key => {
            const td = document.createElement('td');
            td.textContent = display(item[key]);
            row.appendChild(td);
        });

        tbody.appendChild(row);
    });
    table.appendChild(tbody);

    container.appendChild(table);
}
function getOperationLogs() {
    return JSON.parse(localStorage.getItem('operationLogs') || '[]');
}
// Operation log functions
function generateUUID() {
    return crypto.randomUUID();
}

function saveOperationLog(requirement, result) {
    if (result.section || result.sensitive || passwordField.test(requirement)) return;
    const logs = getOperationLogs();
    logs.push({
        id: generateUUID(),
        requirement,
        result:JSON.stringify(result),
        time: new Date().toLocaleString()
    });
    localStorage.setItem('operationLogs', JSON.stringify(logs));
    displayOperationLogs();
}
function displayOperationLogs() {
    const logs = getOperationLogs();
    const logContainer = document.getElementById('operationLogs');
    logContainer.innerHTML = '';

    logs.slice().reverse().forEach(log => {
        if (passwordField.test(log.requirement)) return;
        const logItem = document.createElement('div');
        logItem.className = 'flex flex-col space-y-1 p-2 bg-gray-50 rounded';
        logItem.innerHTML = '<div class="flex justify-between"><span class="text-sm font-medium"></span><time class="text-xs text-gray-500"></time></div><div class="log-message text-sm text-gray-600"></div>';
        logItem.querySelector('span').textContent = log.requirement;
        logItem.querySelector('time').textContent = log.time;
        logItem.querySelector('.log-message').textContent = JSON.parse(log.result).message;
        logItem.addEventListener('click', () => loadLog(log.id));                
        logContainer.appendChild(logItem);
    });
}
function loadResult(result) {
    document.getElementById('retryUsername').hidden = true;
    const panel = document.getElementById('accountPanel');
    const choices = document.getElementById('accountSections');
    const identity = document.getElementById('accountIdentity');
    choices.replaceChildren();
    identity.textContent = '';
    panel.hidden = true;
    if (/^[0-9]+$/.test(result.accountId) && Array.isArray(result.sections)) {
        identity.textContent = result.accountName + ' · 编号 ' + result.accountId;
        for (const section of result.sections) {
            const tab = document.createElement('button');
            tab.type = 'button';
            tab.textContent = section;
            tab.setAttribute('aria-pressed', String(result.section === section));
            tab.onclick = () => runCommand('查询用户编号为 ' + result.accountId + ' 的' + section);
            choices.appendChild(tab);
        }
        panel.hidden = false;
    }
    document.getElementById('resultHeading').textContent = result.section || '查询结果';
    renderObjectTable(result.data, result.section);
    document.getElementById('status').textContent = result.status || '';
    document.getElementById('message').textContent = result.message || '';
}
function loadLog(id) {
    const logs = getOperationLogs()
    const log = logs.find(log => log.id === id)
    if (log && !passwordField.test(log.requirement)) {
        loadResult(JSON.parse(log.result))
        document.getElementById('adminQuery').value = log.requirement
    }

}
function isOnlineAdmin() {
    const user = getUserInfo();
    return user && user.username === 'admin' && !user.offline;
}
async function runCommand(query) {
    const button = document.getElementById('btn');
    if (button.disabled || !isOnlineAdmin()) return;
    button.disabled = true;
    const loading = startLoading('正在处理数据');
    try {
        const result = await fetchAdminAssistant(query);
        if (!isOnlineAdmin()) return;
        document.getElementById('adminQuery').value = '';
        loadResult(result);
        try {
            saveOperationLog(query, result);
        } catch {
            document.getElementById('operationLogs').textContent = '本次结果未保存到本机日志。';
        }
    } catch (error) {
        loadResult({ status: '操作失败', message: error.message });
    } finally {
        stopLoading(loading);
        button.disabled = false;
    }
}
window.onload = function () {
    if (!isOnlineAdmin()) {
        location.replace('../index.html');
        return;
    }
    displayOperationLogs();
    const button = document.getElementById('btn');
    const input = document.getElementById('adminQuery');
    const retry = document.getElementById('retryUsername');
    const help = document.getElementById('adminHelp');
    document.getElementById('showHelp').onclick = event => {
        help.hidden = !help.hidden;
        event.currentTarget.setAttribute('aria-expanded', String(!help.hidden));
    };
    input.addEventListener('input', () => { retry.hidden = true; });
    document.getElementById('adminForm').addEventListener('submit', async event => {
        event.preventDefault();
        const query = input.value.trim();
        if (!query || button.disabled) return;
        if (passwordField.test(query)) {
            input.value = '';
            loadResult({status: '未执行', message: '管理平台不能按密码查询或验证账号。请改用用户名或用户编号。'});
            const match = query.match(/^(?:请)?(?:查询|查找|查看)\s*用户名\s*(?:为|是|等于|[=：:])\s*["“']?([a-zA-Z0-9_.@-]{1,128})["”']?\s*(?:且|并且|和|,|，)\s*密\s*[码碼]/);
            if (match) {
                const username = match[1];
                retry.textContent = '仅按用户名 ' + username + ' 查询';
                retry.hidden = false;
                retry.onclick = () => {
                    input.value = '查询用户名为 ' + username + ' 的用户信息';
                    retry.hidden = true;
                    button.click();
                };
            }
            return;
        }
        await runCommand(query);
    });
};
