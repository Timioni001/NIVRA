"""Regenerate only the scenes whose voiceover says the product name (s1, s2, s11)
with the name written as mixed case "Nivra" in the TTS input text, so ElevenLabs
says it as one word instead of spelling "N IV RA" (all-caps "NIVRA" is read as
an acronym). All other words, voice, model, and settings are unchanged.
Captions/script keep the spelling "NIVRA"; only the TTS input changes.

Usage: python3 regen-pronunciation.py
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from eleven import tts

DEMO = os.path.dirname(os.path.abspath(__file__))
GEORGE = "JBFqnCBsd6RMkjVDRZzb"
TARGETS = ["s1", "s2", "s11"]

scenes = {s["id"]: s for s in json.load(open(os.path.join(DEMO, "voice2.json")))["scenes"]}
for sid in TARGETS:
    text = scenes[sid]["text"].replace("NIVRA", "Nivra")
    assert "NIVRA" not in text and "Nivra" in text, sid
    print(f"--- {sid}: {text!r}")
    tts(GEORGE, text, sid)
print("done")
