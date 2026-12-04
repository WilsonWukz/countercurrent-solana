'use strict';
const snapshot = window.COUNTERCURRENT;
const $ = id => document.getElementById(id);
const number = (v, digits = 1) => Number(v).toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});
const percent = v => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + number(Math.abs(v)*100) + '%';
const displayDate = (date, withYear = false) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric', month:'short', ...(withYear ? {year:'numeric'} : {}),timeZone:'UTC'});
const params = new URLSearchParams(location.search);
let days = [1,7,28].includes(Number(params.get('days'))) ? Number(params.get('days')) : 28;
let selected;
let cursor = -1;
const hues = ['#c6d9b6','#c3d9d8','#edc9ab','#cfc9e3','#eed8a9','#c5d2ec','#f0c9c4','#cde1ad'];
function element(tag, text, cls) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function svgEl(tag, attrs, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,val] of Object.entries(attrs)) el.setAttribute(key,String(val));
  if(text !== undefined) el.textContent = text;
  return el;
}
function stats(asset) {
  const end = snapshot.dates.length - 1, start = end - days;
  const a = asset.prices[start], b = asset.prices[end], c = snapshot.sol[start], d = snapshot.sol[end];
  if (![a,b,c,d].every(v=>Number.isFinite(v)&&v>0)) return null;
  return {usd:b/a-1, sol:d/c-1, rel:b*c/(a*d)-1};
}
function pathFor(points, x, y) {
  let penDown = false;
  return points.map((v,i)=>{
    if (v == null) {penDown=false;return '';}
    const cmd = penDown ? 'L' : 'M'; penDown=true;
    return cmd + x(i).toFixed(2) + ',' + y(v).toFixed(2);
  }).join(' ');
}
function spark(asset) {
  const s=svgEl('svg',{viewBox:'0 0 95 26',class:'spark','aria-hidden':'true'});
  const pts=asset.prices.filter(Number.isFinite);
  if(!pts.length) return s;
  const low=Math.min(...pts), high=Math.max(...pts);
  s.append(svgEl('path',{d:pathFor(asset.prices,i=>2+91*i/(asset.prices.length-1),v=>23-20*(v-low)/(high-low||1)),fill:'none',stroke:'#43745c','stroke-width':1.7}));
  return s;
}
function plot() {
  const svg=$('chart'); svg.replaceChildren();
  const start=snapshot.dates.length-days-1;
  const dates=snapshot.dates.slice(start), raw=selected.prices.slice(start), sol=snapshot.sol.slice(start);
  const normalize=arr=>arr.map(v=>v==null || arr[0]==null ? null : v/arr[0]*100);
  const a=normalize(raw), b=normalize(sol);
  const values=a.concat(b).filter(Number.isFinite);
  const min=Math.min(100,...values), max=Math.max(100,...values);
  const pad=Math.max((max-min)*.13,.45), low=min-pad, high=max+pad;
  const X=i=>46+i*(680/days), Y=v=>10+(high-v)/(high-low)*183;
  svg.append(svgEl('title',{id:'chart-title'},selected.symbol+' and SOL indexed to 100 over '+days+' days'));
  for(let n=0;n<4;n++) {
    const level=low+(high-low)*n/3, y=Y(level);
    svg.append(svgEl('line',{x1:46,y1:y,x2:727,y2:y,stroke:'#416158','stroke-dasharray':'2 5'}));
    svg.append(svgEl('text',{x:35,y:y+4,'text-anchor':'end',fill:'#bdcbbd','font-size':11,'font-family':'monospace'},number(level,high-low<4?1:0)));
  }
  for(const [arr,color,dashed] of [[b,'#efa975',true],[a,'#c8f69c',false]]) {
    const line=svgEl('path',{d:pathFor(arr,X,Y),fill:'none',stroke:color,'stroke-width':dashed?2.6:3.4,'stroke-linejoin':'round','stroke-linecap':'round'});
    if(dashed) line.setAttribute('stroke-dasharray','4 6');
    svg.append(line);
    const end=arr[arr.length-1]; if(end!=null)svg.append(svgEl('circle',{cx:X(days),cy:Y(end),r:4,fill:color,stroke:'#123a33','stroke-width':2}));
  }
  if(cursor>=0 && cursor<=days) {
    svg.append(svgEl('line',{x1:X(cursor),x2:X(cursor),y1:6,y2:198,stroke:'#e6ede4','stroke-dasharray':'2 3'}));
    $('tip').hidden=false;
    $('tip').textContent=displayDate(dates[cursor])+' · '+selected.symbol+' '+(a[cursor]==null?'—':number(a[cursor]))+' · SOL '+(b[cursor]==null?'—':number(b[cursor]));
  } else $('tip').hidden=true;
  $('dates').replaceChildren(element('span',displayDate(dates[0])),element('span',displayDate(dates[dates.length-1])));
  $('legend-token').textContent=selected.symbol+' pool';
}
function renderTable() {
  const body=$('rows');body.replaceChildren();
  const ordered=snapshot.assets.map(asset=>({asset,stat:stats(asset)})).sort((a,b)=>(b.stat?.rel??-Infinity)-(a.stat?.rel??-Infinity));
  const avail=ordered.filter(r=>r.stat);
  const n=avail.filter(r=>r.stat.rel>0).length;
  $('context').textContent=n+' of '+avail.length+' covered assets beat SOL over '+days+(days===1?' day.':' days.')+' Select an asset to inspect its pool.';
  for(const {asset,stat} of ordered) {
    const tr=element('tr'); if(asset===selected) tr.className='selected';
    const first=element('td');const btn=element('button',undefined,'asset-button');
    btn.setAttribute('aria-label','Inspect '+asset.name);btn.setAttribute('aria-pressed',String(asset===selected));
    const disc=element('span',asset.symbol.slice(0,2).toUpperCase(),'token-symbol');
    disc.style.setProperty('--tint',hues[snapshot.assets.indexOf(asset)%hues.length]);
    btn.append(disc,document.createTextNode(asset.symbol));btn.onclick=()=>choose(asset,true);first.append(btn);
    const usd=element('td',percent(stat?.usd),stat?.usd<0?'neg':'pos'), rel=element('td',percent(stat?.rel),stat?.rel<0?'neg':'pos');
    const sparkCell=element('td');sparkCell.append(spark(asset));
    tr.append(first,element('td',asset.dex),usd,rel,sparkCell);body.append(tr);
  }
}
function render() {
  cursor=-1;
  document.querySelectorAll('[data-days]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.days)===days)));
  $('asset').value=selected.symbol;
  const s=stats(selected);
  $('note-title').textContent=s ? (s.usd>0&&s.rel<0?'Up in dollars. Behind SOL.':s.usd<0&&s.rel>0?'Down in dollars. Ahead of SOL.':s.rel<0?'SOL led this window.':s.rel>0?selected.symbol+' led SOL.':'A level finish.') : 'Incomplete window.';
  $('note-copy').textContent=s ? selected.symbol+' '+(s.usd>=0?'gained ':'lost ')+number(Math.abs(s.usd)*100)+'% in USD over '+days+(days===1?' day. ':' days. ')+ 'Measured in SOL, the same pool '+(s.rel>=0?'gained ':'lost ')+number(Math.abs(s.rel)*100)+'%.' : 'The selected pool is missing a traded close at a required endpoint.';
  $('usd').textContent=percent(s?.usd); $('sol-usd').textContent=percent(s?.sol); $('relative').textContent=percent(s?.rel);
  $('pool-title').textContent=selected.pair+' · '+selected.dex;
  $('pool-meta').textContent='One Solana pool · '+selected.side+' token · observed reserves $'+number(selected.reserves,0)+' at retrieval.';
  $('pool-address').replaceChildren(element('code',selected.pool));
  $('pool-link').href='https://www.geckoterminal.com/solana/pools/'+encodeURIComponent(selected.pool);
  $('candle-link').href=selected.source;$('sol-link').href=snapshot.benchmarkSource;
  $('copy').firstChild.textContent='Copy field note ';
  plot();renderTable();
}
function choose(asset,scroll=false) {
  selected=asset;
  const target=new URL(location.href);target.searchParams.set('asset',selected.symbol);target.searchParams.set('days',days);
  try { history.replaceState(null,'',target); } catch (_) { /* Local-file viewers may disable history. */ }
  render();
  if(scroll)document.querySelector('.dashboard').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
function download() {
  const csv=[['window_end_utc','elapsed_days','mint','symbol','pool','dex','token_usd_return','sol_usd_return','token_in_sol_return','pool_ohlcv_source','sol_benchmark_source']];
  for(const a of snapshot.assets) {
    const s=stats(a);
    csv.push([snapshot.end,days,a.mint,a.symbol,a.pool,a.dex,s?.usd,s?.sol,s?.rel,a.source,snapshot.benchmarkSource]);
  }
  const file=new Blob([csv.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(file),link=element('a');link.href=url;link.download='countercurrent-'+days+'d-'+snapshot.end+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function boot(){
  $('asof').textContent=displayDate(snapshot.end,true);
  for(const a of snapshot.assets){const o=element('option',a.name+' · '+a.symbol);o.value=a.symbol;$('asset').append(o);}
  selected=snapshot.assets.find(a=>a.symbol===params.get('asset')) || snapshot.assets.filter(a=>{const s=stats(a);return s&&s.usd*s.rel<0;}).sort((a,b)=>Math.abs(stats(b).rel)-Math.abs(stats(a).rel))[0] || snapshot.assets[0];
  $('coverage').textContent='This snapshot covers '+snapshot.assets.length+' of '+snapshot.universeSize+' curated mints. Retrieved '+snapshot.fetchedAt.slice(0,16).replace('T',' ')+' UTC.'+(snapshot.excluded.length?' Omitted: '+snapshot.excluded.map(a=>a.symbol).join(', ')+'.':'');
  $('asset').onchange=e=>choose(snapshot.assets.find(a=>a.symbol===e.target.value));
  document.querySelectorAll('[data-days]').forEach(b=>b.onclick=()=>{days=Number(b.dataset.days);choose(selected);});
  $('methods').onclick=()=>$('method').showModal();$('close').onclick=()=>$('method').close();
  $('download').onclick=download;
  $('copy').onclick=async()=>{
    const text=$('note-copy').textContent+' Window ending '+snapshot.end+' at 00:00 UTC. Data provided by CoinGecko and GeckoTerminal. Source: '+$('pool-link').href;
    try { await navigator.clipboard.writeText(text); $('copy').firstChild.textContent='Copied '; $('copy-status').textContent='Field note copied.'; }
    catch { const box=element('textarea');box.value=text;box.setAttribute('aria-label','Field note to copy');$('copy').after(box);box.select(); }
  };
  $('plot').onpointermove=e=>{const point=$('chart').createSVGPoint();point.x=e.clientX;point.y=e.clientY;const local=point.matrixTransform($('chart').getScreenCTM().inverse());const i=Math.max(0,Math.min(days,Math.round((local.x-46)/680*days)));if(cursor!==i){cursor=i;plot();}};
  $('plot').onpointerleave=()=>{cursor=-1;plot();};
  $('plot').onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Escape'].includes(e.key))return;e.preventDefault();cursor=e.key==='Escape'?-1:Math.max(0,Math.min(days,cursor+(e.key==='ArrowLeft'?-1:1)));plot();};
  render();
}
if(snapshot && snapshot.assets?.length) boot();
else document.querySelector('.dashboard').textContent='The market snapshot could not be loaded. Restore site/data/snapshot.js or run the refresh script.';
