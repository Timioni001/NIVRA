"""ElevenLabs voiceover for the NIVRA v2 demo video.

Uses the custom.elevenlabs connector helper's call() (credential via surrogate).
Writes per-scene WAV (48k stereo) + alignment JSON from the with-timestamps endpoint.
PRONUNCIATION: the name MUST be written as mixed case "Nivra" in the TTS input
text — all-caps "NIVRA" is read by ElevenLabs as an acronym and spelled out
letter by letter ("N IV RA"), proven by the alignment timings (2026-12-26).
Captions/script keep the spelling "NIVRA"; only the TTS input uses "Nivra".

Usage:
  python3 eleven.py audition   # 15s test line in 3 voices -> voice/aud-*.mp3
  python3 eleven.py all        # one WAV per scene from voice2.json
"""
import base64, json, os, subprocess, sys

sys.path.insert(0, "/home/hatch/workspace/custom-connectors/custom.elevenlabs/bin")
from elevenlabs import call

DEMO = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DEMO, "voice2")
os.makedirs(OUT, exist_ok=True)
MODEL = "eleven_v4"
CANDIDATES = {
    "george": "JBFqnCBsd6RMkjVDRZzb",
    "roger": "CwhRBWXzGAHq8TQ4Fs17",
    "eric": "cjVigY5qzO86Huf0OWal",
    "sarah": "EXAVITQu4vr4xnSDxMaL",
    "alice": "Xb7hH8MSUJpSbSDYk0k2",
    "bella": "hpp4J3VqNfWAUOO0d1Us",
}
TEST_LINE = ("This is Nivra. You prepare one Linux environment, and Nivra forks it "
             "into as many machines as you need, so your coding agents can all work at once.")

def tts_text(text):
    """TTS input form: mixed-case name so the model says it as one word."""
    return text.replace("NIVRA", "Nivra")

def tts(voice_id, text, stem):
    body = {"text": text, "model_id": MODEL,
            "voice_settings": {"stability": 0.5, "similarity_boost": 0.75}}
    raw = call("POST", f"/v1/text-to-speech/{voice_id}/with-timestamps", data=body, raw=True)
    data = json.loads(raw)
    mp3 = os.path.join(OUT, stem + ".mp3")
    open(mp3, "wb").write(base64.b64decode(data["audio_base64"]))
    json.dump({"alignment": data.get("alignment"),
               "normalized_alignment": data.get("normalized_alignment")},
              open(os.path.join(OUT, stem + ".align.json"), "w"), indent=1)
    # decode to 48k stereo wav for the edit
    wav = os.path.join(OUT, stem + ".wav")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", mp3, "-ar", "48000", "-ac", "2", wav],
                   check=True)
    dur = json.loads(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "json", wav], capture_output=True, text=True).stdout)["format"]["duration"]
    print(stem, "duration", round(float(dur), 2), "s")
    return wav

def main():
    if sys.argv[1] == "audition":
        for name, vid in CANDIDATES.items():
            tts(vid, TEST_LINE, f"aud-{name}")
    elif sys.argv[1] == "all":
        voice_id = sys.argv[2]
        scenes = json.load(open(os.path.join(DEMO, "voice2.json")))["scenes"]
        for s in scenes:
            tts(voice_id, tts_text(s["text"]), s["id"])
    else:
        print("usage: audition | all <voice_id>")

if __name__ == "__main__":
    main()
