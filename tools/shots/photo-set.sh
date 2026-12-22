#!/bin/sh
# The fixed player photo set (contact rebuild): QB, WR, HB, LB, lineman; front, side, back, a crouched stance. Dark and white uniforms
# come from the two sides. One sheet per time of day. Needs the dev server.   sh tools/shots/photo-set.sh <dir> [day|night]
set -e
dir=$1; time=${2:-day}
list=""
for s in QB CB HB MLB LT; do list="$list stand:0:$s:front stand:0:$s:side stand:0:$s:back stance:0:$s:side"; done
OUT="$dir/raw-$time" TIME=$time HOLD=1200 node tools/shots/pose-live.mjs P $list
# one row a player: front, side, back, a crouched stance
n=0
for s in QB CB HB MLB LT; do for f in stand_0_${s}_front stand_0_${s}_side stand_0_${s}_back stance_0_${s}_side; do
  cp "$dir/raw-$time/P_$f.png" "$dir/raw-$time/n$(printf %02d $n).png"; n=$((n+1)); done; done
ffmpeg -v error -y -i "$dir/raw-$time/n%02d.png" -vf "crop=240:320:140:100,tile=4x5" -frames:v 1 "$dir/players-$time.png"
