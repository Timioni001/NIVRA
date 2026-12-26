#!/bin/bash
# Guest opening take: landing -> /app as an anonymous guest (no sign-in any more).
set -u
export DISPLAY=:99
RAW=/home/hatch/workspace/nivra-virtax/NIVRA/video/demo/raw
rm -f "$RAW/guest-opening-take-v2.mp4" "$RAW/guest-opening-take-v2-clicks.json"
ffmpeg -hide_banner -loglevel error -f x11grab -video_size 3840x2160 -framerate 30 \
  -i :99 -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p \
  "$RAW/guest-opening-take-v2.mp4" &
FF_PID=$!
sleep 2
curl -s -o /dev/null --max-time 20 https://nivra-virtax.boxd.sh/ || true
cd /home/hatch/workspace/nivra-virtax/NIVRA
node video/demo/record-browser.js guest-opening-take-v2 video/demo/guest-opening-steps-v2.json
RC=$?
sleep 2
kill -INT $FF_PID 2>/dev/null
wait $FF_PID 2>/dev/null
echo "guest opening take v2 done rc=$RC"
ls -lh "$RAW/guest-opening-take-v2.mp4"
