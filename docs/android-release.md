# Daily Android release checklist

## Signing and distribution

Use the production profile in [eas.json](../eas.json). From a clean checkout containing the intended
changes, authenticate to the owner’s Expo account, link the project with `eas init`, and choose or import
the **upload key for `com.dailyhabits.mobile`** with `eas credentials --platform android`. Keep an encrypted
backup outside Git. For an existing Play app, initialize EAS remote versioning above the last uploaded
version code (`eas build:version:set`). Do not replace an existing upload key casually.

Run `eas build --platform android --profile production`. Download the AAB, verify its JAR signature
(`jarsigner -verify -verbose -certs Daily.aab`) and compare the SHA-256 signer fingerprint
(`keytool -printcert -jarfile Daily.aab`) to the upload certificate in Play Console. Upload to internal
testing first. The local debug APK and generated Gradle project's default debug signing are **not**
production artifacts.

The production config keeps the no-argument constructor for WorkManager’s generated Room database.
Without that narrow R8 rule, an optimized build crashed during Android provider initialization even
though the debug build started. Keep cold launch and background refresh in release-mode smoke tests.

## Privacy and Data safety — owner review required

Publish [the privacy policy](../public/privacy.html) at a stable public HTTPS URL before submission. Add
the public developer name and monitored privacy contact when available; the policy in Settings directs
users to the Play listing. Keep both versions consistent. Android system backups and transfers are
intentionally enabled; do not promise that data never leaves the device.

Draft Play Data safety answers for the described Android build:

- Account creation: **none**. Habit text, notes, history, settings and schedules are used on-device.
- Data collected by the app or its SDKs: **none expected**. Data shared: **none expected**. No ads,
  analytics, server sync or remote push registration is used by Daily. Android-managed backup is not a
  developer-operated sync service.
- Delete a habit and its history in-app, or clear all local app storage in Android settings. Backups are
  managed separately. Do not claim a server deletion mechanism or independent security certification.
- Before attesting, inspect the **signed build’s** merged permissions, bundled SDKs and network activity
  on first launch, reminder enablement and background refresh. Reassess the answers if an SDK transmits
  identifiers, telemetry or user content. Complete the form in Play Console; this draft does not submit it.

## Device acceptance

Use only a **disposable** device/profile for `npm run test:e2e`: the Maestro flows clear Daily’s storage.
Use English Android system UI for native picker selectors. Run user journeys on a release-mode build
without development overlays. Use `npm run test:e2e:sqlite` with the debug build for the native SQLite
validation route; also exercise user journeys on the Play internal-testing build.

- With TalkBack on, navigate Today → create → choose an emoji → close with keyboard open; then edit,
  complete and delete a test habit. Check focus order, selected/checked state and dismissal.
- At largest font/display size, in light and dark themes, check date arrows, chart labels, Settings,
  the native time picker and the save/saved announcement. Repeat on a narrow phone.
- On a physical phone enable a habit reminder, background the app and leave it unopened across the
  seven-day boundary. Verify delivery, changes, completed days, disabled permissions and restart after
  reboot. The worker requests refresh every 12 hours, not exact execution; Android can defer it during
  battery restrictions or prolonged offline use. A force-stopped app must be opened again.
- Verify backup/restore on a clean device and confirm restored reminders reconcile on launch.

**Verified on a fresh Android emulator (2026-12-15):** all five user journeys passed on a minified,
locally debug-signed release-mode APK. The native SQLite journey passed on a debug APK. With TalkBack
bound and touch exploration enabled, focusing and double-tapping the labelled reminder time opened the
native picker. Android’s job scheduler also ran the reminder refresh while Daily was backgrounded,
reported success, and queued the next job. These checks do not replace a real week of delivery, a
physical-device listening test, or verification of the Play-signed build.

## Dependency review (2026-12-15)

`npm audit --omit=dev` reported **20 moderate, zero high or critical** affected package entries, not
20 distinct advisories. `npm ls glob minimatch --omit=dev` traces these to Expo fingerprinting and Jest /
coverage glob matching, not an app feature taking glob patterns from habit input.

| Package   | Advisories                                                                                                                                | Assessment                                              |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| glob      | [Cancellation](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [ignore matching](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)   | Build/test filesystem traversal and exclusion behavior. |
| minimatch | [Pattern amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249), [escaping](https://github.com/advisories/GHSA-c859-jr93-m5j4) | Build/test resource use and incorrect matching.         |

Use trusted checkout paths and patterns; do not pass untrusted patterns into build tooling. npm proposes
a major downgrade to Expo 52, not a compatible fix. No forced downgrade or unverified transitive major
override was applied. Recheck compatible Expo/Jest updates and rerun the audit before each upload.
