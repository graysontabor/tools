# IntelAgree Template QA

A browser tool for building, testing and signing off IntelAgree contract templates. It was built in response to the LEAD Fee Reduction Agreement corrective action plan (CAP), after the same template error got through a multi-stage review two seasons in a row.

**Hosting:** the code is on GitHub Pages. **Data:** every record and evidence file lives in a shared SharePoint folder. No data is sent to GitHub or to any server, and agreements are read inside your browser.

---

## What it does

| CAP requirement | How the tool enforces it |
|---|---|
| **1. Documented validation, not just approval** | Each step has a checklist. Every item is marked Pass / Fail / N/A **for every test case**, with the person's name and a timestamp. There is no "mark all". The person signing must have marked every entry personally, must hold the step's role, and must type their name against an attestation. |
| CAP checklist items | Seeded into the review steps of the LEAD workflow. Items can be limited to a variant, e.g. "name includes Non-standard" applies only to non-standard cases. |
| **2. Root cause analysis** | Every Fail opens an issue. To resolve an issue you record what was fixed and a root-cause category, and the item must then be re-checked. **Insights & RCA** shows where errors were caught, root causes, the most-failed items, and errors an earlier reviewer had marked Pass. A log of escaped defects records which step and signer should have caught each one. |
| **3. Change how templates are tested** | The **test-case generator** creates deliberately distinct fictional ACOs, Participants, TINs, addresses and signers across several ACOs, covering standard and non-standard. Rules (minimum cases, minimum ACOs, every variant covered) are enforced when a run starts. Step instructions require the real production request → daily review → generation workflow. |
| Role-tested by different users | Steps unlock in order, and each step must be signed by a different person (configurable). |
| All testing saved | Uploaded agreements, business templates, evidence files and an HTML test report are saved under `evidence/<run>/` in the shared folder. SharePoint version history keeps every earlier copy. |

### The auto-compare
Upload the `.docx` that IntelAgree generated for a test case. The tool checks it for:

- **Wrong attribute.** The business template's placeholders (e.g. `$Legal Entity Name`) are filled with the test values and compared word by word with the generated agreement. Where the ACO-name spot prints the Participant's name, it reports exactly that and names the attribute that is probably wrong. *This is last season's error, and the tool catches it.*
- **Unfilled attributes** (`$party`, `{{…}}`, `«…»`, "Error! Reference source not found").
- **Data from another test case** (stale or cross-contaminated values).
- **Missing values** and values printed more often than the template expects.
- **Wording drift** from the approved business template (clauses missing, added or changed).
- **Footer** mismatch, **"Non-standard"** missing from a non-standard agreement's name, **tracked changes**, comments, and **possible blank pages**.
- A **read-in-context** table showing every place each name prints, so reviewers actually read the names in place.

Widows/orphans and exact page layout can't be judged from the file. They stay as a manual checklist item.

**Quick compare** runs the same checks on any agreement, including real production agreements before they're sent, using values typed from the IntelAgree request. Nothing from it is saved.

### Configurable from inside the tool
- **Workflows**: one per template type. Add, remove and reorder steps; set each step's role and assigned person; edit its checklist; switch on the auto-compare; and set fields, placeholders, label checks and rules. A run freezes a copy of its workflow, so later edits never change history.
- **People & roles**: who holds which role.

---

## Setup (one time, about 15 minutes)

### 1. Put the code on GitHub
1. Create a GitHub repository (public is fine, since it holds code only), e.g. `intelagree-qa`.
2. Upload every file in this folder, keeping the folder structure.
3. **Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / root → Save.**
4. After a minute the tool is live at `https://<your-user>.github.io/intelagree-qa/`.

### 2. Create the shared data folder
1. In the team's SharePoint site, create a folder such as `IntelAgree QA Data`. Limit access to the team.
2. Each user opens it in SharePoint and clicks **Sync** (or **Add shortcut to My files**). It then appears in File Explorer under the company OneDrive.

### 3. Connect (each user, once per browser)
1. Open the tool in **Microsoft Edge or Google Chrome** on a computer.
2. Click **Choose shared folder…** and pick the synced `IntelAgree QA Data` folder. Allow edit access when the browser asks.
3. The first person to connect seeds the LEAD Fee Reduction workflow and the default roles.
4. Pick your name at the top right (or **+ Add me**), then have an admin assign roles on **People & roles**.

Folder layout created by the tool:
```
config/settings.json
config/people.json
config/workflows/<workflow>.json
runs/<run>.json
evidence/<run>/...        uploaded agreements, templates, evidence, reports
defects/<defect>.json
```

### 4. Configure your templates
For each template type: **Workflows → Duplicate** (or New) → **Placeholders & checks** → **Scan a business template** to find its placeholders, then map each one to the right field. Check the IntelAgree attribute names on the **Fields** tab.

---

## A test run, end to end
1. **New test run**: pick the workflow, enter the template name/version and what changed, review the generated test cases, then **Start**.
2. **Step 1, Template builder**: build in IntelAgree, complete the checklist, attach the attribute-mapping sheet, sign.
3. **Step 2, Requester**: download the test-case CSV, submit one real IntelAgree request per test case, complete the checklist, sign.
4. **Step 3, Daily reviewer**: run the normal daily review and generation, load the business template once, upload each generated `.docx` to the auto-compare, read each agreement and mark every item, sign.
5. **Step 4, Final approver**: independent validation the same way, then sign. The run becomes **Approved**.
6. **Report → Print / Save as PDF** or **Save report to shared folder**.

## Try it without SharePoint
Open the tool, click **Use demo mode**, then **Load a demo run**. The `samples/` folder contains a business template and three generated agreements: one correct, one with last season's wrong-attribute error, and one with several errors.

## Limits to know
- **Identity is self-declared.** The tool has no Microsoft sign-in, because that would need an Entra ID app registration. Names on sign-offs are attestations. SharePoint's file version history independently records which Microsoft account saved each change. If IT can later register an app, Microsoft sign-in and direct Graph storage could be added.
- **Edge or Chrome on a computer** is required for the shared folder. Firefox, Safari and mobile can only use demo mode.
- **OneDrive sync delay.** Two people saving the same run within seconds of each other is detected: the second save is refused with a message to reload. Teammates' changes appear once OneDrive syncs (usually seconds). Use **Reload** on a run.
- Text comparison ignores letter case and formatting such as bold or fonts. Layout is a manual check.
- Business templates as `.docx` compare most precisely. PDF works, but running headers and footers are stripped heuristically.

## Development
Plain HTML/JS with no build step. Libraries are vendored in `vendor/` (JSZip, jsdiff, pdf.js) so it works on networks that block CDNs.
```
python3 -m http.server 8000           # then open http://localhost:8000
node tests/compare.test.mjs           # engine tests (needs jszip, diff, @xmldom/xmldom from npm)
python3 tests/make_samples.py         # rebuild the sample agreements
```
