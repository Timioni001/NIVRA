"""Build the v2 voiceover mix (161 s, 48 kHz stereo) and captions.json.

Voiceover: each scene WAV placed at its scene start offset, mixed over silence.
Captions: from ElevenLabs with-timestamps alignment (character timings), using the
script's spelling; cues are max 2 lines x 42 chars.
"""
import json, os, subprocess, sys

DEMO = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(DEMO, "voice2")
OUT = os.path.join(DEMO, "remotion", "public", "voiceover.wav")
TOTAL = 161  # v3 mix ends 160.48 s (156.48 s speech + 0.5 s gaps between scenes)

def build_voiceover():
    scenes = json.load(open(os.path.join(DEMO, "voice2.json")))["scenes"]
    inputs, filters = [], []
    for i, s in enumerate(scenes):
        wav = os.path.join(V2, s["id"] + ".wav")
        inputs += ["-i", wav]
        ms = int(s["start"] * 1000)
        filters.append(f"[{i}:a]adelay={ms}|{ms},apad=whole_dur={TOTAL}[a{i}]")
    filt = ";".join(filters) + ";" + "".join(f"[a{i}]" for i in range(len(scenes))) + \
        f"amix=inputs={len(scenes)}:normalize=0,atrim=0:{TOTAL}[out]"
    cmd = ["ffmpeg", "-y", "-v", "error"] + inputs + \
        ["-filter_complex", filt, "-map", "[out]", "-ar", "48000", "-ac", "2", OUT]
    subprocess.run(cmd, check=True)
    print("voiceover written:", OUT)

def words_from_alignment(align):
    """Group alignment characters into (word, start, end)."""
    chars = align["characters"]
    starts = align["character_start_times_seconds"]
    ends = align["character_end_times_seconds"]
    words, cur, cs, ce = [], "", None, None
    for ch, s, e in zip(chars, starts, ends):
        if ch == " ":
            if cur:
                words.append((cur, cs, ce))
                cur, cs, ce = "", None, None
            continue
        if cs is None:
            cs = s
        cur += ch
        ce = e
    if cur:
        words.append((cur, cs, ce))
    return words

def build_captions():
    scenes = json.load(open(os.path.join(DEMO, "voice2.json")))["scenes"]
    cues = []
    for s in scenes:
        align = json.load(open(os.path.join(V2, s["id"] + ".align.json")))["alignment"]
        aw = words_from_alignment(align)
        # script words, in order; match alignment words by index (same text, minus punctuation differences)
        script_words = s["text"].split()
        # Pair them positionally; if counts differ, fall back to alignment words.
        pairs = []
        for i, w in enumerate(script_words):
            if i < len(aw):
                pairs.append((w, aw[i][1], aw[i][2]))
            else:
                pairs.append((w, pairs[-1][2] if pairs else s["start"], (pairs[-1][2] if pairs else s["start"]) + 0.3))
        # Chunk into cues that wrap to at most 2 lines x 42 chars, breaking at
        # word boundaries. (The old version chunked at 84 chars and then kept
        # only lines[:2], silently dropping the tail words of any cue that
        # wrapped to 3 lines — 14 words lost. Chunking on the wrapped line
        # count keeps every word.)
        def wrap_lines(words, width=42):
            lines, line = [], ""
            for w in words:
                if line and len(line) + 1 + len(w) > width:
                    lines.append(line)
                    line = w
                else:
                    line = (line + " " + w).strip()
            if line:
                lines.append(line)
            return lines

        cur, cur_start, cur_end = [], None, None
        for w, ws, we in pairs:
            if len(wrap_lines(cur + [w])) > 2 and cur:
                cues.append((s["start"] + cur_start, s["start"] + cur_end, cur))
                cur, cur_start, cur_end = [w], ws, we
            else:
                if cur_start is None:
                    cur_start = ws
                cur.append(w)
                cur_end = we
        if cur:
            cues.append((s["start"] + cur_start, s["start"] + cur_end, cur))
    # Format cues with line breaks (<=42 chars per line).
    out = []
    for start, end, words in cues:
        lines, line = [], ""
        for w in words:
            if line and len(line) + 1 + len(w) > 42:
                lines.append(line)
                line = w
            else:
                line = (line + " " + w).strip()
        if line:
            lines.append(line)
        out.append({"start": round(start, 2), "end": round(end, 2), "text": "\n".join(lines[:2])})
    json.dump(out, open(os.path.join(DEMO, "remotion", "src", "captions.json"), "w"), indent=1)
    print("captions:", len(out), "cues")
    for c in out[:6]:
        print(c)

if __name__ == "__main__":
    build_voiceover()
    build_captions()
