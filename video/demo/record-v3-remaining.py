"""Record v3 remaining scenes with Alice (eleven_v4), trimmed texts from
script.md "Length plan". Name written as mixed-case "Nivra" in TTS input.
Backs up nothing here — v3s3/v3s4 originals are already in voice2/backup-untrimmed/.
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from eleven import tts

ALICE = "Xb7hH8MSUJpSbSDYk0k2"
DEMO = os.path.dirname(os.path.abspath(__file__))

SCENES = {
    "v3s3": ("No sign-up, no waiting. The overview shows your cluster is connected: "
             "one worker, eight CPUs, sixteen gigabytes, and everything already running. "
             "Each job runs in its own microVM: a small virtual machine with its own disk and network."),
    "v3s4": ("One project, Orderbook. One template, ready. A template is the recipe: "
             "image, files, setup commands, seeding the database, running the tests. "
             "Nivra captures the environment as a point: a snapshot of machine, disk, "
             "and memory, taken in under a second."),
    "v3s6": ("Here is the same run in the app. The lineage graph shows every branch, "
             "from fork to checkpoint. A checkpoint is a branch frozen at the end of its run."),
    "v3s7": ("A checkpoint restores, and its tests run again, six tests, all passing. "
             "Another run takes one form: pick a template, write the task, go."),
    "v3s8": ("Settings covers the rest: Virtax, API keys, members, limits, models, audit log. "
             "Usage counts machine minutes; the docs explain the rest."),
    "v3s9": ("Nivra. Prepare once. Fork instantly. "
             "Run it yourself at nivra-virtax dot boxd dot sh."),
}

total = 0
for sid, text in SCENES.items():
    assert "NIVRA" not in text, sid
    total += len(text)
    print(f"--- {sid} ({len(text)} chars): {text!r}")
    tts(ALICE, text, sid)
print("total chars:", total)
print("done")
