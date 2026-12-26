#!/bin/bash
# QA for the v3 demo video: specs, contact sheets, loudness, Whisper WER.
set -u
DEMO=/home/hatch/workspace/nivra-virtax/NIVRA/video/demo
V=$DEMO/demo-v3-normalized.mp4
QA=$DEMO/qa-v3
mkdir -p "$QA/frames"
echo "== specs =="
ffprobe -v error -show_entries format=duration,size -show_entries stream=codec_name,codec_type,width,height,r_frame_rate,sample_rate,channels -of default=noprint_wrappers=1 "$V"
echo "== frames every 2s =="
ffmpeg -y -v error -i "$V" -vf "fps=1/2,scale=480:-1" "$QA/frames/f%04d.jpg"
ls "$QA/frames" | wc -l
echo "== contact sheets (9 per sheet) =="
cd "$QA/frames"
i=0; sheet=0
for f in f*.jpg; do
  echo "$f"
done | head -0
# montage in groups of 12
ls f*.jpg | split -l 12 - sheets-
for s in sheets-*; do
  sheet=$((sheet+1))
  montage $(cat $s | tr '\n' ' ') -tile 4x3 -geometry +4+4 "$QA/sheet-$sheet.jpg" 2>/dev/null || \
    convert $(cat $s | tr '\n' ' ') -append "$QA/sheet-$sheet.jpg" 2>/dev/null || true
done
ls "$QA"/sheet-*.jpg 2>/dev/null
echo "== loudness (single-pass measure) =="
ffmpeg -v error -i "$V" -af loudnorm=I=-16:TP=-1:LRA=11:print_format=json -f null - 2>&1 | tail -12
echo "== extract audio for Whisper =="
ffmpeg -y -v error -i "$V" -vn -ar 16000 -ac 1 "$QA/final-audio.wav"
echo done
