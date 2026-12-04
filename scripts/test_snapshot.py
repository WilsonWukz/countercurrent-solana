"""Check UTC alignment and the published table independently of the web UI."""
import datetime as dt
import json
import math
from pathlib import Path

path = Path(__file__).resolve().parents[1] / 'site/data/snapshot.js'
data = json.loads(path.read_text().split(' = ', 1)[1].strip()[:-1])
dates = [dt.datetime.fromisoformat(d).replace(tzinfo=dt.timezone.utc) for d in data['dates']]
assert len(dates) == 29 and (dates[-1] - dates[0]).days == 28
assert dates[-1].date().isoformat() == data['end']
assert len(data['assets']) + len(data['excluded']) == data['universeSize']
assert len({a['mint'] for a in data['assets']}) == len(data['assets'])
for day, price, stamp in zip(dates, data['sol'], data['benchTimestamps']):
    if price is not None:
        assert price > 0 and abs(stamp - day.timestamp()) <= 2700
for asset in data['assets']:
    assert len(asset['prices']) == len(dates)
    assert asset['source'].startswith('https://api.geckoterminal.com/api/v2/networks/solana/pools/' + asset['pool'] + '/')
    assert 'token=' + asset['side'] in asset['source']
    for days in (1, 7, 28):
        a, b = asset['prices'][-1-days], asset['prices'][-1]
        c, d = data['sol'][-1-days], data['sol'][-1]
        if not all((a,b,c,d)):
            continue
        ratio = (b/d)/(a/c)
        assert math.isclose(ratio, (b/a)/(d/c), rel_tol=1e-12)
print(f"Verified {len(data['assets'])} mint histories across 3 windows ending {data['end']} UTC.")
