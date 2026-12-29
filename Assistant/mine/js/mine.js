document.addEventListener('DOMContentLoaded', () => {
    const user = getUserInfo();
    if (!user) return;

    document.getElementById('userAvatar').src = resolveAsset(user.avatar_url, '../img/user2.png');
    document.getElementById('userName').textContent = user.username || '用户';
    const adminMenuItem = document.getElementById('adminMenuTemplate');
    if (user.username === 'admin' && !user.offline) {
        adminMenuItem.replaceWith(adminMenuItem.content);
    } else {
        adminMenuItem.remove();
    }

    document.getElementById('logoutBtn').addEventListener('click', function() {
        localStorage.removeItem('user');
        top.location.href = new URL('../login.html?v=login-progress-2', window.location.href).href;
    });

    const large = document.getElementById('large');
    large.checked = document.documentElement.classList.contains('large-text');
    large.onchange = () => {
        localStorage.setItem('largeText_'+user.user_id,large.checked?'1':'0');
        document.documentElement.classList.toggle('large-text',large.checked);
    };
});
