# GitSee

A playful multiplayer game that teaches Git and GitHub by animating every simulated command across five zones: **Working Folder**, **Staging Area**, **Local Repo**, **Stash**, and **Remote**.

## Needs

- **Node.js 18+** (`node -v` to check)

## Start in One Command

```bash
npx github:Mnthn2326/gitSee
```

Or clone and start (installs and builds automatically on first run):

```bash
git clone https://github.com/Mnthn2326/gitSee.git
cd gitSee
npm start
```

The server creates one room automatically, binds to `0.0.0.0`, picks the next free port if `3000` is busy, and prints the **room code**, **LAN address**, and a **QR code**.

> Tip: set a custom port with `PORT=4000 npx github:Mnthn2326/gitSee` (or `PORT=4000 npm start`).

## How Friends Join

1. Connect everyone to the **same Wi-Fi network** as the host computer.
2. Scan the **QR code** (in the terminal or the **Room** panel) or open the printed **LAN URL** (e.g. `http://192.168.x.x:3000`).
3. Enter a **name**, pick a **colour**, and click **Join Room**.

Duplicate names are numbered automatically, and refreshing the page reconnects you right back into the room. No accounts or cloud services needed.

## Wi-Fi Troubleshooting

- **Can't open the LAN URL on a phone?** Make sure the phone and host computer are on the **exact same Wi-Fi** (not guest Wi-Fi or mobile data).
- **Guest / public / campus Wi-Fi blocking devices?** Turn off **AP / client isolation**, or turn on your phone's hotspot and connect the host laptop and friends to it.
- **Firewall blocking the port?** Allow Node.js (or the printed port, e.g. `3000`) for **Private networks** in Windows Defender Firewall, macOS Firewall, or `ufw`.
- **Wrong IP printed?** If you have VPN or virtual adapters (Docker/WSL), try the other `LAN` address printed on startup, or check your Wi-Fi IPv4 address.
- **Page says `http://` is not secure?** That's expected on a local network — GitSee works over plain HTTP without HTTPS.

## Development

```bash
npm run dev    # Vite dev server (proxies /api and /ws to localhost:3000)
npm test       # Run Vitest unit tests
npm run build  # Type-check and build dist/ + dist-server/
```
