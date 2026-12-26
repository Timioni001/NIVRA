"""Generate NIVRA demo voiceover with Kokoro-82M (local fallback; no ElevenLabs key exists).

Usage:
  python3 voice.py test      # 15-second test line in 3 voices, print durations + WPM
  python3 voice.py all       # generate one WAV per scene with the chosen voice
Reads voice.json. Writes voice/*.wav (24 kHz mono).
"""
import json
import os
import sys

import soundfile as sf

VOICE_JSON = os.path.join(os.path.dirname(__file__), "voice.json")
OUT = os.path.join(os.path.dirname(__file__), "voice")
CANDIDATES = ["af_heart", "am_adam", "af_bella"]


def load():
    with open(VOICE_JSON) as f:
        return json.load(f)


def synth(pipeline, text, voice):
    """Yield concatenated audio (numpy float32, 24 kHz) for text."""
    import numpy as np

    chunks = []
    for _, _, audio in pipeline(text, voice=voice):
        chunks.append(audio)
    return np.concatenate(chunks) if chunks else np.zeros(0, dtype="float32")


def main():
    import torch

    if not hasattr(torch.jit, "script"):
        # torch 2.16 removed the public torch.jit.script alias; the
        # implementation still lives in torch.jit._script (needed by
        # curated-transformers 0.1.1, pulled in via spacy).
        torch.jit.script = torch.jit._script.script
    from kokoro import KPipeline

    data = load()
    os.makedirs(OUT, exist_ok=True)
    mode = sys.argv[1] if len(sys.argv) > 1 else "test"
    if mode == "test":
        pipeline = KPipeline(lang_code="a")
        line = data["test_line"]
        words = len(line.split())
        for voice in CANDIDATES:
            audio = synth(pipeline, line, voice)
            dur = len(audio) / 24000
            sf.write(os.path.join(OUT, f"test-{voice}.wav"), audio, 24000)
            print(f"{voice}: {dur:.1f}s, {words} words, {words / dur * 60:.0f} wpm")
    else:
        voice = os.environ.get("KOKORO_VOICE", "af_heart")
        pipeline = KPipeline(lang_code="a")
        total = 0.0
        for scene in data["scenes"]:
            audio = synth(pipeline, scene["text"], voice)
            dur = len(audio) / 24000
            sf.write(os.path.join(OUT, f"{scene['id']}.wav"), audio, 24000)
            total += dur
            print(f"{scene['id']}: {dur:.1f}s ({scene['start']:.0f}-{scene['end']:.0f}s slot)")
        print(f"voice={voice} total speech={total:.1f}s")


if __name__ == "__main__":
    main()
