# Feedwale.PressKit

Static site: `site/` is copied to `dist/` by `npm run build`, which also renders `privacy-policy.md` to `/privacy/` and
the home page in 26 languages from `site/index.template.html` + `locales/*.json` (see `locales/README.md`). Edit the
template or the locale JSON, never `dist/`. Test a sample of RTL (`ar`, `ur`) and long-text (`ml`, `ta`, `fr`) pages at 390px and 1280px.

## Visual / browser testing

Do not install Chromium, Playwright or Puppeteer on henri-ducard (see global rules). Use Edge on `captain-america`
over the DevTools (CDP) websocket instead:

1. `npm run build` (run `npm install` first if `node_modules` is missing), then serve `dist/` from henri-ducard:
   `cd dist && python3 -m http.server 8765 --bind 0.0.0.0`.
   Captain-america can reach it via the Tailscale IP (`100.81.127.90`), not the LAN IP. For anything needing a
   secure context (e.g. `navigator.clipboard`), also open a reverse tunnel
   (`ssh -N -R 8766:127.0.0.1:8765 captain-america`) and browse `http://localhost:8766/`.
2. Start Edge on captain-america with `--remote-debugging-port=9222 --user-data-dir=C:\Users\Public\edge-cdp`
   (headless is fine; binary is `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`, not on PATH).
   Keep it alive by running it in a long-lived background `ssh captain-america '& "<msedge>" ... | Out-Null'`
   (a `Start-Process` child dies when the SSH session ends). Do NOT kill other msedge processes: use the separate
   user-data-dir and, at the end, stop only processes whose command line contains `edge-cdp`.
   Tunnel with `ssh -N -L 9333:127.0.0.1:9222 captain-america`: use `127.0.0.1`, not `localhost` (Edge listens on
   IPv4 only and the tunnel otherwise returns empty replies).
3. Drive it from here over the websocket (Node's built-in `WebSocket`, no packages needed):
   - Mobile: `Emulation.setDeviceMetricsOverride` at 390px wide (headless `--window-size` has a ~500px minimum,
     so don't rely on it). Desktop: 1280px.
   - `Page.captureScreenshot` for images; read `scrollWidth` vs viewport width to check for horizontal overflow.
   - Exercise interactions (e.g. the winget Copy button) with `Input.dispatchMouseEvent` (real click). For
     clipboard tests call `Emulation.setFocusEmulationEnabled {enabled:true}` and `Page.bringToFront` first,
     otherwise headless reports "Document is not focused".
   - Create the tab via `PUT /json/new?about:blank`, close it with `/json/close/<id>` when done.
4. Show screenshots to the user, then stop the server, tunnels and the CDP Edge when done. Don't use `pkill -f` /
   `pgrep -f` with a pattern that also appears in your own command line (the shell kills itself, exit 144):
   find PIDs with `ps -eo pid,args | awk` and kill them by PID.

Plain `msedge --headless=new --screenshot=...` over SSH works as a fallback, but run it so SSH waits for it to
finish (pipe output to `Out-String`/`Out-Null`) or the file may not be written before `scp`.
