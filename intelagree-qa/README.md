# IntelAgree Template QA

A browser tool for preparing IntelAgree contract templates and having the team test and sign them off. It was built in response to the LEAD Fee Reduction Agreement corrective action plan (CAP), after the same template error got through a multi-stage review two seasons in a row.

**Hosting:** the code is on GitHub Pages. **Data:** every record and evidence file lives in a shared SharePoint folder. No data is sent to GitHub or to any server, and agreements are read inside your browser.

---

## What it does

The tool has two linked parts. The template that passes part 1 is the one the testing scripts in part 2 test.

### Part 1: Prepare a template
1. **Upload the rough draft** (.docx, or PDF). The tool lists every spot that probably needs an attribute: blanks (`_____`), bracketed text (`[ACO NAME]`), placeholders (`XX/XX/XXXX`, `TBD`, `Insert …`), text highlighted in Word, dates, years, amounts, and key words from a list you can edit.
2. For each spot, click **Make attribute** (and type the IntelAgree attribute name, such as `$Legal Entity Name`) or **Leave as text**. You can add spots the tool missed, and split a repeated spot to decide each place separately.
3. **Upload the attributed version.** The tool checks that every planned spot now holds its attribute (and how many times), that no blanks or brackets are left, that no unplanned attributes appeared, and that no other wording changed.
4. **Mark it validated** by typing your name. If the check found differences, you must explain why they are fine. Each new upload of the same template becomes the next version.
5. **Delete a template** with *Delete template* on its page, after confirming. A template a script still uses, or that an unfinished test is checking against, can't be deleted until those move on. Signed-off tests keep their record of it, and its uploaded files stay in the shared folder.

### Part 2: Testing scripts
- **Write a script** by hand: pick the validated template it tests, write each step's instructions, and add things to check off. Each check is either *Action done* or *In the template* (with the template's attributes one click away). A step can be for a named person or anyone, and can ask for the generated agreement. Fill in **test values** (or click *Fill with made-up values*) for teammates to type into IntelAgree.
- **Send it to teammates.** It appears on their home page under *Waiting for you*.
- **Teammates do it** one step per screen, answering each item with big **Yes / No / Doesn't apply** buttons. A **No** asks "What did you see?" and becomes an issue. They can add notes and attach screenshots. If a step asks for the agreement, the tool runs the automatic agreement check against the validated template and the test values. At the end they type their name to sign off. A sent script is frozen, so later edits never change a test in progress or signed off.

### Issues
Every **No** answer is an issue. Close it with what was fixed and a root cause. The Issues page shows root causes so far and lets you log a problem found after sign-off (for example, in an agreement already sent).

### Automatic agreement check
Used in scripts and in **Quick compare** (under *More*, for checking any agreement, including real ones before they go out). It flags:
- **Wrong attribute**, e.g. the Participant's name where the ACO name belongs, and names the attribute that is probably wrong.
- **Unfilled attributes** (`$party`, `{{…}}`, `«…»`, "Error! Reference source not found").
- **Missing values** and values printed more often than the template expects.
- **Wording drift** from the validated template, **footer** mismatch, **"Non-standard"** missing from a non-standard agreement's name, **tracked changes**, comments and **possible blank pages**.
- A table of every place each value prints, so reviewers read the names in context.

Widows/orphans and exact page layout can't be judged from the file; keep them as a manual check in the script.

### What happened to the earlier version
Workflows and roles are replaced by scripts; the LEAD Fee Reduction CAP checklist is added as a starter script the first time the new version opens a folder. Records from the earlier version (`config/workflows/`, `runs/`, `evidence/`, `defects/`) are left untouched in the shared folder, and saved HTML reports still open from there.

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
3. The first person to connect adds the LEAD Fee Reduction starter script.
4. Pick your name at the top right (or **+ Add my name**).

Folder layout created by the tool:
```
config/settings.json, config/people.json
templates/<template>.json   plan, check result and validation
scripts/<script>.json
tests/<test>.json           a teammate's answers and sign-off (with a frozen copy of the script)
issues/<issue>.json
files/...                   uploaded drafts, attributed templates, agreements and attachments
```

## Try it without SharePoint
Open the tool, click **Use demo mode**, add your name, then **Load a demo template and script**. The `samples/` folder has a rough draft, a correct attributed template and one with two mistakes, plus generated agreements (one correct, one with last season's wrong-attribute error, one with several errors).

## Limits to know
- **Identity is self-declared.** The tool has no Microsoft sign-in, because that would need an Entra ID app registration. Names on sign-offs are attestations. SharePoint's file version history independently records which Microsoft account saved each change. If IT can later register an app, Microsoft sign-in and direct Graph storage could be added.
- **Edge or Chrome on a computer** is required for the shared folder. Firefox, Safari and mobile can only use demo mode.
- **OneDrive sync delay.** If two people save the same record within seconds of each other, the second save is refused with a message and the page reloads. Teammates' changes appear once OneDrive syncs (usually seconds); reload the page to see them.
- Text comparison ignores letter case and formatting such as bold or fonts. Layout is a manual check.
- Word (.docx) files compare most precisely. PDF works, but running headers and footers are stripped heuristically, and highlighted text can't be found in a PDF draft.
- Finding spots in a draft is a best guess. Always read the draft yourself and add anything it missed.

## Development
Plain HTML/JS with no build step. Libraries are vendored in `vendor/` (JSZip, jsdiff, pdf.js) so it works on networks that block CDNs.
```
python3 -m http.server 8000           # then open http://localhost:8000
npm install && npm test               # agreement-check and template-prep tests
python3 tests/make_samples.py         # rebuild the sample files (needs python-docx)
python3 tests/e2e.py                  # whole flow in a browser (needs Playwright and the local server on port 8765)
```
