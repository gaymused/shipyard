"""Read the previously funded Studionet fixture through the actual app UI.

Requires the ignored funded qualification record. Never signs or sends a write.
The fixture's successful write set its value to 42; a reset or later change fails
this check rather than silently substituting a different address or result.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
fixture = json.loads(Path('.qualification/funded-qualification.json').read_text())
assert fixture['network'] == 'studionet'
address = fixture['deployed']['contractAddress']
base = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012').rstrip('/')
errors = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='chrome', headless=True)
    context = browser.new_context(viewport={'width': 1440, 'height': 1000})
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    response = page.goto(f'{base}/interact/{address}?network=studionet', wait_until='domcontentloaded', timeout=120000)
    assert response.status == 200
    method = page.locator('article').filter(has=page.get_by_role('heading', name='get_value', exact=True))
    method.get_by_role('button', name='Read current value', exact=True).wait_for(timeout=120000)
    method.get_by_role('button', name='Read current value', exact=True).click()
    result = method.locator('.sy-read-result pre')
    expect(result).to_be_visible(timeout=60000)
    assert json.loads(result.inner_text()) in (42, '42')
    assert not errors, errors
    Path('.qualification/contract-read.json').write_text(json.dumps({
        'network': 'studionet', 'address': address, 'method': 'get_value',
        'value': result.inner_text(), 'pageErrors': errors, 'signed': False,
    }, indent=2))
    print('The actual contract UI returned the previously confirmed value 42 without wallet connection or source editing.', flush=True)
    context.close()
    browser.close()
