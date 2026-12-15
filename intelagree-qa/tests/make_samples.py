"""Builds the fictional sample agreements in samples/ used for training and the automated tests.

    python3 tests/make_samples.py
"""
import json, pathlib
from docx import Document
from docx.enum.text import WD_BREAK, WD_COLOR_INDEX

ROOT = pathlib.Path(__file__).resolve().parent.parent
# Made-up test values (the same ones the tool's generator produces).
cases = {
    "TC1": {"values": {"acoName": "Aurora Valley Test ACO, LLC", "partyName": "Quillan Test Medical Group, P.C.", "tin": "00-4100000", "noticeAddress": "100 Kestrel Test Way, Suite 1A, Columbus, OH 43215", "cmsModel": "LEAD", "perfYear": "2027", "effectiveDate": "January 1, 2027", "acoSigner": "Avery Dunmore", "acoSignerTitle": "Chief Executive Officer", "partySigner": "Blake Lockhart", "partySignerTitle": "President"}},
    "TC2": {"values": {"acoName": "Aurora Valley Test ACO, LLC", "partyName": "Rosemere Test Family Practice, PLLC", "tin": "00-4101731", "noticeAddress": "111 Lantern Test Road, Suite 2A, Nashville, TN 37203", "cmsModel": "LEAD", "perfYear": "2027", "effectiveDate": "January 1, 2027", "acoSigner": "Casey Thornbury", "acoSignerTitle": "Managing Partner", "partySigner": "Devon Ellsworth", "partySignerTitle": "Chief Operating Officer"}},
}

# The business template, with placeholders exactly as they appear in the approved Word file.
TEMPLATE = {
    "title": "LEAD FEE REDUCTION AGREEMENT",
    "paras": [
        "This LEAD Fee Reduction Agreement (the \"Agreement\") is entered into as of $Effective Date (the \"Effective Date\") by and between $Legal Entity Name (\"ACO\") and $party name (\"Participant\"), TIN $TIN.",
        "WHEREAS, ACO participates in the CMS $CMS Model Model for Performance Year $Performance Year; and",
        "WHEREAS, Participant wishes to participate with ACO under the terms set out below.",
        "1. Fee Reduction. Participant agrees to the fee reduction methodology described in Exhibit A for Performance Year $Performance Year.",
        "2. Term. This Agreement begins on the Effective Date and continues through the end of Performance Year $Performance Year unless terminated earlier under Section 4.",
        "3. Notices. Notices to Participant shall be sent to: $Notice Address.",
        "4. Termination. Either party may terminate this Agreement on ninety (90) days' written notice to the other party.",
    ],
    "sig": [
        "IN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.",
        "ACO: $Legal Entity Name",
        "By: $ACO Signer",
        "Title: $ACO Signer Title",
        "PARTICIPANT: $party name",
        "By: $Party Signer",
        "Title: $Party Signer Title",
    ],
    "footer": "LEAD Fee Reduction Agreement | PY $Performance Year | Confidential",
}

TOKENS = {
    "$Legal Entity Name": "acoName", "$party name": "partyName", "$TIN": "tin",
    "$Notice Address": "noticeAddress", "$CMS Model": "cmsModel", "$Performance Year": "perfYear",
    "$Effective Date": "effectiveDate", "$ACO Signer Title": "acoSignerTitle", "$ACO Signer": "acoSigner",
    "$Party Signer Title": "partySignerTitle", "$Party Signer": "partySigner",
}


def fill(text, values, overrides=None):
    for tok in sorted(TOKENS, key=len, reverse=True):
        if overrides and tok in overrides:
            continue
        text = text.replace(tok, values[TOKENS[tok]])
    return text


def add_para(d, text):
    # Text between ==double equals== is highlighted, the way drafters mark fill-ins.
    p = d.add_paragraph()
    for i, part in enumerate(text.split("==")):
        if part:
            r = p.add_run(part)
            if i % 2:
                r.font.highlight_color = WD_COLOR_INDEX.YELLOW


def build(path, paras, sig, footer, title_text, core_title="", blank_page=False):
    d = Document()
    d.add_heading(title_text, level=1)
    for p in paras:
        add_para(d, p)
    p = d.add_paragraph()
    p.add_run().add_break(WD_BREAK.PAGE)
    if blank_page:
        d.add_paragraph("")
        q = d.add_paragraph()
        q.add_run().add_break(WD_BREAK.PAGE)
    for s in sig:
        add_para(d, s)
    d.sections[0].footer.paragraphs[0].text = footer
    d.core_properties.title = core_title
    d.save(path)


out = ROOT / "samples"
# 1. Business template
build(out / "business-template-LEAD-Fee-Reduction.docx", TEMPLATE["paras"], TEMPLATE["sig"], TEMPLATE["footer"], TEMPLATE["title"], "LEAD Fee Reduction Agreement")

# 2. Correct TC1 agreement
v = cases["TC1"]["values"]
build(out / "generated-TC1-correct.docx", [fill(p, v) for p in TEMPLATE["paras"]], [fill(s, v) for s in TEMPLATE["sig"]],
      fill(TEMPLATE["footer"], v), TEMPLATE["title"], "LEAD Fee Reduction Agreement")

# 3. TC1 with last season's error: the ACO signature block pulls the party name attribute.
sig = [fill(s, v) for s in TEMPLATE["sig"]]
sig[1] = "ACO: " + v["partyName"]
build(out / "generated-TC1-wrong-attribute.docx", [fill(p, v) for p in TEMPLATE["paras"]], sig,
      fill(TEMPLATE["footer"], v), TEMPLATE["title"], "LEAD Fee Reduction Agreement")

# 4. TC2 (non-standard) with several errors: unlabelled, unfilled attribute, stale TC1 notice address,
#    wrong footer year, extra blank page, and a wording change.
v2 = cases["TC2"]["values"]
paras = [fill(p, v2) for p in TEMPLATE["paras"]]
paras[1] = fill(TEMPLATE["paras"][1], v2, overrides={"$CMS Model"})
paras[5] = "3. Notices. Notices to Participant shall be sent to: " + cases["TC1"]["values"]["noticeAddress"] + "."
paras[6] = "4. Termination. Either party may terminate this Agreement on thirty (30) days' written notice to the other party."
build(out / "generated-TC2-multiple-errors.docx", paras, [fill(s, v2) for s in TEMPLATE["sig"]],
      "LEAD Fee Reduction Agreement | PY 2026 | Confidential", TEMPLATE["title"], "LEAD Fee Reduction Agreement", blank_page=True)
# 5. The rough draft the template started from: blanks, brackets and a highlighted fill-in.
DRAFT = {
    "paras": [
        "This LEAD Fee Reduction Agreement (the \"Agreement\") is entered into as of January 1, 2027 (the \"Effective Date\") by and between [ACO NAME] (\"ACO\") and [PARTICIPANT NAME] (\"Participant\"), TIN __________.",
        "WHEREAS, ACO participates in the CMS [MODEL] Model for Performance Year 2027; and",
        TEMPLATE["paras"][2],
        "1. Fee Reduction. Participant agrees to the fee reduction methodology described in Exhibit A for Performance Year 2027.",
        "2. Term. This Agreement begins on the Effective Date and continues through the end of Performance Year 2027 unless terminated earlier under Section 4.",
        "3. Notices. Notices to Participant shall be sent to: ==Participant notice address==.",
        TEMPLATE["paras"][6],
    ],
    "sig": [TEMPLATE["sig"][0], "ACO: [ACO NAME]", "By: ____________", "Title: ____________", "PARTICIPANT: [PARTICIPANT NAME]", "By: ____________", "Title: ____________"],
}
build(out / "draft-LEAD-Fee-Reduction.docx", DRAFT["paras"], DRAFT["sig"], "LEAD Fee Reduction Agreement | PY 2027 | Confidential", TEMPLATE["title"], "LEAD Fee Reduction Agreement")

# 6. An attributed version with two mistakes: the notice address was never turned into an attribute,
#    and the termination notice period was changed.
paras = list(TEMPLATE["paras"])
paras[5] = "3. Notices. Notices to Participant shall be sent to: Participant notice address."
paras[6] = TEMPLATE["paras"][6].replace("ninety (90)", "thirty (30)")
build(out / "attributed-with-mistakes-LEAD-Fee-Reduction.docx", paras, TEMPLATE["sig"], TEMPLATE["footer"], TEMPLATE["title"], "LEAD Fee Reduction Agreement")

# Test values keyed by attribute, for the demo script.
(out / "demo-test-values.json").write_text(json.dumps({tok: cases["TC1"]["values"][k] for tok, k in TOKENS.items()}, indent=2))
print("samples written")
