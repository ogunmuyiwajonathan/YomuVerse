# YomuVerse for Android (in progress)

Standalone Android app: Capacitor shell around a React web UI, with a native Kotlin
runtime that loads Mihon/Tachiyomi 1.7 source extensions. It keeps its own library,
history and downloads on the phone; there is no desktop sync.

Status: scripts for Stages 1–6 are written and compile; **nothing has been run or tested
on a device, emulator or browser yet**. The plan (including the last stage, Notifications
and Widgets) is in [`../info/ANDROID-PLAN.md`](../info/ANDROID-PLAN.md).

## Layout

| Path | What it is |
|---|---|
| `app/` | Android application module: `MainActivity`, `YomuApp`, `YomuSourcePlugin` (Capacitor bridge), manifest, theme, built web assets in `src/main/assets/public` (generated, gitignored) |
| `source-runtime/` | Android library: the Mihon 1.7 source API (`eu.kanade.tachiyomi.*`, `uy.kohesive.injekt.*`, `tachiyomi.core.common.*`), `ExtensionHost.kt` (loads extension APKs, catalogue/details/chapters/pages), `DownloadStore.kt` |
| `web/` | Vite + React 19 + TypeScript UI: `src/App.tsx` (Browse, Details, Reader, Library, Downloads, More), `src/plugin.ts` (native bridge types), `src/store.ts` (library/history), `src/lib.ts` |

## Build

Requirements: JDK 21 (`JAVA_HOME`), Android SDK with Platform 37 (`ANDROID_HOME` or
`local.properties`), Node 20+.

```powershell
cd android\web
npm install
npm run build        # tsc --noEmit && vite build -> app\src\main\assets\public

cd ..
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
.\gradlew.bat :app:assembleDebug --no-daemon --console=plain
# -> app\build\outputs\apk\debug\app-debug.apk
```

`minSdk` is 26 (Android 8.0). `compileSdk` is 37 because Capacitor 9.2 requires it.

## Notes

- AGP 9 registers its own Kotlin support, so `gradle.properties` sets
  `android.builtInKotlin=false` and `android.newDsl=false` and the project applies the
  Kotlin Gradle plugin (2.3.20) itself. Kotlin 2.3+ is required to read the 2.4 metadata
  in the kotlinx libraries the extensions use.
- Extensions are installed as APK files in the app's private `files/extensions` folder and
  loaded with a `PathClassLoader`. The More screen can browse Mihon-format extension
  repositories (`index.json`; the Keiyoushi repo is the default, stored in `files/repos.json`)
  and install an extension from there, or from a pasted APK link.
- Library and history currently live in the WebView's `localStorage`; the Notifications
  and Widgets stage moves them into the native store described in the plan.
