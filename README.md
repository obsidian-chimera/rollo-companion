# Rollo Companion 0.5.1

A local deadline tracker with optional Rollo Cloud sync and read-only Google Calendar and Google Tasks integration for Windows and Android. No AI key or Moodle credentials are needed. Export your deadlines before installing an update.

[Download Windows x64](https://raw.githubusercontent.com/obsidian-chimera/rollo-companion/updates/Rollo-Windows-x64.exe) · [Download Android](https://raw.githubusercontent.com/obsidian-chimera/rollo-companion/updates/Rollo-Android.apk) · [Checksums](https://github.com/obsidian-chimera/rollo-companion/blob/updates/update.json)

## Start

* Windows 10 or 11 x64 — run Rollo-Windows-x64.exe. The unsigned launcher writes its embedded document to %LOCALAPPDATA%\XeroRollover\Rollo\Rollo.html. It opens Edge in an app window when available or uses your default HTML handler. Keep the same browser profile. If your device blocks the unsigned launcher, open the standalone Rollo.html in Edge or Chrome instead. Keep the HTML file at the same path. Browser profiles and different file paths can have separate data stores.
* Android 10 or later — Rollo-Android.apk is a test-signed build for your own device. Open the APK in the Android package installer if your device policy permits. It uses the system WebView. The Internet permission supports public GitHub update checks, native Google requests and a restricted WebView connection to Rollo Cloud. Opening UCL Moodle hands the address to your regular browser. Export a backup before uninstalling, resetting app data or replacing this test build. A build signed with a different key cannot update it in place.
* Building the source generates the standalone page at src/windows/Rollo.html. Try it without running an executable. Files in a browser preview that blocks storage or scripts may not work. Open a saved local copy.

## Set up Rollo Cloud

The supplied builds already connect to the [Rollo project](https://supabase.com/dashboard/project/gyknoljiqbkupqoueeje) in London. Local use is still available without a cloud account.

1. On your main device, use **Transfer → Export Rollo backup** if you have saved deadlines. Back up the other device too. Keep backups private.
2. Open **Rollo Cloud** above the banner. Choose **Create account** with the email registered to the Supabase organisation and a new, unique Rollo password. The default Supabase mailer only sends confirmation emails to project team members. [SMTP details](https://supabase.com/docs/guides/auth/auth-smtp). No dashboard password, university password, Google password or OAuth credential is required.
3. Confirm the email. The hosted project may redirect you to localhost after confirming. If that page cannot open, return to Rollo and sign in with the new Rollo password. Do not share any confirmation URL. If needed, check confirmation in **Authentication → Users** in the project dashboard.
4. Select **Merge and enable sync** to link your current local profile. Sign in to that same Rollo account on the second device and enable sync there. One Rollo identity can be used alongside multiple Google accounts. Use a separate profile for a different Rollo identity.
5. To check the connection, add a temporary deadline on one device, choose **Sync now** on the second and verify that it appears. Remove it once verified. Avoid editing in multiple windows on the same device.

The app synchronises after changes and checks for deadline changes around once a minute while open and visible. An open editor can defer a refresh. Sign-out stops syncing and retains local items and the last merged list for comparison. Reconnecting the same account merges offline changes. The browser version requires sign-in after reload. Windows uses DPAPI and Android uses Keystore-backed encryption for stored cloud refresh credentials. Local deadlines, cached merge history and exports are unencrypted. Use a private device profile.

Cloud sync covers manual deadlines, saved Moodle and calendar imports, their IDs, titles, source details, dates, completion and deletions. Google account tokens, live Google Calendar entries, Google Tasks and raw pasted content stay out of the cloud list. If you save sensitive information in a deadline field, that field will sync. Review concurrent edits in **Rollo Cloud**. Each account has a single current version, with a maximum of 2,000 deadlines. Sync is not a backup service. Keep independent exports.

### Backend

The public client configuration in src/supabase.json uses a publishable key. No service key is required. The project already has the create_rollo_private_deadlines migration. The reference SQL in backend/schema.sql is for a fresh project only. Row-level security checks auth.uid() for reads, inserts and updates. The database controls the revision counter. Conditional writes detect concurrent edits, then the client merges against the last synced state. backend/verify.sql checks owner isolation, guest access and stale writes with temporary transaction-scoped fixtures. Execute the entire test in a single transaction and roll it back.

## Connect Google on each device

1. In Google Cloud project `com-xerorollover-rollo`, enable [Calendar](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=com-xerorollover-rollo) and [Tasks](https://console.cloud.google.com/apis/library/tasks.googleapis.com?project=com-xerorollover-rollo). While the project is in external Testing, add each intended account in [Audience](https://console.cloud.google.com/auth/audience?project=com-xerorollover-rollo). Managed accounts may need administrator approval.
2. Check [Clients](https://console.cloud.google.com/auth/clients?project=com-xerorollover-rollo). For Android, Google Play services identifies the app through package `com.xerorollover.rollo` and the SHA-1 of the signing certificate. The supplied APK uses `49:AA:B4:EE:5A:AC:99:9F:D4:C8:F3:9C:C6:E8:C6:04:EE:02:6D:43`. A local build using a new key needs its own registration. The Android and Web IDs in src/google-clients.json are for reference. This build uses no Web secret or Web redirect URI.
3. Windows uses the Desktop client, a browser and an OAuth loopback redirect with PKCE. If Google requires a client secret, keep the downloaded **Rollo Windows** Desktop JSON in a private folder beside the EXE or in `%LOCALAPPDATA%\XeroRollover\Rollo` as `rollo-desktop.json`. Retry sign-in. Never upload that file, paste it into chat or use a Web client file. The native connector uses a local port, a random session key and Windows user encryption (DPAPI) for saved refresh tokens. It exits after about five minutes without dashboard calls.
4. Choose **Agenda → Add Google account**. Sign in directly with Google, allow read access, and repeat for each account. On Android, select a Google account available through Play services. The standalone HTML supports deadline sync with an in-memory session. Google connection requires the installed app.
5. Use **Refresh all** when reopening Rollo or **Refresh** for one account. The initial connection also refreshes that account. Rollo requests identity and email plus calendar.readonly and tasks.readonly. It shows the next 30 days for primary and selected calendars, open tasks including assigned tasks, and unfinished local deadlines. Times use London time. A Google task shows its deadline date when available, otherwise its scheduled date. Undated tasks appear at the bottom. A shared calendar selected in two accounts may show twice.
6. Rollo keeps Google results in memory. The account list stays on this device. Android stores account labels in app-private storage and uses Play services to obtain access. Google items never enter the Moodle list or transfer backups. Refresh warnings indicate missing or previously cached results. Lists are capped at 40 pages per query. Testing permissions can expire after seven days. Add the account again to renew access.
7. **Remove** forgets the account in this installation. Close any other open windows to clear their results. To revoke the grant, visit [Google connections](https://myaccount.google.com/connections). Rollo makes no edits to Google services. It has no background sync, Gmail or Drive integration.

## Capture a deadline

1. Open the Moodle Dashboard at https://moodle.ucl.ac.uk/my/ in your own browser and complete UCL sign-in yourself. Check Timeline or the submission page for each module, including any individual deadline adjustments.
2. Select just the title, module, date and time. Choose **Import from Moodle** and paste. On Android you can also share selected plain text to Rollo. Never include a password, MFA code, private feed URL, assessment content or anyone else's data.
3. Paste a full English Moodle Timeline block including the date, time, title and module line. Markdown headings and activity links are supported. The importer reads the date and time from the heading and time line even if the title repeats them. For simple text use one item per line with a full year, for example "ELEC0009 Lab report – 19 January 2027, 16:00" or "Project review 22/01/2027 12:30". These are examples only. Select **Review dates** and correct every title, date and time before saving. For unclear or missed records use **Add deadline**. A tick in Rollo only marks an item complete locally.
4. An exported Moodle .ics file can be imported if available. Rollo reads single VEVENT start dates, UTC and London timestamps and treats floating dates as London time. Check for opening dates or classes that are not deadlines. It skips recurring events, cancelled records, unsupported zones and undated entries. A cancellation does not remove a previously saved entry. Recheck deadlines on the original site. There is no background polling, reminder service, automatic extension handling or Moodle account connection.
5. Date fields use the device's display format. Stored times use London time. Leave the time blank when unknown and check the original. Days with unknown times become overdue at the end of the day. Times inside a skipped or repeated hour at a UK clock change require clarification.

## Repeated pastes

Rollo checks Moodle activity IDs when available. It also compares normalised titles, modules and deadlines for plain text. Repeated items in one paste or on this device are skipped, including completed tasks. Changes to a known due date appear unchecked for review. Accepting a change preserves the item's completion state. A changed title with the same activity ID and deadline leaves the saved title intact. Conflicting dates in one paste for the same ID require review of the source.

Conditional deadlines, mismatches between a year in the title and the heading, and other flagged entries start unchecked. Always check exceptions on the original page. Partial or translated Timeline formats may need manual entry. Records from version 0.1 that contain only heading characters or damaged text without an activity ID may need manual cleanup. Existing records are never bulk deleted.

## Automatic updates

Windows and Android v0.5.1 and later check for signed updates without a GitHub account or token. This is independent of optional Rollo Cloud and Google sign-in. Public downloads contain app code and public client configuration. No personal deadlines, session credentials or private signing keys belong in the repository.

1. **Upgrade once.** Back up your deadlines. If v0.5.0 already has a working token, choose **Updates → Check now**. Otherwise use the downloads above. On Windows close the old window and open the new EXE with the same Edge profile. On Android install over the existing app. Do not uninstall it first.
2. **Retire old access.** The new updater clears its previous local token cache on startup. If you made a token solely for v0.5.0, you can [revoke it on GitHub](https://github.com/settings/personal-access-tokens) after upgrading all your devices.
3. Rollo checks GitHub Releases and the public **updates** branch at launch, then every six hours while visible. If a source is unavailable the other can supply a signed build. Failed checks retry after 15 minutes or when connectivity returns. You can use **Updates → Check now**. An open dialog can delay scheduled checks. A closed app does not poll. Standalone HTML only supports offline comparison.
4. Both sources use stable.json, a signed envelope containing the exact update.json bytes. The native app verifies the RSA signature against its embedded release identity, app ID, channel, increasing semantic version and Android build number, then checks SHA-256 before activation. A release must include the appropriate binary. There is no installation path from a user-selected file. A source commit alone is not a distributable app update.
5. Windows keeps the portable launcher, installs the verified executable in `%LOCALAPPDATA%\XeroRollover\Rollo\updates` and verifies it again on the next launch. Keep using the same shortcut. If the cache is damaged the portable launcher still works. The EXE does not have a Windows Authenticode signature.
6. Android checks the package name, version and APK signer. When an update is ready, use **Open install settings** to allow Rollo as a source if desired. Android 12+ can allow automatic self-updates. The system may still require confirmation or block installation under device policy. Reopen **Updates** to retry. Keep a backup and finish any active imports before installing.

### Publish the next build

Use the same private Android keystore and password. Do not commit either one. Increment both version fields and update notes in version.json. Build and verify as below. The public **updates** branch hosts the signed installers. For a subsequent build publish a complete signed GitHub Release using **bash scripts/publish.sh** from a clean checkout of the pushed main commit with a maintainer's authenticated GitHub CLI. It checks public repository visibility, the pinned certificate and package digests. Alternatively commit stable.json, update.json, Rollo-Android.apk and Rollo-Windows-x64.exe together at the root of the **updates** branch. Publish the same version only once. Do not use a release signing key in the client or in a public workflow. The new build needs the same signing key as the previous one.

## Move between devices

**Transfer → Export Rollo backup** writes an unencrypted JSON file. Send it privately to your other device, then use **Transfer → Import backup or .ics**. Review and select changes. Existing items match by internal ID, calendar UID or title + module + date + time. Matches start unchecked. Selecting a matching backup row overwrites that local record including its completion status. File transfers alone do not propagate deletions. When cloud sync is enabled, accepted imports and subsequent deletions sync to your linked devices. Rollo sends no data to OpenAI.

The .ics export is for adding open dates to a calendar. Set any alerts there. Use JSON for full backups. To remove stored data use your app or browser storage controls after making a backup. Keep exported files private and delete temporary copies.

## Source and checks

The UI and date handling live in src/web. The Java wrapper, Google Play services authorisation, share target and file picker live in src/android. The Go launcher and loopback connector live in src/windows. The only embedded client configuration consists of public OAuth IDs, the Supabase project URL and its publishable key.

From the source root use Linux with Python 3, Node, Go 1.23 or later on PATH or at tools/go, JDK 21, OpenSSL and Gradle 8.11.1. Set ANDROID_HOME to an Android SDK with platform 36 and Build Tools 35.0.0. The first Android build fetches dependencies from Google and Maven Central. The project uses Android Gradle Plugin 8.10.1.

    python3 src/assemble.py
    node src/tests/parser.js
    node src/tests/timeline.js
    node src/tests/merge.js
    bash build/win.sh
    bash build/android.sh
    python3 build/manifest.py
    python3 scripts/verify_release.py

The first native build generates a local test signing key under build/ if absent. Keep the signing key and password private and backed up for future updates. Never distribute that directory. The Windows build uses the public certificate exported from the same keystore. Fresh keys only support a separate test channel and will fail the original publication pin. Outside the build tree the release downloads may include a version prefix in their filenames. The manifest uses the original build names.

For the offline UI tests install Python Playwright and supply a Chromium binary. Use Go on PATH.

    (cd src/windows && go test ./... && go test -c -o ../../build/test-ui)
    CHROMIUM=/path/to/chromium python3 src/tests/test_ui.py
    CHROMIUM=/path/to/chromium python3 src/tests/test_accounts.py
    CHROMIUM=/path/to/chromium python3 src/tests/test_cloud.py
    CHROMIUM=/path/to/chromium python3 src/tests/test_updates.py

The tests cover Moodle imports, duplicate detection, changes, transfers, time handling, manual update checks, simulated authorisation, token refresh, two accounts, pagination, cancellation, failed reads, removal and the desktop loopback connection. The browser tests simulate Supabase HTTP responses and Google responses. Cloud tests exercise offline retries, sign-out, session restore, conflicts, deletion and two independent clients. The live database permission tests run separately. They do not establish that your live Cloud project configuration works. Test on Windows and Android with a test user before relying on this build.

The offline updater tests cover both GitHub sources, stale and tampered updates, anonymous requests, API rate limits, verified download staging, connectivity retries and install permission states. Physical Windows execution and Android package installation require device testing.
