"""Check public-to-app navigation in the owned preview without wallet actions."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright


async def main():
    base = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3014')
    if urlsplit(base).hostname not in ['localhost', '127.0.0.1']:
        raise RuntimeError('Use the owned local preview.')
    report = {'complete': False, 'checks': [], 'scope': 'Owned browser preview; no wallet connection, signature or broadcast.'}
    out = Path('.qualification/public-boundary.json')
    out.write_text(json.dumps(report, indent=2))
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch()
        try:
            for theme in ['light', 'dark']:
                context = await browser.new_context(viewport={'width': 1440, 'height': 1000})
                await context.add_init_script(f"localStorage.setItem('shipyard:appearance', '{theme}')")
                page = await context.new_page()
                errors, requests = [], []
                page.on('pageerror', lambda error: errors.append(str(error)[:300]))
                page.on('request', lambda request: requests.append(urlsplit(request.url).path))
                for route in ['/', '/blog', '/privacy', '/terms']:
                    report['stage'] = theme+' '+route
                    out.write_text(json.dumps(report, indent=2))
                    response = await page.goto(base+route, wait_until='networkidle', timeout=90000)
                    assert response.status == 200
                    await page.locator('h1').first.wait_for()
                    assert await page.locator('html').get_attribute('data-theme') == theme
                    assert await page.locator('main#app-main').count() == 1
                    assert await page.locator('.wallet-connect').count() == 0
                assert '/api/auth/session' not in requests, 'Public reading initialized signing state.'
                assert not errors, errors
                report['stage'] = theme+' application navigation'
                out.write_text(json.dumps(report, indent=2))
                # PublicFrame uses Next links; this checks client navigation into
                # and back out of the lazy application provider boundary.
                await page.locator('a[href="/dashboard"]').first.click()
                await page.wait_for_url('**/dashboard', timeout=90000)
                await page.locator('.wallet-connect').first.wait_for()
                await page.wait_for_function("document.querySelector('.wallet-connect')?.disabled === false")
                assert await page.locator('main#app-main').count() == 1
                await page.locator('a[href="/workspaces"]').first.click()
                await page.wait_for_url('**/workspaces', timeout=90000)
                await page.get_by_role('heading', name='Work that lasts.').wait_for()
                await page.locator('.sy-shell-header a[href="/"]').click()
                await page.wait_for_url(base+'/', timeout=90000)
                assert await page.locator('.wallet-connect').count() == 0
                assert not errors, errors
                report['checks'].append({'theme': theme, 'publicRoutes': 4, 'clientNavigation': 'terms to dashboard to workspaces to landing', 'pageErrors': errors})
                out.write_text(json.dumps(report, indent=2))
                await context.close()
            report['complete'] = True
        except Exception as error:
            report['errorType'] = type(error).__name__
            report['error'] = str(error)[:1200]
            raise
        finally:
            out.write_text(json.dumps(report, indent=2))
            await browser.close()


asyncio.run(main())
