set -e
b="$PWD/tools/android-16"
a="$PWD/tools/android-36/android.jar"
mkdir -p build/{assets,classes}
cp src/windows/Rollo.html build/assets/
"$b/aapt2" compile --dir src/android/res -o build/res.zip
"$b/aapt2" link -o build/app.apk -I "$a" -A build/assets --manifest src/android/AndroidManifest.xml build/res.zip
java -jar tools/ecj.jar -source 1.8 -target 1.8 -nowarn -encoding UTF-8 -classpath "$a" -d build/classes src/android/Main.java
"$b/d8" --min-api 29 --lib "$a" --output build build/classes/com/xerorollover/rollo/*.class
(cd build && zip -q app.apk classes.dex)
"$b/zipalign" -f -p 4 build/app.apk build/aligned.apk
if ! test -f build/sign.jks; then
 umask 077
 openssl rand -hex 24 >build/pass
 keytool -genkeypair -keystore build/sign.jks -storepass:file build/pass -alias rollo -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Rollo personal test build' 
fi
"$b/apksigner" sign --ks build/sign.jks --ks-pass file:build/pass --out release/Rollo-Android.apk build/aligned.apk
"$b/apksigner" verify --verbose release/Rollo-Android.apk
"$b/aapt" dump badging release/Rollo-Android.apk | head -12
