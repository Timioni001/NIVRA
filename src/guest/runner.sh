#!/bin/sh
# NIVRA guest runner. Runs inside the branch's own machine, never on the control plane.
# Needs only POSIX sh, plus the timeout, tail, setsid, diff and cp that Debian and BusyBox images have.
#
#   runner.sh attach DIR OUT ERR   start the job once, then follow its output from these byte offsets
#   runner.sh prep DIR             copy the workspace, so changes can be told apart later
#   runner.sh job DIR              prep, run DIR/command.sh under its time limit, then finish
#   runner.sh finish DIR CODE      write the patch and the measurements, then DIR/exit
#   runner.sh cancel DIR           ask the command to end
set -u
mode=$1 d=$2
nap() { sleep 0.2 2>/dev/null || sleep 1; }

cpu_ticks() { read -r _ u n s _ _ q sq _ < /proc/stat; echo $((u + n + s + q + sq)); }
used_kb() {
  total=0 avail=0
  while read -r key value _; do
    case $key in MemTotal:) total=$value ;; MemAvailable:) avail=$value; break ;; esac
  done < /proc/meminfo
  echo $((total - avail))
}
sample() {
  peak=0
  while [ ! -f "$d/exit" ]; do
    now=$(used_kb)
    if [ "$now" -gt "$peak" ]; then peak=$now; echo "$peak" > "$d/peak.tmp" && mv "$d/peak.tmp" "$d/peak"; fi
    sleep 1
  done
}

prep() {
  mkdir -p "$d/artifacts" "$NIVRA_WORKDIR"
  : >> "$d/out"; : >> "$d/err"
  if [ "${NIVRA_COLLECT_PATCH:-0}" = 1 ]; then
    size=$(du -sk "$NIVRA_WORKDIR" 2>/dev/null | cut -f1)
    if [ "${size:-0}" -le 262144 ]; then cp -a "$NIVRA_WORKDIR" "$d/a"; else echo "The workspace is over 256 MB, so no patch is made." >> "$d/notes"; fi
  fi
  if command -v git >/dev/null 2>&1; then git -C "$NIVRA_WORKDIR" rev-parse HEAD > "$d/commit" 2>/dev/null || rm -f "$d/commit"; fi
  cpu_ticks > "$d/cpu0"; cut -d' ' -f1 /proc/uptime > "$d/up0"
  setsid sh "$0" sample "$d" </dev/null >/dev/null 2>&1 &
}

finish() {
  cpu_ticks > "$d/cpu1"; cut -d' ' -f1 /proc/uptime > "$d/up1"
  if [ -d "$d/a" ]; then
    ln -sfn "$NIVRA_WORKDIR" "$d/b"
    (cd "$d" && diff -ruN -x __pycache__ -x .git -x node_modules a b > changes.patch 2>/dev/null)
    if [ -s "$d/changes.patch" ]; then mv "$d/changes.patch" "$d/artifacts/changes.patch"; else rm -f "$d/changes.patch"; fi
  fi
  printf '%s\n' "${NIVRA_ARTIFACT_PATHS:-}" | while IFS= read -r p; do
    if [ -n "$p" ]; then
      if [ -e "$p" ]; then cp -R "$p" "$d/artifacts/" 2>/dev/null; else echo "Nothing was at $p to collect." >> "$d/notes"; fi
    fi
  done
  echo "$1" > "$d/exit.tmp" && mv "$d/exit.tmp" "$d/exit"
}

case $mode in
  sample) sample ;;
  prep) prep ;;
  finish) finish "$3" ;;
  job)
    prep
    if ! cd "$NIVRA_WORKDIR"; then echo "The working directory $NIVRA_WORKDIR can't be opened." >> "$d/err"; finish 126; exit; fi
    timeout -k 10 "$NIVRA_TIMEOUT" sh "$d/command.sh" >> "$d/out" 2>> "$d/err" < /dev/null &
    echo $! > "$d/pid"
    wait $!
    code=$?
    finish $code
    ;;
  attach)
    : >> "$d/out"; : >> "$d/err"
    boot=$(cat /proc/sys/kernel/random/boot_id)
    if mkdir "$d/started" 2>/dev/null; then
      echo "$boot" > "$d/boot"
      setsid sh "$0" job "$d" </dev/null >/dev/null 2>&1 &
    elif [ "$(cat "$d/boot" 2>/dev/null)" != "$boot" ]; then
      # The machine restarted under the job, so nobody is left to write the exit code.
      [ -f "$d/exit" ] || : > "$d/lost"
      exit 0
    fi
    tail -c "+$(($3 + 1))" -f "$d/out" & t1=$!
    tail -c "+$(($4 + 1))" -f "$d/err" >&2 & t2=$!
    trap 'kill $t1 $t2 2>/dev/null; exit 0' TERM INT HUP
    while [ ! -f "$d/exit" ]; do nap; done
    kill $t1 $t2 2>/dev/null
    ;;
  cancel) if [ -f "$d/pid" ]; then kill -TERM "$(cat "$d/pid")" 2>/dev/null; fi ;;
esac
exit 0
