#!/bin/bash
set -u
cd /home/hatch/workspace/nivra-virtax/NIVRA/video/demo/remotion
render_chunk() {
  local name=$1 frames=$2
  echo "=== $name frames $frames $(date +%T) ==="
  npx remotion render src/RemotionRoot.tsx NivraDemo out/v2-$name.mp4 \
    --codec=h264 --crf=18 --audio-codec=aac --audio-bitrate=192k --pixel-format=yuv420p \
    --fps=30 --width=1920 --height=1080 --concurrency=1 --overwrite --frames=$frames \
    >> ../render-v2.log 2>&1
  local rc=$?
  echo "$name rc=$rc $(date +%T)"
  return $rc
}
: > ../render-v2.log
render_chunk a 0-1599 || exit 1
render_chunk b 1600-3199 || exit 1
render_chunk c 3200-4799 || exit 1
ls -lh out/v2-*.mp4
