# MapleStory Expedition Roster

A single-page tool for planning MapleStory expeditions on DreamMS: three parties of six plus a Reserve. It checks each party has the classes it needs, can arrange players for you, and looks players up on DreamMS.

Made by YooA. Not affiliated with DreamMS.

**Use it now: https://mapleroster.yooa.workers.dev**

Open the link, press **API Key**, save your own DreamMS API key, and start planning. Nothing to install.

## Features

- Three parties plus a Reserve, drag and drop to swap players
- Party requirement chips, Auto-arrange, editable Rules and named presets, Lock players or parties
- DreamMS lookup: level, class, guild, avatar, player card, corrected name capitalisation
- Paste roster (`yooa 260 hs` works) and Refresh all
- Notes, Undo/Redo (Ctrl+Z / Ctrl+Y), saved rosters, backup and restore
- Export: Discord text, CSV, image
- Run history and attendance

## How it works

- `src/index.html` is the whole app (one file, no build step, no dependencies).
- `src/worker.js` is a [Cloudflare Worker](https://developers.cloudflare.com/workers/) that serves the page and relays DreamMS lookups (`/api/lookup`, `/api/lookup_batch`, `/api/panel`, `/api/img`). A browser cannot call the DreamMS API directly because of CORS.
- `build.py` embeds the page into the Worker and writes `dist/worker.js`.

## Privacy

- Each user saves **their own** DreamMS API key in the page. It is kept in that browser's `localStorage` and sent with each lookup in an `X-API-Key` header. The Worker passes it to DreamMS and does not store it.
- Rosters, notes and history are stored in the browser only.
- The Worker has no secrets and needs no configuration. Optionally set a `DREAMMS_API_KEY` secret as a shared fallback key (not recommended for a public deployment).
- Cloudflare's own logging (Observability) may record request details such as character names. Turn it off in the Worker's settings if you don't want that.

## Deploy your own

1. Run `python3 build.py`.
2. In Cloudflare: **Workers & Pages → Create → Start with Hello World → Deploy → Edit code**.
3. Replace the code with the contents of `dist/worker.js` and press **Deploy**.
4. Open the Worker address, press **API Key** and save your DreamMS key.

Without the Worker you can still open `src/index.html` in a browser: the planner works, but player lookup does not.

## DreamMS API key

Sign in to your DreamMS account and create a personal key in Account Settings (see DreamMS's API docs; key creation may be limited). Use one key per person, and never share it.

## Notes

- The lookup reads DreamMS's public player panel page for extra stats and the correctly capitalised name. Check DreamMS's terms before running a public deployment.
- Not tested on every browser or device.

## Licence

MIT, see [LICENSE](LICENSE).
