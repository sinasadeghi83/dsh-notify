# dsh-notify

Browser-side notifications and sound for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH).

The plugin watches DSH's Session status and fires a notification when:

- a response finishes (the Session stops running), or
- the agent needs a user action — tool approval, a question, or a plan review.

Each event plays a short WebAudio chime and shows an in-page toast. When the DSH tab
is not focused, it also creates a desktop notification (after permission is granted).
Clicking a toast or desktop notification focuses the DSH window and opens the
conversation that triggered the alert.

## Status

Installed into the local `web` DSH profile as a bundle. A running DSH Host loads
profile bundles at startup, so restart the current `dsh web` process (port 3080)
to activate the plugin in the GUI you are already using.

## What it looks like

- Completion: green accent, "Response complete.", two-note rising chime.
- Action needed: amber accent, "Approval required" / "Your input is needed" /
  "Plan review needed", three-note attention chime.

The toast appears in the top-right corner, stays for 9 seconds (completion) or
15 seconds (action), and can be dismissed with the × button. At most three
toasts are kept at once.

## Desktop notifications

In-page toasts and sound always work. Desktop notifications need browser
permission:

1. The first time an action is needed while permission is still `default`, the
   action toast shows **Enable desktop alerts**.
2. Click it and accept the browser prompt.

Desktop notifications are suppressed while the DSH tab is focused by default, so
you are only interrupted by the toast and sound when you are already present.
Set `desktopWhenFocused: true` to change that.

## Console controls

While the plugin is active, the page exposes a small debug/control surface:

```js
window.__dshNotify.settings
// { enabled, sound, desktop, backgroundOnly, desktopWhenFocused }

window.__dshNotify.configure({ sound: false })
window.__dshNotify.configure({ backgroundOnly: true }) // only alert when the tab is hidden/unfocused
window.__dshNotify.configure({ desktop: false })
window.__dshNotify.configure({ desktopWhenFocused: true })

// Preview either notification without waiting for a turn:
window.__dshNotify.test("done")
window.__dshNotify.test("action")
```

Settings persist in `localStorage` under `dsh-notify:settings`. The API and the
toast styles are removed when the plugin is disabled or unloaded.

## Install / uninstall

This checkout is already linked into `~/.dsh/profiles/web` by:

```sh
dsh plugin --profile web add link:/home/grandmaster/Projects/dsh-notify
```

The profile adds `dsh-notify` to `dsh.profile.bundles`; the bundle's
`cordis.patch.yml` inserts the Loader entry. Restart the Host after installing.

To remove it:

```sh
dsh plugin --profile web remove dsh-notify
```

Also delete the `dsh-notify` entry from `dsh.profile.bundles` in
`~/.dsh/profiles/web/package.json`, then restart.

## How it works

- `lib/index.js` is the Host-side no-op required by the Cordis Loader.
- `lib/client.js` is a source client bundle in DSH's `window.__ModuleLoader__` format.
  It injects `uiSession`, `uiSession.sessionStatus`, `sessions`, and `uiWorkspace`, subscribes to
  `ctx.uiSession.sessionStatus`, and diffs each Session's
  `running` / `pendingInteraction` values.
- `statusSignature()` / `diffStatus()` are pure and unit-tested; an action event is
  emitted when the pending interaction key first appears or changes, and a
  completion event when `running` goes `true -> false` with no pending request.
- Subagent sessions are ignored so delegated work does not spam the user.
- No model-facing tools or prompt text are registered; this plugin only changes
  the browser UI.

## Limitations

- The DSH web page must be open. This is a browser notification plugin, not a
  native OS daemon.
- Sound is subject to the browser autoplay policy: the first click or key press
  unlocks audio. If audio has never been unlocked, the toast still appears.
- Desktop notifications require permission and a secure context (`https` or
  `localhost`/`127.0.0.1`).
- Only the main Session is announced; subagent sessions are filtered out.

## Development

```sh
cd /home/grandmaster/Projects/dsh-notify
node --test test/*.test.js
node --check lib/client.js
```
