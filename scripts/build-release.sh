#!/usr/bin/env bash
# Build a signed release APK. Keystore and password live in .secrets/ (gitignored).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
node "$ROOT/scripts/patch-signing.cjs" "$ROOT/app/android/app/build.gradle"
export TILLPAY_RELEASE_STORE="$ROOT/.secrets/tillpay-release.jks"
export TILLPAY_RELEASE_PASSWORD="$(sed -n 's/^storePassword=//p' "$ROOT/.secrets/release-signing.properties")"
export TILLPAY_RELEASE_ALIAS="$(sed -n 's/^keyAlias=//p' "$ROOT/.secrets/release-signing.properties")"
cd "$ROOT/app/android"
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
echo "APK: $ROOT/app/android/app/build/outputs/apk/release/app-release.apk"
