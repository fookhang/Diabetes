tailwind.config = {
    theme: {
        extend: {
            colors: {
                primary: '#3B82F6',
                secondary: '#64748B'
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
    const user = getUserInfo();
    if (!user) return;

    const disease = new URLSearchParams(window.location.search).get('disease');
    const back = document.querySelector('a[href="diabetesinfo.html"]');
    if (back && disease) {
        const target = new URL(back.href);
        target.searchParams.set('disease', disease);
        back.href = target.href;
    }
    const form = document.getElementById('personalInfoForm');
    const pregnancyGroup = document.getElementById('pregnancyGroup');
    const pregnancyRadios = [...pregnancyGroup.querySelectorAll('input')];
    const submit = form.querySelector('button[type="submit"]');

    function updatePregnancy() {
        const show = form.elements.sex.value === '女';
        pregnancyGroup.style.display = show ? 'block' : 'none';
        for (const radio of pregnancyRadios) {
            radio.disabled = !show;
            radio.required = show;
        }
    }
    for (const radio of form.elements.sex) radio.addEventListener('change', updatePregnancy);
    updatePregnancy();

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submit.disabled) return;
        if (!disease) {
            alert('请先填写糖尿病情况。');
            window.location.replace('diabetesinfo.html');
            return;
        }

        const fields = new FormData(form);
        const history = fields.getAll('familyHistory')
            .map(value => value === 'other' ? document.getElementById('otherInput').value.trim() : value)
            .filter(Boolean);
        const payload = {
            userid: user.user_id,
            age: Number(fields.get('age')),
            sex: fields.get('sex'),
            height: Number(fields.get('height')),
            weight: Number(fields.get('weight')),
            familyhistory: history.join('，') || '无',
            waistline: Number(fields.get('waistline')) || null,
            systolicPressure: Number(fields.get('systolicPressure')) || null,
            isPregnancy: fields.get('isPregnancy'),
            disease
        };

        submit.disabled = true;
        const overlay = startLoading();
        try {
            const result = await fetchDiabetesDetectionWorkflow(payload);
            sessionStorage.removeItem('risk_info_' + user.user_id);
            sessionStorage.setItem('riskInfo', JSON.stringify(result));
            window.location.replace(result.disease === '否' ? 'riskOutcome.html' : 'userinfo.html');
        } catch (error) {
            alert('提交失败：' + error.message);
        } finally {
            stopLoading(overlay);
            submit.disabled = false;
        }
    });
};
