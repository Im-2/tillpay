#!/bin/bash
# Clip A: Home -> Charge -> currency options -> $2.00 -> Charge -> waiting screen with QR and link card
export MSYS_NO_PATHCONV=1
ADB=/c/Users/hp/Android/Sdk/platform-tools/adb.exe
$ADB shell rm -f /sdcard/A.mp4
$ADB shell "nohup screenrecord --bit-rate 12000000 --time-limit 120 /sdcard/A.mp4 >/sdcard/err.txt 2>&1 &"
sleep 4
$ADB shell input tap 540 2220; sleep 3
$ADB shell input tap 540 782; sleep 3
$ADB shell input tap 383 830; sleep 1.6
$ADB shell input tap 575 830; sleep 1.6
$ADB shell input tap 763 830; sleep 1.6
$ADB shell input tap 195 977; sleep 1.6
$ADB shell input tap 190 830; sleep 1.8
$ADB shell input tap 540 2220; sleep 2.5
$ADB shell input tap 540 1225; sleep 1.2
$ADB shell input tap 230 1730; sleep 1.0
$ADB shell input tap 540 1730; sleep 1.0
$ADB shell input tap 540 1730; sleep 2.0
$ADB shell input tap 540 1948; sleep 9
$ADB shell input swipe 540 1800 540 900 600; sleep 3
$ADB shell input tap 540 1840; sleep 3
$ADB shell "kill -2 \$(pidof screenrecord)"; sleep 3
$ADB pull /sdcard/A.mp4 raw/A.mp4
