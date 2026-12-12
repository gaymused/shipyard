"""Check system appearance, narrow layout, accessibility and keyboard focus.

Use isolated browser stores against the local preview. Run serially after other
live RPC qualification: some routes obtain actual environment capabilities.
This is selected automated acceptance, not full WCAG or keyboard certification.
"""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012').rstrip('/')
if urlsplit(BASE).hostname not in ('localhost', '127.0.0.1', '::1'):
    raise RuntimeError('Use an owned local preview.')
ROUTES = os.environ.get('SHIPYARD_CHECK_ROUTES', '/dashboard,/settings,/registry,/builders,/builders/0x95ee422a194B2aD0E493Ed1E3AecB94f8a034dDc,/history,/deploy,/deploy/package,/templates,/compare,/handoff,/admin,/skills,/blog,/blog/package-contracts,/privacy,/terms,/design-system,/interact/invalid,/interact/0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b?network=studionet').split(',')
OUT = Path('.qualification/system-appearance')
OUT.mkdir(parents=True, exist_ok=True)
checks, errors = [], []

def save(complete=False):
    (OUT/'report.json').write_text(json.dumps({'complete': complete, 'checks': checks,
        'pageErrors': errors, 'scope': 'System preference initialization/change/reload, selected keyboard focus, 320/1440 layout and main-content axe checks.'}, indent=2))

save()
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='chrome', headless=True)
    for width in (320, 1440):
        context = browser.new_context(viewport={'width': width, 'height': 900},
            color_scheme='light', reduced_motion='reduce')
        context.add_init_script("""localStorage.setItem('shipyard:appearance','system');
          window.shipyardInitialThemes=[];
          new MutationObserver(() => {
            const value=document.documentElement?.dataset.theme;
            if(value && window.shipyardInitialThemes.length<10 &&
               window.shipyardInitialThemes.at(-1)!==value)window.shipyardInitialThemes.push(value);
          }).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['data-theme']});""")
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        for route in ROUTES:
            page.emulate_media(color_scheme='light')
            response = page.goto(BASE+route, wait_until='domcontentloaded', timeout=120000)
            assert response.status == 200, (route, response.status)
            page.locator('#app-main').wait_for(timeout=60000)
            page.wait_for_function("document.documentElement.dataset.theme==='light'")
            if route == '/deploy':
                page.get_by_role('tab', name='Draft with AI', exact=True).focus()
                page.keyboard.press('Enter')
                expect(page.get_by_label('Generation model', exact=True)).to_have_value(
                    os.environ.get('SHIPYARD_EXPECTED_DEFAULT_MODEL', 'meta/muse-ember-1.1:free'))
                page.get_by_label('What should this contract do?', exact=True).fill('Create a bounded counter.')
                expect(page.get_by_role('button', name='Generate a draft', exact=True)).to_be_disabled()
            for theme in ('light', 'dark'):
                page.emulate_media(color_scheme=theme)
                page.wait_for_function("document.documentElement.dataset.theme==='"+theme+"'")
                page.evaluate('document.fonts.ready')
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                result = page.evaluate("""async () => ({overflow:document.documentElement.scrollWidth>innerWidth,
                  theme:document.documentElement.dataset.theme,
                  report:await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})})""")
                assert not result['overflow'], (route, width, theme, 'horizontal overflow')
                assert not result['report']['violations'], (route, width, theme, [item['id'] for item in result['report']['violations']])
                focused = []
                page.evaluate('document.activeElement?.blur()')
                for _ in range(8):
                    page.keyboard.press('Tab')
                    focus = page.evaluate("""() => {
                      const element=document.activeElement;
                      if(!element || ['BODY','HTML'].includes(element.tagName))return null;
                      const rect=element.getBoundingClientRect(),style=getComputedStyle(element);
                      return {tag:element.tagName,visible:rect.width>0&&rect.height>0&&style.visibility==='visible'&&style.display!=='none'};
                    }""")
                    if focus:
                        assert focus['visible'], (route, width, theme, 'hidden keyboard focus')
                        focused.append(focus['tag'])
                checks.append({'route': route, 'width': width, 'systemPreference': theme,
                    'keyboardFocusStops': focused, 'overflow': False, 'axeViolations': []})
                save()
            page.reload(wait_until='domcontentloaded', timeout=120000)
            page.wait_for_function("document.documentElement.dataset.theme==='dark'")
            initial = page.evaluate('window.shipyardInitialThemes')
            assert initial and initial[0] == 'dark', (route, width, 'incorrect initial dark preference', initial)
        context.close()
    browser.close()
assert not errors, errors
save(True)
print(json.dumps({'complete': True, 'checks': len(checks)}))
