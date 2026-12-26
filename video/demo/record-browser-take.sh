#!/bin/bash
# Browser take: film Playwright driving headed Chromium on Xvfb :99.
# Records 3840x2160 @30fps with ffmpeg x11grab to video/demo/raw/browser-take.mp4
set -u
export DISPLAY=:99
RAW=/home/hatch/workspace/nivra-virtax/NIVRA/video/demo/raw
rm -f "$RAW/browser-take.mp4" "$RAW/browser-take-clicks.json"

ffmpeg -hide_banner -loglevel error -f x11grab -video_size 3840x2160 -framerate 30 \
  -i :99 -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p \
  "$RAW/browser-take.mp4" &
FF_PID=$!
sleep 2

cd /home/hatch/workspace/nivra-virtax/NIVRA
node video/demo/record-browser.js browser-take video/demo/browser-steps.json
RC=$?
sleep 2
kill -INT $FF_PID 2>/dev/null
wait $FF_PID 2>/dev/null
echo "browser take done rc=$RC"
ls -lh "$RAW/browser-take.mp4"
