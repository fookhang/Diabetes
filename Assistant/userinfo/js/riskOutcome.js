tailwind.config = {
    theme: {
        extend: {
            colors: {
                primary: '#4A90E2',
                secondary: '#FFA500'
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
window.onload = function () {
    let assessment;
    try {
        assessment = JSON.parse(sessionStorage.getItem('riskInfo'));
    } catch {
        assessment = null;
    }

    const result = typeof assessment?.ret === 'string' ? assessment.ret.trim() : '';
    const label = /^【([^】]+)】/.exec(result);
    const advice = result.slice(label?.[0].length || 0).trim();
    document.getElementById('resultSpan').textContent = label?.[1] || '暂无评估结果';
    document.getElementById('resultText').textContent = label ? '糖尿病风险筛查参考' : '';
    renderModelMarkdown(document.getElementById('messageDiv'), advice || '请先在个人信息中填写并提交健康档案。');
};
