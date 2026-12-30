# Phase Plan — Issue #17: Split `App.tsx` and `styles.css` (No Behaviour Change)

> **Status:** Planned (awaiting approval before refactoring).
> **Constraints:** Zero behaviour change, preserve all CSS cascade order and selectors, commit after each single extraction, run `npm test && npm run build` after each step, and capture before/after screenshots for visual parity.
> **Tooling note:** Chrome DevTools MCP is not currently connected in this environment; before/after screenshots should be taken in Chrome DevTools (or via the connected browser subagent / TestMu AI tools once verified) before marking each visual check complete.

## 1. Current Baseline
- `src/App.tsx`: **1,360 lines** (owns WebSocket room sync, toast/reaction timers, file operations, command execution/replay, animation queue, layout/drawer state, theme/font/profile state, and full JSX shell).
- `src/styles.css`: **1,979 lines** (already cleanly grouped into 20 section comments).
- All 15 test files pass; client + SSR builds pass.

## 2. Extraction Order — `src/App.tsx` (1 Commit per Extraction)

| Step | New Module | Responsibility Moved Out of `App.tsx` | Verification |
| --- | --- | --- | --- |
| 1 | `src/utils/urlParams.ts` | `readUrlPlayerParam()`, `readUrlRoomCode()` (plus tiny unit tests) | `npm test && npm run build` + screenshot check |
| 2 | `src/hooks/useToasts.ts` | `toasts`, `toastTimersRef`, `pushToast`, `dismissToast`, cleanup | `npm test && npm run build` |
| 3 | `src/hooks/useReactions.ts` | `activeReactions`, `pushFloatingReaction`, `handleSendReaction`, `confettiKey` | `npm test && npm run build` |
| 4 | `src/hooks/useRoomConnection.ts` | `transportRef`, `room`, `roomInfo`, `connectionState`, `joined`, `selfIdRef`, `sessionTokenRef`, `sendJoin`, `joinRoom`, `leaveRoom`, pure `applyIncomingRoomMessage` (depends on Issue #18 fix!) | `npm test && npm run build` + 2-tab StrictMode sync check |
| 5 | `src/hooks/useCommandRunner.ts` | `history`, `terminalLog`, `animation`, `arrivedFiles`, `lastReplay`, `handleCommand`, `handleReplay`, timer cleanup | `npm test && npm run build` + animation/replay check |
| 6 | `src/hooks/useFileExplorerActions.ts` | `editingFile`, `lastFileEffect`, `fileActionsCount`, create/folder/save/rename/duplicate/delete/upload handlers | `npm test && npm run build` |
| 7 | `src/components/AppHeader.tsx` | Top header bar (brand, room pill + copy, Manual button, ProfileMenu mount) | `npm test && npm run build` + before/after screenshot |
| 8 | `src/components/MobileNavAndDrawers.tsx` | Mobile bottom tab bar and slide-out left/right drawers | `npm test && npm run build` + mobile viewport screenshot |

Target after Step 8: `src/App.tsx` < **250 lines** (pure composition shell wiring hooks + layout).

## 3. Extraction Order — `src/styles.css` (1 Commit per Group, Exact Cascade Order)

Keep `src/styles.css` as the single import entry point in `src/main.tsx` using ordered `@import` statements so **CSS specificity and cascade order are 100% preserved**:

1. `src/styles/tokens.css` — lines 1–154 (themes, font stacks, CSS variables, resets)
2. `src/styles/layout.css` — lines 155–534 (buttons, IDE shell, header, 3-column grid, panel chrome, status strip)
3. `src/styles/board-editor.css` — lines 535–778 (visualizer stage, inline editor overlay, bottom terminal dock)
4. `src/styles/explorer.css` — lines 779–1040 (File Explorer tree, status pills, drag/drop)
5. `src/styles/panels.css` — lines 1041–1614 (RightPanel tabs, toasts, ProfileMenu, confetti & reactions)
6. `src/styles/overlays-responsive.css` — lines 1615–1979 (drawers, ManualPanel, LAN/QR, tablet/mobile breakpoints)

## 4. Before/After Screenshot Checklist (Every Layout Commit)
- Desktop `1366×768`: default parchment theme, all 3 panels open.
- Desktop `1366×768`: FileEditor open + ManualPanel open + ProfileMenu popover open.
- Tablet `900×700`: left/right slide-out drawers closed and open.
- Mobile `390×844`: bottom tabs (`Files`, `Board`, `Room`, `Quests`, `GitHub`, `Chat`).
- Confirm zero console errors, zero horizontal overflow, and identical computed colors/fonts across **Parchment**, **Mint**, and **Twilight** themes.
