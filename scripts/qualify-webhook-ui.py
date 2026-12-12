"""Check workspace notification UI only; real delivery is qualified separately."""
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

base=os.environ.get('SHIPYARD_PREVIEW_URL','http://localhost:3014')
if urlsplit(base).hostname not in ['localhost','127.0.0.1']:
    raise RuntimeError('Use the owned local preview.')
session=json.loads(Path('.qualification/workspace-browser-session.json').read_text())
workflow=json.loads(Path('.qualification/phase8-hosted-workflow.json').read_text())
out=Path('.qualification/webhook-ui');out.mkdir(parents=True,exist_ok=True)
report={'complete':False,'checks':[],'scope':'Read-only notification-panel UI with short-lived owned-wallet session. No receiver registration, delivery, wallet vendor, or production acceptance.'}
with sync_playwright() as playwright:
    browser=playwright.chromium.launch()
    try:
        for width in [320,1440]:
            for theme in ['light','dark']:
                context=browser.new_context(viewport={'width':width,'height':1000},color_scheme=theme,reduced_motion='reduce')
                context.add_init_script(f"localStorage.setItem('shipyard:appearance','{theme}')")
                context.add_cookies([{'name':'shipyard_session','value':session['token'],'url':base,'httpOnly':True,'sameSite':'Lax'}])
                page=context.new_page();errors=[]
                page.on('pageerror',lambda error:errors.append(type(error).__name__))
                response=page.goto(base+'/workspaces',wait_until='domcontentloaded',timeout=120000)
                assert response.status==200
                selector=page.locator('select').filter(has=page.locator(f'option[value="{workflow["workspaceId"]}"]'))
                selector.select_option(workflow['workspaceId'],timeout=60000)
                panel=page.locator('section[aria-labelledby="workspace-notifications-title"]')
                panel.get_by_role('heading',name='Delivery notifications',exact=True).wait_for(timeout=60000)
                panel.get_by_role('heading',name='Recent deliveries',exact=True).wait_for(timeout=60000)
                if panel.get_by_label('HTTPS receiver URL').count():
                    panel.get_by_label('HTTPS receiver URL').wait_for()
                    assert panel.get_by_role('checkbox').count()==4
                    panel.get_by_label('Receiver name').fill('Read-only layout check')
                    panel.get_by_label('HTTPS receiver URL').fill('https://localhost:3443/hooks/layout-check')
                else:
                    panel.get_by_text('Delivery is not configured',exact=True).wait_for()
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                result=page.evaluate("""async()=>({overflow:document.documentElement.scrollWidth>innerWidth,violations:(await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id)})""")
                assert not result['overflow'], 'Notification panel overflow'
                assert not result['violations'],result['violations']
                assert not errors,errors
                page.screenshot(path=str(out/f'{width}-{theme}.png'),full_page=True)
                report['checks'].append({'width':width,'theme':theme,'overflow':False,'axeViolations':[],'pageErrors':[]})
                (out/'report.json').write_text(json.dumps(report,indent=2))
                context.close()
        report['complete']=True
    except Exception as error:
        report['failureType']=type(error).__name__
        report['failure']=re.sub(r'[A-Za-z0-9_-]{43,}','[redacted]',str(error))[:1000]
        raise SystemExit('Notification UI qualification did not pass; inspect the private report.')
    finally:
        (out/'report.json').write_text(json.dumps(report,indent=2));browser.close()
