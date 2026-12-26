#!/bin/bash
# Terminal take: film the NIVRA demo CLI running in xterm on Xvfb :99.
# Records 3840x2160 @30fps with ffmpeg x11grab to video/demo/raw/terminal-take.mp4
# Types the command at ~10 chars/sec with xdotool, waits for DEMO-DONE, stops.
set -u
export DISPLAY=:99
RAW=/home/hatch/workspace/nivra-virtax/NIVRA/video/demo/raw
LOG=/tmp/demo-takeA.log
rm -f "$LOG" "$RAW/terminal-take.mp4"

# Clean any old xterm
pkill -f "xterm.*NIVRA demo" 2>/dev/null; sleep 1

xterm -title "NIVRA demo" -geometry 3840x2160+0+0 -bg black -fg "#e8e8e8" \
  -fa "DejaVu Sans Mono" -fs 30 -bc -e bash --noprofile --norc &
XTERM_PID=$!
sleep 2

# Focus the xterm window
xdotool search --name "NIVRA demo" windowactivate --sync key ctrl+l 2>/dev/null || true
sleep 1

ffmpeg -hide_banner -loglevel error -f x11grab -video_size 3840x2160 -framerate 30 \
  -i :99 -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p \
  "$RAW/terminal-take.mp4" &
FF_PID=$!
sleep 2

# Type the command at ~10 chars/sec, then run it. The API key is sourced from a file, never typed.
CMD='cd ~/workspace/nivra-virtax/NIVRA && set -a; source /tmp/nivra-demo.env; set +a; npm run demo 2>&1 | tee /tmp/demo-takeA.log; echo DEMO-DONE >> /tmp/demo-takeA.log'
xdotool type --delay 100 -- "$CMD"
xdotool key Return

# Wait for the demo to finish (up to 4 minutes)
for i in $(seq 1 240); do
  if grep -q DEMO-DONE "$LOG" 2>/dev/null; then echo "demo finished after ${i}s"; break; fi
  sleep 1
done
sleep 3
kill -INT $FF_PID 2>/dev/null
wait $FF_PID 2>/dev/null
pkill -f "xterm.*NIVRA demo" 2>/dev/null
echo "terminal take done"
ls -lh "$RAW/terminal-take.mp4"
tail -n 5 "$LOG"
