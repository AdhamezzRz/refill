# Brewzy Screens (TV app)

A small Android app (62 KB) that shows a café's Brewzy TV page full screen.
One file, `Brewzy-Screens.apk`, installs on Android TV, Google TV, Fire TV Stick / Cube and Android TV boxes (Android 5 or newer).

What it does:
- Opens `https://<café address>/tv` full screen, with no browser bars. The address is asked once (REFILL types `therefillcafe.com`).
- Keeps the TV awake and plays the videos without a tap.
- Keeps the pairing. The TV pairs once (the 4-digit code → back office → Screens), and the key is still there after a restart.
- Recovers by itself:
  - no internet or a server restart: it tries again every 10 seconds;
  - a page crash: it starts a fresh page.
- Opens by itself when the TV or box turns on. This can be switched off in the menu.
- Back does not close it by accident.

The menu opens with the remote's **Menu** key, by **holding OK**, or by pressing **Back twice**. It offers:
- reload;
- change the café address (a typed path such as `therefillcafe.com/tv/2` is kept);
- open-on-power-on on/off;
- close the app.

The ready file is `dist/Brewzy-Screens.apk`.

## Install

| Device | How |
|---|---|
| Android TV / Google TV / box with USB | Copy the APK to a USB flash drive and plug it in. Open it with a file manager (if the TV has none, install "X-plore File Manager" or "File Commander" from the Play Store). When asked, allow *Install unknown apps* for that file manager. |
| Fire TV Stick | Settings → My Fire TV → Developer options → *Install unknown apps* → turn on **Downloader**. In Downloader, type `brewzy.co/tv.apk`. On older Fire OS this switch is called *Apps from Unknown Sources*. |
| Any Android TV, over Wi-Fi | Install "Send files to TV" on both the phone and the TV, send the APK, then open it on the TV. |

Then open **Brewzy Screens** from the apps row, type the café's address (REFILL: `therefillcafe.com`), press **Start**, and pair the code in the back office (Screens: screen 1 for drinks, screen 2 for food).

**Samsung (Tizen) and LG (webOS) TVs can't install Android apps.**
- Open `therefillcafe.com/tv` in the TV's own browser instead.
- Or plug in an Android TV box or Fire TV Stick.

Opening by itself on newer Google TV (Android 10+):
- Android asks for the *Display over other apps* permission. The menu has a shortcut to it.
- Where the TV hides that setting, also set the TV's *Power on behaviour* or *Input on power-on* to the last app or input used.

## Build

Builds without Gradle. You need:
- Java 17 or newer;
- the Android SDK command-line tools, with `platforms;android-34` and `build-tools;35.0.0` installed through sdkmanager. Build-tools 34's d8 crashes on this code.

```bash
ANDROID_HOME=/path/to/sdk KEYSTORE=/safe/place/brewzy-screens.jks ./build.sh
```

The signing key must be the same for every update. Without it, Android refuses the update, and the app has to be uninstalled and the TV paired again.
- Keep the `.jks` and its `.jks.pass` somewhere safe, never in git (`.gitignore` blocks them).
- Raise `versionCode` in `AndroidManifest.xml` for each release.

Tested on an Android TV 9 emulator, against a local Brewzy café:
- the address page;
- the menu (Back twice);
- the no-connection and secure-connection retries;
- the TV page with its code, paired from the back office (the TV showed as online);
- still paired after the app is closed and after a reboot;
- opening by itself at power-on;
- an update installed over the old version (1.0 → 1.1);
- an empty address keeps the setup page open.

Icons and banner: `node art/render.js` (set `FONT` to the Alexandria woff2 for the banner text).
