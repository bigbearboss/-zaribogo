"""Optional Playwright smoke test with synthetic data only. Run after npm run build with Playwright Chromium."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import json
import os
from datetime import datetime, timedelta, timezone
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
actions=[]
mode='ok'
now=datetime.now(timezone.utc)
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
    if u.path.endswith('/authorize'):
        assert '1234567' not in r.request.url
        return r.fulfill(content_type='text/html',body='<script>location.replace("https://local.invalid/")</script>')
    if u.path.endswith('free_library_v1'):
        if mode=='error':
            return r.fulfill(status=500,json={},headers=headers)
        if mode=='ok':
            data=[dict(id=str(i)+rid[1:],created_at=(now-timedelta(hours=i)).isoformat(),expires_at=(now+timedelta(hours=24-i)).isoformat(),
              summary=dict(address=['가상동 봄길 12','가상동 여름로 25','<b>후보</b>'][i-1],industry='카페',radius=300,daily=90+i,monthly=12000000-i*500000,
                incomplete=i==2,competitors=0 if i==1 else None,month='2026-09')) for i in [1,2,3]]
    elif u.path.endswith('profiles'):
        data=dict(id=rid,is_active=True,full_name='테스트')
    elif u.path.endswith('usage_credits'):
        data=dict(total_credits=0,used_credits=0)
    elif u.path.endswith('/user'):
        data=user
    elif u.path.endswith('/report-access'):
        action=r.request.post_data_json['action']
        actions.append(action)
        if action=='list':
            return r.fulfill(json=dict(ok=True,reports=[],nextOffset=None),headers=headers)
        assert action in ('preview','get')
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
          if (!location.search.includes('loggedout')) localStorage.setItem('sb-mock-auth-token', JSON.stringify({user:%s,access_token:'fixture',refresh_token:'fixture',
            expires_at:Math.floor(Date.now()/1000)+3600}));
        """ % json.dumps(user))
        return page
    page=new_page()
    base='https://local.invalid/'
    page.set_viewport_size({'width':360,'height':850})
    page.goto(base+'?analyze=1&loggedout&lat=37.56&lng=126.98&radius=300&sector=cafe')
    page.wait_for_load_state('networkidle')
    page.locator('#rent').fill('1234567')
    page.locator('#ownerPay').fill('0')
    page.locator('#variableCostRate').fill('31.5')
    page.locator('.advanced-settings-modern summary').first.click()
    page.locator('#loanAmount').fill('40000')
    page.locator('#resultsTab').click()
    page.locator('#inputsTab').click()
    page.locator('#startAnalysis').click()
    page.locator('#continueLogin').wait_for()
    if os.getenv('ZB_CAPTURE'): page.screenshot(path='../login-view.png')
    page.locator('#continueLogin').click()
    page.wait_for_url(base, timeout=6500)
    page.get_by_text('입력한 조건을 복원',exact=False).wait_for()
    for k,v in dict(rent='1234567',ownerPay='0',variableCostRate='31.5',loanAmount='40000',businessType='cafe').items():
        assert page.locator('#'+k).input_value()==v,k
    assert page.locator('[data-radius="300"]').get_attribute('aria-pressed')=='true'
    assert page.evaluate("sessionStorage.getItem('zb.login-draft.v1')===null")
    assert not actions
    print('Mock OAuth, mobile panels, draft removal and no automatic report passed')
    page.locator('#startAnalysis').click()
    page.locator('#openFreeLibrary').wait_for()
    page.locator('.analysis-complete-toast').wait_for(state='detached')
    page.locator('#openFreeLibrary').scroll_into_view_if_needed()
    if os.getenv('ZB_CAPTURE'): page.screenshot(path='../report-view.png')
    page.locator('#openFreeLibrary').click()
    page.locator('[data-pick="0"]').click()
    page.locator('[data-pick="1"]').press('Enter')
    tbl=page.locator('#freeLibrary table')
    assert '미확인' in tbl.inner_text() and '0곳' in tbl.inner_text()
    assert page.locator('[data-pick="2"]').is_disabled()
    assert not page.locator('#freeLibrary .free-item strong b').count()
    for w in [320,360,390,430,768,1024,1440]:
        page.set_viewport_size({'width':w,'height':880})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
        assert tbl.evaluate('el=>el.getBoundingClientRect().right<=innerWidth'),w
        if w==390 and os.getenv('ZB_CAPTURE'): page.screenshot(path="../compare-view.png")
    page.locator('[data-pick="0"]').click()
    assert not tbl.count()
    page.locator('#btnViewAllReports').click()
    page.locator('#view-reports #freeLibrary a').first.click()
    page.locator('#openFreeLibrary').wait_for()
    assert actions.count('preview')==1 and actions.count('get')==1,actions
    assert len([e for e in events if e.get('p_step')=='summary'])==1
    mode='error'
    page.goto(base+'mypage.html')
    page.locator('#freeLibrary button').wait_for()
    mode='empty'
    page.locator('#freeLibrary button').click()
    page.get_by_text('열람 가능한 무료 요약',exact=False).wait_for()
    assert not errors,errors
    print('Library retry, empty state, comparison, 7 widths, reopening without new analysis passed')
    for invalid in ['{broken','{"time":0,"values":{"rent":"4321"},"opened":[],"sector":"cafe","label":"x","radius":300}']:
        page.evaluate("v=>sessionStorage.setItem('zb.login-draft.v1',v)",invalid)
        page.goto(base+'?analyze=1')
        page.wait_for_load_state('networkidle')
        assert page.locator('#rent').input_value()!='4321'
        assert page.evaluate("sessionStorage.getItem('zb.login-draft.v1')===null")
    assert not errors,errors
    print('Expired and malformed drafts discarded')
    browser.close()
