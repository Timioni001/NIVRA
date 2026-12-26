#!/bin/bash
# v3 render: 3 chunks (a single full render failed before under memory pressure),
# then join + loudness normalize to -16 LUFS / -1 dBTP ceiling.
set -u
cd /home/hatch/workspace/nivra-virtax/NIVRA/video/demo/remotion
LOG=../render-v3.log
render_chunk() {
  local name=$1 frames=$2
  echo "=== $name frames $frames $(date +%T) ==="
  npx remotion render src/RemotionRoot.tsx NivraDemo out/v3-$name.mp4 \
    --codec=h264 --crf=18 --audio-codec=aac --audio-bitrate=192k --pixel-format=yuv420p \
    --fps=30 --width=1920 --height=1080 --concurrency=1 --overwrite --frames=$frames \
    >> "$LOG" 2>&1
  local rc=$?
  echo "$name rc=$rc $(date +%T)"
  return $rc
}
: > "$LOG"
render_chunk a 0-1599 || exit 1
render_chunk b 1600-3199 || exit 1
render_chunk c 3200-4814 || exit 1
ls -lh out/v3-*.mp4
# Join (absolute paths: ffmpeg resolves concat-file relative paths against
# the concat file's directory, not the cwd)
printf "file '%s/out/v3-a.mp4'\nfile '%s/out/v3-b.mp4'\nfile '%s/out/v3-c.mp4'\n" "$PWD" "$PWD" "$PWD" > /tmp/v3-concat.txt
ffmpeg -y -v error -f concat -safe 0 -i /tmp/v3-concat.txt -c copy out/v3-joined.mp4
echo "joined: $(ffprobe -v error -show_entries format=duration -of csv=p=0 out/v3-joined.mp4)s"
# Loudness normalize (target -16 LUFS, TP ceiling -1 dBTP; use -1.5 TP target
# so the AAC encode stays under -1 dBTP, as in v2).
ffmpeg -y -v error -i out/v3-joined.mp4 -af loudnorm=I=-16:TP=-1.5:LRA=11 \
  -c:v copy -c:a aac -b:a 192k -movflags +faststart ../demo-v3-normalized.mp4
echo "normalized: $(ffprobe -v error -show_entries format=duration -of csv=p=0 ../demo-v3-normalized.mp4)s"
ffmpeg -v error -i ../demo-v3-normalized.mp4 -af loudnorm=I=-16:TP=-1:LRA=11:print_format=json -f null - 2>&1 | tail -12
