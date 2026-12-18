"""Check the real UI with a controlled injected EIP-1193 provider.

Uses actual runtime/fee reads. The provider cannot sign or broadcast; send requests
are counted and rejected locally. This does not certify a wallet vendor or mobile
connector. No private key, account funding, or paid generation is used.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE=os.environ.get('SHIPYARD_PREVIEW_URL','http://localhost:3012').rstrip('/')
OUT=Path('.qualification/wallet-review-browser')
OUT.mkdir(parents=True,exist_ok=True)
checks,errors,dialog_checks=[],[],[]
stage='initial navigation'
PROVIDER=r"""(() => {
  const listeners = new Map();
  const state = window.shipyardTestWallet = {
    account:'0x95ee422a194B2aD0E493Ed1E3AecB94f8a034dDc',chain:'0x1',requests:[],sends:0,
    emit(name,value){for(const handler of listeners.get(name)||[])handler(value)},
  };
  window.ethereum = {
    isMetaMask:true,
    on(name,handler){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(handler);return this},
    removeListener(name,handler){listeners.get(name)?.delete(handler);return this},
    async request({method,params}){
      state.requests.push(method);
      if(method==='eth_accounts'||method==='eth_requestAccounts')return [state.account];
      if(method==='eth_chainId')return state.chain;
      if(method==='net_version')return String(BigInt(state.chain));
      if(method==='wallet_requestPermissions'||method==='wallet_getPermissions')return [{parentCapability:'eth_accounts'}];
      if(method==='wallet_switchEthereumChain'){state.chain=params[0].chainId;state.emit('chainChanged',state.chain);return null}
      if(method==='eth_sendTransaction'){state.sends++;throw Object.assign(new Error('Qualification wallet rejected this request.'),{code:4001})}
      if(method==='personal_sign'||method==='eth_sign'||method.startsWith('eth_signTypedData'))throw new Error('Qualification provider cannot sign.');
      if(method==='eth_getBalance')return '0x0';
      if(method==='eth_estimateGas')return '0xf4240';
      if(method==='eth_gasPrice'||method==='eth_maxPriorityFeePerGas')return '0x3b9aca00';
      if(method==='eth_getTransactionCount')return '0x0';
      throw new Error('Unsupported qualification wallet method: '+method);
    },
  };
  const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
    detail: {
      info: {uuid:'9f565de0-5dab-498f-90fd-be8430d6e1f9',name:'Shipyard Test Wallet',
        icon:'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E',rdns:'test.shipyard.wallet'},
      provider: window.ethereum,
    },
  }));
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
})();"""

def record(name,page):
    checks.append(name)
    state=page.evaluate('({requests:shipyardTestWallet.requests,sends:shipyardTestWallet.sends})')
    (OUT/'report.json').write_text(json.dumps({'complete':False,'checks':checks,'pageErrors':errors,'provider':state},indent=2))
    print(name,flush=True)

with sync_playwright() as playwright:
    browser=playwright.chromium.launch(channel='chrome',headless=True)
    context=browser.new_context(viewport={'width':1440,'height':1000},reduced_motion='reduce')
    context.add_init_script(PROVIDER)
    context.route('**/api/analytics/**', lambda route: route.fulfill(status=204,body=''))
    page=context.new_page()
    page.on('pageerror',lambda error:errors.append({'stage':stage,'message':str(error)}))
    page.set_default_timeout(60000)
    page.goto(BASE+'/deploy/package',wait_until='domcontentloaded',timeout=120000)
    def scan_dialog(dialog,name):
        page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
        for width in (320,1440):
            page.set_viewport_size({'width':width,'height':1000})
            for theme in ('light','dark'):
                page.emulate_media(color_scheme=theme)
                page.wait_for_function("document.documentElement.dataset.theme==='"+theme+"'")
                result=dialog.evaluate("async element => await axe.run(element,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})")
                (OUT/f'{name}-{width}-{theme}-axe.json').write_text(json.dumps(result,indent=2))
                assert not result['violations'],(name,width,theme,[item['id'] for item in result['violations']])
                dialog_checks.append({'dialog':name,'width':width,'theme':theme,'axeViolations':[]})
        page.set_viewport_size({'width':1440,'height':1000})
        page.emulate_media(color_scheme='light')
    wallet=page.locator('.wallet-connect').first
    expect(wallet).to_have_attribute('data-wallet-status','connected',timeout=20000)
    stage='connected wallet dialog'
    wallet.click()
    connection=page.get_by_role('dialog',name='Connected wallet',exact=True)
    scan_dialog(connection,'connected-wallet')
    connection.get_by_role('button',name='Close',exact=True).click()
    expect(connection).not_to_be_visible()
    stage='package review and Escape cancellation'
    page.get_by_label('Contract ZIP package',exact=True).set_input_files('tests/fixtures/package-probe.zip')
    page.locator('input[value=studionet]').check()
    page.get_by_role('button',name='Check package runtime schema',exact=True).click()
    expect(page.get_by_text('Package schema accepted',exact=True)).to_be_visible(timeout=120000)
    launch=page.get_by_role('button',name='Review package deployment',exact=True)
    review=page.get_by_role('dialog',name='Review transaction',exact=True)
    def open_review():
        launch.click()
        expect(review).to_be_visible(timeout=120000)
    open_review()
    scan_dialog(review,'transaction-review')
    assert page.evaluate('shipyardTestWallet.chain')=='0xf22f'
    expect(review.get_by_text('Protocol fee deposit',exact=True)).to_be_visible()
    review.get_by_text('Reviewed source identity',exact=True).click()
    expect(review.get_by_text('0x49e8fe89ad1beb5afca01854c210020eebe08044512696b70c9e60f5f1d6ccff',exact=True)).to_be_visible()
    page.keyboard.press('Escape')
    expect(review).not_to_be_visible()
    expect(launch).to_be_focused(timeout=10000)
    expect(page.get_by_text('Transaction review cancelled. Nothing was submitted.',exact=True)).to_be_visible()
    assert page.evaluate('shipyardTestWallet.sends')==0
    record('Injected connection, actual network switch, exact package fee identity, and Escape cancellation without a send request',page)
    stage='account change during review'
    open_review()
    page.evaluate("shipyardTestWallet.account='0x2222222222222222222222222222222222222222'")
    review.get_by_role('button',name='Continue to wallet',exact=True).click()
    expect(page.get_by_text('The active wallet account changed. Review the transaction again.',exact=True)).to_be_visible(timeout=120000)
    assert page.evaluate('shipyardTestWallet.sends')==0
    page.evaluate("shipyardTestWallet.account='0x95ee422a194B2aD0E493Ed1E3AecB94f8a034dDc'")
    record('Account changes during fee review block submission',page)
    stage='chain change during review'
    open_review()
    page.evaluate("shipyardTestWallet.chain='0x1'")
    review.get_by_role('button',name='Continue to wallet',exact=True).click()
    expect(page.get_by_text('The wallet network changed. Review the transaction again.',exact=True)).to_be_visible(timeout=120000)
    assert page.evaluate('shipyardTestWallet.sends')==0
    record('Chain changes during fee review block submission',page)
    stage='rejected wallet request'
    open_review()
    review.get_by_role('button',name='Continue to wallet',exact=True).click()
    expect(page.get_by_text('Package needs attention',exact=True)).to_be_visible(timeout=120000)
    expect(launch).to_be_enabled(timeout=120000)
    assert page.evaluate('shipyardTestWallet.sends')==1
    assert page.evaluate("Object.keys(localStorage).filter(key=>key.startsWith('shipyard:transaction-source:')).length")==0
    record('A rejected wallet request leaves the package retryable without fabricated transaction or source-history entries',page)
    assert not errors,errors
    state=page.evaluate('({requests:shipyardTestWallet.requests,sends:shipyardTestWallet.sends})')
    context.close()
    browser.close()
(OUT/'report.json').write_text(json.dumps({'complete':True,'checks':checks,'dialogAccessibility':dialog_checks,'pageErrors':errors,'provider':state,'scope':'Controlled injected provider; actual runtime and fee reads; dialog accessibility at 320/1440 in both themes and Escape focus return; no signatures or broadcasts; wallet vendors and mobile connectors unqualified'},indent=2))
