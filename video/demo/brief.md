# NIVRA — demo video brief (v2, full walkthrough)

## Product in one sentence
NIVRA lets a developer prepare one Linux environment once, capture it as a Virtax point, and fork it into many independent machines so several coding agents can each try their own fix in parallel.

## Who it is for, and the problem it removes
For developers who run coding agents on real work. Today every agent attempt means booting and setting up a fresh machine, one after another, and each attempt can pollute the next. NIVRA removes the setup wait and the interference: one prepared environment, forked in seconds, each branch isolated with its own machine, disk, and network.

## Reference model (past hackathon winner: Adi, founder of Roster Finance — roster.finance, video/reference/reference-video.mp4, 3:00)
The winner opens on the landing page with a single-line value proposition, then frames the problem as a side-by-side of the old way versus the new way over the same weekend, then walks the real product in order — ask, markets, term detail with a live payoff chart, quote, positions — and closes back on the landing page with a one-line punch. Calm, plainspoken, full-screen browser, real product throughout, no slides. Full pattern study in `reference-pattern.md` (transcribed 2026-12-26): identity + one line in the first 6 seconds; the problem first as a fact with numbers, then as a concrete scenario (a Saturday, a market shift, a position 100% gone) with the key number attached to the scenario; the walkthrough narrating his own actions, each term introduced the moment he touches it on screen and defined by pointing at its value; every number read off the live screen; the action shown live, click by click; close with the one-line punch + thanks. **Note:** the company name is Roster Finance — an earlier note said "Rostra", which was a Whisper mishearing; the correct name is visible on screen in the video. This video follows the same shape for NIVRA: landing → problem as scenario → the whole app in order → proof → one-line close. Script v3 (2026-12-26) is written in that pattern.

## The walkthrough (in order, nothing important skipped)

## The walkthrough (in order, nothing important skipped)
Recorded live on https://nivra-virtax.boxd.sh against a real Virtax 0.1.21 cluster. **No sign-in:** the sign-in was removed from the build (hackathon entry, ease of use), so there are no signup/login scenes — the video goes from the landing page straight into the app home. Anonymous browsing is **read-only for now, but being reverted**: the user wants guests to play around fully, so anonymous visitors will again act as the Demo Org owner with full create/fork/run/edit access and no sign-in, and the landing page's "Open NIVRA" button will go straight into the app. **Revert verified live 2026-12-26 ~02:20 WAT: /api/v1/me (anonymous) shows role "owner", name "Demo User", and a guest POST /projects returned 201** (test project "revert-check" created, then archived to keep the list clean). Recording is anonymous as a guest with full access — no mint script or owner key is needed. (An admin-role recording key, "Video recording", was minted on 2026-12-26 via /root/mint-recording-key.ts and then revoked the same day once the revert made it unneeded; its value was never stored in any file or chat.) The terminal demo run in this video was performed with the earlier developer-role key (`demo-video-v2`); it remains the filmed run. The opening (landing → Overview) was re-recorded as a guest after the sign-in removal landed (guest-opening-take-v2.mp4).
1. **Landing** — hero "Fork compute. Multiply intelligence.", the demo panel, "Four agents shouldn't mean four setups."
2. **App home (Overview)** — "Virtak connected", 1 worker, 8 CPUs, 16 GB; latest executions; machine time.
4. **Projects** — Orderbook, one project, 2 executions.
5. **Templates** — orderbook READY v1; **template detail** — setup commands (`python3 seed.py`, `python3 -m unittest`), build timings, captured point (562 ms).
6. **Main flow (the payoff)** — the Orderbook demo run in the terminal: one task, four branches fork from the same point, each 6/6 tests pass, then a checkpoint restored and re-tested. Then the **execution page**: lineage graph (waiting → fork → run → collect → checkpoint), per-branch results, branch detail panels.
7. **Environments, checkpoints, artifacts** — the restored environment, the checkpoint list, the artifacts the branches left behind. (Forks list is empty — shown briefly as the "Fork machines" entry point.)
8. **Settings** — Virtax (CONNECTED, 1 worker), API keys, members, limits, models, audit log.
9. **Usage and docs** — machine time counted, docs index.
10. **Proof and close** — terminal summary of the run, then back to the finished result: NIVRA, one closing line, the real URL.

## Payoff numbers (recording run — filmed terminal take v2, execution `exe_1maqr0wtr2a9arqc9bgt6cvsn`)
- A Better algorithm: recommendation time **10.5 → 0.7 ms**, fork 1.8 s, run 4.9 s
- B Less memory: export peak memory **580 → 1.4 KB**, fork 1.8 s, run 4.9 s
- C Fewer queries: report queries **2127 → 1**, fork 1.6 s, run 4.9 s
- D Profile first: report time **45.8 → 1.1 ms**, fork 1.7 s, run 4.9 s
- All four: **6 of 6 tests pass**. Restore: "Ran 6 tests in 0.189s — OK", environment `env_1maqr2dhxjs6g1fxfcbt67dnn`.
- Timings vary a little run to run because they are measured live; the voiceover uses only this recording run's numbers. (Rehearsal run the same day: A 9.6 → 0.9 ms, D 52.2 → 1.5 ms, restore 0.225s — not used.)

## Other features that work, ranked by value
1. **Checkpoint and restore (environments).** A branch's checkpoint can be restored as a fresh environment and its tests re-run there. Shown live.
2. **Live execution view.** Lineage graph, per-branch fork/run timings, test counts, the diff each branch made.
3. **Templates with a captured point.** A reusable, versioned environment: image plus files plus ordered setup commands, marked ready only after Virtax finishes capturing the point.

## The one technical fact that makes it credible, and how to show it
**Every branch runs on a real Virtax microVM forked from one captured point — not a container, not a simulation.** Show it three ways: the terminal prints fork and run timings per branch; the execution page lists a separate machine per branch with its own timings; and Settings → Virtax shows the cluster connected (1 worker, 8 CPUs, 16 GiB) before the run starts. The demo engineer is rule-based, not a language model, and the video says so plainly.

## Pronunciation (user correction, overrides everything else)
**NIVRA is pronounced as one smooth word, never letter by letter.** In TTS text it is written as mixed case **"Nivra"** — all-caps "NIVRA" is read by ElevenLabs as an acronym and spelled out ("N IV RA"), proven by the alignment timings (2026-12-26). Verify pronunciation from the alignment character timings (one tight cluster, ~0.4–0.7 s per occurrence), never from a Whisper transcript alone — Whisper normalizes spelled letters back into one word. Captions keep the real spelling "NIVRA".

## Voice (v3, 2026-12-26)
**Alice, ElevenLabs eleven_v4** (stability 0.5, similarity_boost 0.75) — female voice, chosen by audition over Sarah and Bella with the same 28-word test line and a 47-word scenario passage from the real script. Test line: Sarah 9.44 s (178 wpm), Alice 9.92 s (169 wpm), Bella 9.52 s (176 wpm). Scenario passage: Sarah 20.24 s (139 wpm), Alice 20.72 s (136 wpm), Bella 20.24 s (139 wpm). All three pronounced "Nivra" as one tight cluster (0.32–0.44 s). Alice chosen: slowest and most measured pace, "Clear, Engaging Educator" (informative_educational) — the best fit for a script that defines technical terms as it goes. **Replaces George** (v2 voice). Audition files: `voice2/aud-f-*.mp3`, `voice2/aud2-f-*-s2.mp3`, `voice2/aud2-f-*-s5x.mp3`.

## Script v3 (2026-12-26, founder pattern, judges-first)
Rewritten from the Roster Finance founder's voiceover pattern (see `reference-pattern.md` and `script.md`): gradual from the landing page, full overview covering everything in the build in order, each technical term defined the first time it appears, a couple of concepts at a time. **Judges first:** the first 20 seconds state the product and the payoff (four branches, every one passes all six tests), so a judge who stops halfway has already seen what NIVRA does and why it matters. If length and coverage conflict, cut depth in the later sections, never the opening or the payoff. Target 2:30–2:45, ending at least 3 seconds under the 3:00 limit.

## BLOCKED — ElevenLabs quota exhausted (2026-12-26)
The ElevenLabs account is on the free tier: **9,875 / 10,000 characters used, 0 remaining**; TTS returns 401 `quota_exceeded`. The quota resets 23 January 2027 — after the 2 January submission deadline. The v3 voiceover is partly recorded with Alice (scenes v3s1–v3s5, 117.12 s; pronunciation verified from alignment timings). Scenes v3s6–v3s9 are NOT recorded. To finish, the user must top up / upgrade the ElevenLabs account or provide a key with credits. After quota returns: re-record v3s3, v3s4 and v3s6–v3s9 with Alice using the trimmed texts in `script.md` ("Length plan"), then mix the voiceover, rebuild captions, and re-render (still held for the user's terminal-scenario example).

## Broken or unfinished — none of this goes in the video
- The landing page's demo panel shows a **recorded** run (518.4 → 44.4 ms, 2026-12-25, software-emulated one-worker cluster). Those numbers are NOT the live run's numbers and are not used.
- The forks list is empty ("No forks yet") — shown briefly as the "Fork machines" entry point, not as a feature with content. The environments list shows the restored environment ("Restored Better algorithm").
- Model-provider agents (Anthropic / OpenAI-compatible) are not configured on this deployment, and the CLI (`npx nivra`) was not exercised. Not shown.
- The hosted deployment path in `docs/deploy.md` (Supabase + Cloudflare Workers + Railway) is not what this deployment uses; this deployment runs the plain Next.js server with local PostgreSQL on the Boxd machine. Not shown.
- The local clone has no `.git` directory (copied file-by-file through the GitHub API), so local git history could not be read. Not a product issue.
- Sign-ups are open on this demo deployment and the recording account is a throwaway test account. Its credentials never appear on screen. The demo API key is created fresh for this video and revoked afterwards.

## Event rules (Virtax Holiday Hackathon 2026, virtax.dev/hackathon)
- Video **3 minutes or less**. Submission: public repo + README + video, by **2 January 2027, 23:59 CET**.
- Judging is on the engineering, not the pitch; the video must show the entry running.
- Target length for this video: **2:30–2:45**, ending at least 3 seconds under the 3-minute limit.
- Completeness of the walkthrough comes first: if short on time, cut polish before cutting coverage.
