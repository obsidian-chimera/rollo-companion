#!/usr/bin/env bash
set -euo pipefail
if ! test -f build/sign.jks; then
  if test -f build/pass; then echo "Restore the matching signing keystore first." >&2; exit 1; fi
  (umask 077
   openssl rand -hex 24 >build/pass
   keytool -genkeypair -keystore build/sign.jks -storepass:file build/pass -alias rollo -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Rollo personal test build')
fi
keytool -exportcert -alias rollo -keystore build/sign.jks -storepass:file build/pass >src/windows/release.der
