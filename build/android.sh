#!/usr/bin/env bash
set -euo pipefail
b="${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/${BUILD_TOOLS:-35.0.0}"
mkdir -p build/assets release
cp src/windows/Rollo.html build/assets/Rollo.html
gradle --max-workers=6 assembleRelease
if ! test -f build/sign.jks; then
  umask 077
  openssl rand -hex 24 >build/pass
  keytool -genkeypair -keystore build/sign.jks -storepass:file build/pass -alias rollo -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Rollo personal test build'
fi
"$b/apksigner" sign --ks build/sign.jks --ks-pass file:build/pass --out release/Rollo-Android.apk build/gradle/outputs/apk/release/*-unsigned.apk
"$b/apksigner" verify --print-certs release/Rollo-Android.apk
