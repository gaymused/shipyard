"""Check the real standard wallet modal on the owned local browser preview.

Does not connect a wallet, sign, or submit a transaction. Pairing secrets are
never written to the report. The live wallet directory is a third-party API.
"""
import asyncio
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, urlencode, urlunsplit
from playwright.async_api import async_playwright


async def main():
    base = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3014')
    if urlsplit(base).hostname not in ['localhost', '127.0.0.1']:
        raise RuntimeError('Use the owned local preview')
    out = Path('.qualification/standard-wallet-modal')
    out.mkdir(parents=True, exist_ok=True)
    report = {'complete': False, 'preview': base, 'cases': []}
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        try:
            for width in [1440, 390]:
                for appearance in ['light', 'dark']:
                    context = await browser.new_context(viewport={'width': width, 'height': 900}, is_mobile=width < 500, color_scheme=appearance)
                    page = await context.new_page()
                    errors = []
                    directory_responses = []
                    directory_urls = []
                    async def directory_response(response):
                        if '/getWallets?' in response.url:
                            directory_urls.append(response.url)
                            try:
                                from urllib.parse import parse_qs
                                params = parse_qs(urlsplit(response.url).query)
                                body = await response.json()
                                directory_responses.append({'status': response.status, 'search': params.get('search'), 'chains': params.get('chains'), 'count': body.get('count'), 'wallets': [{'id': w.get('id'), 'name': w.get('name'), 'mobile_link': w.get('mobile_link')} for w in body.get('data', [])]})
                            except Exception:
                                directory_responses.append({'status': response.status, 'bodyUnavailable': True})
                    page.on('response', directory_response)
                    page.on('pageerror', lambda error: errors.append(str(error)[:500]))
                    await page.goto(base + '/dashboard', wait_until='domcontentloaded', timeout=120000)
                    await page.locator('.wallet-connect').first.wait_for()
                    await page.locator('.wallet-connect').first.click(timeout=90000)
                    modal = page.locator('w3m-modal')
                    await modal.wait_for(timeout=90000)
                    directory = page.get_by_text(re.compile(r'^(Search Wallet|All Wallets)$')).first
                    await directory.wait_for(timeout=60000)
                    await page.get_by_text('Zerion', exact=False).first.wait_for(timeout=60000)
                    await page.get_by_text('Rabby', exact=False).first.wait_for(timeout=60000)
                    await page.get_by_text('Rainbow', exact=False).first.wait_for(timeout=60000)
                    await page.get_by_text('Trust Wallet', exact=False).first.wait_for(timeout=60000)
                    await page.screenshot(path=str(out / f'{width}-{appearance}.png'))
                    await directory.click()
                    search = page.locator('w3m-search-widget input, input[placeholder*="Search"]')
                    await search.first.wait_for(timeout=30000)
                    await search.first.fill('MetaMask')
                    await page.get_by_text('MetaMask', exact=False).first.wait_for(timeout=60000)
                    if width == 1440 and appearance == 'light':
                        url = urlsplit(directory_urls[-1])
                        params = parse_qs(url.query)
                        params.pop('chains', None)
                        params.pop('exclude', None)
                        params.pop('include', None)
                        report['directoryListings'] = {}
                        for name in ['Rabby','Rainbow','Trust Wallet','Coinbase Wallet']:
                            params['search'] = [name]
                            result = await page.request.get(urlunsplit((url.scheme,url.netloc,url.path,urlencode(params,doseq=True),'')))
                            assert result.ok, 'The official wallet directory could not be queried.'
                            raw = await result.json()
                            report['directoryListings'][name] = [{k:w.get(k) for k in ['id','name','mobile_link','desktop_link','image_id','homepage']} for w in raw.get('data', [])]
                        (out / 'directory-listings.json').write_text(json.dumps(report['directoryListings'],indent=2))
                    report['cases'].append({'width': width, 'appearance': appearance, 'featured': ['MetaMask','Zerion','Rabby','Rainbow','Trust Wallet'], 'directorySearch': 'MetaMask found', 'pageErrors': errors})
                    assert not errors, errors
                    await context.close()
                    (out / 'report.json').write_text(json.dumps(report, indent=2))
            report['complete'] = True
        except Exception as error:
            report['error'] = str(error)[:1500]
            report['pageErrors'] = errors
            report['directoryResponses'] = directory_responses
            report['modalText'] = await modal.evaluate("el => { const text=e=>Array.from(e.childNodes).map(n=>n.nodeType===3?n.textContent:n.nodeType===1?text(n)+(n.shadowRoot?text(n.shadowRoot):''):'').join(' ');return text(el) }")
            await page.screenshot(path=str(out / 'failure.png'))
            raise
        finally:
            (out / 'report.json').write_text(json.dumps(report, indent=2))
            await browser.close()


if __name__ == '__main__':
    asyncio.run(main())
