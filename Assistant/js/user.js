// 用户相关功能模块
function getUserInfo() {
    const userJson = localStorage.getItem("user");
    if (userJson == null) {
        top.location.href = new URL("../login.html?v=login-progress-2", window.location.href).href;
        return false;
    }
    return JSON.parse(userJson);
}

// Existing chat callers can still opt for a generic conversation on read failure.
async function getUserRiskInfo({ strict = false, fresh = false } = {}) {
    const user = getUserInfo();
    if (!user) throw new Error("未登录");
    const userId = user.user_id;
    const key = 'risk_info_' + userId;
    if (!fresh) {
        try {
            const cached = JSON.parse(sessionStorage.getItem(key));
            if (cached && Date.now() - cached.timestamp < (cached.data ? 3600000 : 15000)) return cached.data;
        } catch { sessionStorage.removeItem(key); }
    }
    try {
        const {result} = await fetchSQLWorkflow(
            '查询id为' + userId + '的用户的风险信息', userId, AbortSignal.timeout(60000));
        if (!Array.isArray(result) || (result.length && (!result[0] || 'result' in result[0]))) {
            throw new Error('健康档案格式不正确');
        }
        const data = result[0];
        if (data?.userId != null && String(data.userId) !== String(userId)) throw new Error('健康档案不匹配');
        sessionStorage.setItem(key, JSON.stringify({data: data || null, timestamp: Date.now()}));

        return data || null;
    } catch (error) {
        if (strict) throw error;
        return null;
    }
}
