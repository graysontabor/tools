"""Browser smoke test (demo mode). Run from the repo root:
    python3 -m http.server 8765 &  python3 tests/e2e.py
"""
import sys, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/shots"); SHOTS.mkdir(exist_ok=True, parents=True)
errors = []

def shot(page, name): page.screenshot(path=str(SHOTS / f"{name}.png"), full_page=True)

def submit_ask(page, values):
    for name, v in values.items():
        page.fill(f".modal [name={name}]", v)
    page.click(".modal form button:not([data-act])")

def be(page, name):
    page.select_option("#me-select", name); page.wait_for_timeout(150)

def mark_all(page, value="pass"):
    while True:
        btns = page.locator(f"td:not(.cell-fail) > button.mk.{ 'p' if value=='pass' else 'n'}:not(.on):not([disabled])")
        if btns.count() == 0: break
        btns.first.click(); page.wait_for_timeout(60)

def upload(page, selector, file):
    with page.expect_file_chooser() as fc: page.click(selector)
    fc.value.set_files(str(file)); page.wait_for_timeout(700)

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1400, "height": 900})
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://localhost:8765/")
    shot(page, "01-setup")
    page.click("text=Use demo mode"); page.wait_for_selector(".side")
    # people
    page.goto("http://localhost:8765/#/people"); page.wait_for_selector("text=People & roles")
    names = ["Alex Builder", "Riley Requester", "Dana Reviewer", "Pat Approver"]
    for i, n in enumerate(names):
        page.click("[data-act=person-add]")
        page.fill(f"[data-person='p.{i}.name']", n); page.dispatch_event(f"[data-person='p.{i}.name']", "change")
        page.check(f"tr:nth-child({i+1}) input[data-person='p.{i}.role'] >> nth={i}")
    page.click("[data-act=person-save]"); page.wait_for_timeout(300)
    shot(page, "02-people")
    be(page, "Alex Builder")
    page.goto("http://localhost:8765/#/"); page.wait_for_selector("[data-act=demo-load]")
    page.click("[data-act=demo-load]"); page.wait_for_selector("text=Open demo run")
    page.click("text=Open demo run"); page.wait_for_selector(".stepper")
    shot(page, "03-run-step1")
    # step 1
    mark_all(page)
    upload(page, "[data-act=ev-add]", ROOT / "samples/demo-test-cases.json")
    page.click("[data-act=sign]"); submit_ask(page, {"name": "Alex Builder"}); page.wait_for_timeout(400)
    # step 2
    be(page, "Riley Requester"); mark_all(page)
    page.click("[data-act=sign]"); submit_ask(page, {"name": "Riley Requester"}); page.wait_for_timeout(400)
    # step 3
    be(page, "Dana Reviewer")
    shot(page, "04-step3")
    upload(page, "tr:has-text('TC1') [data-act=ac-upload]", ROOT / "samples/generated-TC1-wrong-attribute.docx")
    page.wait_for_selector(".modal .report"); shot(page, "05-report-wrong-attribute")
    page.click(".modal-x")
    upload(page, "tr:has-text('TC2') [data-act=ac-upload]", ROOT / "samples/generated-TC2-multiple-errors.docx")
    page.wait_for_selector(".modal .report"); shot(page, "06-report-multiple"); page.click(".modal-x")
    upload(page, "tr:has-text('TC1') [data-act=ac-upload]", ROOT / "samples/generated-TC1-correct.docx")
    page.wait_for_selector(".modal .report"); page.click(".modal-x")
    # one fail mark -> issue
    page.locator("button.mk.f:not([disabled])").first.click()
    submit_ask(page, {"note": "ACO name wrong in signature block"}); page.wait_for_timeout(300)
    mark_all(page)
    shot(page, "07-step3-after")
    print("sign disabled:", page.is_disabled("[data-act=sign]"))
    print(page.inner_text(".checks"))
    page.click("[data-act=run-tab][data-k=issues]"); shot(page, "08-issues")
    page.click("[data-act=issue-resolve]"); submit_ask(page, {"resolution": "Remapped ACO attribute, regenerated, re-tested"}); page.wait_for_timeout(300)
    page.click("[data-act=run-tab][data-k=steps]"); mark_all(page)
    print("after resolve:", page.inner_text(".checks"))
    page.click("[data-act=run-tab][data-k=report]"); shot(page, "09-report")
    page.goto("http://localhost:8765/#/insights"); page.wait_for_selector("text=Escaped defects"); shot(page, "10-insights")
    page.goto("http://localhost:8765/#/workflows"); page.click("text=LEAD Fee Reduction Agreement")
    page.wait_for_selector("text=Save workflow"); page.click("[data-act=wf-tab][data-i='1']"); shot(page, "11-workflow-steps")
    page.click("[data-act=wf-tab][data-i='3']"); shot(page, "12-workflow-placeholders")
    page.goto("http://localhost:8765/#/new"); page.wait_for_selector("text=Start test run"); shot(page, "13-new-run")
    page.goto("http://localhost:8765/#/compare"); page.wait_for_selector("text=Quick compare"); shot(page, "14-quick")
    b.close()
print("ERRORS:", errors)
