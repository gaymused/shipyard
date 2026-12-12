"""Use an already-recorded real package through public discovery and read forms.

Only public reads and isolated browser preferences are used. No connector,
signature, new transaction, source publication, or paid generation is requested.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE=os.environ.get('SHIPYARD_PREVIEW_URL','http://localhost:3012').rstrip('/')
OUT=Path('.qualification/discovery-journey')
OUT.mkdir(parents=True,exist_ok=True)
address=json.loads(Path('.qualification/package-execution.json').read_text())['deployment']['transaction']['contractAddress'].lower()
errors,checks=[],[]
with sync_playwright() as playwright:
    browser=playwright.chromium.launch(channel='chrome',headless=True)
    for width in [1440,390]:
        context=browser.new_context(viewport={'width':width,'height':1000 if width==1440 else 844},reduced_motion='reduce')
        page=context.new_page()
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.goto(BASE+'/registry',wait_until='domcontentloaded',timeout=120000)
        page.get_by_label('Environment',exact=True).select_option('studionet')
        page.get_by_label('Application name or address',exact=True).fill('Shipyard Package Qualification')
        page.get_by_label('Order results',exact=True).select_option('name')
        card=page.locator('article').filter(has_text=address)
        expect(card).to_have_count(1,timeout=120000)
        expect(card.locator('.sy-badge-success')).to_contain_text('Deployment confirmed',timeout=120000)
        card.get_by_role('link',name='Open current contract').click()
        page.get_by_label('Find a public method',exact=True).wait_for(timeout=120000)
        assert address in page.url and 'network=studionet' in page.url
        expect(page.get_by_role('heading',name='Shipyard Package Qualification',exact=True)).to_be_visible(timeout=120000)
        page.get_by_role('button',name='Read test value',exact=True).click()
        expect(page.get_by_text('Updated from a multi-file package',exact=True)).to_be_visible(timeout=120000)
        page.get_by_text('Configure application information and actions',exact=True).click()
        expect(page.get_by_role('button',name='Save application information',exact=True)).to_be_disabled()
        page.get_by_role('button',name='Read current value',exact=True).click()
        expect(page.get_by_text('Updated from a multi-file package',exact=True)).to_be_visible(timeout=120000)
        page.get_by_role('tab',name='Write (1)',exact=True).click()
        panel=page.locator('[role=tabpanel]:visible')
        expect(panel.get_by_role('heading',name='set_prefix',exact=True)).to_be_visible()
        expect(panel.get_by_label('prefix',exact=True)).to_be_visible()
        expect(panel.get_by_role('button',name='Connect wallet',exact=True)).to_be_visible()
        expect(panel.get_by_role('button',name='Review write',exact=True)).to_have_count(0)
        page.get_by_label('Find a public method',exact=True).fill('missing-method')
        expect(panel.get_by_text('No matching methods',exact=True)).to_be_visible()
        page.get_by_label('Find a public method',exact=True).fill('')
        page.get_by_role('tab',name='Read (1)',exact=True).click()
        for theme in ['light','dark']:
            page.get_by_label('Appearance',exact=True).select_option(theme)
            page.wait_for_function("document.fonts.status==='loaded'")
            page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
            result=page.evaluate("async () => ({overflow:document.documentElement.scrollWidth>innerWidth,report:await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})})")
            (OUT/f'axe-{width}-{theme}.json').write_text(json.dumps(result,indent=2))
            assert not result['overflow'] and not result['report']['violations'],(width,theme)
            page.evaluate('window.scrollTo(0,0)')
            page.screenshot(path=str(OUT/f'contract-{width}-{theme}.png'),full_page=True,animations='disabled')
            checks.append({'width':width,'theme':theme,'result':'passed'})
        context.close()
    assert not errors,errors
    browser.close()
(OUT/'report.json').write_text(json.dumps({'complete':True,'address':address,'checks':checks,'pageErrors':errors,'scope':'Existing confirmed discovery record, actual runtime read, write connection boundary, empty method search, and four accessibility scans; no wallet or new submission'},indent=2))
print(json.dumps({'complete':True,'checks':len(checks)}))
