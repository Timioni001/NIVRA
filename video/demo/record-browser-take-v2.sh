#!/bin/bash
# Browser take v2: film Playwright driving headed Chromium on Xvfb :99.
# Records 3840x2160 @30fps with ffmpeg x11grab to video/demo/raw/browser-take-v2.mp4
set -u
export DISPLAY=:99
RAW=/home/hatch/workspace/nivra-virtax/NIVRA/video/demo/raw
rm -f "$RAW/browser-take-v2.mp4" "$RAW/browser-take-v2-clicks.json"

ffmpeg -hide_banner -loglevel error -f x11grab -video_size 3840x2160 -framerate 30 \
  -i :99 -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p \
  "$RAW/browser-take-v2.mp4" &
FF_PID=$!
sleep 2

# Warm the site so the first page load is fast (cold start left a black lead-in last time).
curl -s -o /dev/null --max-time 20 https://nivra-virtax.boxd.sh/ || true

cd /home/hatch/workspace/nivra-virtax/NIVRA
node video/demo/record-browser.js browser-take-v2 video/demo/browser-steps-v2.json
RC=$?
sleep 2
kill -INT $FF_PID 2>/dev/null
wait $FF_PID 2>/dev/null
echo "browser take v2 done rc=$RC"
ls -lh "$RAW/browser-take-v2.mp4"
