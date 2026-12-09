# Diagnostic builds

Temporary. Committed only as a way to move three test zips to a Windows
machine, and safe to delete once the crash is identified.

Installing the plugin was killing Steam outright, with no on-screen error, and
it recurred on every launch because Decky reloads plugins at startup. A silent
renderer death rather than an exception means a hang, a stack overflow or
memory exhaustion, which no amount of reading the code has pinned down. These
builds narrow it by adding the new load-time work back one piece at a time.

Install in order. Each uses the same plugin folder, so every install replaces
the previous one.

| Zip | Contains | Tells you |
| --- | --- | --- |
| `step1` | Upstream's `definePlugin` body under this fork's identity. No library route, no background watcher. | Whether any of the new load-time code is responsible at all |
| `step2` | step1 plus the library page route | Whether the route or the page is responsible |
| `step3` | step2 plus the background watcher | Whether the watcher is responsible |

Before step 1, confirm the original plugin is gone. Two copies patch the same
SteamUI prototypes, and the bisect measures nothing useful while both are
installed:

```powershell
Stop-Process -Name steam, steamwebhelper -Force -ErrorAction SilentlyContinue
Get-ChildItem "$env:USERPROFILE\homebrew\plugins" | Select-Object Name
```

If Steam will not start afterwards, this disables every plugin so it can:

```powershell
Rename-Item "$env:USERPROFILE\homebrew\plugins" "plugins.disabled"
```

Reading the outcome:

- step1 crashes, so no new load-time code is at fault and the cause is the
  rename, a second copy, or the environment.
- step1 is fine and step2 is not, so it is the route or the page.
- step2 is fine and step3 is not, so it is the watcher.
- all three are fine, so the crash was something already fixed; the patch
  idempotency guard is the only behavioural fix in this set.

Built on macOS with `zip`, in the layout the release workflow produces:
`hltb-for-deck-sorting/{plugin.json, package.json, LICENSE, dist/index.js}`.
