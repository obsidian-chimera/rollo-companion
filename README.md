# Rollo Companion 0.1

A personal offline deadline tracker for Windows and Android. This first version covers manual entry, reviewed text and calendar import, an interactive monthly calendar, search, completion and private file transfer. No AI key, Moodle credentials or cloud service are needed.

## Start

* Windows 10 or 11 x64 — run Rollo-Windows-x64.exe. The unsigned launcher writes its embedded document to %LOCALAPPDATA%\XeroRollover\Rollo\Rollo.html. It opens Edge in an app window when available or uses your default HTML handler. Keep the same browser profile. If your device blocks the unsigned launcher, open the standalone Rollo.html in Edge or Chrome instead. Keep the HTML file at the same path. Browser profiles and different file paths can have separate data stores.
* Android 10 or later — Rollo-Android.apk is a test-signed build for your own device. Open the APK in the Android package installer if your device policy permits. It uses the system WebView. It has no Internet permission. Opening UCL Moodle hands the address to your regular browser. Export a backup before uninstalling, resetting app data or replacing this test build. A build signed with a different key cannot update it in place.
* The source package includes the same standalone HTML in src/windows/Rollo.html. Try it without running an executable. Files in a browser preview that blocks storage or scripts may not work. Open a saved local copy.

## Capture a deadline

1. Open the Moodle Dashboard at https://moodle.ucl.ac.uk/my/ in your own browser and complete UCL sign-in yourself. Check Timeline or the submission page for each module, including any individual deadline adjustments.
2. Select just the title, module, date and time. Choose **Import from Moodle** and paste. On Android you can also share selected plain text to Rollo. Never include a password, MFA code, private feed URL, assessment content or anyone else's data.
3. Use one item per line with a full year, for example "ELEC0009 Lab report – 19 January 2027, 16:00" or "Project review 22/01/2027 12:30". These are examples only. Select **Review dates** and correct every title, date and time before saving. For unclear or missed records use **Add deadline**. A tick in Rollo only marks an item complete locally.
4. An exported Moodle .ics file can be imported if available. Rollo reads single VEVENT start dates, UTC and London timestamps and treats floating dates as London time. Check for opening dates or classes that are not deadlines. It skips recurring events, cancelled records, unsupported zones and undated entries. A cancellation does not remove a previously saved entry. Recheck deadlines on the original site. There is no background polling, reminder service, automatic extension handling or Moodle account connection.
5. Date fields use the device's display format. Stored times use London time. Leave the time blank when unknown and check the original. Days with unknown times become overdue at the end of the day. Times inside a skipped or repeated hour at a UK clock change require clarification.

## Move between devices

**Transfer → Export Rollo backup** writes an unencrypted JSON file. Send it privately to your other device, then use **Transfer → Import backup or .ics**. Review and select changes. Existing items match by internal ID, calendar UID or title + module + date + time. Matches start unchecked. Selecting a matching backup row overwrites that local record including its completion status. Deletions do not propagate. Use one device as the main copy to avoid conflicts. This is file-based transfer. Rollo does not maintain a live connection or send data to OpenAI.

The .ics export is for adding open dates to a calendar. Set any alerts there. Use JSON for full backups. To remove stored data use your app or browser storage controls after making a backup. Keep exported files private and delete temporary copies.

## Source and checks

The UI and date handling live in src/web. src/android contains the Java wrapper, share target, system file picker and manifest. src/windows/main.go is the Windows launcher. No credentials or signing keys are included.

Build from the extracted root in a Linux shell with Python 3, Java 21 and keytool, openssl, zip, node and a Go toolchain. Place Go at tools/go, Android SDK Build Tools 36.0.0 at tools/android-16, platform 36 at tools/android-36, and Eclipse ECJ 3.39.0 at tools/ecj.jar. Run the following commands.

    mkdir -p release
    python3 src/assemble.py
    node src/tests/parser.js
    bash build/win.sh
    bash build/android.sh

The Android build generates a new local test signing key under build/ if absent. Keep the signing key and password private and backed up for future updates. Never distribute that directory. The Windows build is unsigned.

For the optional UI tests install Python Playwright and supply a Chromium binary.

    CHROMIUM=/path/to/chromium python3 src/tests/test_ui.py

Tested the shared UI in headless Chromium at 1280, 384 and 320 pixels wide. Tested import, edit, completion, restore, search, duplicates, UK time handling and invalid dates. Verified the APK signature, manifest and Windows executable format. No real Moodle account, Android hardware or Windows desktop was used in testing.
