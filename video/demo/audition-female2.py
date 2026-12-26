import sys
sys.path.insert(0, ".")
from eleven import tts
CANDIDATES = {
    "sarah": "EXAVITQu4vr4xnSDxMaL",
    "alice": "Xb7hH8MSUJpSbSDYk0k2",
    "bella": "hpp4J3VqNfWAUOO0d1Us",
}
# Scene 2 (scenario) + Scene 5 payoff excerpt, real v3 copy, mixed-case Nivra in TTS text
S2 = ("It is Friday afternoon, and the nightly job is too slow. Four ideas could fix it — a better "
      "algorithm, less memory, fewer queries, a profiled run. Each idea usually needs its own machine "
      "and setup, and one attempt can mess up the next. Nivra prepares the environment once, and forks it.")
S5X = ("Better algorithm: recommendation time, ten point five milliseconds down to zero point seven. "
       "Less memory: export peak, five eighty kilobytes down to one point four.")
for name, vid in CANDIDATES.items():
    tts(vid, S2, f"aud2-f-{name}-s2")
    tts(vid, S5X, f"aud2-f-{name}-s5x")
