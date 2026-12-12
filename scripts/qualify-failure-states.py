"""Exercise failed service boundaries in the real UI without writes or signatures."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
os.chdir(root)
base = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012').rstrip('/')
out = root / '.qualification' / 'failure-states'
out.mkdir(parents=True, exist_ok=True)
cases = [
    ('/registry', '/api/registry', 'Discovery could not load'),
    ('/builders', '/api/builders', 'Directory could not load'),
    ('/builders/0x95ee422a194B2aD0E493Ed1E3AecB94f8a034dDc', '/api/builders/', 'Profile could not load'),
    ('/admin', '/api/admin/analytics', 'Administration unavailable'),
    ('/interact/0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b?network=studionet', '/api/applications', 'Application information unavailable'),
    ('/interact/0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b?network=studionet', 'rpc', 'Current contract schema unavailable'),
    ('/handoff', None, 'Invalid handoff request'),
]
checks, errors = [], []

def save(complete=False):
    (out / 'report.json').write_text(json.dumps({'complete': complete, 'checks': checks, 'pageErrors': errors,
        'scope': 'Deliberate HTTP failures and invalid handoff; real rendered error states, keyboard navigation, reduced motion, and main-content axe scans. No wallet or broadcast.'}, indent=2), encoding='utf-8')

save()
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    for width in (320, 1440):
        for theme in ('light', 'dark'):
            for path, boundary, message in cases:
                context = browser.new_context(viewport={'width': width, 'height': 1000}, color_scheme=theme, reduced_motion='reduce')
                context.add_init_script(f"localStorage.setItem('shipyard:appearance', '{theme}')")
                page = context.new_page()
                page.on('pageerror', lambda error: errors.append(str(error)))
                failed_requests = []
                def unavailable(route):
                    target = urlsplit(route.request.url)
                    fail = (boundary == 'rpc' and target.hostname == 'studio.genlayer.com') or (boundary and boundary != 'rpc' and target.path.startswith(boundary))
                    if fail:
                        failed_requests.append(route.request.url)
                        route.fulfill(status=503, content_type='application/json', body=json.dumps({'error': 'Qualification service outage'}))
                    else:
                        route.continue_()
                page.route('**/*', unavailable)
                response = page.goto(base + path, wait_until='domcontentloaded', timeout=120000)
                assert response.status == 200
                expect(page.get_by_text(message, exact=True)).to_be_visible(timeout=120000)
                page.wait_for_function("document.fonts.status === 'loaded' && !document.querySelector('select[aria-label=Appearance]')?.disabled", timeout=120000)
                assert page.evaluate('document.documentElement.dataset.theme') == theme
                assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
                assert chr(0x2014) not in page.locator('body').inner_text()
                if boundary == '/api/applications':
                    before_retry = len(failed_requests)
                    page.get_by_role('button', name='Retry application information', exact=True).click()
                    expect(page.get_by_text(message, exact=True)).to_be_visible(timeout=120000)
                    assert len(failed_requests) > before_retry, 'Retry did not request application information again'
                # Reach and activate an actual shell navigation link using only
                # keyboard events. No element.focus() or pointer click is used.
                reached = False
                for _ in range(35):
                    page.keyboard.press('Tab')
                    if page.evaluate("document.activeElement?.matches('summary') && document.activeElement.textContent.includes('Navigate Shipyard')"):
                        page.keyboard.press('Enter')
                    if page.evaluate("document.activeElement?.getAttribute('href') === '/settings'"):
                        reached = True
                        break
                assert reached, ('Settings not reachable by keyboard', path, width, theme)
                focus = page.evaluate("({width:getComputedStyle(document.activeElement).outlineWidth,style:getComputedStyle(document.activeElement).outlineStyle})")
                assert focus['width'] != '0px' and focus['style'] != 'none'
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                report = page.evaluate("async () => await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})")
                assert not report['violations'], [(item['id'], item['nodes']) for item in report['violations']]
                page.keyboard.press('Enter')
                page.wait_for_url(base + '/settings', timeout=120000)
                expect(page.get_by_role('heading', level=1)).to_be_visible()
                checks.append({'path': path, 'width': width, 'theme': theme, 'error': message, 'keyboardNavigation': True, 'focusVisible': True, 'violations': []})
                save()
                print(json.dumps(checks[-1]), flush=True)
                context.close()
    browser.close()
assert not errors, errors
save(True)
