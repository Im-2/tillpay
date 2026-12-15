#!/bin/bash
# Creates a $2.00 charge in the app and prints the pay link decoded from the QR on screen.
export MSYS_NO_PATHCONV=1
ADB=/c/Users/hp/Android/Sdk/platform-tools/adb.exe
S="C:/Users/hp/AppData/Local/Temp/claude/s/037174937594/scratchpad"
AMT="${1:-2}"
$ADB shell input tap 540 2220; sleep 3
for d in $(echo $AMT | grep -o .); do
  case $d in 1) x=230;y=1225;; 2) x=540;y=1225;; 3) x=847;y=1225;; 5) x=540;y=1395;; .) x=230;y=1730;; 0) x=540;y=1730;; esac
  $ADB shell input tap $x $y; sleep 0.8
done
$ADB shell input tap 540 1948; sleep 9
timeout 20 $ADB exec-out screencap -p > "$S/q.png"
python -c "
import cv2
im=cv2.imread(r'$S/q.png'); d=cv2.QRCodeDetector(); v,_,_=d.detectAndDecode(im); print(v)"
