#!/bin/bash
# v3 terminal take: scenario context FIRST, then the real demo run.
# Films a live `npm run demo` in xterm on Xvfb :99, 3840x2160 @30fps.
set -u
export DISPLAY=:99
RAW=/home/hatch/workspace/nivra-virtax/NIVRA/video/demo/raw
LOG=/tmp/demo-v3.log
rm -f "$LOG" "$RAW/terminal-take-v3.mp4"
pkill -f "xterm.*NIVRA demo" 2>/dev/null; sleep 1
# Shell with the demo env pre-sourced and cwd set, so the only typed
# commands are the scenario header and `npm run demo`.
xterm -title "NIVRA demo" -geometry 3840x2160+0+0 -bg black -fg "#e8e8e8" \
  -fa "DejaVu Sans Mono" -fs 30 -bc -e bash --noprofile --norc -c 'set -a; source /tmp/nivra-demo.env; set +a; cd ~/workspace/nivra-virtax/NIVRA; exec bash --noprofile --norc' &
XTERM_PID=$!
sleep 2
xdotool search --name "NIVRA demo" windowactivate --sync key ctrl+l 2>/dev/null || true
sleep 1
ffmpeg -hide_banner -loglevel error -f x11grab -video_size 3840x2160 -framerate 30 \
  -i :99 -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p \
  "$RAW/terminal-take-v3.mp4" &
FF_PID=$!
sleep 2
# Context first: the scenario, then the command that tests the system.
xdotool type --delay 100 -- "cat /tmp/scenario.txt"
xdotool key Return
sleep 4
xdotool type --delay 100 -- "npm run demo 2>&1 | tee /tmp/demo-v3.log; echo DEMO-DONE >> /tmp/demo-v3.log"
xdotool key Return
for i in $(seq 1 300); do
  if grep -q DEMO-DONE "$LOG" 2>/dev/null; then echo "demo finished after ${i}s"; break; fi
  sleep 1
done
sleep 3
kill -INT $FF_PID 2>/dev/null
wait $FF_PID 2>/dev/null
pkill -f "xterm.*NIVRA demo" 2>/dev/null
echo "terminal take v3 done"
ls -lh "$RAW/terminal-take-v3.mp4"
tail -n 30 "$LOG"
