"""Build an atomic, source-linked snapshot from public CoinGecko and Solana pool data."""
import argparse
import bisect
import datetime as dt
import hashlib
import json
import math
import os
import pathlib
import sys
import subprocess
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
DAY = 86400
BENCHMARK = "https://api.coingecko.com/api/v3/coins/solana/market_chart?vs_currency=usd&days=30"
NETWORK = "https://api.geckoterminal.com/api/v2/networks/solana"
UNIVERSE = [
    ("JUP", "Jupiter", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"),
    ("RAY", "Raydium", "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R"),
    ("ORCA", "Orca", "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE"),
    ("JTO", "Jito", "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL"),
    ("PYTH", "Pyth Network", "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3"),
    ("HNT", "Helium", "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux"),
    ("JitoSOL", "Jito Staked SOL", "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn"),
    ("JupSOL", "Jupiter Staked SOL", "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v"),
]

class FeedError(RuntimeError):
    """An upstream service error should preserve the previous published edition."""


def get(url):
    cache = pathlib.Path(tempfile.gettempdir()) / "countercurrent-public-api" / dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    cache.mkdir(parents=True, exist_ok=True)
    path = cache / (hashlib.sha256(url.encode()).hexdigest() + ".json")
    if path.exists() and time.time() - path.stat().st_mtime < 3600:
        return json.loads(path.read_text())
    with tempfile.TemporaryDirectory() as temp:
        body = pathlib.Path(temp) / "body"
        headers = pathlib.Path(temp) / "headers"
        for attempt in range(3):
            result = subprocess.run(["curl", "--silent", "--show-error", "--location", "--max-time", "25",
                "--output", str(body), "--dump-header", str(headers), "--write-out", "%{http_code}", url],
                capture_output=True, text=True, check=True)
            status = int(result.stdout)
            if status == 200:
                value = json.loads(body.read_text())
                if "errors" in value or "error" in value:
                    raise FeedError("Upstream API error")
                path.write_text(json.dumps(value))
                return value
            if status not in (429, 500, 502, 503, 504) or attempt == 2:
                raise FeedError(f"Upstream HTTP {status}")
            after = [s.split(":", 1)[1].strip() for s in headers.read_text().splitlines() if s.lower().startswith("retry-after:")]
            delay = max(45, int(after[-1])) if after and after[-1].isdigit() else 45 * (attempt + 1)
            time.sleep(delay)

def iso(t):
    return dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y-%m-%d")

def load_pool(symbol, name, mint, end, sol):
    listing = f"{NETWORK}/tokens/{mint}/pools?page=1"
    data = get(listing)["data"]
    eligible = []
    for p in data:
        a = p["attributes"]
        ids = [p["relationships"][k]["data"]["id"] for k in ("base_token", "quote_token")]
        if "solana_" + mint not in ids or not a.get("pool_created_at"):
            continue
        created = dt.datetime.fromisoformat(a["pool_created_at"].replace("Z", "+00:00")).timestamp()
        if created <= end - 30 * DAY and float(a["reserve_in_usd"] or 0) > 0 and float(a["volume_usd"]["h24"] or 0) > 0:
            eligible.append((float(a["reserve_in_usd"]), p, ["base", "quote"][ids.index("solana_" + mint)]))
    if not eligible:
        raise ValueError("no eligible pool")
    reserve, pool, side = max(eligible, key=lambda e: e[0])
    a = pool["attributes"]
    address = a["address"]
    candles = f"{NETWORK}/pools/{address}/ohlcv/day?aggregate=1&limit=40&currency=usd&token={side}"
    time.sleep(2.25)
    rows = get(candles)["data"]["attributes"]["ohlcv_list"]
    by_close = {int(r[0]) + DAY: float(r[4]) for r in rows if len(r) >= 6 and float(r[4]) > 0 and math.isfinite(float(r[4])) and float(r[5]) > 0}
    prices = [by_close.get(t) if v is not None else None for t, v, _ in sol]
    if prices[-1] is None:
        raise ValueError("no traded closing candle at the common endpoint")
    return {"symbol": symbol, "name": name, "mint": mint, "pool": address,
            "pair": a["name"], "dex": pool["relationships"]["dex"]["data"]["id"],
            "side": side, "reserves": round(reserve), "prices": prices,
            "source": candles, "selectionSource": listing}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--benchmark-file", help="Use an exact saved benchmark response; its timestamps must still cover the endpoint")
    args = parser.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    end = int(now.timestamp()) // DAY * DAY
    data = json.loads(pathlib.Path(args.benchmark_file).read_text()) if args.benchmark_file else get(BENCHMARK)
    observations = sorted((int(ms / 1000), float(v)) for ms, v in data["prices"] if v > 0 and math.isfinite(v))
    if not observations:
        raise RuntimeError("Empty SOL benchmark")
    stamps = [t for t, _ in observations]
    sol = []
    for end_time in range(end - 28 * DAY, end + 1, DAY):
        i = bisect.bisect_left(stamps, end_time)
        near = min(observations[max(i - 1, 0):i + 1], key=lambda o: abs(o[0] - end_time))
        good = abs(near[0] - end_time) <= 2700
        sol.append((end_time, near[1] if good else None, near[0] if good else None))
    if any(sol[i][1] is None for i in (0, 21, 27, 28)):
        raise RuntimeError("Benchmark missing a required performance-window endpoint; prior snapshot retained")
    assets, excluded = [], []
    for sym, name, mint in UNIVERSE:
        time.sleep(2.25)
        try:
            assets.append(load_pool(sym, name, mint, end, sol))
            print(sym, "verified",flush=True)
        except ValueError as error:
            if str(error) not in ("no eligible pool", "no traded closing candle at the common endpoint"):
                raise
            excluded.append({"symbol": sym, "reason": str(error)})
            print(sym, "omitted:", error, file=sys.stderr, flush=True)
    if len(assets) < 4:
        raise RuntimeError("Insufficient coverage; prior snapshot retained")
    out = {"fetchedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "end": iso(end),
           "benchmarkSource": BENCHMARK, "dates": [iso(t) for t, _, _ in sol],
           "sol": [v for _, v, _ in sol], "benchTimestamps": [t for _, _, t in sol],
           "assets": assets, "excluded": excluded, "universeSize": len(UNIVERSE)}
    path = ROOT / "site" / "data" / "snapshot.js"
    temp = path.with_suffix(".tmp")
    temp.write_text("window.COUNTERCURRENT = " + json.dumps(out, allow_nan=False, separators=(",", ":")) + ";\n")
    os.replace(temp, path)

if __name__ == "__main__":
    main()
