"""Read-only workspace operations layouts, export and manual deployment probe.

UI uses an owned short-lived fixture; real SIWE and publisher mutations are
qualified by the separate hosted incident workflow. No new chain action runs.
"""
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

base=os.environ.get('SHIPYARD_PREVIEW_URL','http://localhost:3014')
if urlsplit(base).hostname not in ['localhost','127.0.0.1']:raise RuntimeError('Use the owned local preview.')
session=json.loads(Path('.qualification/workspace-browser-session.json').read_text())
workflow=json.loads(Path('.qualification/phase8-operations-live.json').read_text())
out=Path('.qualification/workspace-operations-ui');out.mkdir(parents=True,exist_ok=True)
report={'complete':False,'checks':[],'scope':'Owned browser with short-lived UI session. Read-only history exports and one manual RPC probe; actual SIWE and publisher incident workflow qualified separately. No wallet signing, broadcast, notification or paid model call.'}
with sync_playwright() as playwright:
    browser=playwright.chromium.launch()
    try:
        for width in [320,1440]:
            for theme in ['light','dark']:
                context=browser.new_context(viewport={'width':width,'height':1000},color_scheme=theme,reduced_motion='reduce',accept_downloads=True)
                context.add_init_script(f"localStorage.setItem('shipyard:appearance','{theme}')")
                context.add_cookies([{'name':'shipyard_session','value':session['token'],'url':base,'httpOnly':True,'sameSite':'Lax'}])
                page=context.new_page();errors=[]
                page.on('pageerror',lambda error:errors.append(type(error).__name__))
                response=page.goto(base+'/workspaces',wait_until='domcontentloaded',timeout=120000);assert response.status==200
                selector=page.locator('select').filter(has=page.locator(f'option[value="{workflow["workspaceId"]}"]'))
                selector.select_option(workflow['workspaceId'],timeout=60000)
                incident=page.locator('section[aria-labelledby="workspace-incidents-title"]')
                incident.get_by_text('Recorded write execution failed',exact=True).wait_for(timeout=60000)
                incident.locator('summary').filter(has_text='Report an incident').click()
                incident.get_by_label('Incident title',exact=True).fill('Read-only field validation')
                incident.get_by_label('Description',exact=True).fill('Layout check only. No report submitted.')
                incident.get_by_role('button',name='Open incident history',exact=True).first.click()
                history=page.locator('section[aria-label="Incident history"]')
                history.get_by_text('incident.updated',exact=True).first.wait_for(timeout=60000)
                overview=page.locator('section[aria-labelledby="workspace-operations-title"]')
                overview.get_by_text('Recorded fee settlement',exact=True).wait_for(timeout=60000)
                if width==1440 and theme=='light':
                    probe=page.locator('section[aria-labelledby="workspace-health-title"]')
                    with page.expect_response(lambda response:'/api/workspaces/health?' in response.url,timeout=90000) as result:
                        probe.get_by_role('button',name='Inspect current deployment',exact=True).click()
                    assert result.value.status==200
                    health=result.value.json();assert health['status']=='matched',health
                    report['manualHealth']={key:health[key] for key in ['status','environment','source','schema','checkedAt']}
                    audit=page.locator('section[aria-label="Workspace history"]')
                    with page.expect_download(timeout=90000) as download:
                        audit.get_by_role('button',name='Start history export',exact=True).click()
                    artifact=out/'audit-export.json';download.value.save_as(artifact)
                    exported=json.loads(artifact.read_text())
                    assert exported['workspaceId']==workflow['workspaceId'] and exported['completeThroughSnapshot'] is True
                    assert len(exported['rows'])>=8 and all('historyId' in row for row in exported['rows'])
                    assert 'nextCursor' not in exported
                    report['export']={'rows':len(exported['rows']),'completeThroughSnapshot':True,'workspaceMatched':True}
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                accessibility=page.evaluate("""async()=>({overflow:document.documentElement.scrollWidth>innerWidth,violations:(await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id)})""")
                assert not accessibility['overflow'],'Workspace operations overflow'
                assert not accessibility['violations'],accessibility['violations']
                assert not errors,errors
                page.screenshot(path=str(out/f'{width}-{theme}.png'),full_page=True)
                report['checks'].append({'width':width,'theme':theme,'incidentHistory':True,'overview':True,'overflow':False,'axeViolations':[],'pageErrors':[]})
                (out/'report.json').write_text(json.dumps(report,indent=2));context.close()
        report['complete']=True
    except Exception as error:
        report['failureType']=type(error).__name__;report['failure']=re.sub(r'[A-Za-z0-9_-]{43,}','[redacted]',str(error))[:1200]
        page.screenshot(path=str(out/'failure.png'),full_page=True)
        raise SystemExit('Workspace operations UI did not pass; inspect its private report.')
    finally:
        (out/'report.json').write_text(json.dumps(report,indent=2));browser.close()
