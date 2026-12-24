"""Run the three-session ledger test, refresh and sell checks in a local Chrome profile."""
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHROME = shutil.which('google-chrome') or shutil.which('chromium') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
FIXTURE = """
window.phase=Number(location.search.slice(1));
const date='2026-12-'+(21+phase);
Date.now=()=>Date.parse(date+'T14:20:00+08:00');
const fund={code:'015795',name:'天弘创业板指数增强C',type:'指数型-股票'};
const old={code:'777777',name:'旧版持仓',shares:300,cost:1.2,watch:true};
const latest=phase===3 ? 1.2 : 1;
const series=[{date:'2026-12-21',nav:0.99},{date:'2026-12-22',nav:1}];
if(phase===3)series.push({date:'2026-12-23',nav:latest});
const quote={...fund,nav:latest,navDate:series[series.length-1].date,history:series};
const responses={search:[fund],quote015795:quote,quote777777:{...quote,...old},history015795:series};
const baseTick={code:'777777',base:latest,baseDate:quote.navDate,time:date+' 14:20'};
responses.pulse777777={...baseTick,pct:-1};
const direct={...baseTick,pct:2,nav:latest*1.02};
const closingDay='2026-12-23', prior='2026-12-22';
const snapshots=phase===3?[{date:closingDay,q:{code:'777777',nav:1,navDate:prior},
 direct:{code:'777777',time:closingDay+' 15:00',pct:19,nav:1.19,base:1,baseDate:prior}}]:[];
const packet=k=>responses[k]?JSON.stringify({at:Date.now(),value:responses[k]}):null;
window.Native={
 getBook:c=>localStorage.getItem('book'+c)||'[]',
 saveBook:(c,s)=>{localStorage.setItem('book'+c,s);return true;},
 closings:c=>c==='777777'?JSON.stringify(snapshots):'[]',
 read:()=>localStorage.getItem('test')||JSON.stringify({rows:[old],private:false}),
 save:s=>{localStorage.setItem('test',s);return true;},
 cached:packet,
 request:(id,method,arg)=>setTimeout(()=>{
   const batch=arg.split(',').includes('777777')?{'777777':direct}:{};
   window.receive(id,method==='batch'?JSON.stringify({at:Date.now(),value:batch}):packet(method==='search'?method:method+arg));
 },5)
};
window.onerror=e=>document.title='Error '+e;
"""
(ROOT/'build').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=ROOT/'build') as tmp:
    folder=Path(tmp)
    app=folder/'app'
    shutil.copytree(ROOT/'app/src/main/assets',app)
    page=app/'index.html'
    original=page.read_text(encoding='utf-8')
    page.write_text(original.replace('<title>', '<script src="mock.js"></script><title>').replace(
        '</head>','<script defer src="flow.js"></script></head>'),encoding='utf-8')
    (app/'mock.js').write_text(FIXTURE,encoding='utf-8')
    shutil.copy(ROOT/'tests/trades-ui.js',app/'flow.js')
    for phase in (1,2,3,'refresh','sell'):
        if isinstance(phase,str):
            shutil.copy(ROOT/f'tests/{phase}-ui.js',app)
            page.write_text(original.replace('<title>', f'<script src="{phase}-ui.js"></script><title>'),
                            encoding='utf-8')
        proc=subprocess.run([CHROME,'--headless','--no-first-run','--disable-background-networking',
            '--disable-gpu','--disable-extensions','--user-data-dir='+str(folder/'profile'),
            '--virtual-time-budget=3600','--dump-dom',page.as_uri()+'?'+str(phase)],
            check=True,capture_output=True,timeout=30)
        title=re.search(r'<title>(.*?)</title>',proc.stdout.decode('utf-8'),re.S).group(1)
        print('Session',phase,title)
        if title!='Passed':
            raise RuntimeError(title)
