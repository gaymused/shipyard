"""Read-only publishing review and pinned-release use in the owned local preview."""
import json
import os
import re
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from playwright.sync_api import sync_playwright

base = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3014')
if urlsplit(base).hostname not in ['localhost', '127.0.0.1']:
    raise RuntimeError('Use the owned local preview.')
fixture = json.loads(Path('.qualification/phase8-release-actions-live.json').read_text())
session = json.loads(Path('.qualification/release-actions-browser-session.json').read_text())
out = Path('.qualification/release-actions-ui')
out.mkdir(parents=True, exist_ok=True)
report = {'complete': False, 'checks': [], 'scope': 'Actual short-lived SIWE session from the owned API qualification. Read-only form review and existing contract read. No publication, wallet connection, chain write, paid model call or production deployment.'}
with sync_playwright() as p:
    browser = p.chromium.launch()
    try:
        for width in [320, 1440]:
            for theme in ['light', 'dark']:
                context = browser.new_context(viewport={'width': width, 'height': 900}, color_scheme=theme, reduced_motion='reduce')
                context.add_cookies([{'name': name, 'value': value, 'url': base, 'httpOnly': True, 'sameSite': 'Lax'}
                    for part in session['cookie'].split('; ') for name, _, value in [part.partition('=')]])
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(type(error).__name__))
                response = page.goto(base + '/workspaces', wait_until='domcontentloaded', timeout=120000)
                assert response.status == 200
                page.locator('select').filter(has=page.locator(f'option[value="{fixture["workspaceId"]}"]')).select_option(fixture['workspaceId'], timeout=60000)
                page.locator('select[name="deploymentId"]').select_option(fixture['deploymentId'], timeout=60000)
                page.locator('select[name="previousReleaseId"]').select_option(fixture['releaseId'])
                page.get_by_text('Review the release transition', exact=True).wait_for(timeout=30000)
                review = page.locator('[aria-label="Release action configuration"]')
                checkbox = review.get_by_role('checkbox')
                checkbox.wait_for(timeout=60000)
                assert review.get_by_text('Configuration revision ' + str(fixture['presentationRevision']), exact=False).count() == 1
                checkbox.check()
                assert page.get_by_role('button', name='Publish release', exact=True).is_enabled()
                checkbox.uncheck()
                failed = json.loads(Path('.qualification/funded-qualification.json').read_text())['failed']['hash']
                observation = page.locator('li').filter(has=page.get_by_text(failed, exact=True))
                observation.get_by_role('button', name='Check current recovery', exact=True).click()
                observation.get_by_text('The current protocol state is terminal.', exact=False).wait_for(timeout=90000)
                # Do not submit the form; actual publication was qualified separately.
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                publishing = page.evaluate("""async()=>({overflow:document.documentElement.scrollWidth>innerWidth,violations:(await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id)})""")
                assert not publishing['overflow'] and not publishing['violations'], publishing
                page.screenshot(path=str(out / f'{width}-{theme}-review.png'), full_page=True)
                release_query = urlencode({'workspaceId': fixture['workspaceId'], 'releaseId': fixture['releaseId']})
                snapshot = context.request.get(base + '/api/workspaces/releases?' + release_query)
                assert snapshot.status == 200
                data = snapshot.json()
                action = next(action for action in data['presentation']['presentation']['actions'] if action['method'] == 'get_value')
                target_query = urlencode({'network': 'studionet', 'environmentId': fixture['environmentId'], 'workspaceId': fixture['workspaceId'], 'releaseId': fixture['releaseId'], 'from': 'workspaces'})
                page.goto(base + '/interact/' + fixture['address'] + '?' + target_query, wait_until='domcontentloaded', timeout=120000)
                application = page.locator('section[aria-label="Application details"]')
                application.get_by_text('Actions and examples are preserved from configuration revision', exact=False).wait_for(timeout=90000)
                assert application.get_by_text('Configure application information and actions', exact=True).count() == 0
                application.get_by_role('button', name=action['label'], exact=True).click()
                application.locator('.sy-read-result pre').get_by_text('42', exact=True).wait_for(timeout=60000)
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                opened = page.evaluate("""async()=>({overflow:document.documentElement.scrollWidth>innerWidth,violations:(await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id)})""")
                assert not opened['overflow'] and not opened['violations'], opened
                assert not errors, errors
                page.screenshot(path=str(out / f'{width}-{theme}-release.png'), full_page=True)
                report['checks'].append({'width': width, 'theme': theme, 'reviewedRevision': fixture['presentationRevision'], 'promotionReview': True, 'freshTerminalRecovery': True, 'pinnedRelease': True, 'readValue': 42, 'overflow': False, 'axeViolations': [], 'pageErrors': []})
                (out / 'report.json').write_text(json.dumps(report, indent=2))
                context.close()
        report['complete'] = True
    except Exception as error:
        report['failureType'] = type(error).__name__
        report['failure'] = re.sub(r'[A-Za-z0-9_-]{43,}', '[redacted]', str(error))[:1200]
        page.screenshot(path=str(out / 'failure.png'), full_page=True)
        raise SystemExit('Release action UI did not pass; inspect its private report.')
    finally:
        (out / 'report.json').write_text(json.dumps(report, indent=2))
        browser.close()
