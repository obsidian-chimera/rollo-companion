#!/usr/bin/env bash
set -euo pipefail
b="${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/${BUILD_TOOLS:-35.0.0}"
mkdir -p build/assets release
cp src/windows/Rollo.html build/assets/Rollo.html
gradle --max-workers=6 assembleRelease
bash build/signing.sh
"$b/apksigner" sign --ks build/sign.jks --ks-pass file:build/pass --out release/Rollo-Android.apk build/gradle/outputs/apk/release/*-unsigned.apk
"$b/apksigner" verify --print-certs release/Rollo-Android.apk
