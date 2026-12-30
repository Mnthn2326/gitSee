# GitSee

A playful, local-first multiplayer web game that teaches **Git** and **GitHub** by animating every simulated command across five zones: **Working Folder**, **Staging Area**, **Local Repo**, **Stash**, and **Remote**.

No cloud accounts, no paid services, and no real shell commands — just Node.js and a browser.

## Requirements

- **Node.js 18+** (`node -v` to check)

## Start in One Command

```bash
npx github:Mnthn2326/gitSee
```

Or clone the repository and run `npm start` (dependencies install and build automatically on first run):

```bash
git clone https://github.com/Mnthn2326/gitSee.git
cd gitSee
npm start
```

The server binds to `0.0.0.0`, creates one multiplayer room automatically, picks the next free port if `3000` is busy, and prints the **room code**, **LAN address**, and a scannable **QR code**.

> Tip: pick a custom port with `PORT=4000 npx github:Mnthn2326/gitSee` or `PORT=4000 npm start`.

## How Friends Join

1. Connect everyone to the **same Wi-Fi network** as the host computer.
2. Scan the **QR code** (from the terminal or the **Room** panel) or open the printed **LAN URL** (e.g. `http://192.168.x.x:3000`).
3. Enter a **name**, pick a **colour**, and click **Join Room**.

Duplicate names are automatically numbered (e.g. `Kai 2`), and refreshing the page reconnects you right back into the same room.

## Highlights

- **5-Zone Animated Board:** Watch files, commits, branches, stashes, pushes, pulls, and PRs animate with **Replay** and **Slow-mo (0.3×)** controls.
- **22 Built-in Commands + Searchable Manual:** Open **Manual** (top right) to browse syntax, plain-English explanations, examples, and click **Try it** to prefill the terminal without running it.
- **Live File Explorer & Editor:** Create, upload (drag & drop), edit, rename, duplicate, and delete plain-text files with line numbers and guided merge-conflict buttons (`Keep HEAD`, `Keep incoming`, `Keep both lines`).
- **Multiplayer & Playful UI:** Local WebSocket sync, Team Quests + **Chaos: Teammate edit**, emoji reactions, live activity feed, editing presence, avatars/colours, XP & badges, and **Parchment / Mint / Twilight** themes with bundled **OpenDyslexic**, **Shantell Sans**, and **Recursive** fonts.
- **Safe & Local-First:** Pure simulated Git engine (never executes real shell commands), runtime WebSocket message validation, plain-text file rendering, private fake `.local` email defaults, and plain-HTTP fallbacks for clipboard and ID generation.

## Wi-Fi Troubleshooting

- **Can't open the LAN URL on a phone?** Make sure the phone and host computer are on the **exact same Wi-Fi** (not guest Wi-Fi or mobile data).
- **Guest / public / campus Wi-Fi blocking devices?** Turn off **AP / client isolation**, or share your phone's hotspot and connect everyone to it.
- **Firewall blocking the port?** Allow Node.js (or the printed port, e.g. `3000`) on **Private networks** in Windows Defender Firewall, macOS Firewall, or `ufw`.
- **Multiple IPs printed?** If you use a VPN, Docker, or WSL, try another printed `LAN` address or check your Wi-Fi IPv4 address.
- **Browser says `http://` is "Not secure"?** Expected on a local network — GitSee runs cleanly over plain HTTP without HTTPS.

## Development

```bash
npm run dev    # Start Vite dev server (proxies /api and /ws to localhost:3000)
npm test       # Run Vitest unit tests
npm run build  # Type-check and build dist/ + dist-server/
npm start      # Start the local HTTP + WebSocket server
```

## Project Structure

- `src/engine/` — Pure TypeScript simulated Git engine, command registry, quests, validation, and unit tests.
- `src/components/` — React UI, SVG zone board, Motion animations, File Explorer, Manual panel, and Profile menu.
- `server/` — Local Node HTTP + WebSocket server with room creation, validation, duplicate-name handling, reconnect grace period, free-port fallback, and QR generation.
- `bin/` & `scripts/` — One-command `npx` entry (`bin/gitsee.js`) and auto-setup launcher (`scripts/start.mjs`).
- `docs/` — Command reference ([docs/commands.md](docs/commands.md)) and product design ([docs/design.md](docs/design.md)).

## Contributing & Future Versions

Updates, bug fixes, and ideas for future versions are always welcome! Pull requests and issues are encouraged — especially for the planned commands listed in the Manual under **"Future versions will include these commands"** (such as `git rebase`, `git reset`, `git revert`, `git cherry-pick`, `git tag`, `gh issue`, and `gh release`).

If you'd like to contribute:
1. Fork the repo and create a feature branch.
2. Make sure `npm test` and `npm run build` pass.
3. Open a pull request describing your change.
