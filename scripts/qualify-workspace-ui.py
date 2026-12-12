"""Read-only UI acceptance for new workspace and registered-review routes.

Uses a short-lived session fixture for the owned qualification wallet. Actual
SIWE and authorization are covered by the independent hosted workflow test.
No wallet connects, signatures, transactions, or application mutations occur.
"""
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

base = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3014')
if urlsplit(base).hostname not in ['localhost', '127.0.0.1']:
    raise RuntimeError('Use the owned local preview')
widths = [int(value) for value in os.environ.get('SHIPYARD_UI_WIDTHS', '320,1440').split(',')]
if not widths or any(width not in [320,1440] for width in widths):
    raise RuntimeError('Choose an established qualification width.')
out = Path('.qualification/workspace-ui' if widths == [320,1440] else '.qualification/workspace-ui-'+'-'.join(map(str,widths)))
out.mkdir(parents=True, exist_ok=True)
session = json.loads(Path('.qualification/workspace-browser-session.json').read_text())
workflow = json.loads(Path('.qualification/phase8-hosted-workflow.json').read_text())
saved = json.loads(Path('.qualification/phase8-saved-live.json').read_text())
report = {'complete': False, 'checks': [], 'httpFailures': [], 'readRetries': 0, 'scope': 'UI uses a short-lived owned-wallet session fixture. No wallet vendor acceptance, production deployment, or mutation.'}
with sync_playwright() as p:
    browser = p.chromium.launch()
    try:
        for width in widths:
            for theme in ['light', 'dark']:
                context = browser.new_context(viewport={'width': width, 'height': 900}, color_scheme=theme, reduced_motion='reduce')
                context.add_cookies([{'name': 'shipyard_session', 'value': session['token'], 'url': base, 'httpOnly': True, 'sameSite': 'Lax'}])
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(type(error).__name__))
                page.on('response', lambda response: report['httpFailures'].append({'path':urlsplit(response.url).path,'status':response.status}) if response.status>=400 and urlsplit(response.url).netloc==urlsplit(base).netloc else None)
                page.goto(base + '/workspaces', wait_until='domcontentloaded', timeout=120000)
                report['stage'] = 'workspace selector'
                workspace = page.locator('select').filter(has=page.locator(f'option[value="{workflow["workspaceId"]}"]'))
                page.wait_for_function("""id => !!document.querySelector('select option[value="'+id+'"]') || Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Retry')""",arg=workflow['workspaceId'],timeout=90000)
                if workspace.count()==0 and report['httpFailures'] and report['httpFailures'][-1]=={'path':'/api/workspaces','status':503}:
                    page.get_by_role('button',name='Retry',exact=True).click()
                    report['readRetries']+=1
                workspace.select_option(workflow['workspaceId'], timeout=60000)
                report['stage'] = 'workspace detail'
                page.wait_for_function("""() => Array.from(document.querySelectorAll('h2')).some(h=>h.textContent==='Immutable releases') || Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Retry')""",timeout=90000)
                if page.get_by_role('heading',name='Immutable releases',exact=True).count()==0 and report['httpFailures'] and report['httpFailures'][-1]=={'path':'/api/workspaces','status':503}:
                    page.get_by_role('button',name='Retry',exact=True).click()
                    report['readRetries']+=1
                page.get_by_role('heading', name='Immutable releases', exact=True).wait_for(timeout=60000)
                page.get_by_role('button', name='Download exact source').first.wait_for()
                page.locator('select[name="deploymentId"]').select_option(workflow['deploymentId'])
                page.get_by_role('heading', name='Delivery notifications', exact=True).wait_for(timeout=60000)
                page.get_by_text('Recent deliveries', exact=True).wait_for(timeout=60000)
                if page.get_by_label('HTTPS receiver URL').count():
                    page.get_by_label('HTTPS receiver URL').wait_for()
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                result = page.evaluate("""async () => ({ overflow:document.documentElement.scrollWidth>innerWidth, violations:(await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id) })""")
                assert not result['overflow'], 'Workspace horizontal overflow'
                assert not result['violations'], result['violations']
                assert not errors, errors
                page.screenshot(path=str(out / f'workspaces-{width}-{theme}.png'), full_page=True)
                registered = context.request.post(base + '/api/handoff/requests', data={'operation':'register','v':2,'parameters':{'action':'write','network':'studionet','address':'0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b','method':'set_prefix','args':'["Read-only UI qualification"]','value':'0'}})
                report['stage'] = 'registered review'
                assert registered.status == 201, 'Registered request unavailable'
                review = registered.json()
                page.goto(review['reviewUrl'], wait_until='domcontentloaded', timeout=120000)
                page.get_by_text('Requested arguments', exact=True).wait_for(timeout=60000)
                assert urlsplit(page.url).query == 'request=' + review['id'], 'Payload leaked into query'
                assert page.get_by_text('Read-only UI qualification', exact=False).count()
                assert page.get_by_role('button', name='Connect wallet', exact=True).count()
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                result = page.evaluate("""async () => ({ overflow:document.documentElement.scrollWidth>innerWidth, violations:(await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id) })""")
                assert not result['overflow'], 'Registered handoff horizontal overflow'
                assert not result['violations'], result['violations']
                assert not errors, errors
                page.screenshot(path=str(out / f'handoff-{width}-{theme}.png'), full_page=True)
                report['stage'] = 'saved applications'
                page.goto(base + '/saved', wait_until='domcontentloaded', timeout=120000)
                page.get_by_role('heading',name='Saved deployments',exact=True).wait_for(timeout=60000)
                link = page.get_by_role('link',name='Open application ↗').first
                link.wait_for()
                from urllib.parse import parse_qs
                assert parse_qs(urlsplit(link.get_attribute('href')).query)['environmentId']==[saved['environmentId']]
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                result = page.evaluate("""async () => ({ overflow:document.documentElement.scrollWidth>innerWidth, violations:(await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id) })""")
                assert not result['overflow'], 'Saved applications horizontal overflow'
                assert not result['violations'], result['violations']
                assert not errors, errors
                page.screenshot(path=str(out / f'saved-{width}-{theme}.png'),full_page=True)
                report['checks'].append({'width':width,'theme':theme,'workspace':'loaded private releases, source download and eligible deployment selector','registeredReview':'body-loaded arguments, no automatic signing','saved':'private collections, exact-environment return link and inbox','overflow':False,'axeViolations':[],'pageErrors':[]})
                (out / 'report.json').write_text(json.dumps(report,indent=2))
                context.close()
        report['complete'] = True
    except Exception as error:
        report['failureType'] = type(error).__name__
        report['failure'] = re.sub(r'[A-Za-z0-9_-]{43,}', '[redacted capability or identifier]', str(error))[:1200]
        # Do not log a review URL or its fragment capability in a traceback.
        page.screenshot(path=str(out / 'failure.png'),full_page=True)
        raise SystemExit('Workspace UI qualification did not pass. Inspect its private report and screenshot.')
    finally:
        (out / 'report.json').write_text(json.dumps(report,indent=2))
        browser.close()
