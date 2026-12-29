const LocalDiary = (() => {
    const active=JSON.parse(localStorage.getItem('user')||'null')?.offline===true;
    const read=()=>JSON.parse(localStorage.getItem('mobile.checkins')||'[]');
    function save({kind,status,day,message}) {
        const rows=read().filter(r=>r.punch_time!==day || r.punch_type!==kind);
        const record={punch_time:day,punch_type:kind,completion_status:status,message};
        rows.unshift(record);
        localStorage.setItem('mobile.checkins',JSON.stringify(rows));
        return record;
    }
    function monthly(month,latest) {
        const all=read().sort((a,b)=>b.punch_time.localeCompare(a.punch_time));
        if (latest) month=all.find(r=>r.punch_time.slice(0,7)<=month)?.punch_time.slice(0,7)||month;
        return all.filter(r=>r.punch_time.startsWith(month+'-'));
    }
    function streak(today) {
        const dates=new Set(read().map(r=>r.punch_time));
        const cursor=new Date(today+'T12:00:00');
        const previous=()=>cursor.setDate(cursor.getDate()-1);
        if (!dates.has(today)) previous();
        let count=0;
        while (dates.has(Health.day(cursor))) {count++;previous();}
        return {streak_days:count};
    }
    return {active,monthly,save,streak,plans:()=>JSON.parse(localStorage.getItem('mobile.plan')||'[]')};
})();
