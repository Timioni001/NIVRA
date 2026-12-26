import json, sys
sys.path.insert(0, ".")
from eleven import tts, TEST_LINE
CANDIDATES = {
    "sarah": "EXAVITQu4vr4xnSDxMaL",
    "alice": "Xb7hH8MSUJpSbSDYk0k2",
    "bella": "hpp4J3VqNfWAUOO0d1Us",
}
for name, vid in CANDIDATES.items():
    tts(vid, TEST_LINE, f"aud-f-{name}")
