# Board Manager

A small web app for running board meetings: boards and their members, board history, and each meeting from prep through approved minutes.

It's plain HTML, CSS and JavaScript. There's no build step, no server and no database, so GitHub Pages can host it as-is.

---

## How your data is kept safe

| What | Where it lives |
|---|---|
| The app's code (this repo) | GitHub Pages |
| **All board data** (members, TINs, meetings) | One file, `board-data.json`, in a folder **you** choose |
| Generated decks and minutes | `Meetings/<Company>/<date>/` inside that same folder, or `<date>/` inside a company's own folder if you set one |
| Each company's deck and minutes templates | `Templates/<Company>/` inside that same folder |
| Uploaded documents | `Documents/Board Members/<name>/` and `Documents/Companies/<name>/` |
| Daily backups | `backups/` inside that same folder |

The data **never goes to GitHub**. The browser reads and writes the folder directly.

**To share with coworkers,** use a SharePoint (or OneDrive) folder that is synced to each person's computer. Whoever can open that SharePoint folder can use the app, and nobody else can. You manage access in SharePoint, as you already do.

### Your folder is safe when you update the app

Updating the app (replacing the `board-manager` folder in your repo) only changes code on GitHub. It never touches your data folder. On top of that:
- **Nothing is ever overwritten or deleted.** New decks, minutes, templates and documents that would clash with an existing file get " (2)", " (3)"… added. Removing a document from a record only takes it off the list; the file stays in the folder.
- **Format upgrades are backed up first.** When a new version changes how data is stored, an untouched copy is saved as `backups/board-data-before-upgrade-….json` before anything changes. Fields the app doesn't recognize are kept as they are.
- **Old copies can't damage new data.** If a coworker's browser still has an older version of the app loaded, it opens the data **read-only** and asks them to refresh.
- A backup of the data file is also kept for each day you use the app, in `backups/`.

> ⚠️ Never put `board-data.json` or the `Meetings`/`backups` folders into this repository. The included `.gitignore` blocks them as a safety net.

**Browser:** use Google Chrome or Microsoft Edge on a computer. Safari and Firefox can't open folders.

---

## 1. Put it on GitHub Pages (one time)

1. Create a new repository on GitHub, e.g. `board-manager`. It can be public, since it contains no data.
2. Upload every file and folder from this package (`index.html`, `css/`, `js/`, `lib/`, etc.):
   **Add file → Upload files**, drag everything in, then **Commit**.
3. Go to **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
4. After about a minute, your site is at `https://<your-username>.github.io/board-manager/`.

## 2. Set up the shared data folder (one time)

1. In SharePoint, create a folder, e.g. **Board Manager Data**, and limit access to the people who should see board information.
2. Click **Sync** (or **Add shortcut to My files**) so it appears in File Explorer under your organization's OneDrive.
3. Open the app, enter your name, click **Choose data folder…**, and pick that folder. Chrome or Edge will ask to allow editing. Click **Allow**.

The first time, the app creates `board-data.json` in the folder.

**Coworkers** do steps 2 and 3 on their own computers, using the same SharePoint folder and the same app URL.

Each time you reopen the app, click **Reconnect**. For security, the browser asks for permission again each session.

### Using more than one SharePoint location

- **A company's decks and minutes in their own folder.** On the company's page, under *Decks and minutes folder*, click **Use a different folder…** and pick that ACO's synced SharePoint folder. New decks and minutes for that company go there, in a sub-folder per meeting date. Everyone sees which folder was chosen; each coworker is asked to pick their own synced copy of it the first time they create a deck or minutes. Anyone who opens the same data folder (a manager, for example) sees every ACO, its board members and meetings, whether or not that ACO's decks and minutes go to another folder; they only need the other folder synced if they create decks or minutes. **Go back to the data folder** undoes it (files already saved stay where they are).
- **Separate data folders for separate teams.** A team can keep its own `board-data.json` in its own SharePoint folder. Use **Settings → Switch folder…** to open another one. Folders you've opened before are listed on the start screen and in Settings, so switching is one click.

### Working at the same time as a coworker

- The app saves automatically about a second after each change. The top-right corner shows the status.
- Every 20 seconds it checks for coworkers' changes and loads them, unless you're in the middle of typing.
- If two people save at nearly the same moment, a yellow banner asks whether to **load their version** or **keep yours**. Nothing is overwritten silently.
- OneDrive needs a few seconds to sync between computers. For a live meeting, have one person take the notes.

---

## 3. Using it

**Companies:** add your companies with the legal name (e.g. *Sunrise ACO Inc.*), the short name used in minutes (*ACO*), and the time zone minutes are written in (Pacific by default).
**Templates (on each company's page), set up once per company:**
- *Slide deck:* upload last quarter's final deck. **Create framework deck** copies it, changes the title-slide date and highlights all slide text yellow so the President knows what to update (tables are left alone). After each meeting, **Save final deck as template** on the Follow-up tab so next quarter starts from the latest version.
- *Meeting minutes:* upload any past minutes for that company. Its logo, header (including the date beside the logo), footer and fonts are kept, and the body is rebuilt in your format.

 On a company's page, **+ Add board member** sets the person's title on that board, voting %, payment opt-in and start date.
**End seat** moves someone to **Board history**. Their record and past attendance are kept.

**Board members:** title, voting %, payment opt-in, **TIN** and **Legal Business Name (LBN)** are set on each board seat, so one person can use a different TIN/LBN on each board. Set each person's title (Dr., Mr., Ms.) separately from their name. Minutes then list them as "Dr. Maria Okafor" and refer to them as "Dr. Okafor" or "Mr. Bennett". One profile per person, even if they sit on several boards. Each profile holds their name, email, TIN (masked, with a *Show* link) and current company. Title, voting % and payment opt-in are stored per board seat, because they can differ between boards.
**Attendance** is the number of meetings marked *Present* ÷ the number of meetings the person was added to. Only meetings that have been held count.

**Documents:** every board member and company record has a *Documents* section. Use **+ Upload document**, give it a name (e.g. "2026 W-9"), and click the name any time to download it. A copy is stored in your data folder.

**Meetings:** **+ New meeting**, then pick the company, date and time. The invite list fills in automatically with members whose seat is active on that date. Each meeting has three stages.

| Stage | What you do in the app |
|---|---|
| **Prep** | Checklist · invitation email with the time in **Eastern and Pacific** (Copy, or Open in Outlook) · track RSVPs · add observers and guests · **create the framework .pptx deck** (date filled in, blank agenda for the President) · paste the SharePoint link |
| **Meeting** | Roles (called by, facilitated by, Acting Secretary, note taker, who moved and seconded adjournment; carried over from the last meeting) · **Now** buttons for called-to-order, quorum and adjourned times · Present/Absent with a live quorum check (headcount and voting %) · agenda items by slide, with comments and responses · motions with who moved, who seconded, each director's vote, a **unanimous** flag and the result |
| **Follow-up** | Email the deck to attendees · **create the minutes in your house format** · action items · minutes approval |

**What the minutes contain:** the header table (meeting, date/time in PT, place, roles, type, note taker, ✓/✗ attendance with voting %, guests), then *Call to Order*, one numbered item per agenda item (with **Motion / Second / Outcome** under it), *Next Meeting*, *Adjourn Meeting* and the signature.
For agenda items, write your discussion notes the way you want them to read ("Mr. Bennett presented the Board with…"). Comments are added after them, followed by "There were no (other) questions or concerns raised."
For motions, type what was moved ("approve the December 2025 board notes as written"). The minutes turn that into "Dr. Rivera moved to approve…".
Anything the app couldn't fill in appears in **[brackets] highlighted yellow**.

**File names** follow your convention: `Q3_Sunrise_ACO_Board_Meeting_12092026.pptx` or `December_2026_Sunrise_ACO_Board_Meeting_12092026.pptx` (choose *Quarter*, *Month and year* or *No label* on each meeting; the choice carries over to that company's next meeting) and `Sunrise_ACO_BOD_Meeting_Minutes_12-09-2026.docx`.

**Approving minutes:** when you create a company's next meeting, an *Approval of minutes* agenda item is added automatically. When that motion passes, the earlier meeting's minutes are marked approved. You can also mark them approved by hand.

Checklist items labeled **auto** tick themselves when you do that step in the app. You can edit the checklist templates in **Settings**.

---

## 4. Files: where to look when changing something

```
index.html              Page shell and navigation links
css/styles.css          All styling. Colors are at the top (--plum-…)
js/app.js               Startup, folder connection, page routing, save status/conflict banner
js/storage.js           Reading/writing board-data.json, backups, saving decks/minutes
js/state.js             Data model + all calculations (attendance, quorum, vote tally, checklists)
js/generators.js        Email wording, minutes wording/layout, file names, built-in fallback deck
js/office.js            Opens your Word/PowerPoint templates: fills minutes, makes framework decks
js/utils.js             Small helpers (dates, time zones, dialogs)
js/sample-data.js       Fictional demo data ("Explore with sample data")
js/views/dashboard.js   Dashboard page
js/views/meetings.js    Meetings list + "New meeting" dialog
js/views/meeting-detail.js  A single meeting (Prep / Meeting / Follow-up)
js/views/companies.js   Companies, current board, board history, seat dialogs
js/views/people.js      Board member directory and profiles
js/views/documents.js   Uploaded documents on board member and company records
js/views/settings.js    Settings, checklist templates, backup/restore
lib/                    JSZip (edits .docx/.pptx), PptxGenJS (fallback deck), minutes-base.docx (plain minutes template)
```

Common changes:
- **Email wording:** `inviteEmail()` / `deckEmail()` in `js/generators.js`
- **Minutes wording or layout:** `buildMinutes()` in `js/generators.js`
- **Framework deck behavior (date, highlighting):** `frameworkDeckFromTemplate()` in `js/office.js`
- **Colors:** the variables at the top of `css/styles.css`
- **New field on a board member:** `personForm()` / `readPersonForm()` in `js/views/people.js`

## 5. Troubleshooting

- **Blank page:** press F12 and open the **Console** tab. The error names the file and line.
- **"This browser can't open folders":** switch to Chrome or Edge.
- **"Could not save":** check that OneDrive is running and the folder still exists, then click Retry.
- **Something got deleted by mistake:** go to **Settings → Restore from backup…** and choose a file from the `backups` folder.
- **Testing on your own computer before uploading:** in this folder, run `python -m http.server 8000` and open `http://localhost:8000`.
  Opening `index.html` by double-clicking won't work, because browsers block the app's modules on `file://`.
- **Try it without real data:** add `?demo` to the URL, or click *Explore with sample data*.

## 6. Ideas for later versions

Committees · your exact Word minutes template · calendar (.ics) invites · board-member term expiry reminders · payment/stipend tracking per meeting · resolution log across meetings · attendance reports and export to Excel · document checklist (D&O questionnaires, conflict disclosures).
