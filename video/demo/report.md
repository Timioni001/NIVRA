# NIVRA — demo video report (v3 FINAL, rendered 2026-12-26)

## v3 final render (2026-12-26, 15:46 WAT) — Alice, terminal scenario, fixed captions
- **Deliverable:** `demo.mp4` — **2:40.6 (160.61 s)**, 1920×1080, 30 fps, H.264 High, CRF 18, yuv420p, AAC 192k, faststart, captions burned in. 9.0 MB. **19.4 s under the 3:00 hackathon limit.** `demo-v1-kokoro.mp4` untouched. `demo.srt` — 30 cues, from the ElevenLabs word timings, script spelling ("NIVRA"). `thumbnail.png` — payoff frame (terminal four-branch summaries, ~100 s).
- **Terminal scenario (Scene 5, 76.72–117.78, 41.06 s — context first, as the user asked):** the user approved creating the scenario instead of waiting for his example (2026-12-26 13:25 WAT). A fresh live `npm run demo` was filmed against the live build (`terminal-take-v3.mp4`, 48.9 s, run `exe_1mas5b8grqgg45eas70kdy0va`) with a scenario header printed before the command:
  ```
  SCENARIO - Friday, 4pm: the nightly job is too slow.
  TASK - Make it cheaper, without changing what it returns.
  TEST - Four branches from one Virtax point. Watch the timings.
  ```
  The video shows the header (zoomed 1.6×), the command being typed (`npm run demo 2>&1 | tee /tmp/demo-v3.log`), and the run starting — then cuts to the **recording run's payoff screen** (`exe_1maqr0wtr2a9arqc9bgt6cvsn`, held 22.67 s via `terminal-summaries-hold.mp4`), because the fresh run's own numbers differ slightly (A 11.3→0.7, D 44.6→1.2) while the voiceover quotes the recording run's numbers (A 10.5→0.7 ms, B 580→1.4 KB, C 2127→1, D 45.8→1.1 ms, all 6/6 tests pass, restore "Ran 6 tests in 0.189s — OK"). The summaries stay on screen, zoomed, while the voice walks through all four numbers. No numbers invented, no fake output.
- **Opening re-recorded (Scene 3):** `guest-opening-take-v3.mp4` (73.9 s) — landing → CLICK "Open NIVRA" → app home (Overview). The v2 take predated the landing fix and showed "Create an account"; the v3 opening matches the live site (verified frame-by-frame: hero + header buttons read "Open NIVRA", no "Create an account" anywhere in the first 18 s).
- **Composition re-timed to the v3 voiceover slots** (scene starts 0, 17.78, 39.08, 56.94, 76.72, 117.78, 128.84, 139.82, 152.08; total 160.48 s = 4815 frames) in `remotion/src/Demo.tsx`; `RemotionRoot.tsx` duration 4815. Rendered in 3 chunks (frames 0–1599, 1600–3199, 3200–4814), joined with ffmpeg concat, loudness-normalized (`loudnorm I=-16 TP=-1.5 LRA=11`). Script `render-v3.sh`.
- **QA round 1 found two defects, both fixed:**
  1. The closing shot went black for the last ~4 s: the browser take's tail is black after 241.05 s (browser closing at the end of the recording). Fixed with `browser-closing-hold.mp4` (painted page 237–240.5 s, frozen for the last 4.2 s — the page is static there, so the freeze is invisible); chunk C re-rendered.
  2. **Captions dropped 14 words:** `build-voiceover.py` chunked cues at 84 chars and then kept only `lines[:2]`, silently dropping the tail words of any cue that wrapped to 3 lines ("as", "a", "in its", "files", "a", "one", "milliseconds", "down to", "to one", "fork to"). The words were spoken (verified in the ElevenLabs alignment character streams) but missing from the burned-in captions. Fixed by chunking on the wrapped line count (≤2 lines × 42 chars) in `build-voiceover.py`; `captions.json` rebuilt (30 cues, 356 words, **zero diff vs the script**), `demo.srt` regenerated, full re-render of all 3 chunks.
- **QA round 2 (final file, passes):**
  - ffprobe: 160.61 s, 1920×1080, 30 fps, H.264 High, yuv420p, AAC 192k, faststart. ✓
  - Loudness: **−16.29 LUFS, true peak −1.46 dBTP** (target −16 LUFS, −1 dBTP ceiling). ✓
  - Contact sheets (one frame every 2 s, all 80 frames inspected, `qa-v3/sheet-1..7.jpg`): no spinners, errors, placeholders, or personal data; no "Create an account" in the opening; no spelled "N IV RA" in captions; tail painted through the final frame; all 14 fixed caption words verified on screen ("as many machines", "a better algorithm", "in its own microVM", "image, files, setup commands", "taken in under a second", "each one its own machine", "ten point five milliseconds down to", "down to one", "from fork to checkpoint"). The Settings API-keys tab shows only masked prefixes. The landing hero card's 518.4 → 44.4 ms (a recorded emulated run from 2026-12-25) is visible briefly but never quoted — the voiceover uses only the filmed live run's numbers. ✓
  - Whisper (faster-whisper base, int8) vs the fixed script: raw WER **10.39%** (37/356), and **every** difference is Whisper's own number formatting ("ten point five" → "10 5", "two thousand one hundred twenty-seven" → "2 127", "five eighty" → "580") or product-name spelling ("Virtax" → "vertax", "Orderbook" → "order book", "microVM" → "micro VM", "profiled" → "profile"). **True WER 0% — no word added, removed, or replaced.** ✓
  - **Pronunciation proof (alignment timings, never Whisper alone):** "Nivra" is one tight cluster in all 5 occurrences — v3s1 0.48–0.88 (0.40 s) and 4.28–4.72 (0.44 s), v3s2 35.22–35.62 (0.40 s), v3s4 68.62–69.02 (0.40 s), v3s9 152.08–152.56 (0.48 s) in mix time. Whisper also transcribes "NIVRA" as one word 5 times, 0 spelled occurrences. ✓
- **Throwaway API key `demo-video-v3` revoked** 2026-12-26 after recording (DELETE returned 204; a follow-up call with the key returns 401 "wrong, expired or revoked"). The key file and scenario file were shredded. Site verified 200 with guest-owner access intact at the time of the revoke.
- **What remains:** repo still private — must be made public before submission (deadline 2 Jan 2027, 23:59 CET); team registration + 18+ confirmation unanswered; video still needs a hosted link (YouTube/Loom/file link) for the submission form.

## v3 rewrite (2026-12-26) — founder pattern, female voice, judges-first
- **Reference studied properly:** the Roster Finance founder video was fully transcribed with faster-whisper (43 segments) and analyzed in `reference-pattern.md`. Adi opens with identity + one-line value prop in 6 s, states the problem as a fact with numbers, then as a concrete scenario (Saturday, market shift, position 100% gone) with the key number attached to the scenario, walks the live product in order introducing each term as he touches it, reads every number off the screen, interprets the screen for the viewer, shows the action live, and closes with one line + thanks. Script v3 (`script.md`) follows that pattern: first 20 s state the product and the payoff (four branches, every one passes all six tests); problem as a Friday-afternoon scenario; walkthrough in order, each term defined on first use, two concepts at a time (worker/microVM, template/point, lineage/checkpoint, restore/fork); payoff is the longest scene; later sections compressed. Target 2:30–2:45, at least 3 s under the 3:00 limit. If length and coverage conflict, cut depth in the later sections, never the opening or the payoff.
- **Name correction:** the reference company is **Roster Finance** (roster.finance), not "Rostra" — Whisper misheard it; the correct name is visible on screen in the reference video.
- **Voice change — George dropped, Alice chosen:** female voice audition (same 28-word test line + a 47-word scenario passage from the real script). Test line: Sarah 9.44 s (178 wpm), Alice 9.92 s (169 wpm), Bella 9.52 s (176 wpm). Scenario passage: Sarah 20.24 s (139 wpm), Alice 20.72 s (136 wpm), Bella 20.24 s (139 wpm). All three pronounced "Nivra" as one tight cluster (0.32–0.44 s). **Alice** (Xb7hH8MSUJpSbSDYk0k2, "Clear, Engaging Educator", informative_educational) chosen: slowest, most measured pace, best fit for a script that defines terms as it goes. Audition files: `voice2/aud-f-*.mp3`, `voice2/aud2-f-*-s2.mp3`, `voice2/aud2-f-*-s5x.mp3`. Whisper transcripts of the auditions were clean (only its own "profiled" → "profile" normalization).
- **v3 voiceover recorded (fully):** Alice, eleven_v4, stability 0.5, similarity_boost 0.75. All 9 scenes recorded (`voice2/v3s1–v3s9.wav` + `.align.json`): 17.28, 20.80, 17.36, 19.28, 40.56, 10.56, 10.48, 11.76, 8.40 s = **156.48 s speech**. Pronunciation verified from alignment timings: v3s1 "Nivra" 0.48–0.88 and 4.28–4.72 (0.40 s, 0.44 s); v3s2 17.44–17.84 (0.40 s); v3s4 "Nivra" 11.68–12.08 (0.40 s); v3s9 "Nivra" 0.00–0.48 (0.48 s) — one tight cluster per occurrence, never spelled. (v3s5 contains no occurrence of the name.)
- **Quota unblocked 2026-12-26:** the user disconnected the exhausted free-tier key and added a new ElevenLabs key with credits (stored as `custom.elevenlabs`); the models call verifies it works. New key's usage after this recording: 792 / 10,000 characters (free tier, resets 23 Jan 2027) — 9,208 remaining, far more than any re-takes need. Remaining scenes were recorded 2026-12-26 with Alice using the trimmed texts in `script.md` ("Length plan"), 990 characters total, script `record-v3-remaining.py`. v3s3/v3s4 untrimmed originals backed up in `voice2/backup-untrimmed/`. Note: the trimmed texts ran slightly longer than the length plan estimated (v3s3 17.36 s vs ~15 s est., v3s4 19.28 s vs ~18 s est.), so total speech is 156.48 s rather than the planned ~154 s — still on target for a ~2:40 video.
- **Voiceover mixed, captions rebuilt (2026-12-26):** scene slots in `voice2.json` re-timed from measured durations with 0.5 s gaps (s1 0.00–17.28, s2 17.78–38.58, s3 39.08–56.44, s4 56.94–76.22, s5 76.72–117.28, s6 117.78–128.34, s7 128.84–139.32, s8 139.82–151.58, s9 152.08–160.48). Mix written to `remotion/public/voiceover.wav` (161.0 s, 48 kHz stereo) by `build-voiceover.py` (TOTAL raised 160 → 161); v2 George mix/captions backed up as `voiceover-v2-george.wav` / `captions-v2-george.json` / `demo-v2-george.srt`. Captions rebuilt in `remotion/src/captions.json` (30 cues, script spelling "NIVRA") and `demo.srt` regenerated (30 cues, last cue ends 2:40.56). One fix applied after the build: the final "sh." fragment cue was merged back so the closing reads "Run it yourself at nivra-virtax dot boxd dot sh." (same fix as v2). Whisper cross-check only (never proof): "Nivra" transcribed as one word in the new scenes.
- **What remains:** repo still private — must be made public before submission (deadline 2 Jan 2027, 23:59 CET). The render is done (see the v3 final section at the top); the terminal scenario was created by Muse with the user's approval instead of waiting for his example.

# NIVRA — demo video report (v2, full walkthrough, no sign-in)

## Pronunciation fix (2026-12-26, user-caught — re-render pending)
- The delivered v2 video's voice **spelled the name letter by letter ("N IV RA")**. The user
  caught it; the earlier QA claim that it was "spoken as one word in all 5 occurrences" was
  wrong — Whisper normalizes spelled letters into "NIVRA" in its transcript, so the Whisper
  check could not see the problem. **Never use a Whisper transcript as proof of pronunciation.**
- Root cause: TTS input wrote the name in all caps ("NIVRA"); ElevenLabs reads all-caps as an
  acronym. Proof in the old alignment (`voice2/s1.align.json`): N 0.72–0.96, I 0.96–1.28,
  V 1.28–1.60, R 1.60–1.92, A 1.92–2.32 — five separate ~0.32 s slots.
- Fix: scenes s1, s2, s11 regenerated with George / eleven_v4, same settings (stability 0.5,
  similarity_boost 0.75), name written as mixed case **"Nivra"** in the TTS input only; no other
  words changed; captions/script keep "NIVRA". Old spelled files backed up in
  `voice2/backup-spelled/`. Regeneration script: `regen-pronunciation.py`; `eleven.py` now
  applies the NIVRA→Nivra replacement for any future run.
- Verification (alignment, not Whisper): new clusters are one tight group per occurrence —
  s1 "Nivra." letters 0.64–1.04 and 3.92–4.40; s2 8.96–9.36; s11 0.00–0.48 (plus
  "nivra-virtax" in the URL, 5.04–6.48) — each ~0.4–0.5 s, vs 1.6 s spelled before.
  Secondary check: faster-whisper transcribes the name as one word in all three new scenes.
  New scene lengths: s1 7.04 s (was 9.2), s2 12.48 s (was 13.1), s11 8.24 s (was 10.1);
  total speech 140.9 s (was 145.5). Voiceover re-mixed to 160 s and captions/`demo.srt`
  rebuilt (28 cues).
- **Status: demo.mp4 on disk still contains the OLD spelled pronunciation.** The re-render is
  deliberately held: the user also asked that terminal scenes give on-screen context for what
  scenario is being shown, and is sending an example of what he means. Re-render (3-chunk
  Remotion, loudness normalize, QA) happens only after that example arrives.

## Deliverables
- `demo.mp4` — **2:40.1 (160.1 s)**, 1920×1080, 30 fps, H.264 High, CRF 18, yuv420p, AAC 192k, faststart, captions burned in. 8.6 MB.
- `demo.srt` — 27 cues, from the ElevenLabs word timings, script spelling ("NIVRA").
- `thumbnail.png` — payoff frame from the real product (terminal four-branch summaries).
- `brief.md`, `script.md` — rewritten for the v2 full-walkthrough structure.

## Voice
**George, ElevenLabs eleven_v4** (stability 0.5, similarity_boost 0.75) — **v2 voice, now superseded by Alice for v3** (see the v3 section at the top; George was dropped at the user's direction). Chosen by audition against Roger and Eric with the same 28-word passage: George 9.84 s / 171 wpm, Whisper transcribed "NIVRA" as one word both times exactly; Roger also one word (172 wpm); Eric one word but 184 wpm, too fast. **NIVRA is pronounced as one smooth word throughout** (user correction, overrides the original letter-by-letter brief). Captions keep the spelling "NIVRA". One timestamped audio file per scene (with-timestamps endpoint), mixed to a 160 s voiceover. No music (no licensed track confirmed).
**Correction (2026-12-26):** the audition "Whisper transcribed NIVRA as one word" claim was
Whisper normalization, not proof — the delivered v2 voice actually spelled the name. See
"Pronunciation fix" above; the TTS input now uses "Nivra".

## What it shows (all real footage, 100%)
Landing hero → problem ("Four agents shouldn't mean four setups") → straight into the app home (Overview, cluster connected) → Projects → Templates → template detail → the Orderbook run in the terminal (one task, four branches forked from one point) → execution page (lineage graph, branch results) → Environments / Checkpoints / Artifacts → Forks + new execution form → Settings (Virtak, Members, API keys, Models, Limits, Audit) → Usage + Docs → proof + close with the real URL `nivra-virtax.boxd.sh`. **No signup/login scenes** — the sign-in was removed from the build, and the opening was re-recorded as an anonymous guest. No slides, stock, mocked screens, avatars, or montages.

## Payoff numbers (filmed recording run, execution `exe_1maqr0wtr2a9arqc9bgt6cvsn`)
A Better algorithm **10.5 → 0.7 ms**; B Less memory **580 → 1.4 KB**; C Fewer queries **2127 → 1**; D Profile first **45.8 → 1.1 ms**; all **6 of 6 tests pass**; restore "Ran 6 tests in 0.189s — OK". The voiceover uses only this run's numbers. (Terminal was filmed before the voice was generated, so the numbers could match exactly.)

## Tool versions
- ffmpeg/ffprobe 9.1; Remotion 4.0.551; Node v24.22.1; faster-whisper 1.2.1 (base model, int8, CPU) for transcription; Playwright Chromium (headed, 3840×2160, deviceScaleFactor 2).
- Recording: `record-browser.js` (smooth eased mouse, typing ~95 ms/char, click log JSON), `record-terminal-v2.sh` (xterm + xdotool + ffmpeg x11grab), relay proxy on 127.0.0.1:18080, Xvfb :99.
- Render: Remotion in 3 chunks (frames 0–1599, 1600–3199, 3200–4799), joined with ffmpeg concat, loudness-normalized in two passes.

## Checks
- ffprobe: 160.115 s, 1920×1080, 30 fps, H.264 High, yuv420p, AAC 192k, faststart. ✓
- Loudness: **−16.18 LUFS, true peak −1.45 dBTP** (target −16 LUFS, −1 dBTP ceiling). ✓
- Contact sheets (one frame every 2 s, all 80 frames inspected): no errors, placeholders, or personal data. The API key in Settings shows only its masked prefix (`nvk_KQLhuF…`); the full value never appears on screen. The landing page's "Create an account" button is still visible in the hero shot (landing copy not yet updated for no-auth) — the voiceover's "No sign-up, no waiting" line plays over the Overview, not the hero.
- Whisper transcription of the final audio vs the script: raw WER 11.6%, but every difference is Whisper's own number formatting ("ten point five" → "10.5ms", "two thousand one hundred twenty-seven" → "2127") or product-name spelling ("Virtak" → "vertax", "API" → "A PI"); the only true word error is one "and" heard as "at" — **true WER ≈ 0.3%**. ~~**NIVRA is spoken as one word in all 5 occurrences; never spelled out.**~~ **Correction 2026-12-26: that claim was wrong — the voice spelled it ("N IV RA"); Whisper's transcript hid it. Fixed since (see "Pronunciation fix" above); the re-render with the fixed voice is pending the user's terminal-context example.** All payoff numbers transcribed correctly.
- Voice/captions/action sync: the four payoff numbers are shown on the terminal summaries screen while the voice walks through them (A/B/C in sync; D readable on the same screen). Terminal clips are zoomed 1.5–1.6× so the text reads at 1080p. QA found loading skeletons at the start of the Overview, execution-page, and Usage clips; each clip was shifted +2–4 s past the load (final render). The Usage/Docs scene needed a second shift: the Usage page only paints at take-time 215 and the docs page at 220, so the final S10 uses Usage from 215 and Docs from 220 — verified frame-by-frame in the final file (Usage loaded at 142 s, docs loaded 144–148 s). One 1 s skeleton remains mid-scene at the new-execution form (normal page load, left as is). A single black frame seen at 145 s during `-ss` extraction was checked frame-accurately and is not in the video (seeking artifact).
- First 8 seconds: landing hero "Fork compute. Multiply intelligence." with the one-line pitch — the product is clear to a stranger. ✓
- Every claim shown works in the running product: the run, the restore, the cluster connection, and the settings pages were all filmed live on https://nivra-virtax.boxd.sh against the real Virtax 0.1.21 cluster.

## What was cut, and why
- Nothing from the walkthrough was cut. The CLI (`npx nivra`) and model-provider agents (Anthropic / OpenAI-compatible) were not exercised or shown — they are not configured on this deployment. The landing page's demo panel (518.4 → 44.4 ms, a recorded run from 2026-12-25) is visible briefly in the hero shot but its numbers are never quoted — the voiceover uses only the filmed live run's numbers.
- The forks list is empty ("No forks yet") and is shown only as the entry point.

## Auth changes during production (all reflected in the final video)
- 2026-12-26 02:05 WAT: sign-in still present (`/app` → 307 to `/login`). 02:09 WAT: removal live (`/app` → 200). Opening re-recorded as a guest (guest-opening-take-v2.mp4).
- Guest mode went read-only (role "viewer", guest POST 403), then was reverted: verified 2026-12-26 ~02:20 WAT, anonymous `/api/v1/me` shows role "owner", name "Demo User", and a guest POST /projects returned 201 (test project created then archived). Recording is anonymous as a guest with full access; no owner key is needed.
- An admin-role recording key ("Video recording") was minted via /root/mint-recording-key.ts and revoked the same day once the revert made it unneeded; its value was never stored in any file or chat. The filmed demo run used the earlier developer-role key `demo-video-v2` — **revoked 2026-12-26 03:09 WAT** (revoked_at set in the database; recording is fully done).

## Known issues / open items
- The GitHub repo `Timioni001/NIVRA` is **still private and must be made public before submission** (deadline **2 Jan 2027, 23:59 CET**).
- The `demo-video-v2` API key (created for this video, visible masked in Settings → API keys) was **revoked 2026-12-26 03:09 WAT**; the minted admin recording key was also revoked the same day it was created.
- Recording note: the first browser take failed at sign-in because PostgreSQL on the Boxd machine restarted mid-take ("the database system is shutting down"); the take was re-recorded with a login retry and succeeded. The landing page paints slowly on a cold start (~10 s), so the landing take used long holds.
- Render note: a single full Remotion render failed after ~18 min (compositor streaming error, likely memory pressure at ~7.7 GB used); rendering in 3 chunks worked reliably. A runtime restart interrupted the no-auth re-render mid-chunk-B; the supervisors were restarted, the site came back 200, and only the unfinished chunks were re-rendered.
- If the site is down (502) or this VM restarted, restart the supervisors: `cd ~/workspace/nivra-virtax && mkdir -p logs && for s in run-nested-qemu run-postgres run-nivra-web run-nivra-worker; do env GRPC_DEFAULT_SSL_ROOTS_FILE_PATH=/run/hatch/egress-tls/ca-bundle.pem SSL_CERT_FILE=/run/hatch/egress-tls/ca-bundle.pem nohup .venv-boxd/bin/python $s.py > logs/$s.log 2>&1 & done` — and restart Xvfb :99 and the relay proxy if recording again.
