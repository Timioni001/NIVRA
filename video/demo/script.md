# NIVRA — demo video script (v3, founder pattern, no sign-in)

Target length: **2:30–2:45** (hackathon limit 3:00; ends at least 3 seconds under it).
Narration: female voice, ElevenLabs eleven_v4 (auditioned 2026-12-26 — see report.md).
All numbers are from the filmed recording run on the real cluster (execution
`exe_1maqr0wtr2a9arqc9bgt6cvsn`, 2026-12-25): A 10.5 → 0.7 ms, B 580 → 1.4 KB,
C 2127 → 1, D 45.8 → 1.1 ms, all 6/6 tests pass, restore "Ran 6 tests in 0.189s — OK".
The voiceover uses a number only where the footage shows that same number.

**Pattern (from Roster Finance's founder — see reference-pattern.md):** identity + one-line
value prop in the first seconds; the problem as a concrete scenario, old way vs new way;
the walkthrough in the app's own order, one screen at a time, each term defined the first
time it appears, a couple of concepts at a time; every number read off the live screen;
close back on the landing page with one line. **Judges first:** the first 20 seconds must
make the product and its payoff unmistakable, so even a judge who stops halfway has seen
what NIVRA does and why it matters. If length and coverage ever conflict, cut depth in
the later sections — never the opening or the payoff.

**Pronunciation:** NIVRA is spoken as ONE smooth word throughout; captions keep the spelling
"NIVRA". TTS input text always writes the name as mixed case **"Nivra"** — all-caps "NIVRA"
is read by ElevenLabs as an acronym and spelled out letter by letter ("N IV RA"), proven
by the alignment timings (2026-12-26). Verify pronunciation from the alignment character
timings (one tight cluster, ~0.4–0.7 s per occurrence), never from a Whisper transcript
alone — Whisper normalizes spelled letters back into one word.

**No sign-in:** the sign-in was removed from the build (hackathon entry, ease of use).
There are no signup/login scenes — the video goes from the landing page straight into the
app home (Overview).

## Scene 1 — 0:00–0:20 — The product and the payoff, up front
**On screen:** Landing page hero: "Fork compute. Multiply intelligence." Cursor rests on the hero.
**Voiceover:** "This is Nivra. You prepare one Linux environment once, and Nivra forks it into as many machines as you need, so your coding agents can try different fixes at once. In this run, four branches start from the same point, and every one passes all six tests."
**Words:** 47 — identity, mechanism, and the payoff preview with a concrete result, all in the first 20 seconds.

## Scene 2 — 0:20–0:40 — The problem, as a scenario
**On screen:** Landing page, scroll to "Four agents shouldn't mean four setups." and the "How it works" section.
**Voiceover:** "It is Friday afternoon, and the nightly job is too slow. Four ideas could fix it — a better algorithm, less memory, fewer queries, a profiled run. Each idea usually needs its own machine and setup, and one attempt can mess up the next. Nivra prepares the environment once, and forks it."
**Words:** 52 — scenario first (a Friday, a slow job, four ideas), old way vs new way. No new terms yet.

## Scene 3 — 0:40–0:54 — Straight into the app home; two concepts: worker, microVM
**On screen:** The Overview page: "Virtak connected", 1 worker, 8 CPUs, 16 GB of memory; latest executions; machine time.
**Voiceover:** "No sign-up, no waiting. The overview shows your cluster is connected — one worker, eight CPUs, sixteen gigabytes — and everything already running. Each job runs in its own microVM: a small virtual machine with its own disk and network."
**Words:** 40 — defines **microVM** (a small virtual machine with its own disk and network) and shows **worker** (the machine that runs the work; its counts are on screen).

## Scene 4 — 0:54–1:15 — Projects, templates, the prepared point; two concepts: template, point
**On screen:** Projects list (Orderbook), Templates list (orderbook READY v1), template detail: setup commands `python3 seed.py`, `python3 -m unittest`, build timings, "Captured in 562 ms".
**Voiceover:** "One project, Orderbook. One template, ready. A template is the recipe: image, files, setup commands — seeding the database, running the tests. Setup finishes, and Nivra captures the environment as a point: a snapshot of machine, disk, and memory, taken in under a second."
**Words:** 44 — defines **template** (the recipe: image, files, setup commands) and **point** (a snapshot of machine, disk, and memory).

## Scene 5 — 1:15–1:58 — One task, four machines (the payoff)
**On screen:** Terminal, the demo running live: the command, the four summaries with their measured numbers (shown while the voice walks through them), then the run's progression.
**Voiceover:** "Here is that Friday job, running live: one task, make the nightly job cheaper without changing what it returns. Four branches fork from the same point, each one its own machine. Better algorithm: recommendation time, ten point five milliseconds down to zero point seven. Less memory: export peak, five eighty kilobytes down to one point four. Fewer queries: two thousand one hundred twenty-seven queries down to one. Profile first: report time, forty-five point eight milliseconds down to one point one. All four: six of six tests pass."
**Words:** 87 — scenario context first ("here is that Friday job, running live"), then the numbers, read off the screen as they appear. The user is sending an example of how the terminal scenes should frame their scenario; this scene's framing is to be adjusted to match it before the render.

## Scene 6 — 1:58–2:11 — The same run in the app; two concepts: lineage, checkpoint
**On screen:** The execution page for the recording run: lineage graph (orderbook v1 → A, B, C, D), all COMPLETED, "6 of 6 tests pass", branch A detail panel with its measured numbers.
**Voiceover:** "Here is the same run in the app. The lineage graph shows every branch, from fork to checkpoint, each keeping its own result, logs, patch, and files. A checkpoint is a branch frozen at the end of its run."
**Words:** 39 — defines **lineage graph** (every branch, from fork to checkpoint) and **checkpoint** (a branch frozen at the end of its run).

## Scene 7 — 2:11–2:27 — Nothing is lost; forks
**On screen:** Environments list, the restored environment detail ("Restored Better algorithm"), Checkpoints list, Artifacts list, Forks list ("Fork machines" entry point), then the new execution form.
**Voiceover:** "A checkpoint restores, and its tests run again — six tests, all passing, in under a quarter of a second. Forks are machines that began as the same one; another run takes one form: pick a template, write the task, go."
**Words:** 41 — defines **restore** (a checkpoint brought back as a working environment, re-tested) and **fork** (machines that began as the same one). Compressed on purpose: the later sections give way first if time is short.

## Scene 8 — 2:27–2:39 — Settings, usage, docs
**On screen:** Settings tabs in order: Virtax (CONNECTED, 1 worker), API keys, Members, Limits, Models, Audit log. Usage page (machine time counted), Docs page (index: Start, Templates, Executions, Agents, Checkpoints, Command line, SDK, REST API).
**Voiceover:** "Settings covers the rest: Virtax, API keys for the command line and SDK, members, limits, models, audit log. Usage counts every machine minute; the docs explain the rest."
**Words:** 28 — a brisk pass, naming each tab so the judges see the whole surface. Compressed on purpose.

## Scene 9 — 2:39–2:47 — Proof and close, back on the landing page
**On screen:** Back on the finished execution page, all four branches completed. Callout: nivra-virtax.boxd.sh. Cut to the landing hero.
**Voiceover:** "Nivra. Prepare once. Fork instantly. Run it yourself at nivra-virtax dot boxd dot sh."
**Words:** 14 — one line, the URL, back where the video started.

Total voiceover: 392 words. Measured scene audio (Alice, 2026-12-26): v3s1 17.28 s,
v3s2 20.80 s, v3s3 17.60 s, v3s4 20.88 s, v3s5 40.56 s — 117.12 s for the first five
scenes. At Alice's measured pace the full script would run ~171 s of speech, which is
too long for the 2:30–2:45 target, so the later scenes are trimmed before the final
recording (see "Length plan" below); scene slots will be re-timed from the measured
durations before the render.

## Length plan (trim the later sections, never the opening or the payoff)
Recorded scenes v3s1, v3s2, v3s5 stay as recorded (78.64 s). Re-record with these
trimmed texts once ElevenLabs quota is available (see "Recording status"):
- **Scene 3:** "No sign-up, no waiting. The overview shows your cluster is connected: one worker, eight CPUs, sixteen gigabytes, and everything already running. Each job runs in its own microVM: a small virtual machine with its own disk and network." (33 words, ~15 s)
- **Scene 4:** "One project, Orderbook. One template, ready. A template is the recipe: image, files, setup commands, seeding the database, running the tests. Nivra captures the environment as a point: a snapshot of machine, disk, and memory, taken in under a second." (40 words, ~18 s)
- **Scene 6:** "Here is the same run in the app. The lineage graph shows every branch, from fork to checkpoint. A checkpoint is a branch frozen at the end of its run." (29 words, ~13 s)
- **Scene 7:** "A checkpoint restores, and its tests run again, six tests, all passing. Another run takes one form: pick a template, write the task, go." (24 words, ~11 s)
- **Scene 8:** "Settings covers the rest: Virtax, API keys, members, limits, models, audit log. Usage counts machine minutes; the docs explain the rest." (24 words, ~11 s)
- **Scene 9:** unchanged (14 words, ~7 s)
Target after trims: ~154 s of speech, video ~2:40.

## Recording status (v3, 2026-12-26)
- Voice: **Alice** (ElevenLabs eleven_v4), chosen by audition over Sarah and Bella —
  slowest and most measured pace on real script copy (136 wpm on the scenario passage
  vs 139 for both others), "Clear, Engaging Educator", informative_educational. See
  report.md for the audition comparison.
- Recorded with Alice: all 9 scenes v3s1–v3s9 (voice2/v3s1–v3s9.wav + .align.json).
  Pronunciation verified from alignment timings: v3s1 "Nivra" clusters 0.48–0.88 and
  4.28–4.72 (0.40 s, 0.44 s); v3s2 17.44–17.84 (0.40 s); v3s4 11.68–12.08 (0.40 s);
  v3s9 0.00–0.48 (0.48 s) — one tight cluster per occurrence, never spelled.
- **Quota unblocked 2026-12-26:** the old free-tier key was exhausted (9,875 / 10,000);
  the user replaced it with a new key with credits. Remaining scenes (v3s3, v3s4 trimmed;
  v3s6–v3s9) recorded 2026-12-26 with Alice, 990 characters; new key usage 792 / 10,000
  after recording. v3s3/v3s4 untrimmed originals backed up in voice2/backup-untrimmed/.
  Recording script: record-v3-remaining.py.
- **Mixed voiceover:** 156.48 s speech, scene slots re-timed from measured durations with
  0.5 s gaps (see voice2.json); mix 161.0 s at remotion/public/voiceover.wav; captions
  rebuilt (30 cues) and demo.srt regenerated. Video target ~2:40.5. **Rendered 2026-12-26
  (see report.md "v3 final render"):** the terminal scenario was created by Muse with the
  user's approval (2026-12-26 13:25 WAT) instead of waiting for his example — a fresh live
  `npm run demo` filmed with a scenario header printed first, payoff numbers from the
  recording run `exe_1maqr0wtr2a9arqc9bgt6cvsn`. Final video 2:40.6.
- The v2 George voiceover and demo.mp4 on disk are unchanged by this work.

## Recording notes
- The terminal take is a live run of `npm run demo` with `NIVRA_URL=https://nivra-virtax.boxd.sh` and a throwaway API key sourced from a file, never typed or shown. The browser take films the same run's execution page after it completes, plus the full walkthrough in order.
- The demo engineer is rule-based, not a language model; no paid model key is used anywhere.
- Numbers vary a little run to run because they are measured live; the voiceover and captions use only the recording run's numbers.
- The browser take was filmed while sign-in still existed (login at 23:24 WAT, 2026-12-25); the signup/login footage is not used. The opening (landing → Overview, Scene 3) was re-recorded as an anonymous guest after the auth removal landed — first as guest-opening-take-v2.mp4 (2026-12-26 ~02:10 WAT), then again for v3 as guest-opening-take-v3.mp4 (2026-12-26) after the landing button changed from "Create an account" to "Open NIVRA": /app loads directly with no login wall, and the guest Overview looks the same as the owner view. Anonymous guests act as the Demo Org owner with full access. Any future scene that performs an action must be recorded as the demo owner with the owner recording credential. The terminal demo run was already performed as the demo owner (throwaway API key, sourced from a file, never shown; the v3 key `demo-video-v3` was revoked after recording).
- v2 script (George, 2:40) is superseded by this v3 script. The v2 render's voice spelled the name letter by letter; the v3 voiceover is recorded fresh with the female voice and the mixed-case "Nivra" TTS text.
