"""Optional Playwright smoke test with synthetic data only. Run after npm run build with Playwright Chromium."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import json
import os
import subprocess

report = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
import {prepareReportSnapshot} from './supabase/functions/report-access/engine.generated.js';
const financial={rent:2500000,maintenance:300000,labor:7500000,otherFixed:100000,insurance:0,
variableCostRate:0.35,ownerPay:3000000,loanAmount:0,annualInterestRate:0,loanPrincipal:0,
operatingDays:26,ticketPrice:6000,expectedRevenue:25000000,targetProfit:0,availableCash:20000000,premium:0};
console.log(JSON.stringify(prepareReportSnapshot({location:{lat:37.56,lng:126.98,address:'가상 주소'},radiusM:300,
industryCode:'cafe',industryName:'카페',financial},null,new Date().toISOString()).preview));
"""]))
rid='11111111-1111-4111-8111-111111111111'
user=dict(id=rid,email='test@example.invalid',user_metadata={},app_metadata={})
events=[]
errors=[]
day='2026-12-22'
overview=dict(days=7,asOf=day,members=4,joined=2,users=3,reports=5,ready=4,ordered=0,converted=0,
    sales=dict(enabled=False,price=2900),payments=dict(paid=0,amount=0,pending=0,partial=0,cancelled=0),
    attempts=5,answers=5,refundQueue=0,daily=[dict(date=day,total=5,ready=4)],issues=[],
    events=dict(summary=5,offer=2,full=0,pdf=0),demand=[dict(region='서울',sector=None,n=5)],
    apis=[dict(api=api,calls=1,measured=1,failures=0,usd=cost,ms=125,inputs=100,outputs=200)
          for api,cost in [('question',0.01),('advice',0.1)]],
    funnel=[dict(day=day,channel='google',step=k,n=v) for k,v in
            zip(['visit','start','signed','summary','offer'],[10,8,6,5,2])]
            +[dict(day=day,channel='qa',step=k,n=10) for k in ['visit','summary']]
            +[dict(day=day,channel='threads',step=k,n=v) for k,v in [('visit',2),('summary',1)]])

def route(r):
    u=urlsplit(r.request.url)
    if u.hostname=='local.invalid':
        path=Path('dist'+(u.path if u.path!='/' else '/index.html')).resolve()
        if path.is_relative_to(Path('dist').resolve()) and path.is_file():
            return r.fulfill(path=path)
    if u.hostname!='mock.invalid':
        return r.abort()
    headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}
    if r.request.method=='OPTIONS':
        return r.fulfill(status=204,headers=headers)
    data=[]
    if u.path.endswith('admin_overview_v3'):
        data=overview
    elif u.path.endswith('/user'):
        data=user
    elif u.path.endswith('/report-access'):
        assert r.request.post_data_json['action'] in ('preview','get')
        data=dict(id=rid,ok=True,preview=report,offer=dict(available=False,priceKrw=2900,purchased=False,blockers=['판매 준비 중']))
    elif '/rpc/' in u.path:
        events.append(r.request.post_data_json)
    r.fulfill(json=data,headers=headers)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    def new_page():
        page=browser.new_page()
        page.set_default_timeout(4500)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('**/*',route)
        page.add_init_script("""
          class Stub { setCenter(){} setPosition(){} setRadius(){} relayout(){} getCenter(){return this} }
          window.kakao={maps:{load:f=>f(),Map:Stub,LatLng:Stub,Marker:Stub,Circle:Stub,
            services:{Geocoder:Stub,Places:Stub},event:{addListener(){}}}};
          localStorage.setItem('sb-mock-auth-token', JSON.stringify({user:%s,access_token:'fixture',refresh_token:'fixture',
            expires_at:Math.floor(Date.now()/1000)+3600}));
        """ % json.dumps(user))
        return page
    page=new_page()
    page.goto('https://local.invalid/admin.html')
    assert page.locator('.conversion').inner_text()=='50.0%'
    assert '50.0%' in page.get_by_role('row',name='Threads').inner_text()
    for i,v in enumerate([1000,3,0,0,100,10,5000]):
        page.locator('[data-assumption="%d"]'%i).fill(str(v))
    assert '21,130원' in page.locator('#projection').inner_text(),page.locator('#projection').inner_text()
    page.locator('[data-assumption="8"]').fill('0.2')
    assert '20,130원' in page.locator('#projection').inner_text()
    assert '가정값 포함' in page.locator('#projection').inner_text()
    page.locator('[data-assumption="5"]').fill('101')
    assert '이하' in page.locator('#projection').inner_text()
    for w in [320,360,390,430,768,1024,1440]:
        page.set_viewport_size({'width':w,'height':900})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
    print('Admin conversion, QA exclusion, projection and 7 widths passed')
    page.goto('https://local.invalid/?utm_source=naver&lat=37.56&lng=126.98&radius=300&sector=cafe')
    page.locator('.btn-start-app').first.click()
    page.locator('#startAnalysis').click()
    page.wait_for_load_state('networkidle')
    page.locator('[data-report-offer][data-report-id]').first.click()
    page.locator('#deepReportOffer[open]').wait_for()
    page.wait_for_load_state('networkidle')
    print('Funnel events:',[x.get('p_step',x.get('p_kind')) for x in events],errors)
    assert sorted(x['p_step'] for x in events if 'p_step' in x)==['offer','signed','start','summary','visit']
    assert sorted(x['p_kind'] for x in events if 'p_kind' in x)==['offer','summary']
    assert not errors
    assert {x['p_channel'] for x in events if 'p_step' in x}=={'naver'}
    page.close()
    events.clear()
    for suffix,expected in [('', 'threads'), ('&utm_medium=test','qa')]:
        page=new_page()
        url='https://local.invalid/?analyze=1&utm_source=threads&utm_medium=organic_social&utm_campaign=cafe_rent_pilot'
        if suffix:
            url=url.replace('&utm_medium=organic_social',suffix)
        page.goto(url)
        page.wait_for_load_state('networkidle')
        assert page.locator('#startAnalysis').is_visible()
        # Return without UTM in the same tab, with mock analysis inputs.
        page.goto('https://local.invalid/?analyze=1&lat=37.56&lng=126.98&radius=300&sector=cafe')
        page.locator('#startAnalysis').click()
        page.wait_for_load_state('networkidle')
        page.locator('[data-report-offer][data-report-id]').first.click()
        page.locator('#deepReportOffer[open]').wait_for()
        page.wait_for_load_state('networkidle')
        steps=[x for x in events if 'p_step' in x]
        assert sorted(x['p_step'] for x in steps)==['offer','signed','start','summary','visit'],steps
        assert all(x['p_channel']==expected for x in steps),steps
        if expected=='qa':
            assert not any('p_kind' in x for x in events)
        assert not errors
        print(expected, 'same-tab completion passed')
        page.close()
        events.clear()
    browser.close()
