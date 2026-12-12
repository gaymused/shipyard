import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

os.chdir(Path(__file__).resolve().parents[1])
preview_url = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012').rstrip('/')
browser_channel = os.environ.get('SHIPYARD_BROWSER_CHANNEL', 'chrome')
results = []
errors = []
accessibility = []
out = Path('.qualification/design')
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(channel=browser_channel, headless=True)
    for width in [1440, 390]:
        context = browser.new_context(viewport={'width': width, 'height': 1000 if width == 1440 else 844}, color_scheme='dark', reduced_motion='reduce')
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        for route in ['/', '/design-system']:
            print(f'Checking {route} at {width}px', flush=True)
            page.goto(preview_url + route, wait_until='domcontentloaded', timeout=120000)
            if route == '/':
                page.wait_for_function("document.querySelector('.landing-reference')?.dataset.ready === 'true'", timeout=60000)
                page.locator('#landing-contract').fill('invalid')
                page.get_by_role('button', name='OPEN CONTRACT', exact=False).click()
                page.get_by_role('alert').filter(has_text='Enter a valid').wait_for()
                page.locator('#landing-contract').fill('')
            else:
                page.get_by_label('Appearance', exact=True).select_option('light')
                page.wait_for_function("document.documentElement.dataset.theme === 'light'")
                page.get_by_role('button', name='Open review', exact=True).click()
                page.get_by_role('dialog', name='Review an action').wait_for(state='visible')
                page.keyboard.press('Escape')
                page.get_by_role('dialog', name='Review an action').wait_for(state='hidden')
                assert page.get_by_role('button', name='Open review', exact=True).evaluate('(el) => el === document.activeElement')
                page.get_by_role('tab', name='Discover', exact=True).focus()
                page.keyboard.press('ArrowRight')
                assert page.get_by_role('tab', name='Application', exact=True).get_attribute('aria-selected') == 'true'
                page.get_by_role('button', name='Review transaction study', exact=True).click()
                page.get_by_role('dialog', name='Review transaction', exact=True).wait_for()
                page.keyboard.press('Escape')
                page.get_by_role('dialog', name='Review transaction', exact=True).wait_for(state='hidden')
            for theme in ['light', 'dark', 'system']:
                page.get_by_label('Appearance', exact=True).select_option(theme)
                page.wait_for_function("document.documentElement.dataset.theme === '" + ('light' if theme == 'light' else 'dark') + "'")
                # Fresh document prevents accessibility-engine style caches from
                # attributing the preceding theme's colors to the current theme.
                page.reload(wait_until='domcontentloaded', timeout=120000)
                page.wait_for_function("!document.querySelector('select[aria-label=Appearance]').disabled", timeout=60000)
                if route == '/':
                    page.wait_for_function("document.querySelector('.landing-reference')?.dataset.ready === 'true'", timeout=60000)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Overflow {width} {route} {theme}'
                assert chr(0x2014) not in page.locator('body').inner_text()
                expected = 'light' if theme == 'light' else 'dark'
                assert page.locator('html').get_attribute('data-theme') == expected
                name = 'landing' if route == '/' else 'foundation'
                page.evaluate('window.scrollTo(0,0); document.activeElement?.blur()')
                if theme != 'system':
                    page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                    report = page.evaluate("async () => await axe.run('#app-main', {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})")
                    accessibility.append({'route':route,'width':width,'theme':theme,'violations':report['violations'],'incomplete':report['incomplete']})
                    Path('.qualification/design/accessibility-check.json').write_text(json.dumps(accessibility, indent=2))
                    print(json.dumps({'route':route,'width':width,'theme':theme,'violations':[v['id'] for v in report['violations']]}), flush=True)
                page.screenshot(path=str(out / f'{name}-{width}-{theme}.png'), full_page=True)
                results.append({'route': route, 'width': width, 'appearance': theme, 'resolved': expected, 'overflow': False})
            if width == 390 and route == '/':
                page.locator('#menuBtn').click()
                page.locator('#menuOverlay').wait_for(state='visible')
                page.keyboard.press('Escape')
                page.locator('#menuOverlay').wait_for(state='hidden')
            page.reload(wait_until='domcontentloaded', timeout=120000)
            page.wait_for_function("!document.querySelector('select[aria-label=Appearance]').disabled", timeout=60000)
            assert page.get_by_label('Appearance', exact=True).input_value() == 'system'
        context.close()
    browser.close()
assert not errors, errors
Path('.qualification/design/browser-check.json').write_text(json.dumps({'checks': results, 'pageErrors': errors}, indent=2))
Path('.qualification/design/accessibility-check.json').write_text(json.dumps(accessibility, indent=2))
print(json.dumps({'checks': len(results), 'pageErrors': errors}))
print(json.dumps([{'route':item['route'],'width':item['width'],'theme':item['theme'],'violations':[{'id':v['id'],'nodes':len(v['nodes'])} for v in item['violations']]} for item in accessibility]))
assert all(not item['violations'] for item in accessibility), 'Automated accessibility violations require review; see the saved report.'
