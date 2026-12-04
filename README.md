# Countercurrent

Countercurrent is a market notebook for Solana writers and researchers. It compares the USD return of a token in a specific Solana liquidity pool with holding SOL over the same interval. A positive dollar headline can hide underperformance. A dollar loss can also hide outperformance.

![Countercurrent desktop explorer](docs/explorer.png)

## Run it

Open `site/index.html` in a browser. The bundled snapshot works offline, including the charts, asset selector, CSV export, methodology and source details. To serve it locally run `python3 -m http.server 8000 --directory site` and visit `http://localhost:8000`. The hosted build is published through this repository's GitHub Pages deployment.

Choose a 1-, 7- or 28-day window and an asset. Hover over the chart or use its arrow keys for daily readings. The table ranks available assets by their return measured in SOL. Selecting a row opens its pool, and the URL preserves the selection. Copy a sourced field note or download the cross-section as CSV with unrounded decimal returns.

## An observed example

Over the 28 days ending 4 December 2026 at 00:00 UTC, the selected JUP pool lost 0.69% in USD. Its price measured in SOL rose 28.81%. The result describes the selected pool and time window. Changing to seven days gives a USD gain of 0.29% and a relative gain of 3.47%. The snapshot, formulas and source links make both results checkable.

## How CoinGecko API is used

The [CoinGecko SOL market chart](https://api.coingecko.com/api/v3/coins/solana/market_chart?vs_currency=usd&days=30) supplies the USD benchmark for every asset, every date and every comparison. We pair the boundary of each completed UTC day with the nearest benchmark observation within 45 minutes. The data file retains the benchmark's actual observation timestamps. A missing observation produces a gap.

For a token price T and benchmark price S, the relative return is `(T_end / S_end) / (T_start / S_start) - 1`. The chart independently indexes both USD series to 100 at the start of the window. The asset table always labels its 28-day sparklines, even when the selected return window is shorter. The exported CSV stores decimal returns, where 0.10 means 10%.

## How Solana is used

Each observation is tied to an SPL mint and an actual Solana pool indexed by [GeckoTerminal](https://www.geckoterminal.com/solana/pools). The collector queries `/networks/solana/tokens/{mint}/pools`, chooses the highest-reserve eligible pool among the first 20 returned, then resolves the mint as the base or quote token for `/networks/solana/pools/{address}/ohlcv/day`. This prevents an inverted pair from measuring the price of the other asset. Each source record exposes the pool address, DEX, candle endpoint and benchmark.

An eligible pool is at least 30 days old, has positive reported reserves and positive rolling 24-hour volume at collection. We hold the chosen pool fixed across the lookback. We use positive-volume completed candles only and leave absent dates blank. Selection uses today's pool data, so the cross-section is a curated retrospective comparison, not a historical portfolio simulation. Results can vary across venues. Trading fees, slippage and rewards outside the quoted token price are excluded.

![Asset table and source record](docs/cross-section.png)

## Refresh and verify

Requires Python 3.9+ and curl. No API key is needed; see [.env.example](.env.example). Run:

```sh
python3 scripts/refresh.py
python3 scripts/test_snapshot.py
```

The public APIs can rate-limit requests. The collector spaces requests, respects retry windows and caches successful public responses for an hour. The published file is replaced atomically only after the coverage checks pass. The snapshot states the UTC endpoint and the retrieval time. GitHub Actions is configured to refresh at 04:35 UTC daily and publish the site. The page continues to show its last successful snapshot between runs.

For browser regression tests install Playwright, run `npx playwright install chromium`, then `node tests/ui.cjs`. To test with an existing Chromium binary, set `CHROME_PATH`. The tests compare every asset/window against a separate calculation and exercise the narrow and desktop layouts, deep links, chart keys, CSV downloads and offline rendering.

![Methodology and coverage notes](docs/methodology.png)

Data provided by [CoinGecko](https://www.coingecko.com/en/api) and [GeckoTerminal](https://www.geckoterminal.com/). Local typefaces are distributed with their SIL Open Font Licenses in `site/fonts/`. Demo narration uses the [Piper US-English LJSpeech voice](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/medium/MODEL_CARD).
