tailwind.config = {
    theme: {
        extend: {
            colors: {
                primary: '#2563eb',
                secondary: '#60a5fa'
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
document.addEventListener('DOMContentLoaded', () => {
    const loginTab = document.getElementById('loginTab');
    const registerTab = document.getElementById('registerTab');
    const loginContent = document.getElementById('loginContent');
    const registerContent = document.getElementById('registerContent');

    // 添加空值检查
    if (!loginTab || !registerTab || !loginContent || !registerContent) {
        console.error('One or more elements not found');
        return;
    }

    loginTab.addEventListener('click', () => {
        loginTab.classList.add('text-primary', 'border-primary');
        loginTab.classList.remove('text-gray-400', 'border-gray-200');
        registerTab.classList.add('text-gray-400', 'border-gray-200');
        registerTab.classList.remove('text-primary', 'border-primary');
        loginContent.classList.add('active');
        registerContent.classList.remove('active');
    });

    registerTab.addEventListener('click', () => {
        registerTab.classList.add('text-primary', 'border-primary');
        registerTab.classList.remove('text-gray-400', 'border-gray-200');
        loginTab.classList.add('text-gray-400', 'border-gray-200');
        loginTab.classList.remove('text-primary', 'border-primary');
        registerContent.classList.add('active');
        loginContent.classList.remove('active');
    });

    loginContent.addEventListener('submit', event => {
        event.preventDefault();
        login();
    });
    registerContent.addEventListener('submit', event => {
        event.preventDefault();
        register();
    });
});

function setSubmitPending(button, pending) {
    const action = button.id === 'registerSubmit' ? '注册' : '登录';
    const label = button.querySelector('.login-submit-label') || button;
    const spinner = button.querySelector('.login-spinner');
    const status = button.form.querySelector('[role="status"]');
    button.disabled = pending;
    button.setAttribute('aria-busy', String(pending));
    label.textContent = pending ? `${action}中…` : action;
    if (spinner) spinner.hidden = !pending;
    if (status) status.textContent = pending ? `${action}中，请稍候` : '';
}

window.addEventListener('pageshow', event => {
    if (event.persisted) {
        document.querySelectorAll('.login-submit').forEach(button => setSubmitPending(button, false));
    }
});

async function login() {
    const button = document.getElementById('loginSubmit') || document.querySelector('#loginContent button');
    if (!button || button.disabled) return;
    const username = document.getElementById("username").value;
    const password = document.getElementById("password").value;
    if (!username || !password) {
        showFloatingAlert('请确保表单填写完整', 'warning');
        return;
    }

    setSubmitPending(button, true);
    const minimumFeedback = new Promise(resolve => setTimeout(resolve, 500));
    let navigating = false;
    try {
        const { result } = await fetchSQLWorkflow(
            `查询用户名为${username}且密码为${password}的用户信息`,
            username,
            AbortSignal.timeout(70000)
        );
        await minimumFeedback;
        const user = result[0];
        if (!user) {
            showFloatingAlert('用户名或密码错误');
            return;
        }
        if (user.user_id == null) throw new Error('登录查询未返回用户信息');
        delete user.password;
        localStorage.setItem('user', JSON.stringify(user));
        location.href = 'index.html';
        navigating = true;
    } catch (error) {
        await minimumFeedback;
        showFloatingAlert(error.name === 'TimeoutError' ? '登录超时，请重试' : error.message, 'error');
    } finally {
        if (!navigating) setSubmitPending(button, false);
    }
}
async function register() {
    const button = document.getElementById('registerSubmit');
    if (!button || button.disabled) return;
    const regUsername = document.getElementById("regUsername").value;
    const regPassword = document.getElementById("regPassword").value;
    const secPassword = document.getElementById("secPassword").value;
    if (!regUsername || !regPassword || !secPassword) {
        showFloatingAlert('请确保表单填写完整', 'warning');
        return;
    }
    if (regPassword !== secPassword) {
        showFloatingAlert('两次输入的密码不一致', 'warning');
        return;
    }

    setSubmitPending(button, true);
    const minimumFeedback = new Promise(resolve => setTimeout(resolve, 500));
    try {
        const { result } = await fetchSQLWorkflow(
            `创建用户名为'${regUsername}' 密码为'${regPassword}'的用户`,
            regUsername,
            AbortSignal.timeout(70000)
        );
        await minimumFeedback;
        const res = result[0]?.result;
        if (res == 1) {
            showFloatingAlert('注册成功', 'success');
        } else if (String(res).includes('UNIQUE constraint failed')) {
            showFloatingAlert('注册失败，用户名已存在', 'error');
        } else {
            showFloatingAlert('服务器异常' + res, 'error');
        }
    } catch (error) {
        await minimumFeedback;
        showFloatingAlert(error.name === 'TimeoutError' ? '注册超时，请先尝试登录' : error.message, 'error');
    } finally {
        setSubmitPending(button, false);
    }
}
