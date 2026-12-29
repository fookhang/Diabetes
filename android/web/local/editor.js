const key='mobile.plan';
const list=document.getElementById('items');
const saved=JSON.parse(localStorage.getItem(key)||'[]');
const slots=[['早餐','07:30'],['午餐','12:00'],['晚餐','18:00'],['加餐','15:00'],['运动','19:00']];
slots.forEach(([label,time],i)=>{
    const item=saved.find(row=>row.title===label);
    const card=document.createElement('section');
    card.className='card stack';
    card.innerHTML='<div class="between"><h2>'+label+'</h2><input style="width:144px" type="time" aria-label="'+label+'时间" required></div><textarea rows="2" maxlength="500" aria-label="'+label+'内容" placeholder="填写安排，留空则跳过"></textarea>';
    card.querySelector('input').value=item?.time||time;
    card.querySelector('textarea').value=item?.content||'';
    list.append(card);
});
document.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    const plans=[...list.children].map((el,i)=>({title:slots[i][0],type:i===4?'运动':'饮食',time:el.querySelector('input').value,content:el.querySelector('textarea').value.trim()})).filter(p=>p.content);
    const issue=document.querySelector('.issue');
    if (!plans.length) {issue.textContent='请至少填写一项安排。';return;}
    try {
        localStorage.setItem(key,JSON.stringify(plans));
        top.location.replace('../index.html?tab=home&created=1');
    } catch {issue.textContent='无法保存，请检查设备存储空间。';}
};
