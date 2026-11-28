# Shai's Life HQ

Your Muse-style life dashboard, running on your own website, with a Gemini assistant and Google Calendar.

## What's in this folder

| Path | What it is |
| --- | --- |
| `public/index.html` | The whole dashboard (pages, chat, Calendar and Recipe assistants, Connections) |
| `public/photos/` | The photos used on the page (free Unsplash licence) |
| `netlify/functions/chat.mjs` | Sends your questions to Gemini. Your key stays on the server |
| `netlify/functions/connections.mjs` | First-visit passcode setup, and connecting Gemini |
| `netlify/functions/google.mjs` | "Sign in with Google" for Google Calendar, and calendar sync |
| `netlify/functions/feed.mjs` | Fetches calendars you link by URL (safely, public addresses only) |
| `netlify/functions/page.mjs` | Reads a public job-posting page for the job import (public addresses only) |
| `netlify/functions/state.mjs` | Saves and loads your dashboard data (Netlify Blobs) |
| `netlify/functions/files.mjs` | Stores files you upload (photos, PDF, Word, PowerPoint, Excel, text) and deletes them when you remove them |
| `netlify/lib/auth.mjs` | Checks your passcode on every request |
| `netlify.toml` | Netlify settings and security headers |

How it fits together: your browser → your website's server (checks your passcode and adds your secret keys) → Google. Keys and Google tokens never reach the browser, and the page is only allowed to talk to your own site.

## 1. Put it online (about 10 minutes, no coding)

1. **GitHub.** Make a free account at **github.com**. Click **+ → New repository**, name it `shais-life-hq`, choose **Private**, then click **Create repository**. Click **uploading an existing file**, drag in **everything inside this `site` folder**, then click **Commit changes**.
   - Hidden files like `.gitignore` may not show in Finder. Press **Cmd+Shift+.** to show them. They're helpful but not required.
2. **Netlify.** Make a free account at **netlify.com**. Signing in with GitHub is easiest. Click **Add new project → Import an existing project → GitHub**, pick `shais-life-hq`, then click **Deploy**. Leave the build settings as they are.
   - Don't use Netlify's drag-and-drop deploy. It skips the server parts.
3. **Open your site right away** (something like `https://shais-life-hq.netlify.app`) and **create your passcode** on the first screen. Do this straight after deploying: until a passcode exists, whoever opens the site first gets to set it.

## 2. Connect your accounts (from the dashboard)

Go to **Settings → AI & connections**. Pink "Not connected" buttons turn green "Connected" when they work.

### Gemini (about 2 minutes)
1. Tap **Gemini AI → Not connected**.
2. Tap **Open Google AI Studio**, sign in, click **Create API key** and copy it.
3. Paste it in and tap **Connect**. Your server checks the key with Google, saves it privately, and the button turns green.
- Privacy: on Gemini's free tier, Google may use what you send to improve its products. Turning on billing for the key stops that.

### Google Calendar (one-time setup of about 10 minutes, then one tap)
Google makes every website register before it can show "Sign in with Google". The **Google Calendar → Not connected** button opens these steps with your site's exact address filled in:
1. In **Google Cloud Console**, create a project named **Shai Life HQ**.
2. Enable the **Google Calendar API**.
3. In **Google Auth Platform**: choose **External**, name the app **Shai's Life HQ** and add your email. Under **Audience**, click **Publish app**. In test mode, Google signs you out every 7 days.
4. Under **Clients**, click **Create client** and choose **Web application**. Add the redirect URI shown in the dashboard (`https://YOUR-SITE.netlify.app/api/google/callback`).
5. In Netlify, go to **Project configuration → Environment variables** and add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Then click **Deploys → Trigger deploy**.
6. Back in the dashboard, tap **Google Calendar** and sign in. Google may say it "hasn't verified this app". It's your own app, so click **Advanced → Go to Shai's Life HQ**. The button turns green.

Once connected:
- Events from the Google calendars you choose show on your dashboard calendar in blue. Tap the green button to pick which calendars show.
- To send a dashboard event to Google, open it and tap **Save to Google Calendar**. It's marked "In Google Calendar" afterwards, so it won't double up.
- Google events are read-only here. Edit them in Google Calendar.

### Any other calendar, by its link (about 1 minute each)
Under **Connections → Linked calendars**, tap **Link a calendar**, give it a name and a color, and paste its link. It turns green once it loads, and its events show on your dashboard calendar in that color. They refresh every time you come back to the site, and you can refresh them by hand in **Planners → Linked calendars**. These calendars are view-only here.

Where to find the link (the window has a "Where do I find my calendar link?" section too):
- **Google Calendar** (on a computer): Settings → pick the calendar → **Integrate calendar** → **Secret address in iCal format**.
- **Apple iCloud**: Calendar app → ⓘ next to the calendar → **Public Calendar** → **Share Link**.
- **Outlook**: Settings → Calendar → **Shared calendars** → Publish a calendar → the **ICS** link.
- **iCollege or other school calendars**: look for **Subscribe** or **Export**.

Links start with `https://` or `webcal://`. Treat secret links like passwords. They're kept inside your passcode-protected data, and only your server fetches them.

### Apple Health (your cycle, about 2 minutes)
Websites can't connect to Apple Health directly. Apple only allows iPhone apps to read it. So you bring your cycle in with Health's export file:
1. On your iPhone, open **Health**, tap your picture (top right), then **Export All Health Data → Export**.
2. Tap **Save to Files**.
3. In the dashboard, go to **Wellness → Cycle sync → Bring in from Apple Health** and pick **export.zip**. If you unzipped it, pick **export.xml**.
4. You'll see your last period start, average cycle and period length, and any new dates next to what's saved now. Tap **Use these** to save them.

The file is read in your browser and never uploaded. Only the period start dates and the averages are saved. Repeat it whenever you want to update. You can still type your cycle in by hand instead.

## 3. Make it yours
**Settings → Basics** holds everything about how the site looks, with a live preview:
- **Profile:** name, Home quote, week start and desk picture.
- **Theme:** Muse cream, Blush, Sage garden, Lavender, Ocean mist or Latte.
- **Colors:** pick your own accent and background (presets or any color). **Use the theme's colors** undoes them.
- **Fonts:** headings, handwriting and text.
- **Layout & details:** grid, dotted, lined or plain background; crisp, rounded or extra-soft corners; text size; and on/off switches for washi tape and header photos.
- **Reset all design choices** puts the original look back. Your data isn't touched.

- **Saved looks:** save the current design and switch back to it in one tap.

**Settings → Layout** controls how the site is arranged:
- **Your menu:** rename, reorder (arrows) or hide pages, choose which page the site opens on, and turn on icons beside the words.
- **Your Home page:** reorder or hide each Home section. The star picks what stays on screen in focus mode.
- **Color codes:** pick any color or a new name for each category (School, Work, Fitness…). It updates the calendar, Home and day bar.

**Settings → Planner & focus** (made with ADHD and visual learners in mind):
- **One-tap presets:** Deep focus, Easy reading, Visual mode, or Back to cozy.
- **Focus mode:** Home shows only your starred sections, and the decorations step aside.
- **Visual timer:** a colored disc that shrinks as time passes. It floats on every page and shows in the browser tab, with an optional soft chime.
- **Day bar:** shows how much of your day is left, with today's plans as colored blocks, and what's next.
- **Reading comfort:** line spacing, easy-read fonts (Atkinson Hyperlegible, Lexend), wider letters and a reading ruler.
- **Comfort & feedback:** little celebrations when you tick something off, bigger buttons, calm motion and keyboard shortcuts.

**Quick customize** (the palette button at the top) has the most-used switches in one place. The search box also runs commands, like "timer 25", "blush" or "focus".

Keyboard shortcuts: `/` or ⌘K search · `F` focus mode · `T` timer · `C` quick customize · `N` quick capture · `H` Home · `D` Desk · `?` all shortcuts.

School details (university, degree, graduation, credits, GPA) live in **Career → University → Overview**. Edit history is inside **What My AI Knows**.

## College & Career
- **Overview:** your semester at a glance, top 3 priorities, deadlines and career progress. **Plan My Week with AI** opens the calendar assistant, and you approve every block.
- **University:** a weekly timetable, deadlines grouped by urgency, and a card for each class. Tap a class to open its workspace.
- **Each class has its own workspace:** an assignment checklist (status, priority, weight, time estimate, attachments, filters), its own files (syllabus, slides, instructions, study guides), grade categories with an actual grade and a what-if calculator, and rich-text notes you can search.
- **Files:** PDF, Word, PowerPoint, Excel, text and photos up to 5 MB each are stored privately on your site. Deleting a file removes it from storage. For bigger files, add a Drive or OneDrive link.
- **Career:** an overview with this week's career priorities and what you're looking for (editable), an 8-column application board you can drag cards across, a Summer 2027 internship tracker with a recruiting timeline built from your own dates, a document library that tracks which resume you sent, networking with follow-ups and message templates, and a prep page for each interview (STAR answers, questions to ask, and a mock interview with your Gemini assistant).
- **Skill Building:** an Accounting path (Foundation → Practice → Application → Job Readiness) and an Excel path (Beginner → Intermediate → Accounting Applications) with your topics, lessons, practice, confidence dots and review stars; weekly learning goals; an AI tutor that teaches step by step with practice and quizzes; and certifications kept separate as earned vs. researching.
- **Connected everywhere:** assignments, exams, interviews, application deadlines and follow-ups, thank-you notes and recruiting dates appear on your Planner calendar, Home and in your assistant automatically, from the same records. Ticking something off updates it everywhere.
- **Classes on your calendar:** in **University › My degree journey**, add the first and last day of classes and any no-class dates (breaks, holidays). Your weekly classes then show on the calendar and in the .ics export, skipping those dates. Class times you already added by hand aren't doubled.
- **AI features (need Gemini connected):**
  - **Import Syllabus with AI** (a class's Syllabus & Files tab): reads a PDF, Word (.docx), photo or text syllabus and previews the professor details, grading weights and every stated deadline. Unclear dates are flagged, never guessed. Duplicates are skipped, the original file is kept, and one tap undoes the whole import.
  - **Add from a posting link or screenshot** (Applications): fills in a new application for you to check before saving. Some sites (LinkedIn, Indeed) block reading links; use a screenshot or paste the text instead.
  - **Smart import** (College & Career Overview, or Settings › AI & connections): drop in a syllabus, schedule screenshot, job posting, resume, .ics file or calendar link. Your assistant works out where it belongs and asks when it isn't sure.
  - **Assistants:** an "Ask AI" button on every College & Career page, a Study Assistant inside each class that uses the files you tick, and a resume assistant that only uses what's really in your resume. Every change is previewed, approved and undoable (Settings › What My AI Knows › Edit history).
  - **Briefings:** "Today's briefing" on Home and the Overview (classes, due soon, priorities, interviews, follow-ups, free work blocks), plus a **Weekly School & Career Reset** that proposes your week for you to approve.

## Edit mode: design it yourself, no code
Tap the **pencil** at the top (on a phone: the **palette** button › **Edit this page**), or press **E**. Every card gets a little toolbar:
- **Drag the dots** to move a card, or use the arrows. Works with a mouse or your finger.
- **Resize** to make a card normal, wide or a full row.
- **Palette** to pick a card color and washi tape.
- **Pencil** to rename a card. Put a word in *stars* to make it pink and italic.
- **Eye** to hide a card. Hidden cards stay faded while you edit, so you can bring them back.

The bar at the top adds your own **sticky notes, photos, quotes and links** to the page (at the top or bottom). **Reset this view** puts the cards back to how they started without touching your data or notes. Tap **Done** (or press Esc) when you're finished. Changes save with the rest of your data, so they match on your phone and laptop. Each tab remembers its own layout, and all class pages share one layout. The Desk can't be edited.

## Finance
Four tabs, all using only numbers you enter or import:
- **Accounts & net worth:** account cards (checking, savings, cash, investments, credit cards, loans), a net worth line from real monthly snapshots (3M / 6M / 1Y / All), gentle insights and a **Hide amounts** switch. A debt linked to an account is counted once. Never type passwords or full card numbers; the form refuses long numbers.
- **Zero-based budget:** income (typed or from paychecks), planned amounts per category, Left to assign (green when every dollar has a job), spending with search and filters, receipts, and **Copy last month**. Transfers and card payments never count as spending. Categories you correct are remembered for next time.
- **Paycheck planner:** set how you’re paid, then each payday shows the bills due before the next one, suggested groceries and savings, and what’s flexible. **I got paid** records the real amount. It never moves money.
- **Debt & savings:** Avalanche or Snowball, an extra-payment slider, a debt-free estimate and a chart against minimums only. **Pay** records a payment you already made (interest you enter is kept apart from principal). Sinking funds with Add money / Withdraw, history and 25/50/75/100% celebrations.
- **Subscriptions:** weekly / monthly / yearly / custom, Active / Paused / Canceled, monthly and yearly totals, a **Worth it?** list and an AI review that only suggests. Recurring bills sit beside them; only you can mark a bill paid.
- **Money calendar** (week or month) and reminders 7 / 3 / 1 / 0 days before. Bills and renewals also show on Home and the Planner.
- **Import:** a bank CSV is read in your browser; receipts, bill screenshots and PDF statements are read by your assistant. You see a preview with suggested categories, and likely duplicates are unticked. Banks are not connected directly.
- **Ask AI about my money** (the button on the Finance page) sees your money data only if Money is allowed in **Settings › Privacy & memory**. Budget changes come as Accept / Decline cards with undo.

## Library & reading journal
- **Bookshelf:** every book shows its cover, title, author, a status ribbon, stars, spice (if you add it), and genre and trope tags. Tap any book to open its own journal page.
- **Cover designer** (open a book › **Design the cover**):
  - 16 templates, including minimalist editorial, vintage classic, soft pastel, dark academia, botanical, romantic, modern abstract, cozy cottage, luxury hardcover and scrapbook collage. Each has its own layout, font and illustration.
  - **Customize** lets you pick the background (with an optional gradient), text and decoration colors, 8 fonts, where the title and author sit, title size, 20 patterns and illustrations, and a cover style (paperback, hardcover, linen, gold foil, scrapbook label).
  - **Real cover:** upload a photo of it, or search Open Library for it (search needs the live site). The real cover is stored with the book’s details, separate from your designs, so switching back and forth never loses it.
- **Book journal:**
  - Book details, then progress (current page, %, start and finish dates, and a finish-by goal with pages per day).
  - Reading sessions, which also show on your Planner.
  - Your review: stars, spice, favorite characters and scenes, thoughts, and whether you’d recommend or reread it.
  - That book’s quotes.
- **Favourite quotes:**
  - Sticky-note wall (the default), Gallery or List view.
  - Filter by book, search, show favorites only, sort, and drag notes to rearrange them.
  - Each quote can have its own note color, handwriting and size.
  - Every quote is one record linked to its book, so an edit or delete shows up everywhere. Old single “favorite quote” fields were moved into the quote wall once, word for word.
- **Goals & rewards:**
  - Yearly and monthly goals, pages read, reading streak, books per month, pages per month and a genre breakdown.
  - Optional achievements with a small celebration.
  - Toggles to show a quote of the day and your current book on Home, and favourite quotes in Mindset.
  - Pages and streaks come only from page numbers and sessions you log.
- **Adding books:** type one in, search Open Library by title, author or ISBN (live site only), or import a CSV, for example a Goodreads or StoryGraph export. Every option shows a preview first and skips books you already have.
- **Ask AI about my library** uses your saved books, quotes, reviews and reading taste. Book suggestions come from Gemini’s general knowledge (it can’t browse), and each one waits for you to approve it before it’s added to Want to read. It never makes up quotes.

## Manifestation Matrix (Mindset)
- **Three columns** (Soon · 3 months, Becoming · 6 months, Arrived · 1 year), each holding “I am becoming…” cards with milestones. The gear button renames the columns, changes their timeframes and turns celebrations on or off.
- **Starter goals:** six suggested goals are added the first time you open the tab. None of their milestones start checked. Edit or delete any of them. Your old free-write matrix notes are kept word for word under “Your earlier matrix notes”, and Growth milestones are still below the board.
- **Editing:** tap a card to edit it. You can:
  - change the statement, timeframe, target date, life area, card color, notes and inspiration images
  - add, edit, reorder, weight (×1–×3) or delete milestones
  - archive, restore or delete the goal
  - drag cards between columns
  - undo any change from the toast or in Settings › Edit history
- **Progress:** calculated only from milestones, using the weights. A goal without milestones says “Not yet tracked”. A target date that has passed keeps your progress and offers to adjust the goal.
- **Linked milestones** tick themselves from your real records: assignments, study sessions, syllabi, workouts, applications, internship applications, contacts, learning goals, finished books, savings contributions or amounts, budgeted months, and days with spending logged. You set the target number and the date to count from. Nothing is copied, so nothing is duplicated.
- **Weekly review and Monthly summary:** what you finished, goals that need attention, upcoming target dates, and next steps. Marking a month reviewed counts toward your badges.
- **Rewards:** sparkles and badges for your first milestone, halfway, arrived and monthly reviews. They also add a “Becoming Her” badge to your Rewards.
- **Ask AI about my goals:** this is the floating button on this tab. Its suggestions come as Accept / Decline / Edit cards, and it only quotes the progress the dashboard has calculated.

## Journal (Mindset)
- **Mindset tabs:** Vision board, Manifestation matrix and Journal. The Affirmations tab is gone, but any affirmations you saved are still kept in your data.
- **Today’s guided prompt:** a new growth prompt each day, or tap “A different prompt” before you start writing. Your answer saves by date as you type.
- **Morning brain dump:** lined free-writing that saves by date as you type. You can clear it, with undo. The quick-capture brain dump still works, and those entries go to Past entries.
- **Gratitude log:** three lines a day, saved by date.
- **Shadow work:** three gentle prompts each week (“Other prompts” shows more). Tap **Write** to answer one. You can edit today’s answer, and earlier answers to the same prompt are listed underneath it.
- **Past entries:** every entry as a card showing its type, title, preview and date. You can filter by type, search, open an entry to edit or delete it (with undo in Edit history), and add a **New entry** for any date. Older entries and your earlier gratitude list are kept.

## Other things
- **Phone:** open your site in Safari, tap **Share → Add to Home Screen**, and sign in once with your passcode.
- **Bring over old data:** in the old version, go to **Settings → Data & backups → Export backup**. In the new site, go to **Settings → Data & backups → Import backup**.
- **Edit the page:** replace `public/index.html` on GitHub. Netlify redeploys by itself.
- **Optional Netlify settings:** `APP_PASSCODE` (overrides the passcode you created), `GEMINI_API_KEY` and `GEMINI_MODEL` (override the Connect button).

## After you deploy: a 20-minute check
Everything was tested in a browser with a simulated server and a simulated Gemini. These steps confirm it works with your real accounts:
1. Open your site and sign in with your passcode. **Settings** should show a green **Storage: Synced** light at the top (Data & backups has the details).
2. Add a test assignment on your laptop, then open the site on your phone. It should be there.
3. **College & Career › University › a class › Syllabus & Files:** upload a real syllabus PDF, then tap **Import Syllabus with AI**. Check the preview, add it, then tap **Undo all of it**.
4. **Career › Applications › Add from a posting link or screenshot:** try a company career-page link, then a screenshot.
5. Ask the **Ask AI** button “What do I need to finish this week?”
6. In **My degree journey**, add your first and last day of classes and confirm your classes appear on the Planner.
7. **Finance:** add an account and a bill, import a CSV from your bank’s website, and ask “What bills are due before my next paycheck?”
8. **Library:** open a book, tap Design the cover, search Open Library for its real cover, and add a quote. Check that it appears on the Favourite quotes wall.
9. **Manifestation Matrix:** in Mindset, tick a milestone, refresh the page and check it stayed ticked, then open the same tab on your phone. In Journal, answer today’s prompt and confirm it shows in Past entries after a refresh.
10. **Skill Building › Academy:** take one quiz, get one wrong on purpose, and check it lands in the **Mistake notebook**. Tap **I don’t understand** and confirm your AI tutor answers. Refresh on your phone: the quiz should still show.
11. **University › Study plan:** give an assignment an hours estimate, tap **Suggest sessions**, accept one, and check it shows in Planners and on Home.
12. **Smart Import:** drag a syllabus or screenshot onto any page (or press **I**). Check the preview, and that anything already saved is flagged **Possible duplicate**.
13. **Planners › Day:** tap **Simplify my day**, accept one suggested move, then Undo it.
14. **Settings:** search for “backup”, then open **Edit anything** and export one list as a CSV.
15. Delete the test items when you’re done (Settings › Edit anything is the quickest way).

If a step fails, note what it said. The error messages are written to tell you what to fix.

## If something isn't working

| You see | What to do |
| --- | --- |
| "Connections work once your site is online" | You're opening the file on your computer. Open your Netlify site instead |
| Gemini: "Google didn't accept that key" | Copy the key again from AI Studio, including every character |
| Gemini: "Usage limit was reached" | Wait a minute (free-tier limits), or turn on billing for the key |
| Google: the setup steps keep appearing | `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` is missing in Netlify, or you didn't redeploy afterwards |
| Google: "redirect_uri_mismatch" | The redirect URI in Google Cloud must match your site address exactly, including `https://` |
| Google signs you out after a week | In Google Auth Platform → Audience, click **Publish app** |
| A linked calendar says "That calendar is private" | Use its secret or public iCal link, not the normal sharing link |
| Storage says "This browser only" | The server parts aren't running. Deploy from GitHub, not drag-and-drop |
| Forgot your passcode | In Netlify, set `APP_PASSCODE` to a new one and redeploy. That one then works |

## Privacy and security
- Your passcode is stored on your server as a salted hash, not as plain text. Wrong guesses are slowed down.
- Your Gemini key and Google tokens live only in your site's private server storage. They're not in the page, in GitHub or in your browser.
- Google access is limited to your calendars. Disconnecting signs the site out of Google, and nothing in your Google Calendar is deleted.
- Your Apple Health export is read in your browser and never uploaded.
- Health, sleep and cycle data is **off** for the assistant by default (Settings → What My AI Knows → Privacy).
- Uploaded photos and PDFs get long random links, which only appear inside your passcode-protected data.
- Security headers stop the page from sending data to any other website.

## Planners upgrades

- **Quick add** (above the tabs on Day, Week, Month and Plan my week): type a time block in plain words — `Dentist tue 3-4pm @Main St`, `Study weekdays 9am for 2h #school`, `Lunch tomorrow at 1`. It understands today/tomorrow, weekdays ("next fri"), dates (`dec 3`, `12/5`), times and ranges, `for 2h`, `weekly` / `weekdays` / `every thursday`, `@place` and `#category`. A preview line shows exactly what will be added before you press Enter; Undo is in the toast. No AI is involved — it's plain rules running in your browser. If no date is typed it uses the day you're viewing.
- **Day:** a red "now" line on today's timeline; a Top 3 for any day (today's is the same list as on Home); and Free time — gaps of 30+ minutes between 8am and 10pm, tap one to block it.
- **Week:** a summary card with a one-line weekly focus, hours scheduled (only items that have a start and end time), due items, busiest day and time by category. On a computer, drag a one-off time block onto another day to move it (Undo in the toast). Repeating blocks and items from other pages are moved from their own forms.
- **Month:** your monthly goals with progress sit above the calendar; tap one to open Goals.
- **Shortcuts** (Planners only, when keyboard shortcuts are on): ← / → previous / next day, week or month; **B** jumps to quick add.

## Accounting & Excel Academy (College & Career › Skill Building)

- **Academy** tab: 47 built-in lessons. Accounting has 4 levels (Foundations, Financial, Managerial, Real-World; 28 lessons) and Excel has 3 (Beginner, Intermediate, Accounting Applications; 19 lessons). Every lesson goes Explain → Show me → Practice → Quiz → Review.
- Quizzes are graded instantly. Wrong answers are saved automatically to the **Mistake notebook**; answering the same question right later marks it "Got it now". You can also add mistakes from class by hand.
- **Practice next** recommends lessons with open mistakes first, then your next unfinished lesson. Progress only counts lessons you mark complete and quizzes you actually take.
- **I don't understand** sends the lesson step to your AI tutor for a simpler explanation (needs Gemini on the live site; otherwise it says so).
- 8 lessons include a **practice file** (.csv with live formulas; opens in Excel).
- **Plan a 30-min review** suggests your next free gap (you confirm it in the time-block form); **Add to this week's goals** adds it to Skill Building › This week.
- Data: `acadLog` (completed lessons, quiz scores, practice) and `mistakes` collections, saved and synced like everything else; editable and undoable from Edit history.
- Content is general textbook material; follow your professor/textbook if they differ. Tax lesson avoids year-specific numbers on purpose.

## Settings › Control Center

- **Search** (press `/` on Settings): finds any setting, switch, record type or page by everyday words (e.g. "confetti", "dark", "backup", "undo") and jumps to it with a highlight.
- **Live status** tiles come from real checks only: storage (this browser vs synced to your website), Gemini, Google Calendar, calendar links, and how many records are saved.
- **Seven areas**: Look & style · Pages & layout · Planner & focus · AI & connections · Privacy & memory (What the AI knows + Edit history & undo) · Edit anything · Data & backups. All the old settings are still there; the old tab links still work.
- **Edit anything**: every record type the dashboard saves, grouped by page, with counts. Open one to search, edit, delete (with Undo) or add records, or export it as a CSV. Card layouts are still edited with the pencil on each page.

## University › Study plan and My degree journey (Phase 2)

- **Study plan** (new sub-tab in University): assignments due in the next 14 days and exams in the next 21. Type how many hours each needs (assignments already had "Estimated hours"; exams now have "Prep hours planned"). Nothing is guessed.
- **Suggest sessions** finds free time between 8am and 10pm around classes, shifts, appointments and other plans, puts at most one session per item per day before its due date, and respects your **max study a day** (default 2 h). Each suggestion has Accept / Decline and editable date, time and length; **Accept all** adds them as one Undo step. Overlaps are checked before anything is saved. Classes, shifts and appointments are never moved.
- Accepted sessions are normal time blocks ("Study: …"), so they appear in Planners, Home and the calendar, and count toward the item's planned hours.
- **My degree journey** now also has: a **Graduation plan** (semesters left from your current semester to your expected graduation, credits left, credits needed per semester, optional summers), **Degree requirements** (copied by you from your newest Degree Works audit; tap a status to move it along), and **Semester goals**.
- Accuracy depends on what you enter from your audit; nothing about your credits or requirements is assumed.

## Career readiness, Portfolio and Job match (Phase 3)

- **Career › Overview** now starts with the **Career readiness roadmap**: Learn skills → Practice projects → Portfolio → Apply → Interview prep → Work experience. Each step shows facts from your saved records (Academy lessons, certifications, projects, documents, applications, STAR answers, interviews, logged shift hours, offers) plus one next action. Tick "I'm done with this" to mark a step yourself.
- **Job match** (button on the roadmap): paste a posting or pick a saved application. It sorts the skills it recognizes into *relevant qualifications you can show* (with where the evidence comes from), *studied but not yet experience* (Academy lessons — phrase as coursework), and *missing* (with a link to the matching lesson). It also checks the posting's hours/days against this semester's class times and gives resume suggestions. It never adds skills you haven't saved. "Deeper check against my resume" uses the existing AI resume assistant (needs Gemini).
- **Career › Documents** now has two sub-tabs: **Document library** (unchanged) and **Portfolio** — Projects (with skills and a showcase star), **Skills I can claim** (with where you used each one; Job match relies on this), resumes & letters, earned certifications, and Accomplishments.

## Smart Import, one place for every upload (Phase 4)

- There is now **one** upload area: Smart Import. The older "Import documents & photos" card in Settings was folded in; its extra types are now Smart Import destinations: **A receipt**, **A list of assignments** and **Something else** (alongside syllabus, job posting, schedule, calendar file/link, resume, workout routine, recipe/grocery list, something to learn from). The ".ics" button in Settings opens Smart Import too.
- Open it from anywhere: the **+** quick menu, the search box (type "import"), the **I** key, or just **drop a file anywhere on the page**.
- Every AI approval card now flags a **Possible duplicate** (same name and date as something already saved) and leaves it unticked, so you decide. Nothing is saved until you approve.
- Reading files and links needs Gemini on the live site; calendar files (.ics) are read without AI.

## Daily capacity and Simplify my day (Phase 5, Planners › Day)

- **Daily capacity** (today and future days): a bar of your 8am–10pm window split into fixed plans (classes, shifts, appointments, anything repeating or from another page), flexible plans (one-off study sessions and personal / gym / self-care blocks you made), breaks (about 10 min per 90 min of plans) and realistic free time. It also checks whether tasks due in the next 2 days still fit, using your hours estimates (items without an estimate aren't counted, and it says so).
- **Simplify my day** (button above it): shows only what must happen, deadlines to protect and your #1 priority, hides the habits card for that day, and offers to move priorities 2–3 to tomorrow's Top 3. Flexible plans get a suggested new date/time in free time (study sessions are never pushed past their due date). Each has Accept / Decline and editable date & time; **Accept all** is one Undo step. Fixed plans are never moved, and nothing is moved or deleted until you accept. "Back to my full day" turns it off.
- Weekly planning already had a Weekly reset with approve-one-or-all suggestion cards (Planners › Plan my week), so it was left as is.

## Wellness & Finance additions (Phase 6)

Already there and left as is: per-set weight/reps logging with last time, best and PR badges; strength progress charts; workout rotation and rest days; meal plan with nutrition from ingredients and grocery lists; water in ml/L/oz/gal; Cycle sync with editable history; budget categories for car payment, insurance and gas; the paycheck card.

New, at the bottom of **Finance › Zero-based budget**:
- **Variable income**: your last 6 months of income marked *received* (falls back to logged paychecks), with average, best and **lowest of the last 3 months** (the safest number to budget with). Nothing is estimated.
- **Split a paycheck**: type an amount and see it divided by your own rules (% or $), with what's left for spending. It's a calculator only — it never moves money or adds transactions.
- **Car costs**: car-related spending this month and the 3-month average, from your real transactions (car/gas/insurance/parking categories and common gas stations/auto shops), plus **Car maintenance** reminders (oil change, registration…) with a next-due date that shows on your calendar. "Done today" rolls it forward by its repeat months (with Undo).

New, at the top of **Wellness › Sleep & water**:
- **Energy & recovery** check-in (optional): energy, stress and soreness 1–5, next to the sleep you logged for the week, with gentle planning tips (e.g. a link to Simplify my day when energy is low). It's marked sensitive and is hidden from the AI unless you allow health data in Settings › Privacy & memory. Planning tips only, not medical advice.

## Becoming Her on Home & Planner, and new badges (Phase 7)

- **Choose goals** (Mindset › Manifestation matrix › "Show on Home & Planner", or "Choose goals" on the card): tick which Becoming Her goals appear on **Home** and/or **Planners › Week**.
- The **Becoming Her this week** card shows the next one or two open milestones of each chosen goal (milestones that tick themselves from linked data are left out). Tick one to finish it (Undo in the toast), **Plan** suggests your next free 30 minutes (you confirm in the time-block form), and **Not this week** hides it until next week. Nothing becomes a to-do unless you plan it.
- **New badges** (alongside the existing ones, same rewards settings): Accounting Apprentice (10 Academy lessons), Foundations Finished (all of Level 1), Excel Explorer (Excel Beginner), Mistake Fixer (5 mistakes turned into "Got it now"), Portfolio Builder (3 projects), Goal Getter (a fully funded savings goal), Small Steps (5 Becoming Her steps from the weekly card). All are earned only from saved activity; rest days and skipped weeks never count against you.

## Style & Beauty (redesigned)
- **Beauty schedule**: one card per treatment, with its category, a countdown ("in 4 days" / "1 day over"), the date, how often it repeats, where, and a progress bar. **Done today** moves the next date forward by the repeat, and the toast lets you Undo. Set *Category* and *Repeat every (days)* when you add or edit a treatment. Older appointments saved "every N weeks" are shown in days automatically.
- **Skincare**: a pink banner lists products that have expired or expire within 30 days, and **Add to shopping list** puts them on your list. The Morning and Night routines are built from your products: set *Used in* (AM, PM or AM + PM) and *Order in routine*. **Product inventory** lists every product with its step, when it's used, opened and expiry dates, and price, plus the total on the shelf.
- **Shopping list**: unchanged.
- The Capsule wardrobe and Outfits tabs are gone, but nothing was deleted. Your saved pieces and outfits are still in Settings › Edit anything.

## Internship simulator (Career › Skill Building › Internship sim)
- Six realistic first-month tasks at **Maple Street Bakery**, a made-up practice company: record journal entries, reconcile the bank, run an AP three-way match, audit an expense report, post month-end adjusting entries, and build a sales summary for the owner.
- Each task has a memo from your "manager", a workpaper table plus a **Download for Excel (.csv)** file, answer questions (numbers or multiple choice), and a note you write back.
- **Check my work** grades it in the browser. No AI or internet is needed. Answers save as you type, so you can leave and come back.
- Wrong answers go to the **Mistake notebook**. When you answer them right later, they're marked "Got it now".
- **Submit to manager** saves the task with its score and your note. Once a task is submitted, **Add to my portfolio** opens a pre-filled portfolio entry that is clearly labeled as practice, so it's never presented as real job experience.
- Each card shows which Academy lessons help most. You can start any task at any time.

## Life admin (Planners › Life admin)
- One page for everything with a due date. **Coming up** lists anything that needs attention first (overdue, expired, or inside its reminder window), then This week, Next week and Later. You can show 14, 30, 60 or 90 days and filter by Paperwork, Money, Car, Appointments or Beauty.
- It reads what you already keep, so nothing is duplicated:
  - bills, subscriptions, debt payments and car maintenance (Finance)
  - the Beauty schedule (Style & Beauty)
  - calendar events in the **Appointment** category

  Tap any row to edit the original. Done buttons work right there: **Paid** for bills, **Done** for car and beauty, **Renewed** for paperwork. Each one can be undone.
- **Important paperwork** is the one new list, for things like a license, registration, insurance, lease, FAFSA or taxes. Each item can have:
  - an expiry date (it also shows on your calendar)
  - how many days ahead to remind you (30 by default)
  - how often it renews (if set, **Renewed** moves the date forward automatically)
  - how to renew, a renewal link, and an optional copy of the document

  The **Quick add** chips pre-fill common documents.
- **Home** shows a small Life admin card when something is due in the next 2 weeks.
- Paperwork is never sent to the AI. Don't store full ID, policy or account numbers.
- Reminders show only inside the dashboard. Email or text reminders would need a server-side scheduler, which this site doesn't have.

## Energy-based scheduling
- **Planners › Day › Daily capacity** has an "Energy today" 1–5 check-in. It's the same check-in as Wellness, saved once. At 2/5 the day plans on about 75% of your free time, and at 1/5 about 60%. The card says so and offers **Simplify my day**.
- **Your pattern**: Wellness › Sleep & water shows your average energy for each weekday over the last 8 weeks. It's based only on your check-ins and needs at least 8 of them, with 2 or more on a weekday before that day counts. A weekday that's clearly lower than the rest becomes a "lighter day":
  - **Daily capacity** for that day plans on about 75%.
  - **Simplify my day** suggests moving flexible plans to your other days first.
  - **Study plan** uses a smaller daily study cap that day and labels its suggested sessions ("lighter day" or "usually a good-energy day").
- It never moves anything on its own, never touches classes, shifts or appointments, and doesn't track time of day (check-ins are once a day).
- Turn it off with **Use in planning** on the Wellness pattern card, or **Turn off** in the Study plan. Energy stays under your health privacy setting for the AI.

## Focus Room
- A calm full-screen study space. Open it from **Planners › Day** (Open Focus Room), the **Study plan**, the **Focus time** card on Analytics, or the command palette (type "focus").
- **Pick what you're working on**: today's planned study sessions, upcoming assignments and exams from your Study plan, your next Academy lesson, or "Something else" with an optional course. You can add a one-line goal, then choose 25, 45, 60 or 90 minutes.
- **While it runs**: a big countdown ring with Pause, +5 min and **End early**. Ending early asks whether to save the minutes you actually focused. **Play soft sound** plays gentle background noise generated in the browser (no files or streaming).
- **Parking lot**: jot down stray thoughts to deal with later. Each one can go to today's Top 3, become a time block, or be removed. They stay until you clear them.
- **When it ends**: you see how long you focused and today's total, can add a note on how it went, then take a 5-minute break, do another round, or go back.
- Sessions go into your existing focus log with the **course**, what you worked on and your goal. **Analytics › Focus time** shows this week by course and the last 4 weeks.
- Leaving the room (or pressing Esc) doesn't stop the timer. It keeps running in the small floating timer, and reopening the room picks up where you were.

## Smart Life Inbox
- **Capture**: the **+** button or the **N** key now opens the Inbox first. Type one thing per line, and each line becomes its own item. Brain dump, Time block and Expense are still there as tabs. **File or photo** opens Smart Import, as before.
- **Sort**: the **Inbox** card at the bottom of Home lists everything waiting, and the + button shows how many. Each item gets a suggested destination, worked out on your device (no AI):
  - an Assignment or Exam (it spots course names and due dates, like "Tax memo due Fri ACCT 4101")
  - a Time block ("dentist Tue 3pm")
  - a To-do / reminder (anything starting with email, call, ask…)
  - the Grocery or Personal care list
  - Paperwork
  - today's Top 3
  - a Journal note
- You can change the destination, then choose **File it**, **Edit first** (opens the full form, and the item leaves the Inbox only if you save), or ✕ to delete. **File all as suggested** handles everything with a clear match. Every filing and deletion can be undone.
- Thoughts you park in the **Focus Room** go here too, so there's one place to sort.
- Search or the command palette: "Open my inbox".
- Forwarding emails or texts into the Inbox would need a server that receives mail, which this site doesn't have.

## My info folder (Settings › Privacy & memory › What the AI knows)
- Everything your dashboard knows about you, filed into four folders: **School & career**, **Health & body**, **Food** and **Life & planning**. Each folder tab shows how many topics and items are inside.
- Each topic is a sheet showing **Your notes** (edit or delete them right there) and **From your dashboard** (read live from your pages). It also has **Add a note** and **Edit on its page**, which jumps to where that information lives.
- **Search the folder** looks across all folders at once.
- **What the AI can read** sits in a bar at the top. Click **Change** to flip the Health, Money and Journal switches. Health topics are labeled "Private · AI can't see" until you share them.
- **Export all** and **Notes only** still download your data.

## The Desk (redesign, Phase 1 of 4)
- Same illustrated desk and colors, now arranged in zones:
  - **top:** books (Library), laptop with its screen open (Career & School), desk calendar showing today's date (Planners)
  - **left:** headphones (Mindset & Focus), fruit bowl (Wellness)
  - **center:** the notebook (Today)
  - **right:** clipboard (Analytics), iced coffee (Lifestyle), calculator (Finance)
  - **bottom right:** phone (Quick actions)
- **New desk items, each with a job:**
  - phone: opens Quick capture
  - polaroid: Vision board
  - highlighters: Academy
  - water bottle: Sleep & water
  - beauty pouch: Style & Beauty
  - boarding pass: Travel
  - sticky notes: today's plan
  - reward star: your badges
  - car key: Life admin
- Labels sit under their objects. On narrower screens they're nudged back on screen and never overlap. Hover any small item to see its name.
- If you use your own photo as the desk, it keeps the original labels.
- Coming next: the notebook shows your real day (Phase 2), then objects show live info, and the phone opens a Quick Actions menu (Phase 3).

### The Desk, Phase 2: the live Today notebook
- **Left page:**
  - your **Top 3**: type straight into an empty line, tap the circle to tick it off (with a sparkle)
  - a **quick note** line (press Enter to send it to your Inbox)
  - links to your journal and Inbox
- **Right page:**
  - **schedule**: your next three things still to come today
  - **due soon**: assignments, exams, bills, paperwork and car items in the next 3 days, with overdue ones marked
  - "open my day"
- **Sticky notes:** yellow shows what's due today. Pink shows what's overdue, otherwise today's reminders, your Inbox count, or "you're on track".
- **Under the greeting:** a one-line summary, e.g. "2 classes · 1 shift · 1 due today · 1 in your inbox".
- **Desk note:** one gentle nudge at a time, chosen by simple rules from your own data (it isn't AI). Examples: "Today looks busy. Want me to simplify it?", something overdue, picking your Top 3, a full Inbox, an energy check-in, or an expired product. Tap ✕ to hide that note for today.
- **On phones:** the desk turns sideways, so the same Today content appears as an upright card at the bottom. Tap it to open or close it.
- Tapping a blank part of the notebook still opens Home.

### The Desk, Phase 3: live objects, peek cards, Quick Actions
- **Objects show a little real info** (or "—" when there's nothing saved yet):
  - **laptop screen:** next class, next due item, Academy progress
  - **calculator:** what's left to spend this month (hidden if you hide money amounts)
  - **water bottle:** fills up with today's water
  - **clipboard:** bars for the last 5 days of activity
  - **boarding pass:** your next trip and how many days until it
  - **top book:** what you're reading
  - **reward star:** how many badges you've earned
  - **car key:** a red dot when something in Life admin needs attention
  - **phone:** your Inbox count
  - **little tag by the coffee:** your next plan
- **Tap a main object** (laptop, books, calendar, clipboard, headphones, bowl, coffee, calculator, beauty pouch) to open a **peek card**: a few live details, 3–5 shortcuts, and "Open …". Tap outside it, press Esc, or tap the object again to close it. The labels still go straight to the page.
- **Tap the phone** for **Quick Actions:** add task, add event, add expense, log water, upload, ask AI, add meal, add workout, plus Quick capture.
- **Tap the water bottle** to log a glass. You'll see a toast with Undo, and a celebration when you hit your goal.
- On phones, peek cards open as an upright sheet at the bottom of the screen.

### The Desk, Phase 4: polish
- **Hover** over an object and it softly brightens with a deeper shadow, so you can tell it's tappable.
- **Keyboard:** press Tab to move between desk objects (each gets a pink glow), Enter or Space to open one, and Esc to close a peek card.
- **Settings › Basics › Desk labels:** **Always**, or **On hover** to keep the desk clean and show each label only when you point at its object. Phones and tablets always show labels.
- Sparkles appear where you tick things off. Animations calm down if your device is set to reduce motion.

**The desk redesign is complete (Phases 1–4).** It's the same illustrated desk with zones, a live Today notebook, live objects, peek cards and Quick Actions, and it works on phones (an upright Today card and bottom-sheet peeks), tablets and desktops.

## Safer syncing (Pocket Assistant, step 1)
- Each saved section of your dashboard now has a version number on your website.
- If something changed a section since your page last loaded it (your phone, another tab, or later the texting assistant), the save isn't allowed to overwrite it. Your page downloads the newer copy, combines both sets of changes, and saves again:
  - Lists combine item by item.
  - Settings combine field by field.
  - If both sides changed the very same field, the edit you just made on screen wins.
- While the dashboard is open, it checks for changes every 3 minutes, and whenever you come back to the tab.
- **To deploy:** upload these four files to your GitHub repository (Netlify redeploys on its own):
  - `public/index.html`
  - `netlify/lib/state.mjs` (new)
  - `netlify/functions/state.mjs`
  - `package.json`

## Pocket Assistant, step 2: settings (Settings › AI & connections › Pocket Assistant)
- **Status:** four steps (Twilio connected → your phone verified → your consent → texts on). It only shows green for what the server actually confirms. "Send me texts" stays locked until everything is really ready, so nothing pretends to send.
- **Daily messages:** each one has an on/off switch and a time.
  - Morning briefing
  - Deadline alerts (same day up to a week ahead, and only sent when something is actually due)
  - Evening check-in
  - Weekly reset (pick a day)
  - Water reminders
- **Categories:** University, Academy, Career, Wellness, Finance, Lifestyle and Mindset. Each can be *Alerts too*, *Briefings* only, or *Off*.
- **Quiet hours, most texts per day, and timezone.**
- **Privacy:** money amounts and health details stay out of texts unless you switch them on. Journal text is never sent.
- **Preview a text:** shows exactly what each message would say right now, written from your saved records. Nothing is sent.
- **Message history** (fills in once texting is live), **consent** (required before any text, and you can withdraw it anytime), and a **monthly cost estimate** based on your settings.
- The message writer is a separate file, `public/pocket-compose.js`. The page uses it for previews, and the server will use the same file to write the real texts.
- **To deploy:** upload these to GitHub:
  - `public/index.html`
  - `public/pocket-compose.js` (new)
  - `netlify/functions/pocket.mjs` (new)
  - plus the step 1 files if they aren't up yet

## Pocket Assistant, step 3: connect your phone (Settings › AI & connections › Pocket Assistant)
- **Before you start:** connect Twilio by following the guide on that page.
  1. Create a Twilio account and upgrade it.
  2. Buy a US number that can send texts.
  3. Register for US texting (A2P 10DLC, "Sole Proprietor" if you don't have a business EIN).
  4. Create a Messaging Service and add your number to it.
  5. Add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_MESSAGING_SERVICE_SID` in Netlify › Environment variables, then redeploy.

  Your keys go only into Netlify, never into the dashboard or a chat.
- **Connect your phone:** tick consent, enter your mobile number, then type the 6-digit code you receive. The code expires in 10 minutes, and there are limits on how many codes and wrong tries are allowed. Your number is stored only on your server and shown masked (•••• 1234).
- **Send a test text** sends one real text. **Message history** shows every text and whether it was delivered; Twilio reports delivery back, and those reports are only accepted if Twilio's signature checks out.
- If you ever reply STOP, the page shows that texts are blocked and how to allow them again (text START). **Remove my number** deletes it from your server.
- Scheduled briefings and alerts come in step 4. Replying by text comes in step 5.
- **To deploy:** upload to GitHub:
  - `public/index.html`
  - `netlify/functions/pocket.mjs`
  - `netlify/lib/twilio.mjs` (new)
  - `netlify/lib/smslog.mjs` (new)

## My Social Life ♡ (Phase 1: foundation)
A new folder in the menu, right after Lifestyle, with seven tabs. It uses your existing records, so nothing is duplicated:
plans are the same "Friends & family plans" as Lifestyle, people are your birthday list, ideas are your Hit lists and Bucket list.
- **Social Home**: next confirmed outing with a countdown, real counts (outings this month, people you saw, ideas saved, birthdays soon), plans for the next 30 days, plans waiting on a reply (Confirm / Decline / They said yes), this week from your calendar (pink dots = plans with people, "free evening" = 2+ open hours after 5pm), quick actions and upcoming birthdays.
- **My Calendar**: a 3-week agenda with category filters, plus the same Day/Week/Month calendar as Planners.
- **Our Plans**: Upcoming, Waiting, Drafts, Past and Cancelled, with a status picker on each plan.
- **The Idea Jar**, **My People**, **Memories**: starter versions built from your places, bucket list, birthdays and past plans.
- **Plan With Shai**: an honest "coming next" page. There is no link or QR code yet.
- Plans now have **Status** (Draft, Invitation Sent, Pending Response, Planning, Awaiting Approval, Confirmed, Reschedule Requested, Completed, Cancelled), **Activity**, **Ends**, **Budget** and **Getting there**. Older plans without a status count as Confirmed. Date is optional, so drafts can be undated. Cancelled plans leave the calendar and Pocket Assistant texts.
Coming in later phases: invitation link + QR + guest page (2), shared planning, polls and free-time matching (3), richer Idea Jar, People profiles, photo Memories, templates and Social Energy Mode (4), and social texts (5).

## Pocket Assistant, steps 4–6: scheduled texts, replies, desk tile
- **Scheduled texts** (`netlify/functions/pocket-tick.mjs`, runs every 15 minutes): morning briefing, deadline alerts (only when something is due), evening check-in, weekly reset and water reminders, at the times in Settings and in your timezone. A text only goes out when Twilio is connected, your phone is verified, consent is ticked and "Send me texts" is on. Each text is sent at most once a day (claimed before sending, so overlapping runs can't double-send). Quiet hours block everything, the daily limit is respected, and SNOOZE pauses scheduled texts. Settings warns if a scheduled time is inside quiet hours.
- **Replies** (`/api/pocket/inbound`, needs Twilio's signature and only answers your verified number): TODAY, TOMORROW, WEEK, DONE <task>, ADD <note> (to your Inbox), WATER (logs a glass), SNOOZE [hours], HELP, STOP/START. DONE and moves always ask first and only change anything after you reply YES (within 15 minutes); if the record changed on the dashboard in the meantime, nothing is overwritten. Free-form requests ("move study session to Friday 4pm") go to Gemini with only plan titles, dates and times; Gemini can only propose moving one of your listed one-off events, reminders or social plans in the next 7 days. Classes, repeating events and deadlines are never moved by text. Up to 30 free-form requests a day.
- **Setup still needed**: in your Twilio Messaging Service › Integration, choose "Send a webhook" and paste the address shown in Settings › Pocket Assistant › Schedule & replies.
- **Desk phone tile**: the phone on the desk (Quick actions) now has a Pocket Assistant tile with its real status, the next scheduled text and the last message. Tapping it opens the Pocket settings.
- Files: `netlify/lib/pocketplan.mjs` (timing rules), `netlify/lib/pocketbrain.mjs` (understanding replies), `netlify/lib/pocketrun.mjs` (reading/saving your data, sending), `netlify/functions/pocket-tick.mjs`, and `functions/pocket.mjs` (new `inbound` and `snooze`).

## My Social Life ♡, Phase 2: Plan With Shai (invitation links, QR codes, guest page)
**Where:** My Social Life › Plan With Shai. Works on your live Netlify site; the local copy explains that links only exist there.
- **Invitation links**: "Create my link" makes a real address, `yoursite/p/<code>`. Make more for Friends, Family, Close circle, a Private invitation or a Group event, each with its own name, expiry date, days and hours (a link can only narrow your availability, never widen it). **Turn off** stops a link right away (and can be undone); **New address** permanently replaces it, so old links, QR codes and cards stop working; **Delete** removes it.
- **QR code**: drawn on the page from your real link by `public/qr.js` (standard QR, no outside service). Tested: every code, the PNG, the SVG and the invitation card scan back to the exact link. Revoked or expired links show no QR code.
- **Buttons**: Copy link, Share invitation (your phone’s share sheet, with the card image when supported), QR as PNG, QR as SVG, Invitation card (a 1080×1350 PNG in your cream/pink style), Preview guest page.
- **Guest page** (`public/plan.html`): your heading, message and signature, then name → activity (or their own idea) → a day → one of your open times (or "None of these work" plus a note) → a message and optional contact. No account needed. Guests see only open start times, never your calendar, titles or notes. Nothing is booked automatically. After sending they get a private link (also remembered on their phone) to check your answer and accept a suggestion.
- **Your requests**: newest first, with an envelope on Social Home when something new arrives, and a warning if the time now overlaps your calendar. **Accept** makes a Confirmed plan in Our Plans and your calendar. You can also **Suggest another** day/time/activity (the guest can accept, then it comes back to you for a final yes), **Decline**, send a **Message**, **Save for later** or **Remove**. Messages show on the guest’s invitation page; they are not texted or emailed.
- **Availability** (saved in your dashboard, used by the server): mode (Open to plans, Selective plans, Busy week, Rest & recharge, Temporarily unavailable), days, earliest start / done by, outing length, notice, how far ahead, travel buffer, most outings a week, timezone, blocked dates. A live preview shows exactly what guests would get. Open times are checked against everything saved in the dashboard (classes, shifts, events, plans, workouts, appointments). **Not checked:** Google Calendar and linked calendar feeds, which aren’t stored on the server.
- **Your invitation page**: heading, message, signature, handle, and the activity list (add, rename, hide, delete, reorder).
- **Safety**: links and requests live in a separate private store (`life-hq-social`); guests can never write into your dashboard. Spam limits: 6 requests per visitor per day, 40 per link per day, plus a hidden bot trap. Guests can only see their own request, with its secret key. Your page has `noindex` so search engines skip it.
- **Files**: `public/plan.html`, `public/qr.js`, `public/social-slots.js` (shared availability rules), `netlify/functions/invite.mjs` (public), `netlify/functions/social.mjs` (passcode), `netlify/lib/social.mjs`, plus a `/p/*` rewrite in `netlify.toml`.
- **Not yet**: new-request texts (Phase 5, Pocket Assistant), friends sharing their availability, polls and group plans (Phase 3).

## My Social Life ♡, Phase 3: plan together (shared plan pages, polls, find our free time)
**Where:** My Social Life › Our Plans › **Plan together** on any plan. Live site only.
- **Shared plan page** (`public/share.html` at `yoursite/s/<code>`): title, status, date (or "to be decided"), place, budget, getting there and your **Note for guests** (a new plan field; your private Notes never leave the dashboard). Status, time and details stay in sync: editing the plan or changing its status updates the page.
- **Who can get in**: a group link (anyone with it adds their name; you can switch joining off) and personal links you make by name (copy and send them yourself). Remove someone and their link stops working and their votes stop counting. Turn the page off, make a new group link, or delete the page.
- **Guests can**: reply Going / Maybe / Can’t make it, vote Available / Maybe / Unavailable on poll options, add options (if you allow it), chat, add and tick checklist items, suggest a date, activity, place or change, and share when they’re free. They can’t change the plan’s details, run polls or finalize.
- **Polls**: dates, times, places, activities, budget or anything else. Results show counts and names. You can close or reopen a poll and set a "reply by" date (after it guests can still chat but not vote or RSVP). **Nothing is decided by a vote**: you tap *Use this*, confirm, and only then the plan changes (a date or time also marks it Confirmed).
- **Find our free time**: guests enter days and hours they’re free; times that fit everyone **and** your availability rules (plus your saved calendar, travel buffer and the plan’s length) are suggested, best-covered first. Nobody sees anyone’s calendar or other people’s entered times, only the matching options. If nothing matches, the page says why. You can add a match to a date vote or use it directly.
- **Suggestions** from guests can be added to a vote with one tap, or marked done.
- **Our Plans** cards show replies, new activity and open suggestions.
- **Files**: `public/share.html`, `netlify/functions/share.mjs` (public), shared-plan routes in `functions/social.mjs` (`/api/social/shares…`), `netlify/lib/sharecore.mjs` (permission rules, matching, guest view), helpers in `lib/social.mjs`, `/s/*` rewrite in `netlify.toml`.
- **Not included**: connecting friends’ calendars (they type their free times instead), and notifications (texts come with Phase 5).

## My Social Life ♡, Phase 4: Idea Jar, My People, Memories, templates, Surprise Me, places
**Everything is one copy.** Ideas are your places (Lifestyle › Hit lists), your Bucket list and "Café to visit" notes from Coffee corner. People are your birthday list. Memories live on your plans. Lifestyle's Hit lists and Bucket list tabs now say so and link straight to the matching Social Life tab.
- **The Idea Jar**: Polaroid cards with photo, category (Restaurants, Coffee Shops, Date Ideas, Girls' Day, Family Activities, Weekend Adventures, Travel, Shopping, Fitness, Creative, Seasonal, Bucket List), description, your own cost note, favorite ♡, and people to invite. Search, filter, **Plan this** (makes a draft plan), **Add to a group vote** (into a shared plan’s poll), **Website / Map**.
- **My People**: grouped by your own categories (Friends, Family, Close Circle, Other; editable). Optional birthday, favorite activities, interests, private contact and private notes (never shown to guests), and a catch-up reminder (every 2 weeks to every 3 months). Profiles show upcoming plans, past outings and ideas to do together. Social Home lists who you’re due to catch up with.
- **Memories**: past and completed plans (plus past trips) as Polaroids or a timeline. Up to 3 photos, favorite moment, notes, tags, rating, filter by person or tag. Private by default; "Share with the group" only on a plan with a shared page, and only the photos and favorite moment.
- **Templates**: Coffee date, Brunch, Movie night, Study session, Family outing, Weekend adventure (editable, add your own). A template fills in the activity, budget, place and length, and its checklist goes onto the shared page when you make one.
- **Surprise Me**: up to 3 picks from your saved ideas and templates, filtered by budget and when, nudged by a person’s favorites, each with a real open time from your availability. Shuffle for more. Nothing is looked up online.
- **Social energy**: switch Open / Selective / Busy week / Rest & recharge / Unavailable from Social Home.
- **Smart rescheduling**: plans that overlap something on your calendar are flagged in Our Plans; **Find another time** lists open times (closest to the original day first) and only moves that plan after you confirm.
- **Calendar files**: `.ics` button on dated plans; guests get "Add to your calendar" (Apple/Outlook file or Google Calendar) on the shared page.
- **Places**: typing in a plan’s "Where", an idea’s name or area, a template’s place, or a time block’s location shows real places from OpenStreetMap (name, type and address), leaning toward the area you set in the Idea Jar. Picking one fills in the address, and the website when OpenStreetMap lists one (otherwise a map link). Guests get the same suggestions when suggesting places on a shared plan. Tapping a place anywhere opens its website, or a map search. Server: `netlify/functions/places.mjs` (passcode for you; guests only through a live shared page, 150 searches/day).
- **One change, everywhere**: renaming a person updates the "Who" on every plan and idea; renaming a place updates plans at that place; renaming an activity updates plans and templates; editing or changing a plan’s status updates its shared page; deleting a plan with a shared page deletes the page too.
- **Privacy note**: place searches send what you type (not your location) to OpenStreetMap’s public servers.

## My Social Life ♡, Phase 5: texts from Pocket Assistant
Same assistant, same number, consent, quiet hours, daily limit and message history. Settings › AI & connections › Pocket Assistant › **My Social Life texts**.
- **New invitation requests**: texted right away, e.g. "Hey Shai! Maya wants to make plans: Coffee Date, Sat Nov 28 at 2pm… Review: yoursite/#social/req/…". The link opens that exact request in Plan With Shai (after your passcode if you’re signed out). You also get a text when someone accepts a time you suggested.
- **Shared plan activity**: replies, votes, messages and suggestions bundled into one text, at most every 3 hours (or once a day, or off), with a link to that plan.
- **Before an outing**: 1, 2 or 3 hours before, or the day before (confirmed plans with a time).
- **Reply deadlines**: the morning before a shared plan’s reply-by date, naming who hasn’t answered.
- **Birthdays**: a week before, on the day, or both, at your morning time.
- **Text back**: REQUESTS (numbered list), ACCEPT [1 / name], DECLINE [1 / name], PROPOSE [1 / name] Sunday at 3 (also "sat 11am", "tomorrow 7:30pm", "dec 5 at 2"), NEXT OUTING, REMIND ME TONIGHT / TOMORROW / IN 2 HOURS [about …]. Accept, decline and propose always ask for YES first, and only say "Done" after it’s saved. Accepting makes the same confirmed plan as tapping Accept.
- **Quiet hours / daily limit**: alerts that land in quiet hours or over the limit are held and sent by the next scheduler run after quiet hours (or tomorrow). Nothing is sent twice.
- **Not texted**: changes you make yourself, and guests (they haven’t consented; they see updates on their invitation or plan page).
- **Files**: `netlify/lib/pocketsocial.mjs` (alerts, scheduler part, replies), hooks in `pocketrun.mjs` and `invite.mjs`, new commands in `pocketbrain.mjs`, `social()` texts in `public/pocket-compose.js`.

## My Social Life ♡, Phase 6: testing and status
**Tested (Nov 27, 2026), on a local copy running the real server code with stand-in storage and a stand-in for Twilio:**
- 135 automated checks: QR codes (8, decoded by macOS and the browser), availability (24), shared-plan permissions (37), Pocket Assistant (27), social texts (33), daylight-saving and timezones (6).
- The full journey: link made → guest scans/opens it and requests a time → you get a text with a link → the link opens that exact request (after the passcode) → you text ACCEPT + YES → a Confirmed plan appears on your calendar → shared page → guest RSVPs and adds it to their calendar at the right time → you edit the plan in another folder → the guest page and open times update → everything survives a full reload from the server.
- Security: a booby-trapped guest name/message can’t run code in your dashboard (bug found and fixed), private notes and contacts never reach guests, guests can’t make organizer-only changes, blocked visitors are refused, revoked/expired links stop working, spam limits hold.
- Failures: a Twilio outage keeps the alert and retries it (up to 3 times); quiet hours hold alerts; nothing is sent twice; nothing is texted after STOP.
- Every folder and tab at phone, tablet and desktop size: no errors, nothing wider than the screen. Desk peeks and the desk phone tile work.

**Added in this phase:** Block on requests (with a blocked list and Unblock), automatic retry of failed alerts, a monthly recap at the top of Memories, saving immediately when you leave the page.

**Status:**
- Working (needs only a deploy): everything in My Social Life, invitation links, guest page, QR codes and cards, shared plan pages, polls, free-time matching, place suggestions and links, calendar files, memories, templates, blocking.
- Built and tested with a stand-in, not yet proven with the real service: all texting (needs your Twilio account, A2P 10DLC approval, the three Netlify settings, and the incoming-message webhook). Send a Test text from Settings first.
- Can only be checked after deploying: scanning the QR code with a real phone camera, and Netlify’s 15-minute scheduler actually running.
- Not included (by design or for later): texting guests (they haven’t consented), connecting friends’ calendars (they type free times instead), syncing to Google Calendar automatically (calendar files and Google links are offered), checking Google Calendar/linked feeds when working out your open times.

## Getting the website up to date (and website polish)
- **Updating:** the live site only changes when GitHub changes. Upload **everything inside the `site` folder** (not just `index.html`): the dashboard depends on the other pages and server files too. On GitHub, use **Add file → Upload files**, drag it all in, then **Commit changes**. Netlify updates by itself in a minute or two.
- **Fixed:** in Plan With Shai, the "When people can book you" box was squeezed into a thin strip because it shared a style name with the people avatars. Also more space above Requests, and a Settings hint no longer wraps beside its buttons.
- **Checked:** every page and tab at phone, tablet and laptop sizes with an automatic overlap check, with and without sample plans and people. No other overlaps or cut-off content were found.
- **Added:** a site icon (`favicon.svg`), home-screen icons (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `manifest.webmanifest`), link preview pictures for invitation and shared-plan links (`og-invite.png`, `og-plan.png`) so texted links show a card, and a friendly "page not found" page (`404.html`).
- **If you move to your own domain:** the link previews point at `shai-life.netlify.app`, which keeps working after a domain change. Change it in `plan.html` and `share.html` if you'd like the new name used.
