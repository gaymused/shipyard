"""Exercise non-signing app workflows against an explicitly running preview.

Uses isolated browser storage. Does not generate AI output, submit transactions,
or run administrator maintenance. Credentials, if present, are never logged.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012').rstrip('/')
OUT = Path('.qualification/workflows')
OUT.mkdir(parents=True, exist_ok=True)
checks = []
errors = []
(OUT / 'checks.json').write_text(json.dumps({'checks': checks, 'pageErrors': errors, 'complete': False}, indent=2))


def record(name):
    checks.append(name)
    print(name, flush=True)
    (OUT / 'checks.json').write_text(json.dumps({'checks': checks, 'pageErrors': errors}, indent=2))


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='chrome', headless=True)
    context = browser.new_context(viewport={'width': 1440, 'height': 1000}, color_scheme='dark', reduced_motion='reduce')
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(30000)

    def visit(route):
        response = page.goto(BASE + route, wait_until='domcontentloaded', timeout=120000)
        assert response.status == 200, (route, response.status)
        page.locator('h1').wait_for()
        page.wait_for_function("document.querySelector('select[aria-label=Appearance]') && !document.querySelector('select[aria-label=Appearance]').disabled", timeout=120000)

    visit('/settings')
    appearance = page.get_by_label('Appearance', exact=True)
    appearance.select_option('system')
    page.wait_for_function("document.documentElement.dataset.theme === 'dark'")
    page.emulate_media(color_scheme='light')
    page.wait_for_function("document.documentElement.dataset.theme === 'light'")
    page.reload(wait_until='domcontentloaded')
    expect(appearance).to_have_value('system')
    record('System appearance follows the browser and persists after reload')

    page.get_by_label('Transaction archive', exact=True).set_input_files({
        'name': 'invalid.json', 'mimeType': 'application/json', 'buffer': b'{"unexpected":true}'
    })
    expect(page.get_by_text('Archive could not be imported', exact=True)).to_be_visible()
    expect(page.get_by_role('button', name='Import these references', exact=True)).to_have_count(0)
    record('Invalid archives show an error and cannot be imported')
    with page.expect_download() as download:
        page.get_by_role('button', name='Export transaction archive', exact=True).click()
    artifact = download.value
    artifact.save_as(OUT / 'empty-browser-archive.json')
    assert 'private' not in (OUT / 'empty-browser-archive.json').read_text().lower()
    record('Browser transaction archive downloads from isolated storage')

    visit('/templates')
    page.get_by_label('Find an example', exact=True).fill('Sports')
    expect(page.locator('.sy-catalog-grid article')).to_have_count(1)
    page.get_by_role('button', name='Inspect source', exact=True).click()
    expect(page.locator('.sy-source-preview')).to_contain_text('def __init__(self)')
    page.get_by_role('button', name='Hide source', exact=True).focus()
    page.keyboard.press('Enter')
    expect(page.locator('.sy-source-preview')).to_have_count(0)
    record('Example search, source inspection, and keyboard activation work')
    page.get_by_role('button', name='Prepare in Build', exact=True).click()
    page.wait_for_url('**/deploy', timeout=120000)
    source = page.get_by_label('contract.py', exact=True)
    expect(source).to_contain_text('Sports')
    original = source.input_value()
    source.fill(original + '\n# Browser qualification edit\n')
    expect(source).to_have_value(original + '\n# Browser qualification edit\n')
    record('An example opens in Build and remains editable without loading Monaco')
    editor_resources = page.evaluate("performance.getEntriesByType('resource').filter(r => /monaco|vs\\/loader/.test(r.name)).map(r => r.name)")
    assert not editor_resources, editor_resources
    assert page.locator('.monaco-editor').count() == 0
    record('The default workflow uses a text area and has no Monaco host or CDN requests')
    before_editor = page.evaluate("performance.getEntriesByType('resource').map(r => ({url:r.name,duration:r.duration,transferSize:r.transferSize}))")
    page.get_by_role('button', name='Open code editor', exact=True).click()
    page.locator('.monaco-editor').wait_for(timeout=90000)
    after_editor = page.evaluate("performance.getEntriesByType('resource').map(r => ({url:r.name,duration:r.duration,transferSize:r.transferSize}))")
    (OUT / 'editor-resources.json').write_text(json.dumps({'before':before_editor,'after':after_editor}, indent=2))
    record('Advanced editor mounts on demand; browser resource timings recorded')
    page.get_by_role('button', name='Use text editor', exact=True).click()
    expect(source).to_have_value(original + '\n# Browser qualification edit\n')
    record('Switching back from the code editor preserves exact source')
    page.get_by_role('button', name='Clear source', exact=True).click()
    expect(source).to_have_value('')
    expect(page.get_by_role('button', name='Check runtime schema', exact=True)).to_be_disabled()
    record('Clearing source disables runtime validation')

    visit('/registry')
    page.route('**/api/registry?*', lambda route: route.fulfill(status=503, content_type='application/json', body='{"error":"Qualification unavailable"}'))
    page.reload(wait_until='domcontentloaded')
    expect(page.get_by_role('alert').filter(has_text='Discovery could not load')).to_be_visible(timeout=60000)
    record('Discovery exposes an actionable API failure state')
    page.unroute('**/api/registry?*')

    visit('/admin')
    page.get_by_text('Evidence record maintenance', exact=True).wait_for(timeout=120000)
    expect(page.get_by_text('Public operations dashboard', exact=True)).to_be_visible()
    expect(page.get_by_label('Administrator password', exact=True)).to_have_count(0)
    assert context.request.get(BASE + '/api/admin/analytics?wallet=invalid').status == 200
    record('Operations dashboard and analytics load without cookies, password, or wallet sign-in')
    page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
    admin_checks = []
    for width in [1440, 390]:
        page.set_viewport_size({'width': width, 'height': 1000 if width == 1440 else 844})
        for theme in ['light', 'dark']:
            page.get_by_label('Appearance', exact=True).select_option(theme)
            page.wait_for_function("document.documentElement.dataset.theme === '" + theme + "'")
            report = page.evaluate("async () => await axe.run('#app-main', {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})")
            overflow = page.evaluate('document.documentElement.scrollWidth > innerWidth')
            admin_checks.append({'width': width, 'theme': theme, 'overflow': overflow, 'violations': report['violations']})
            (OUT / 'admin-checks.json').write_text(json.dumps(admin_checks, indent=2))
            assert not overflow and not report['violations'], 'Review public operations accessibility results'
    record('Public operations content passes desktop/mobile theme and axe checks')
    invalid_action = context.request.post(BASE + '/api/admin/records', data={'action':'unsupported'})
    assert invalid_action.status == 400
    record('Public maintenance rejects unsupported actions without requiring sign-in')

    assert not errors, errors
    record('No uncaught page errors during workflow qualification')
    context.close()
    browser.close()
    (OUT / 'checks.json').write_text(json.dumps({'checks': checks, 'pageErrors': errors, 'complete': True}, indent=2))
