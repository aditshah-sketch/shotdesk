# Two-minute walkthrough

Start the app with `npm run dev`, then open http://localhost:3400. The times on each step are a guide.

**0:00 Intake.** Paste a fresh script, for example the Seoul one in [SUBMISSION.md](SUBMISSION.md). Leave the script language on auto. Set the reader to Tamil and the editor interface to English. Click **Find visuals**.
> Point out: the incident place, the script language, the search languages, the editor language and the reader language are all separate choices.

**0:15 Search progress.** The provider table fills in live: web search in Korean and English, Commons and Openverse. Each call shows its own state (ok, zero results, timeout or cache).
> Point out: "zero results" and "failed" are different, and the run says which happened.

**0:30 Incident header.** It shows Seoul, Asia/Seoul, about 13:00 local time (hour precision), and the desk "Public safety, fire and rescue".
> Point out: the time is never sharper than the script supports. **Correct** lets an editor fix the place or the desk.

**0:40 Shot list.** Line by line:
- News-agency pages are excluded.
- No real photo of the incident exists, so no slot is filled with a fake current image.
- Commons photos of the National Assembly are proposed as **context** shots, each with a persistent **FILE IMAGE** label.

**0:55 Challenge this shot.** Open line 3 ("Police said he set the fire himself…"). Click the required words:
- "Police said" belongs to the statement, not to the picture.
- The time is carried by the source, not the photo.
- Rights: CC BY-SA, so this photo may not be cropped.

Approve the shot with your name.

**1:10 What changed?** Change "Police suspect" to "Police said" and 1:16 to 1:30. Only the two edited lines are re-evaluated; the approval on line 1 survives. An export from the old tab is refused.

**1:25 The missing shot.** In the Contributors tab, request a photo of the scene for one line and create the private link. ShotDesk shows the link once; you send it yourself. Open it on a phone: the person can upload a photo, send a correction, or decline. The permission they give is scoped by channel, territory and expiry.

**1:40 Reader.** Open **Reader** in Tamil, then switch to Urdu. The page turns right-to-left in Nastaliq, keeps the original evidence links, and shows "machine translation, awaiting fluent review". No new search runs.

**1:50 Export.** Choose website and broadcast, plus Tamil and Urdu subtitles. Export the shot list, manifest, credits and subtitle files. A 9:16 crop of a CC BY-SA photo is blocked, with the reason shown.
