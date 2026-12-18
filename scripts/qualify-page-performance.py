"""Measure owned optimized previews with deterministic initial JavaScript budgets.

Local unthrottled timings are diagnostic only. This does not measure field Web
Vitals, mobile CPU, wallet signing, editor readiness or transaction finality.
"""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

base = os.environ.get('SHIPYARD_PREVIEW_URL','http://localhost:3016')
if urlsplit(base).hostname not in ['localhost','127.0.0.1']:
    raise RuntimeError('Use the owned optimized preview.')
public_routes = ('/', '/networks', '/faucet', '/guardian', '/bridge', '/cross-chain',
                 '/interoperability', '/sdk', '/testnet', '/status')
budgets = dict.fromkeys(public_routes, 375000)
budgets.update({'/dashboard':850000,'/workspaces':760000,'/saved':740000,'/deploy':880000})
report = {'complete':False,'checks':[],'scope':'Clean Chromium contexts on owned optimized preview, 1440px, unthrottled CPU/network, with analytics and external requests blocked. Timings are local diagnostics. Initial script transfer budgets exclude fonts, images and later wallet/editor chunks.'}
out = Path('.qualification/page-performance-budget.json')


def isolate_preview(route):
    url = route.request.url
    if url.startswith(base + '/') and not urlsplit(url).path.startswith('/api/analytics'):
        route.continue_()
    else:
        route.abort()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    try:
        for route,budget in budgets.items():
            for run in range(2):
                context = browser.new_context(viewport={'width':1440,'height':900})
                context.route('**/*', isolate_preview)
                page = context.new_page();errors=[]
                page.on('pageerror',lambda error:errors.append(type(error).__name__))
                response=page.goto(base+route,wait_until='domcontentloaded',timeout=120000)
                assert response.status==200
                page.locator('h1').first.wait_for()
                if route not in public_routes:
                    page.locator('.wallet-connect').first.wait_for()
                    page.wait_for_function("document.querySelector('.wallet-connect')?.disabled===false",timeout=120000)
                page.evaluate('document.fonts.ready')
                data=page.evaluate("""()=>{const nav=performance.getEntriesByType('navigation')[0];const scripts=performance.getEntriesByType('resource').filter(r=>new URL(r.name).pathname.endsWith('.js'));return {ttfbMs:nav.responseStart,domContentLoadedMs:nav.domContentLoadedEventEnd,readinessMs:performance.now(),jsTransferredBytes:scripts.reduce((total,r)=>total+r.transferSize,0),jsDecodedBytes:scripts.reduce((total,r)=>total+r.decodedBodySize,0),initialScriptRequests:scripts.length}}""")
                report['checks'].append({'route':route,'run':run,'budgetBytes':budget,'withinBudget':0<data['jsTransferredBytes']<=budget,'readiness':'visible heading and loaded fonts' if route in public_routes else 'hydrated wallet control and loaded fonts',**data,'pageErrors':errors})
                out.write_text(json.dumps(report,indent=2))
                assert not errors, errors
                assert 0<data['jsTransferredBytes']<=budget, 'Initial script transfer budget exceeded for '+route
                context.close()
        report['complete']=True
    except Exception as error:
        report['errorType']=type(error).__name__;report['error']=str(error)[:1000]
        raise
    finally:
        out.write_text(json.dumps(report,indent=2));browser.close()
