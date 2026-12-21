#!/usr/bin/env bash
# Builds Brewzy-Screens.apk without Gradle. Needs Java 17+ and the Android SDK with
# "platforms;android-34" and "build-tools;35.0.0" (sdkmanager installs both).
#   ANDROID_HOME=/path/to/sdk KEYSTORE=/path/to/brewzy-screens.jks KEYPASS=... ./build.sh
# The signing key must stay the same for every update, or the TV refuses the update.
# It is NOT kept in git. Without KEYSTORE a new key is made in build/ (fine for a first install).
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:?set ANDROID_HOME to the Android SDK}"
BT="$SDK/build-tools/35.0.0"; JAR="$SDK/platforms/android-34/android.jar"   # 34.0.0's d8 crashes on this code
OUT=build; rm -rf "$OUT/obj" "$OUT/gen" "$OUT/classes" "$OUT"/*.apk; mkdir -p "$OUT/obj" "$OUT/gen" "$OUT/classes" "$OUT/dex"

"$BT/aapt2" compile --dir res -o "$OUT/obj/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest AndroidManifest.xml \
  --java "$OUT/gen" --min-sdk-version 21 --target-sdk-version 34 "$OUT/obj/res.zip"

javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -classpath "$JAR" -d "$OUT/classes" \
  $(find src "$OUT/gen" -name '*.java')
"$BT/d8" --release --min-api 21 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')

cp "$OUT/base.apk" "$OUT/unsigned.apk"
(cd "$OUT/dex" && zip -q -j ../unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

KS="${KEYSTORE:-$OUT/brewzy-screens.jks}"; PASS="${KEYPASS:-}"
if [ ! -f "$KS" ]; then
  PASS="${PASS:-$(head -c 18 /dev/urandom | base64 | tr -dc A-Za-z0-9)}"
  keytool -genkeypair -keystore "$KS" -alias screens -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PASS" -keypass "$PASS" -dname "CN=Brewzy Screens" >/dev/null 2>&1
  printf '%s' "$PASS" > "$KS.pass"; chmod 600 "$KS" "$KS.pass"
  echo "Made a new signing key: $KS (password in $KS.pass). Keep both safe and out of git."
fi
[ -z "$PASS" ] && [ -f "$KS.pass" ] && PASS="$(cat "$KS.pass")"
"$BT/apksigner" sign --ks "$KS" --ks-key-alias screens --ks-pass "pass:$PASS" --key-pass "pass:$PASS" \
  --out "$OUT/Brewzy-Screens.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$OUT/Brewzy-Screens.apk"
rm -f "$OUT/unsigned.apk" "$OUT/aligned.apk" "$OUT/base.apk"
echo "Built $OUT/Brewzy-Screens.apk"
