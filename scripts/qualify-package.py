"""Exercise package inspection and schema checks without connecting or signing."""
import hashlib
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012').rstrip('/')
OUT = Path('.qualification/package-browser')
OUT.mkdir(parents=True, exist_ok=True)
checks, errors = [], []

def record(name):
    checks.append(name)
    (OUT/'report.json').write_text(json.dumps({'complete':False,'checks':checks,'pageErrors':errors},indent=2))
    print(name,flush=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='chrome',headless=True)
    context = browser.new_context(viewport={'width':1440,'height':1000},reduced_motion='reduce')
    page = context.new_page()
    page.on('pageerror',lambda error:errors.append(str(error)))
    response = page.goto(BASE+'/deploy',wait_until='domcontentloaded',timeout=120000)
    assert response.status == 200
    page.get_by_role('link',name='Build a multi-file package').click()
    page.get_by_role('heading',name='More than one file.').wait_for(timeout=60000)
    page.wait_for_function("document.querySelector('select[aria-label=Appearance]') && !document.querySelector('select[aria-label=Appearance]').disabled",timeout=120000)
    record('Build links to the package workflow')
    with page.expect_download() as pending:
        page.get_by_role('link',name='Download a working example').click()
    download = pending.value
    saved = OUT/'example.zip'
    download.save_as(saved)
    assert hashlib.sha256(saved.read_bytes()).digest() == hashlib.sha256(Path('tests/fixtures/package-probe.zip').read_bytes()).digest()
    record('Example download preserves the exact reviewed fixture bytes')
    field = page.get_by_label('Contract ZIP package',exact=True)
    field.set_input_files({'name':'invalid.zip','mimeType':'application/zip','buffer':b'not a contract archive'})
    expect(page.get_by_text('Package needs attention',exact=True)).to_be_visible()
    expect(page.get_by_role('button',name='Check package runtime schema',exact=True)).to_have_count(0)
    field.set_input_files(str(saved))
    expect(page.get_by_role('table',name='Exact package contents')).to_be_visible()
    expect(page.get_by_text('Package needs attention',exact=True)).to_have_count(0)
    page.locator('input[value=studionet]').check()
    page.get_by_role('button',name='Check package runtime schema',exact=True).click()
    expect(page.get_by_text('Package schema accepted',exact=True)).to_be_visible(timeout=120000)
    expect(page.get_by_label('prefix',exact=True)).to_have_value('Hello')
    expect(page.get_by_role('button',name='Review package deployment',exact=True)).to_have_count(0)
    record('Invalid archive is rejected, valid bytes load runtime constructor fields, and no unsigned deployment is available')
    for width in [1440,390]:
        page.set_viewport_size({'width':width,'height':1000 if width==1440 else 844})
        for theme in ['light','dark']:
            page.get_by_label('Appearance',exact=True).select_option(theme)
            page.wait_for_function("document.fonts.status === 'loaded'")
            page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
            result=page.evaluate("async () => ({overflow:document.documentElement.scrollWidth>innerWidth,report:await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})})")
            (OUT/f'axe-{width}-{theme}.json').write_text(json.dumps(result,indent=2))
            page.evaluate('window.scrollTo(0,0)')
            page.screenshot(path=str(OUT/f'package-{width}-{theme}.png'),full_page=True,animations='disabled')
            assert not result['overflow'] and not result['report']['violations'],(width,theme,result)
            record(f'Populated package at {width}px in {theme}: no overflow or main-content axe findings')
    page.locator('input[value=studio-dev]').check()
    expect(page.get_by_text('Package schema accepted',exact=True)).to_have_count(0)
    expect(page.get_by_label('prefix',exact=True)).to_have_count(0)
    record('Changing the environment invalidates the previous schema and constructor fields')
    page.get_by_role('link',name='Packaging guide').click()
    expect(page.get_by_role('heading',name='Build and Review a Multi-file Contract Package',exact=True)).to_be_visible()
    assert page.url.endswith('/blog/package-contracts')
    record('Packaging guide resolves in the application')
    assert not errors,errors
    context.close()
    browser.close()
(OUT/'report.json').write_text(json.dumps({'complete':True,'checks':checks,'pageErrors':errors,'scope':'No wallet connection, signature, transaction, or paid generation'},indent=2))
