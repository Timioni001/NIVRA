# Virtax Holiday Hackathon 2026 — NIVRA compliance checklist

Researched 2026-12-26 (07:00–10:15 WAT) from primary sources. Do not change the repo, live build, or video based on this file alone — it is research.

## Primary sources

- **Official hackathon page (full rules 1–11):** https://virtax.dev/hackathon/ — crawled 2026-12-26 10:09 UTC
- **Official submit form (fields):** https://virtax.dev/hackathon/submit — crawled 2026-12-26 10:09 UTC
- Secondary, all consistent with the above: https://emergent.fm/news/560, https://itsfoss.com/news/holiday-hackathons-2026/, https://hack123.henryht.sh/en/h/virtax-holiday-hackathon-2027

## Deadline

- **Submissions close 2 January 2027, 23:59 CET.** Registration closes at the same time.
- CET and WAT are both UTC+1, so the deadline is **23:59 WAT on 2 January 2027** — no timezone conversion needed.
- As of this check (26 December), **7 days remain**. Re-submission is allowed until the deadline; the last hand-in counts.
- Source: virtax.dev/hackathon rule 2; submit form ("Open until 2 January at 23:59 CET").

---

## Checklist

### 1. Deadline and submission route — ON POINT (dates known, not yet submitted)
- **Rule:** Hand in before 2 January 2027, 23:59 CET, through the form at https://virtax.dev/hackathon/submit. The form asks for: team name ("as you registered it"), an email of any team member, a public repo link, a video link, an optional demo link, and a few sentences on what was built and how it uses virtax under the hood. Re-submission allowed; last hand-in counts.
- **Our status:** Nothing submitted yet. 7 days left.
- **Action:** Submit via the form before 23:59 WAT on 2 January. Keep the video and repo ready early enough to re-submit if anything changes.

### 2. Public repository — GAP (blocking)
- **Rule:** The hand-in must be "a public repository with a README". (Rule 5, virtax.dev/hackathon.)
- **Our status:** Repo `Timioni001/NIVRA` is **still private**. It must be made public before submission.
- **Action (priority 1):** Make the repo public. Do this only after item 3 (push the unpushed changes), so the public repo matches the live build and the video.

### 3. Unpushed local changes — GAP (blocking)
- **Rule:** The submitted repo is what the judges read and may ask to see run (rule 6). The video must show the same product as the repo.
- **Our status:** The clone at `~/workspace/nivra-virtax/NIVRA/` is not a git repo and **nothing has been pushed to GitHub from it**. The sign-in removal (demo mode, `NIVRA_DEMO_OPEN=1`) and the landing-page "Open NIVRA" changes exist only in the clone and the deployed copy on the Boxd machine. If the repo is made public as-is, the public code still has sign-in — contradicting the video, which shows no sign-in.
- **Action (priority 1, before making the repo public):** Push the clone's changes to `Timioni001/NIVRA` (needs the parent agent / GitHub access), verify the pushed code builds, then make the repo public. Decide whether `video/demo/demo.mp4`, `brief.md`, `script.md`, `report.md` belong in the repo; raw clips, API keys and `node_modules` must stay out of git.

### 4. README: "what is new" / built during the hackathon — GAP
- **Rule:** README must cover "what it does, how to run it, what is new" (rule 5; submit form repeats it). Rule 4: "Earlier code is allowed if the README says what was made during the hackathon."
- **Our status:** The README covers what it does (thoroughly) and how to run it (quick start), but it has **no section stating what was built during the hackathon / what is new**. It only says "Built for the Virtax Holiday Hackathon 2026".
- **Action (priority 2):** Add a short "What was built during the hackathon" section to the README listing what was made 21 Dec 2026 – 2 Jan 2027, before pushing (item 3).

### 5. README "how to run it" accuracy — RISK (minor)
- **Rule:** README must say how to run it (rule 5).
- **Our status:** The quick start says "create an account" — but the submitted code (after item 3) has sign-in removed behind `NIVRA_DEMO_OPEN=1`. The README also points to `docs/deploy.md` (Supabase + Cloudflare Workers + Railway), which is not how the live build is actually deployed (Boxd machine, local Postgres, fs artifact store). The generic path is still a valid way to run it, so this is not a rule breach, but a judge following the README will not reproduce the demo-mode build.
- **Action:** Document the `NIVRA_DEMO_OPEN` flag in the README (or `.env.example`, which already documents it) and note the live demo URL. Small fix, do it with item 4.

### 6. Team registration — RISK (unknown, needs checking)
- **Rule:** "Register your team. Open until 2 January at 23:59 CET." (virtax.dev/hackathon, Sign-up section.) The submit form asks for "Team name — as you registered it", so registration is a separate step from submission.
- **Our status:** **Unknown whether a team has been registered**, and the registration mechanism was not visible in the text fetch of the hackathon page (no sign-up link exposed in the fetched text). It is not established that Emmanuel has registered.
- **Action (priority 2):** Check the hackathon page in a live browser for the sign-up form/link, register the team if not done, and record the exact team name — the submit form needs it verbatim.

### 7. Discord membership — UNRESOLVED CONFLICT (cheap insurance)
- **Official rules:** The rules page does **not** require joining Discord or starring any repo. Discord is listed as "Community" and #virtax-bugs is where to report bugs.
- **Conflicting claim:** Another entrant team's public planning notes (https://github.com/nikolas-sapa/virtax-hackathon/issues/34) say "join #virtax-hackathon on the boxd Discord (the rules say every member must) and star boxd-sh/virtax".
- **Our status:** Not verified either way; Emmanuel was in #virtax-hackathon earlier (screenshots sent 25 Dec), but no confirmation of membership/star.
- **Action:** Join the Boxd Discord #virtax-hackathon channel and star `boxd-sh/virtax`. Costs nothing, covers the claim if it is real, and is useful anyway for asking questions.

### 8. Video: length and hosting — ON POINT (length), GAP (hosting)
- **Rule:** "A video of three minutes or less, showing it run. A screen recording is fine." (Rule 5.) The submit form adds: "YouTube, Loom or a file link we can open."
- **Our status:** v2 is **2:40.1** — 19.9 seconds under the limit. v3 targets ~2:40.5. Both are 100% real footage of the product running. But the video currently exists only as a local file (`video/demo/demo.mp4`); the form needs a **link** a judge can open.
- **Action (priority 3):** Upload the final video to YouTube (unlisted) or Loom, or produce a public file link, before submitting. Do this after the v3 render lands.

### 9. Actually runs on Virtax — ON POINT
- **Rule:** "Built during the hackathon and running on virtax." (Rule 4.) FAQ: "virtax needs a Linux server, x86-64 or arm64, with KVM and a kernel of 6.17 or later. One server is enough."
- **Our status:** Virtax **0.1.21 is running** in a nested Ubuntu 24.04 VM (kernel 6.17.0-42-generic, `/dev/kvm` present, 8 vCPU / 15 GiB) inside the Boxd machine; control, worker and ingress nodes are all alive, and the demo run (Orderbook, 4 branches from one point) was filmed live against it. No Virtax license key is used — none is needed for a hackathon entry (FAQ: "A hackathon entry is not commercial use… A cluster runs without a license key").
- **Note:** Virtax does not run natively on the Boxd host (host kernel 6.18.0-boxd6 cannot build the host module — see boxd-sh/virtax issue #2049); it runs in the nested VM instead. The rules do not require a native install, so this is compliant, but the README/docs should describe the setup honestly if judges ask.
- **Action:** None required. Keep the cluster running through the judging period if possible.

### 10. Judging criteria — ON POINT (and a surprise in our favour)
- **Rule:** "The virtax team judges the technology: what an entry does with virtax, how hard the problem is and how well it is built. Not the presentation or the business idea." (Rule 6.) Page: "The prizes go to the engineering. A polished pitch or presentation are nice to have, but won't dramatically change the result." Judges "may ask to see an entry run. Our decision is final."
- **Our status:** NIVRA is a genuine engineering entry on Virtax (points, forks, checkpoints, lineage, durable worker) — this is exactly what is judged.
- **Surprise:** Presentation polish matters less than we assumed. The video's job is to show the product running, not to impress with polish. The heavy investment in voice/script polish is nice-to-have; the engineering and reproducibility matter more. Do not sacrifice working code or repo accuracy for video polish.
- **Action:** None, except prioritisation: repo accuracy and a runnable build outrank further video polish.

### 11. Judges may ask to see it run / live demo link — RISK
- **Rule:** "We may ask to see an entry run." (Rule 6.) The submit form has an optional "Demo" link field.
- **Our status:** The live build is at https://nivra-virtax.boxd.sh, but it runs on a Boxd machine that **hibernates after 4 hours idle**, and the QEMU nested VM, Postgres, web and worker processes are held up by supervisor scripts on the Muse VM — the site has gone down before after a restart. A text fetch of the URL during this check returned HTTP 403 (fetch blocked by bot protection / crawler — **not proof the site is down**, but the live status was not re-confirmed by this check). Guests currently have full owner access, so a judge poking around could delete the Orderbook demo data.
- **Action (priority 3):** Decide whether to include the demo link in the submission. If yes: wake and verify the machine shortly before submitting, confirm the Orderbook demo data is intact, and re-check it during the judging window. If the link cannot be kept reliably up, leave the demo field blank — it is optional, and the video + repo are the judged artefacts.

### 12. Eligibility: age, team size, prize payment — RISK (unconfirmed)
- **Rule:** "People aged 18 or older, alone or in a team of up to four, each on one team. Employees and contractors of boxd, and the people they live with, may build but cannot win. Entries from places where a prize cannot lawfully be paid are not eligible." (Rule 3.)
- **Our status:** Emmanuel is a solo entrant (team of 1 — allowed) and is not a boxd employee/contractor. **Age is not verified in our records**, and whether a prize can lawfully be paid by bank transfer to Nigeria has not been verified.
- **Action:** Confirm Emmanuel is 18 or older. If he wins, the prize is paid by bank transfer — confirm he has a bank account that can receive an international transfer. No action needed unless either check fails.

### 13. Prizes and winner reply window — ON POINT
- **Rule:** $10,000 / $3,000 / $2,000, one prize per team, "paid by bank transfer to the team's contact within 30 days after the team replies to us. Winners have 14 days to reply. The team shares the prize as it agrees. Taxes on a prize are for the winners." (Rule 7.)
- **Our status:** Matches what we assumed ($15,000 total). Nothing to do now.
- **Action:** After submitting, monitor the contact email used on the form and reply within 14 days if contacted as a winner.

### 14. IP, licence, and publicity — ON POINT (with a note)
- **Rule:** "You keep every right to what you build" under any licence you choose. "By entering you let us show its name, description, screenshots and video in posts about the hackathon." (Rule 8.) The virtax repo code of conduct applies to Discord and entries; breaking the rules can mean disqualification (rule 9). Submitted data is used to run the hackathon and pay prizes, deleted 3 months after winners are announced unless the entrant asked for virtax news (rule 10).
- **Our status:** README is Apache-2.0 — fine. Entering means the video/screenshots may be shown publicly by the organisers.
- **Note:** Because the live demo is public and guest access is full owner access, anyone could deface the demo data before judges see it — see item 11. This is a presentation risk, not a rule breach.
- **Action:** None.

### 15. Rules may change — INFORMATIONAL
- **Rule:** "We may change these rules if we must, and say so on this page. Dutch law applies; the courts of Amsterdam decide disputes." (Rule 11.)
- **Action:** Re-check https://virtax.dev/hackathon/ once more just before submitting.

---

## Priority order of actions

1. **Push the clone's changes to GitHub, then make the repo public** (items 2–3) — blocking; without this there is no submittable entry.
2. **Add the "what was built during the hackathon" section to the README** (item 4) — required by rules 4–5; do before pushing.
3. **Confirm team registration and record the exact team name** (item 6) — needed for the submit form.
4. **Join the Boxd Discord #virtax-hackathon and star boxd-sh/virtax** (item 7) — cheap insurance against the conflicting claim.
5. **Host the final video at a public link** (item 8) — YouTube unlisted or Loom; after the v3 render.
6. **Decide on the demo link and verify the live build before submitting** (item 11).
7. **Confirm age 18+ and a bank account able to receive an international transfer** (item 12).
8. **Submit via https://virtax.dev/hackathon/submit before 23:59 WAT, 2 January 2027** (item 1), then monitor the contact email (14-day reply window if a winner).

## Surprises / corrections to earlier assumptions

- **Judging is explicitly not about presentation.** "The prizes go to the engineering… A polished pitch or presentation… won't dramatically change the result." Our video polish matters less than the code running on Virtax and the repo being accurate and reproducible.
- **Registration is separate from submission.** The submit form asks for the team name "as you registered it" — registration status is currently unknown and must be confirmed.
- **The video must be a hosted link, not a file.** The form accepts "YouTube, Loom or a file link we can open" — the local `demo.mp4` file alone is not submittable.
- **Discord membership is claimed by another team but is NOT in the official rules.** Unresolved conflict; joining is cheap insurance.
- **Deadline confirmed as assumed:** 2 January 2027, 23:59 CET = 23:59 WAT. Video limit confirmed: 3:00 max; v2 (2:40.1) and v3 (~2:40.5) are both inside it. Repo-must-be-public confirmed.
- **No rule prohibits AI use, AI voiceover, or pre-existing code** (earlier code is allowed if the README says what was made during the hackathon). No rule requires the demo to be reproducible by judges from scratch — but judges "may ask to see an entry run".
