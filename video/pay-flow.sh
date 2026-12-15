#!/bin/bash
# Taps the token card at $1,$2, then Approve, then taps Phantom's Connect/Confirm sheets (device-side loop).
export MSYS_NO_PATHCONV=1
ADB=/c/Users/hp/Android/Sdk/platform-tools/adb.exe
S="C:/Users/hp/AppData/Local/Temp/claude/s/037174937594/scratchpad"
$ADB shell input tap $1 $2; sleep 2.5
$ADB shell input tap 540 1880
$ADB shell 'i=0; while [ $i -lt 45 ]; do if dumpsys window | grep -m1 mCurrentFocus | grep -q app.phantom; then input tap 790 2020; fi; i=$((i+1)); sleep 1; done'
timeout 20 $ADB exec-out screencap -p > "$S/p_after.png"
