# Hades

A Teamfight Tactics site for composition strength, Set 19 reference data, and Collab combination lookup. The interface is Traditional Chinese. This is a work in progress, not a finished product and not an official Riot site.

Preview: [https://echokong24.github.io/hadestft/](https://echokong24.github.io/hadestft/)

The pages use hash routes, for example [#/data](https://echokong24.github.io/hadestft/#/data) and [#/data?s=collab](https://echokong24.github.io/hadestft/#/data?s=collab).

## What is on the page

- Home: S / A / B / C tiers for a sample of Diamond+ comps on TW2, KR, and NA1.
- Detail: a recommended hex board, item sets, and augments.
- 數據: champions, items, traits, augments, and reward tables.
- 合作: narrow the 40 Collab groups from champions seen in the shop. Sona always has Collab and is not used to identify the group.

The composition numbers are sample data. The banner says so. The site reads precomputed JSON in `public/data/`. It does not call Riot from the browser.

```text
綜合分 = 0.6 × 前四率 + 0.4 × (3 × 冠軍率)
```

## Run locally

```bash
npm install
npm test
npm run dev
```

The dev server is [http://127.0.0.1:4317/hadestft/](http://127.0.0.1:4317/hadestft/). `npm run build` writes `dist/`. `npm run generate` without `RIOT_API_KEY` leaves the existing JSON in place and does not call Riot.
