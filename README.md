# Weiß Schwarz Wrapped (fan-made)

Retarget of [holoOCG-Wrapped](https://github.com/craftWei/holoOCG-Wrapped) for **Weiß Schwarz**.

Unofficial. Not affiliated with Bushiroad.

## What this does

- Firefox temporary add-on exports your Bushi Navi tournament + match history for **Weiß Schwarz**
- Optional filters: **WS main**, **Rose (WSR)**, **Blau**
- Year **or all-time**
- Opens a Wrapped-style slideshow (stats + **estimated** prizes as text — no card art required for v1)

## One account / one region

Most players use one Bushi Navi account on either:

- **EN**: https://www.en.bushi-navi.com/  
- **JP**: https://www.bushi-navi.com/

Log into the site that holds your events, open **My Events**, refresh once, then export.  
The exporter captures the auth header from whichever site you are using.

## Install (same pattern as hOCG Wrapped)

1. Put these files next to the original extension shell (`manifest.json`, `progress.html`, etc.), **or** merge the changed files into a copy of craftWei/holoOCG-Wrapped.
2. Firefox → `about:debugging` → This Firefox → **Load Temporary Add-on** → select `manifest.json`.
3. Sign in to Bushi Navi → **My Events** → refresh.
4. Click the extension → choose product lines + year/all-time → **Export**.
5. Download JSON when done → open Wrapped and load it (or let the extension open Wrapped).

## Files in this folder

| File | Role |
|------|------|
| `background.js` | Weiss event filter, dual EN/JP API hosts, export |
| `popup.html` / `popup.js` | Year / all-time + WS / Rose / Blau toggles |
| `wrapped.js` | Viewer: stats + rule-based prize estimates (text) |
| `PRIZE_RULES.md` | How prizes are estimated |

You still need the original `manifest.json`, `progress.*`, `wrapped.html`, `wrapped.css`, and icons from the upstream repo. Replace only the logic files listed above (or merge carefully).

## Prize honesty

Estimates are **eligibility guesses** from event title, date, and placement:

- Shop tournament: 1 participation PR pack if you played rounds; +2 packs if rank 1
- Random awards are **not** assigned to you (cannot know from rank alone)
- CX / Theme / WGP: best-effort labels; exact PR codes vary by month/title

Not proof of physical inventory.
