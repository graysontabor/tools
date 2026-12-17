"""Browser smoke test of the whole flow in demo mode. Run from intelagree-qa/:
    python3 -m http.server 8765 &  python3 tests/e2e.py [screenshot folder]
"""
import os, sys, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/shots"); SHOTS.mkdir(exist_ok=True, parents=True)
URL = "http://localhost:8765/"
errors = []

def shot(page, name): page.screenshot(path=str(SHOTS / f"{name}.png"), full_page=True)

def submit_ask(page, values):
    for name, v in values.items():
        el = page.locator(f".modal [name={name}]")
        if el.evaluate("e => e.tagName") == "SELECT": el.select_option(v)
        else: el.fill(v)
    page.click(".modal form button:not([data-act])"); page.wait_for_timeout(300)

def upload(page, selector, file):
    with page.expect_file_chooser() as fc: page.click(selector)
    fc.value.set_files(str(file)); page.wait_for_timeout(900)

def add_me(page, name):
    page.select_option("#me-select", "__add"); submit_ask(page, {"name": name})

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    page = b.new_page(viewport={"width": 1300, "height": 900})
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)
    page.goto(URL); shot(page, "01-setup")
    page.click("text=Use demo mode"); page.wait_for_selector(".side")
    shot(page, "02-welcome")
    add_me(page, "Greg Owner"); add_me(page, "Dana Teammate")
    page.select_option("#me-select", "Greg Owner"); page.wait_for_timeout(300)

    # ---- Part 1: prepare a template from the rough draft
    page.goto(URL + "#/templates"); page.click("[data-act=tp-new]")
    submit_ask(page, {"name": "LEAD Fee Reduction Agreement"}); page.wait_for_selector("text=Upload the rough draft")
    upload(page, "[data-act=tp-draft]", ROOT / "samples/draft-LEAD-Fee-Reduction.docx")
    page.wait_for_selector(".spots"); shot(page, "03-plan")
    plan = {"[ACO NAME]": "$Legal Entity Name", "[PARTICIPANT NAME]": "$party name", "[MODEL]": "$CMS Model", "2027": "$Performance Year",
            "January 1, 2027": "$Effective Date", "Participant notice address": "$Notice Address"}
    blanks = ["$TIN", "$ACO Signer", "$ACO Signer Title", "$Party Signer", "$Party Signer Title"]
    rows = page.locator(".spots tbody tr")
    for i in range(rows.count()):
        row = rows.nth(i)
        kind = row.locator(".kind").inner_text(); found = row.locator("mark").inner_text()
        attr = plan.get(found) or (blanks.pop(0) if kind == "Blank" else None)
        if attr:
            row.locator("[data-d=attr]").click(); page.wait_for_timeout(120)
            page.locator(".spots tbody tr").nth(i).locator(".attr-in").fill(attr)
        else:
            row.locator("[data-d=text]").click(); page.wait_for_timeout(120)
    page.wait_for_timeout(800); shot(page, "04-plan-decided")
    page.click("[data-act=tp-plan-done]"); page.wait_for_selector("text=Upload the attributed version")
    upload(page, "[data-act=tp-attributed]", ROOT / "samples/attributed-with-mistakes-LEAD-Fee-Reduction.docx")
    page.wait_for_selector(".result"); shot(page, "05-check-mistakes")
    print("mistakes:", page.inner_text(".result"))
    upload(page, "[data-act=tp-attributed]", ROOT / "samples/business-template-LEAD-Fee-Reduction.docx")
    page.wait_for_selector(".result.ok"); shot(page, "06-check-ok")
    page.click(".next-bar [data-act=tp-view]")
    page.fill("[data-form=tp-validate] [name=name]", "Greg Owner"); page.click("[data-form=tp-validate] button")
    page.wait_for_selector("text=Validated by"); shot(page, "07-validated")

    # ---- Part 2: script, linked to the validated template
    page.goto(URL + "#/scripts"); page.wait_for_selector("text=LEAD Fee Reduction Agreement test")
    shot(page, "08-scripts")
    page.click("text=LEAD Fee Reduction Agreement test"); page.wait_for_selector("[data-sc=templateId]")
    page.select_option("[data-sc=templateId]", index=1); page.wait_for_timeout(400)
    page.click("[data-act=sc-fill]"); page.wait_for_timeout(200)
    page.click("[data-act=sc-save]"); page.wait_for_timeout(400)
    shot(page, "09-script-editor")
    page.click("[data-act=sc-send]"); submit_ask(page, {"who": "Dana Teammate"}); page.wait_for_timeout(300)

    # ---- Teammate does the test
    page.select_option("#me-select", "Dana Teammate"); page.goto(URL + "#/"); page.wait_for_selector(".task")
    shot(page, "10-home-teammate")
    page.click(".task"); page.wait_for_selector(".answer"); shot(page, "11-step1")
    for step in range(4):
        page.wait_for_selector(".answer")
        if page.locator("[data-act=ts-agreement]").count():
            upload(page, "[data-act=ts-agreement]", ROOT / "samples/generated-TC1-wrong-attribute.docx")
            shot(page, "12-agreement-check")
        answers = page.locator(".answer")
        for i in range(answers.count()):
            if step == 2 and i == 0:
                answers.nth(i).locator(".ab-no").click(); submit_ask(page, {"note": "Participant name prints in the ACO signature block"})
            else:
                answers.nth(i).locator(".ab-yes").click(); page.wait_for_timeout(80)
        page.click("[data-act=ts-next]"); page.wait_for_timeout(300)
    shot(page, "13-summary")
    page.fill("[data-form=ts-sign] [name=name]", "Dana Teammate"); page.click("[data-form=ts-sign] button"); page.wait_for_timeout(400)
    page.wait_for_selector("text=Signed off by"); shot(page, "14-signed")

    # ---- Owner sees the issue
    page.select_option("#me-select", "Greg Owner"); page.goto(URL + "#/issues"); page.wait_for_selector("[data-act=issue-close]")
    shot(page, "15-issues")
    page.click("[data-act=issue-close]"); submit_ask(page, {"fix": "Remapped the ACO signature attribute and re-tested"})
    page.wait_for_selector("text=Root causes so far")
    page.goto(URL + "#/compare"); page.wait_for_selector("text=Quick compare"); shot(page, "16-quick")
    page.goto(URL + "#/"); page.wait_for_timeout(300); shot(page, "17-home-owner")

    # ---- Delete templates: one a script still uses is refused, an unused one goes after confirming
    page.goto(URL + "#/templates"); page.click("text=Version 1"); page.wait_for_selector("[data-act=tp-delete]")
    page.click("[data-act=tp-delete]"); page.wait_for_selector("text=This template is still in use"); shot(page, "18-delete-blocked")
    page.click(".modal .row [data-act=close-modal]")
    page.goto(URL + "#/templates"); page.click("[data-act=tp-new]"); submit_ask(page, {"name": "Throwaway template"})
    page.wait_for_selector("[data-act=tp-delete]"); page.click("[data-act=tp-delete]")
    page.wait_for_selector("text=Delete Throwaway template, version 1?"); shot(page, "19-delete-confirm")
    page.click(".modal form button:not([data-act])"); page.wait_for_selector("text=Start a new template")
    page.wait_for_timeout(300)
    assert page.locator(".card h3", has_text="Throwaway template").count() == 0, "deleted template still listed"
    assert page.locator(".card h3", has_text="LEAD Fee Reduction Agreement").count() > 0, "in-use template was deleted"
    b.close()
print("ERRORS:", errors)
