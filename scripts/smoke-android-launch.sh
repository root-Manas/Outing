#!/usr/bin/env bash
set -euo pipefail

adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am start -W -n com.outing/.MainActivity
for attempt in {1..20}; do
  if adb shell uiautomator dump /sdcard/outing-smoke.xml >/dev/null 2>&1 &&
     adb shell cat /sdcard/outing-smoke.xml | grep -i 'already have an account' >/dev/null; then
    exit 0
  fi
  sleep 2
done
adb logcat -b crash -d
echo 'The signed-out welcome screen did not appear.' >&2
exit 1
