#!/bin/bash
# Full buyer flow, recorded: fresh charge, deep link into pay, SOL, Approve, Phantom sheets driven by Phantom's own session events.
export MSYS_NO_PATHCONV=1
ADB=/c/Users/hp/Android/Sdk/platform-tools/adb.exe
S="C:/Users/hp/AppData/Local/Temp/claude/s/037174937594/scratchpad"
TOKEN_X=${1:-540}; TOKEN_Y=${2:-1030}; REC=${3:-B5}
cnt() { $ADB logcat -d -s PhantomMWAModule:V | grep -c "$1"; }
$ADB shell am force-stop app.phantom; $ADB shell am force-stop com.tillpay.app
$ADB shell am start -n app.phantom/.MainActivity >/dev/null; sleep 25
$ADB shell am start -n com.tillpay.app/.MainActivity >/dev/null; sleep 14
$ADB shell rm -f /sdcard/$REC.mp4
$ADB shell "nohup screenrecord --bit-rate 12000000 --time-limit 175 /sdcard/$REC.mp4 >/sdcard/err.txt 2>&1 &"
sleep 3
LINK=$(bash charge.sh 2.00 | tail -1); echo "link=$LINK"
ID=${LINK##*/}
sleep 2
$ADB shell am start -a android.intent.action.VIEW -d "https://tillpay-pi.vercel.app/pay/$ID" com.tillpay.app >/dev/null; sleep 12
$ADB logcat -c
$ADB shell input tap $TOKEN_X $TOKEN_Y; sleep 2.5
timeout 20 $ADB exec-out screencap -p > "$S/pa_lock.png"
$ADB shell input tap 540 1880; echo "approve tapped $(date +%T)"
for i in $(seq 1 40); do [ $(cnt onAuthorizeRequest) -ge 1 ] && break; sleep 1; done; echo "authorize request seen ($i) $(date +%T)"
sleep 9
for i in $(seq 1 25); do [ $(cnt onSignTransactionsRequest) -ge 1 ] && break; $ADB shell input tap 790 2020; sleep 2.5; done; echo "sign request seen ($i) $(date +%T)"
sleep 7
for i in $(seq 1 20); do [ $(cnt onScenarioServingComplete) -ge 1 ] && break; $ADB shell input tap 790 2020; sleep 2.5; done; echo "complete ($i) $(date +%T)"
sleep 10
timeout 20 $ADB exec-out screencap -p > "$S/pa_after.png"
