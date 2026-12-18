"""Exercise reset detection in the real application read flow.

Initial schema, identity, presentation and read use the actual hosted runtime.
Then only the browser's genesis response is changed to model a reset. The check
must fail before a second contract read. No wallet, signature or write is used.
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
    raise RuntimeError('Use the owned local preview.')
OUT = Path('.qualification/environment-reset-browser')
OUT.mkdir(parents=True, exist_ok=True)
address = '0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b'
errors, requests = [], []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='chrome', headless=True)
    context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
    context.route('**/api/analytics/**', lambda route: route.fulfill(status=204, body=''))
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE+'/interact/'+address+'?network=studionet', wait_until='domcontentloaded', timeout=120000)
    expect(page.get_by_role('heading', name='Shipyard Package Qualification', exact=True)).to_be_visible(timeout=120000)
    action = page.get_by_role('button', name='Read test value', exact=True)
    action.click()
    expect(page.get_by_text('Updated from a multi-file package', exact=True)).to_be_visible(timeout=120000)
    def reset_genesis(route):
        body = route.request.post_data_json
        requests.append(body.get('method'))
        if body.get('method') == 'eth_getBlockByNumber' and body.get('params', [None])[0] == '0x0':
            route.fulfill(status=200, content_type='application/json', body=json.dumps({
                'jsonrpc': '2.0', 'id': body.get('id'), 'result': {'hash': '0x'+'f'*64}}))
        else:
            route.continue_()
    page.route('https://studio.genlayer.com/api', reset_genesis)
    action.click()
    expect(page.get_by_text('This environment changed or reset. Reload the application and review its deployment before continuing.', exact=True)).to_be_visible(timeout=120000)
    assert requests and 'eth_getBlockByNumber' in requests, requests
    assert all(not method.startswith('gen_') for method in requests), requests
    expect(page.get_by_text('Updated from a multi-file package', exact=True)).to_have_count(0)
    assert not errors, errors
    page.screenshot(path=str(OUT/'blocked-read.png'), full_page=True, animations='disabled')
    context.close()
    browser.close()
(OUT/'report.json').write_text(json.dumps({'complete': True, 'address': address,
    'realInitialRead': True, 'simulatedGenesisChangeBlocked': True, 'requestsAfterChange': requests,
    'pageErrors': errors, 'scope': 'Actual initial runtime and presentation; simulated browser genesis reset; no signature or chain mutation.'}, indent=2))
print(json.dumps({'complete': True, 'resetReadBlocked': True}))
