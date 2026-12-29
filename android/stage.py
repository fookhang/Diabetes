"""Generate phone assets from the project without distributing backend settings."""
from pathlib import Path
import re, shutil
from urllib.parse import urlsplit
from html.parser import HTMLParser

ROOT=Path(__file__).resolve().parent
SRC=ROOT.parent/'Assistant'
OUTPUT=ROOT/'app/build/mobileAssets'
PAGES="""index.html login.html AI/userAi.html AI/adminAI.html chat/chat.html
checkcard/checkcardList.html checkcard/AIAnalysis.html main/main.html main/knowledge.html
main/article.html main/diabetes.html scheme/getScheme.html userinfo/userinfo.html
userinfo/diabetesinfo.html userinfo/riskOutcome.html mine/mine.html mine/help.html
lifeadvice/lifeAdvice.html lifeadvice/lifeAdviceInfo.html lifeadvice/lifeAdviceList.html""".split()
IMAGES="""daybreak.svg routines.svg user2.png user.jpg user1.png user4.jpg user_icon.png
doc1.png doc2.png doc3.png art1.jpg art2.jpg art3.jpg t1.jpg t2.jpg t3.jpg t4.jpg
tnb1.png tnb2.png tnb3.png tnb4.png diabetes_show.png logo-20250710224838.jpg logo.png logo_main.png logo_notext.png""".split()

def swap(s,old,new):
    if old not in s:raise ValueError('Review mobile integration: '+old[:60])
    return s.replace(old,new)

def customize(name,s):
    if name=='js/api.js':
        # Retain FastAPI clients only. Never ship the legacy Dify tokens.
        def part(a,b):return s[s.index(a):s.index(b,s.index(a))]
        s=("const LOCAL_WORKFLOW_API = location.origin;\n"
           +(ROOT/'web/local/store.js').read_text('utf8')+'\n'
           +part('function resolveAsset','async function readSSEStream')
           +part('async function postLocalWorkflow','async function fetchWorkflowData')
           +part('async function fetchSQLWorkflow','async function fetchChatflow')
           +s[s.index('async function fetchLifePlansWorkflow'):])
        s=swap(s,'无法连接电脑后端，请运行项目目录中的“启动电脑版.cmd”。',
               '无法连接电脑后端，请检查 USB 数据线并在电脑上运行 connect.cmd。')
        s=swap(s,'再双击“启动电脑版.cmd”。','再双击新版 connect.cmd。')
        for fn,ret in [('fetchMonthlyCheckins','LocalDiary.monthly(month,latestIfEmpty)'),
                       ('fetchPersonalSummary','LocalDiary.streak(today)'),
                       ('fetchSavedLifePlan','{plans:LocalDiary.plans()}')]:
            sig=re.search('async function '+fn+r'\(.*?\) \{',s).group()
            s=swap(s,sig,sig+'\n    if (LocalDiary.active) return '+ret+';')
    elif name=='js/checkins.js':
        s=swap(s,'const response = await fetch(','''if (LocalDiary.active) {
                    saved=LocalDiary.save({kind,day:today,status,message:note.value.trim()});
                } else {
                const response = await fetch(''')
        s=swap(s,'            } catch {','                }\n            } catch {')
    elif name=='js/index.js':
        s=swap(s,'frame.src = page.href;',"""const offline=JSON.parse(localStorage.getItem('user')||'null')?.offline;
    const needsServer = !['home','records'].includes(current.dataset.tab) ||
        (current.dataset.tab==='records' && params.get('view')==='profile');
    frame.src = offline && needsServer ? 'local/offline.html?title='+
        encodeURIComponent(current.dataset.tab==='records'?'健康档案':frame.title) : page.href;""")
    elif name=='scheme/js/scheme.js':
        s=swap(s,"anchor('调整计划 ›','../scheme/getScheme.html?adjust=1')",
            "anchor('调整计划 ›',LocalDiary.active?'../local/editor.html':'../scheme/getScheme.html?adjust=1')")
        s=swap(s,'if (!plans.length) {',"""if (!plans.length) {
                if (LocalDiary.active) {
                    const card=el('section','hero');
                    const copy=el('div');
                    copy.append(el('h2','','本机记录'),el('strong','','安排今天的生活'),
                        el('p','','写下饮食和运动安排，完成后在这里打卡。'),
                        anchor('创建本机计划','../local/editor.html','primary'));
                    card.append(copy);
                    root.replaceChildren(card,anchor('连接电脑，使用 AI 服务','../phone.html','soft'));
                    return;
                }""")
        s=swap(s,"el('p','sub','饮食和运动每天","el('p','sub',LocalDiary.active?'本机记录仅保存在此设备。每天可分别记录饮食和运动。':'饮食和运动每天")
    elif name=='checkcard/js/AIAnalysis.js':
        s=swap(s,"action('生成 AI 周报',analyze,'primary')","LocalDiary.active ? el('p','note','本机模式展示实际打卡统计。AI 周报仅分析电脑账号的记录。') : action('生成 AI 周报',analyze,'primary')")
        s=s.replace('近七天暂无打卡记录，打卡后可以生成周报。','近七天暂无打卡记录。')
    elif name in ['js/user.js','mine/js/mine.js']:
        s=s.replace('../login.html?v=login-progress-2','../phone.html')
        if name=='mine/js/mine.js':
            s=swap(s,"    const adminMenuItem", """    if (user.offline) {
        document.getElementById('logoutBtn').textContent='切换使用模式';
        document.querySelector('a[href="help.html"]').hidden=true;
        document.querySelector('main .stack > p').textContent='本机数据仅保存在此设备，卸载会清除。';
    }
    const adminMenuItem""")
    elif name=='login.html':
        s=s.replace('width=375px','width=device-width')
        s=swap(s,'<body class="bg-gray-50">','''<body class="bg-gray-50">
        <a href="phone.html" style="display:block;padding:16px;color:#087a70">‹ 返回使用模式</a>''')
    return s

class Dependencies(HTMLParser):
    def handle_starttag(self,tag,attrs):
        if tag not in ['script','link','img']:return
        raw=dict(attrs).get('src' if tag!='link' else 'href')
        if not raw:return
        url=urlsplit(raw)
        if url.scheme or url.netloc: raise ValueError('Not a bundled asset: '+raw)
        self.files.add((self.page.parent/url.path).resolve().relative_to(SRC.resolve()).as_posix())

def stage():
    if OUTPUT.resolve()!=OUTPUT or OUTPUT.name!='mobileAssets': raise RuntimeError('Unexpected directory')
    files=set(PAGES+['img/'+i for i in IMAGES]+['js/markdown-it.LICENSE.txt'])
    for page in PAGES:
        parser=Dependencies()
        parser.files=files
        parser.page=SRC/page
        parser.feed(parser.page.read_text('utf-8-sig'))
    files.update('webfonts/'+p.name for p in (SRC/'webfonts').glob('fa-*'))
    if OUTPUT.exists():shutil.rmtree(OUTPUT)
    shutil.copytree(ROOT/'web',OUTPUT)
    for name in sorted(files):
        src=SRC/name
        dest=OUTPUT/name
        dest.parent.mkdir(exist_ok=True,parents=True)
        if src.suffix in ['.html','.js','.css']:
            s=customize(name,src.read_text('utf-8-sig'))
            if re.search(r'APP_TOKENS|SQL_AUTH_TOKEN|MODEL_API_KEY|DIFY_DATASET_API_KEY|192\.168\.|app-[A-Za-z0-9]{24,}',s):
                raise ValueError('Review private configuration in '+name)
            dest.write_text(s,encoding='utf8')
        elif src.suffix in ['.svg','.jpg','.png','.woff2','.ttf','.txt','.jpeg']:
            shutil.copyfile(src,dest)
        else:raise ValueError(name)
    print('Staged',len(files),'selected assets plus mobile pages')

if __name__=='__main__':stage()
