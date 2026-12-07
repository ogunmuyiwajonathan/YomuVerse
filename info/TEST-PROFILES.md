# Throwaway test profiles

A **test profile** is a second YomuVerse that keeps everything it writes in one temporary folder
and never touches the real library, settings, extensions or login item. Use it to walk through
first-run setup, the product tours, or a wizard change from a genuinely empty state — then delete
it in one command.

```
%TEMP%\yomuverse-profiles\<name>\
  userData\        Electron's userData for this profile (SQLite, settings, caches, logs)
    data-location.json
  userData\downloads\   the wizard's default Downloads folder
  engine\          the engine's rootDir (its own database, extensions, page cache)
```

The real `%APPDATA%\YomuVerse` is not read or written while a profile is active.

## Starting one

Any one of these works; they are the same switch.

```powershell
# The script: validates the name, then runs the normal dev server for that profile
npm run dev:profile -- wizard

# Or the environment variable, for a dev server you drive yourself
$env:YOMUVERSE_PROFILE = 'wizard'
npm run dev
Remove-Item Env:YOMUVERSE_PROFILE

# Or the built app
node_modules\electron\dist\electron.exe . --profile=wizard
```

`--profile wizard` (a space instead of `=`) is also accepted. Set the environment variable **or**
pass the flag, not both — that is refused rather than guessed.

A profile name is 1–64 characters: letters, digits, dash, underscore, and it must start with a
letter or digit (`wizard`, `clean-slate`, `wizard_2`). Paths, `..`, dots at the front, spaces and
accents are refused before anything starts.

The window shows a **TEST PROFILE: <name>** pill at the bottom centre for the whole launch, so a
profile is never mistaken for the real app.

## What is isolated

| Thing | In a profile |
|---|---|
| Data folder, SQLite, settings, `data-location.json` | under the profile folder |
| Engine database, extensions, downloads, page and cover caches | under the profile folder |
| Chromium cache, localStorage, session | under `userData` |
| Single-instance lock | its own — a profile runs **beside** the real app |
| Engine port | its own free loopback port |
| Automatic backups, update checks | off |
| Launch at login | never written (the real entry is left alone) |
| Choosing a different Data folder | refused unless it is inside the profile |

## Managing profiles

```powershell
npm run profile:list                 # name, size and path of every profile
npm run profile:reset -- wizard      # delete one profile (asks you to type the name)
npm run profile:reset -- wizard --yes
npm run profile:clean                # delete every profile (asks you to type "clean")
```

`reset` and `clean` print the path and size first and then ask you to type the name to confirm;
add `--yes` to skip the prompt. Both refuse to delete a profile that is still running — Windows
will not let go of a folder holding an open database, so the command renames the folder first and
tells you to quit the window marked **TEST PROFILE: <name>** and try again. Nothing is deleted in
that case.

## The three test-profile actions

Settings → Advanced shows a **Test profile** card in a profile launch only. It is not rendered in a
normal launch, and main refuses the calls outside a profile even if a stale window asks.

| Action | What it does |
|---|---|
| **Replay tour** | Marks the app tour unseen and starts it again from step 1 — for checking a tour change without clearing the profile |
| **Simulate offline** | Makes the app's own internet requests fail the way a dead network does (today: the Discover catalogue), and cancels this window's other HTTP(S) while leaving the engine's loopback alone. The card says so while it is on; press again to stop |
| **Reset first-run state** | Deletes this profile's `settings.json` and `data-location.json`, stops the engine and relaunches straight into the first-run wizard. The profile folder itself (caches, database) stays; use `profile:reset` for a truly empty profile |

`Reset first-run state` relaunches the same profile: it passes the original command line back plus
a `--after-reset` marker, which is what lets the new window wait a moment for the old one to release
the single-instance lock instead of exiting as a second instance.

## Notes

- A profile is disposable by design. Deleting it loses that profile's library and settings; the
  real profile is untouched either way.
- Profiles live under `%TEMP%`, so Windows cleanup may remove them eventually. `profile:list`
  shows what is there.
- The **Reset first-run state**, **Replay tour** and **Simulate offline** actions in Settings are
  test-profile-only; they do not appear in a normal launch. See the table above for exactly what
  each one does.
