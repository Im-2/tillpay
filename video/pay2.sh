#!/bin/bash
# Buyer flow, recorded. Phantom is NOT pre-warmed (MWA launches it). Phantom sheets are detected through the UI tree and tapped.
export MSYS_NO_PATHCONV=1
ADB=/c/Users/hp/Android/Sdk/platform-tools/adb.exe
S="C:/Users/hp/AppData/Local/Temp/claude/s/037174937594/scratchpad"
TOKEN_X=${1:-540}; TOKEN_Y=${2:-1030}; REC=${3:-C1}
$ADB shell am force-stop app.phantom; $ADB shell am force-stop com.tillpay.app
$ADB shell input keyevent KEYCODE_HOME; sleep 2
$ADB shell am start -n com.tillpay.app/.MainActivity >/dev/null; sleep 10
$ADB shell rm -f /sdcard/$REC.mp4
$ADB shell "nohup screenrecord --bit-rate 12000000 --time-limit 178 /sdcard/$REC.mp4 >/sdcard/err.txt 2>&1 &"
T0=$(date +%s); sleep 3
LINK=$(bash charge.sh 2.00 | tail -1); echo "link=$LINK"
ID=${LINK##*/}; sleep 2
$ADB shell am start -a android.intent.action.VIEW -d "https://tillpay-pi.vercel.app/pay/$ID" com.tillpay.app >/dev/null; sleep 9
$ADB shell input tap $TOKEN_X $TOKEN_Y; sleep 2.5
timeout 20 $ADB exec-out screencap -p > "$S/pa_lock.png"
$ADB shell input tap 540 1880; echo "approve tapped +$(( $(date +%s)-T0 ))s"
for i in $(seq 1 90); do
  $ADB shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  XML=$($ADB shell cat /sdcard/ui.xml 2>/dev/null)
  B=$(echo "$XML" | python -c "
import sys,re
x=sys.stdin.read()
for m in re.finditer(r'<node[^>]*?text=\"(Connect|Confirm|Approve)\"[^>]*?bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"',x):
    if 'app.phantom' in x: print((int(m.group(2))+int(m.group(4)))//2,(int(m.group(3))+int(m.group(5)))//2,m.group(1)); break")
  if [ -n "$B" ]; then set -- $B; echo "tap $3 at ($1,$2) +$(( $(date +%s)-T0 ))s"; $ADB shell input tap $1 $2; sleep 3; fi
  if echo "$XML" | grep -q 'com.tillpay.app' && echo "$XML" | grep -qiE 'Paid|Received|Payment complete'; then echo "paid screen +$(( $(date +%s)-T0 ))s"; break; fi
  [ $(( $(date +%s)-T0 )) -gt 165 ] && break
done
sleep 4
timeout 20 $ADB exec-out screencap -p > "$S/pa_after.png"
echo "end +$(( $(date +%s)-T0 ))s"
