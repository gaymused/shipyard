"""Capture public, disconnected product screens from the local preview."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
os.chdir(root)
base = os.environ.get("SHIPYARD_PREVIEW_URL", "http://localhost:3012").rstrip("/")
out = root / "public" / "product"
out.mkdir(parents=True, exist_ok=True)
screens = [
    ("discovery", "/registry", "Find a starting point."),
    ("application", "/interact/0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b?network=studionet", "Shipyard Package Qualification"),
]
records = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True)
    for theme in ("light", "dark"):
        context = browser.new_context(viewport={"width": 1440, "height": 1000}, color_scheme=theme, reduced_motion="reduce")
        context.add_init_script(f"localStorage.setItem('shipyard:appearance', '{theme}')")
        page = context.new_page()
        for name, route, heading in screens:
            response = page.goto(base + route, wait_until="domcontentloaded", timeout=120000)
            assert response.status == 200
            if name == "discovery":
                page.get_by_role('heading', level=1).filter(has_text=heading).wait_for(timeout=120000)
                page.get_by_role('link', name='Open current contract', exact=False).first.wait_for(timeout=120000)
            else:
                page.get_by_role('heading', name=heading, exact=True).wait_for(timeout=120000)
            page.wait_for_function("document.fonts.status === 'loaded' && !document.querySelector('select[aria-label=Appearance]')?.disabled", timeout=120000)
            assert page.evaluate("document.documentElement.dataset.theme") == theme
            if name == "application":
                page.get_by_role('button', name='Read test value', exact=True).wait_for(timeout=120000)
                # Keep the description and configured action forms in the same
                # real viewport, below the introductory page heading.
                page.evaluate("window.scrollTo(0, 350)")
            page.screenshot(path=str(out / f"{name}-{theme}.png"), animations="disabled")
            records.append({"name": name, "theme": theme, "route": route, "width": 1440, "height": 1000})
            print(f"Captured {name} in {theme}", flush=True)
        context.close()
    browser.close()
(root / ".qualification" / "product-captures.json").write_text(json.dumps({"complete": True, "screens": records}, indent=2), encoding="utf-8")
