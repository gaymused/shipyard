"""Check the migrated app routes against the running local preview."""
import json
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012').rstrip('/')
ROUTES = os.environ.get('SHIPYARD_CHECK_ROUTES','/dashboard,/settings,/registry,/builders,/history,/deploy,/interact/invalid').split(',')
output = Path(os.environ.get('SHIPYARD_CHECK_OUTPUT', '.qualification/app-design'))
output.mkdir(parents=True, exist_ok=True)
results = []
errors = []
(output/'checks.json').write_text(json.dumps({'checks':results,'pageErrors':errors,'complete':False},indent=2))
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='chrome', headless=True)
    for width in [int(value) for value in os.environ.get('SHIPYARD_CHECK_WIDTHS','1440,390').split(',')]:
        context = browser.new_context(viewport={'width':width,'height':1000 if width==1440 else 844},reduced_motion='reduce',color_scheme='dark')
        context.add_init_script("localStorage.setItem('shipyard:appearance','light')")
        page = context.new_page()
        page.on('pageerror',lambda error: errors.append(str(error)))
        for route in ROUTES:
            print(f'Checking {route} at {width}px', flush=True)
            response = page.goto(BASE+route,wait_until='domcontentloaded',timeout=120000)
            page.locator('h1').wait_for(timeout=60000)
            page.get_by_label('Appearance',exact=True).wait_for()
            page.wait_for_function("document.querySelector('select[aria-label=Appearance]') && !document.querySelector('select[aria-label=Appearance]').disabled",timeout=120000)
            page.wait_for_function("document.fonts.status === 'loaded'", timeout=120000)
            for theme in ['light','dark']:
                page.get_by_label('Appearance',exact=True).select_option(theme)
                page.wait_for_function("document.documentElement.dataset.theme === '"+theme+"'")
                page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
                report = page.evaluate("async () => await axe.run('#app-main', {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})")
                overflow = page.evaluate('document.documentElement.scrollWidth > innerWidth')
                result={'route':route,'width':width,'theme':theme,'status':response.status,'overflow':overflow,'violations':report['violations']}
                results.append(result)
                print(json.dumps({'route':route,'width':width,'theme':theme,'status':response.status,'overflow':overflow,'violations':[item['id'] for item in report['violations']]}),flush=True)
                (output/'checks.json').write_text(json.dumps({'checks':results,'pageErrors':errors},indent=2))
                page.screenshot(path=str(output/(re.sub('[^a-zA-Z0-9-]+','-',route.strip('/'))+f'-{width}-{theme}.png')),full_page=True,timeout=120000,animations='disabled')
        context.close()
    browser.close()
assert not errors,errors
assert all(item['status']==200 and not item['overflow'] and not item['violations'] for item in results),'Review .qualification/app-design/checks.json'
(output/'checks.json').write_text(json.dumps({'checks':results,'pageErrors':errors,'complete':True},indent=2))
