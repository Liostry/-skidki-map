const form = document.querySelector('#filters');
const results = document.querySelector('#results');
// Временный адаптер до готовности telegram_app/web/data-source.js. При подключении
// window.AlcoData перенести сюда вызовы getCities/openCity/getProgress/getSnapshot.
const AlcoData = window.AlcoData || { request: (url, options) => fetch(url, options) };
let map = null;
try { if (!window.maplibregl || !window.WebGLRenderingContext) throw new Error('library/WebGL unavailable'); map = new maplibregl.Map({
  container: 'map',
  maxPitch:0, dragRotate:false, pitchWithRotate:false, touchPitch:false,
  style: window.packedCity ? {version:8,sources:{},glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',layers:[]} : { version: 8, sources: { osm: { type: 'raster', tiles: [darkTiles()], tileSize: 256, maxzoom:19, attribution: '© OpenStreetMap contributors' } }, layers: [{ id: 'osm', type: 'raster', source: 'osm' }] },
  center: [37.62, 55.75], zoom: desktop ? 10 : 9
}); window.__map = map; } catch (error) { const host = document.querySelector('#map'); host.replaceChildren(); host.classList.add('map-unavailable'); host.textContent = 'Карта недоступна (нет связи с библиотекой или WebGL). Список работает'; }
if (map) map.on('error', event => { if (event.sourceId === 'osm' || /tile.openstreetmap.org/.test(event.error?.message || '')) { const host = document.querySelector('#map'); let warning = document.querySelector('#mapWarning'); if (!warning) { warning = document.createElement('div'); warning.id = 'mapWarning'; warning.setAttribute('role', 'status'); warning.textContent = 'Подложка карты недоступна. Список магазинов работает.'; host.append(warning); } } });
window.__shopsLayer = 'shops';
if(map){
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
}
try { if (map && desktop) map.addControl(new maplibregl.NavigationControl({showCompass: false}),'bottom-right'); }
catch (error) { map = null; window.__map = null; const host = document.querySelector('#map'); host.replaceChildren(); host.classList.add('map-unavailable'); host.textContent = 'Карта недоступна (нет связи с библиотекой или WebGL). Список работает'; }

let shops = [];
let selected = null;
let nearbyPoint = null;
let userMarker = null;
const nearbyStatus = document.createElement('div');
nearbyStatus.className = 'nearbyStatus';
nearbyStatus.setAttribute('role', 'status');
nearbyStatus.setAttribute('aria-live', 'polite');
const nearbyButton = document.createElement('button');
nearbyButton.id = 'nearbyButton';
nearbyButton.type = 'button';
nearbyButton.textContent = 'Рядом';
nearbyButton.setAttribute('aria-pressed', 'false');
nearbyButton.onclick = () => {
  if (nearbyPoint) {
    nearbyPoint = null; userMarker?.remove(); userMarker = null;
    nearbyButton.setAttribute('aria-pressed', 'false'); nearbyStatus.textContent = ''; render(); return;
  }
  if (!navigator.geolocation) { nearbyStatus.textContent = 'Геопозиция недоступна на этом устройстве.'; return; }
  nearbyButton.disabled = true; nearbyStatus.textContent = 'Определяем местоположение…';
  navigator.geolocation.getCurrentPosition(position => {
    nearbyButton.disabled = false;
    nearbyPoint = {lat: position.coords.latitude, lon: position.coords.longitude};
    nearbyButton.setAttribute('aria-pressed', 'true');
    if (map) {
      map.easeTo({center:[nearbyPoint.lon, nearbyPoint.lat], zoom:14, duration:500});
      const marker = document.createElement('div'); marker.className = 'userLocation'; marker.setAttribute('aria-label','Вы здесь');
      userMarker?.remove(); userMarker = new maplibregl.Marker({element:marker}).setLngLat([nearbyPoint.lon, nearbyPoint.lat]).addTo(map);
    }
    nearbyStatus.textContent = 'Показаны ближайшие магазины.'; render();
  }, error => {
    nearbyButton.disabled = false;
    nearbyStatus.textContent = error.code === 1 ? 'Нет доступа к геопозиции.' : error.code === 3 ? 'Не удалось определить геопозицию: превышено время ожидания.' : 'Не удалось определить геопозицию.';
  }, {enableHighAccuracy:false, timeout:10000, maximumAge:0});
};
document.querySelector('#map').append(nearbyButton, nearbyStatus);
let priceMarkers = [];
function renderPrices() {
  priceMarkers.forEach(marker => marker.remove());
  priceMarkers = [];
  if (!map || desktop || !map.getSource('shops')) return;
  const canvas = map.getCanvas();
  const kindBar = document.querySelector('.kindBar');
  const mapTop = map.getContainer().getBoundingClientRect().top;
  const priceTop = kindBar ? kindBar.getBoundingClientRect().bottom - mapTop + 4 : 130;
  const occupied = [], seen = new Set();
  const candidates = shops.filter(shop => shop.min_price != null && shop.lat != null && shop.lon != null && (shop.pending || (shop.loaded && shop.offer_count) || (!shop.loaded && document.querySelector('#unloaded').checked)))
    .sort((a, b) => Number(String(b.id) === selected) - Number(String(a.id) === selected) || Number(a.min_price) - Number(b.min_price));
  for (const shop of candidates) {
    const id = String(shop.id);
    if (seen.has(id)) continue;
    const point = map.project([Number(shop.lon), Number(shop.lat)]);
    if (point.x < 0 || point.y < 0 || point.x > canvas.clientWidth || point.y > canvas.clientHeight) continue;
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = `${shop.min_price} ₽`;
    Object.assign(el.style, {background:'#fff', color:'#111', border:'1px solid #333', borderRadius:'6px', padding:'1px 5px', minHeight:'0', height:'18px', boxSizing:'border-box', whiteSpace:'nowrap', fontSize:'10px', lineHeight:'14px', fontWeight:'bold', cursor:'pointer'});
    el.onclick = event => { event.stopPropagation(); selectShop(shop); };
    const marker = new maplibregl.Marker({element:el, anchor:'bottom', offset:[0,-8]}).setLngLat([Number(shop.lon), Number(shop.lat)]).addTo(map);
    const width = el.offsetWidth, height = el.offsetHeight;
    const rect = {left:point.x-width/2, right:point.x+width/2, top:point.y-8-height, bottom:point.y-8};
    if (rect.left < 0 || rect.right > canvas.clientWidth || rect.top < priceTop || rect.bottom > canvas.clientHeight - 90) { marker.remove(); continue; }
    if (occupied.some(other => rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top)) { marker.remove(); continue; }
    occupied.push(rect); seen.add(id); priceMarkers.push(marker);
    if (priceMarkers.length === 8) break;
  }
}
let requestNumber = 0;
let searchController = null;
let visibleCount = 50;
let movingFromRow = false;
let mapTimer = null;
let currentRunId = null;
let currentSnapshotAt = null;
let updateTimer = null;
let updateKnownState = 'idle';
let updatePreviousState = 'idle';
const names = { '5ka': 'Пятёрочка', magnit: 'Магнит', lenta: 'Лента', kb: 'Красное&Белое' };
const colors = { '5ka': '#dc3345', magnit: '#ed8724', lenta: '#2862d0', kb: '#278c50' };

const legend = document.createElement('div');
legend.className = 'netLegend';
legend.innerHTML = '<b>Сети:</b> <span style="color:#ff676b">● Пятёрочка</span> <span style="color:#ff941f">● Магнит</span> <span style="color:#429aff">● Лента</span> <span style="color:#278c50">● Красное&Белое</span> <span style="color:#9099a8">● Неизвестно</span><label>Окраска <select id="color-mode"><option value="chain">По сети</option><option value="discount">По скидке</option></select></label><label><input id="unloaded" type="checkbox"> Показывать незагруженные карточки</label>';
document.querySelector('#counts').before(legend);

function show(shop) {
  const detail = document.querySelector('#detail');
  detail.replaceChildren();
  const heading = document.createElement('h2');
  heading.textContent = shopAddress(shop);
  detail.append(heading);
  const meta = document.createElement('p');
  meta.textContent = `${names[shop.chain] || shop.chain || ''} · ${shop.hours || 'Часы не указаны'}`;
  const priceDate=currentSnapshotAt||cityIndex?.stamp;
  if(priceDate)meta.textContent+=' · Цены на '+new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(priceDate))+' · 18+';
  detail.append(meta);
  const offers = Array.isArray(shop.offers) ? shop.offers : [];
  const best=Math.max(0,...offers.map(o=>o.discount_pct||0));
  const filtered=[...buildParams().keys()].some(k=>k!=='sort');
  meta.textContent+=' · Предложений: '+offers.length+(best?' · до −'+money(best)+'%':'')+(filtered?' · По фильтру':'');
  if (!shop.loaded || !offers.length) {
    const note = document.createElement('p');
    note.textContent = shop.loaded ? 'Нет подходящих предложений' : 'Карточка ещё не загружена';
    detail.append(note);
  }
  const list = document.createElement('ul');
  for (const offer of offers) {
    const row = document.createElement('li');
    const link = document.createElement('a');
    let safeUrl = false; try { const protocol = new URL(offer.url, location.href).protocol; safeUrl = protocol === 'http:' || protocol === 'https:'; } catch {}
    if (safeUrl) { link.href = offer.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; } else link.removeAttribute('href');
    link.textContent = offer.name;
    compactOffer(row,link,offer);
    list.append(row);
  }
  detail.append(list);
  document.querySelector('#card').showModal();
}

async function openShop(shop) {
  const openNumber = (window.__openNumber = (window.__openNumber || 0) + 1);
  document.querySelectorAll('.maplibregl-popup').forEach(p => p.remove());
  selected = String(shop.id);
  render();
  if (desktop) focusStore(shop);
  const params = new URLSearchParams(new FormData(form));
  if(cityMode)return show(localCard(shop));
  const response = await AlcoData.request('/api/shops/' + encodeURIComponent(shop.id) + '?' + params);
  if (!response.ok) throw Error(await response.text());
  const detail = await response.json();
  if(desktop && legacyIndex && detail.offers?.length && !detail.offers[0].kind)legacyCard(detail,params);
  if (openNumber === window.__openNumber) show(detail);
}
document.querySelector('#close').onclick = () => document.querySelector('#card').close();

function selectShop(shop, openOnRepeat = true) {
  if (desktop) return openShop(shop).catch(error=>alert(error));
  const id = String(shop.id);
  selected = id;
  render();
  const row = results.querySelector(`[data-shop-id="${CSS.escape(id)}"]`);
  if (row) row.scrollIntoView({ block: 'nearest' });
  if (openOnRepeat) openShop(shop).catch(error => alert(error));
}

function render() {
  results.replaceChildren();
  let totalOffers = 0, matched = 0, empty = 0, unloaded = 0;
  const features = [];
  const visible = shops.filter(shop => shop.loaded && shop.offer_count > 0);
  for (const shop of shops) {
    totalOffers += shop.offer_count;
    if (!shop.loaded) unloaded++; else if (shop.offer_count) matched++; else empty++;
  }
  orderStores(visible);
  const shown = visible.slice(0, visibleCount);
  for (const shop of shown) {
    const row = document.createElement('button'); row.type = 'button';
    row.className = 'result' + (String(shop.id) === selected ? ' selected' : '');
    row.dataset.shopId = String(shop.id);
    const offer=shop.sort_offer||shop.min_offer;
    const deal=offer?.price==null?'Цена не указана':`${offer?.name||'Товар не указан'} · ${offer?.volume_ml==null?'Объём не указан':`${offer.volume_ml} мл`} · ${offer.price} ₽${form.elements.sort.value==='price_per_liter'&&offer?.price_per_liter!=null?` · ${offer.price_per_liter} ₽/л`:''}${offer?.discount_pct?` · скидка ${offer.discount_pct}%`:''}`;
    row.textContent = `${names[shop.chain] || shop.chain || 'Сеть не указана'} · ${shop.address || shop.hint || shop.id} — ${deal} · ${shop.offer_count} предложений`;
    if (nearbyPoint && shop.lat != null && shop.lon != null) {
      const meters = distanceMeters(nearbyPoint, shop);
      const label = meters < 1000 ? `${Math.round(meters / 10) * 10} м` : `${(meters / 1000).toLocaleString('ru-RU',{maximumFractionDigits:1})} км`;
      row.dataset.distanceMeters = String(meters);
      row.dataset.distanceLabel = label;
    }
    formatStore(row,shop);
    if (row.dataset.distanceLabel) row.append(document.createTextNode(` | ${row.dataset.distanceLabel}`));
    row.onclick = () => openShop(shop).catch(error => alert(error));
    results.append(row);
  }
  if (visible.length === 0) {
    const message = document.createElement('p');
    message.className = 'emptyState';
    message.textContent = 'Ничего не найдено. Измените запрос или сбросьте фильтры.';
    results.append(message);
    if (unloaded > 0) {
      const pending = document.createElement('p');
      pending.className = 'emptyState';
      pending.textContent = 'Часть карточек ещё не загружена.';
      results.append(pending);
    }
  }
  if (visible.length > shown.length) {
    const more = document.createElement('button');
    more.type = 'button';
    more.id = 'showMore';
    more.textContent = `Показать ещё (осталось ${visible.length - shown.length})`;
    more.onclick = () => { visibleCount = Math.min(visibleCount + 50, visible.length); render(); };
    results.append(more);
  }
  document.querySelector('#counts').textContent = `Найдено магазинов с подходящими предложениями: ${matched}, загружены, но подходящих нет: ${empty}, карточка ещё не загружена: ${unloaded}, предложений: ${totalOffers}`;
  document.querySelector('#panelCount b').textContent = matched;
  if (desktop) desktopSummary(matched,totalOffers,unloaded);
  if (map && map.getSource('shops')) {
    try {
      const source = map.getSource('shops');
      if (!source) return;
      source.setData({ type: 'FeatureCollection', features: shops.filter(shop => shop.lat != null && shop.lon != null && (shop.pending || (shop.loaded && shop.offer_count) || (!shop.loaded && document.querySelector('#unloaded').checked))).map(shop => {
    let color = colors[shop.chain] || '#888888';
    const discount = shop.max_discount ?? shop.max_discount_pct;
    if (document.querySelector('#color-mode').value === 'discount') color = discount == null ? '#888888' : discount >= 50 ? '#b21e38' : discount >= 25 ? '#ed8724' : '#4c9c65';
    color = String(shop.id)===selected ? '#50edaf' : storeColor(shop);
    return { type: 'Feature', id: shop.id, geometry: { type: 'Point', coordinates: [Number(shop.lon), Number(shop.lat)] }, properties: { id: String(shop.id), color, selected: String(shop.id) === selected } };
      }) });
      renderPrices();
    } catch (error) {
      console.error('Не удалось обновить точки на карте', error);
      const host = document.querySelector('#map');
      if (host) {
        host.replaceChildren();
        host.classList.add('map-unavailable');
        host.textContent = 'Карта недоступна. Список магазинов работает';
      }
      map = null;
      window.__map = null;
    }
  }
}

function distanceMeters(origin, shop) {
  const radians = value => value * Math.PI / 180;
  const dLat = radians(Number(shop.lat) - origin.lat), dLon = radians(Number(shop.lon) - origin.lon);
  const a = Math.sin(dLat/2)**2 + Math.cos(radians(origin.lat))*Math.cos(radians(Number(shop.lat)))*Math.sin(dLon/2)**2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

if (map) map.on('load', () => {
  map.addSource('shops', { type: 'geojson', cluster: false, data: { type: 'FeatureCollection', features: [] } });
  if(window.packedCity)portableMap('dark');
  map.addLayer({ id: 'shops', type: 'circle', source: 'shops', paint: { 'circle-radius': desktop ? ['interpolate', ['linear'], ['zoom'], 9, 2.5, 12, 5, 15, 8] : ['interpolate', ['linear'], ['zoom'], 9, 4, 12, 6, 15, 9], 'circle-color': ['get', 'color'], 'circle-stroke-color': ['case', ['get', 'selected'], '#111111', desktop ? '#ffffff' : '#0b131d'], 'circle-stroke-width': ['case', ['get', 'selected'], 3, desktop ? 1 : 1.5] } });
  if(desktop){
    map.setPaintProperty('shops','circle-radius',['interpolate',['linear'],['zoom'],9,3.5,12,5.5,15,8]);
    map.setPaintProperty('shops','circle-stroke-width',['step',['zoom'],0.5,11,0.9]);
    map.addLayer({id:'selectedStore',type:'circle',source:'shops',filter:['==',['get','selected'],true],
      paint:{'circle-radius':8,'circle-color':'#09141f','circle-opacity':0.35,'circle-stroke-width':2,'circle-stroke-color':'#50edaf'}});
  }
  render();
});
if (map) map.on('click', event => {
  if (!map.getLayer('shops')) return;
  const features = map.queryRenderedFeatures([[event.point.x - 6, event.point.y - 6], [event.point.x + 6, event.point.y + 6]], { layers: ['shops'] });
  const ids = [...new Set(features.map(feature => feature.properties.id))];
  const candidates = ids.map(id => shops.find(shop => String(shop.id) === id)).filter(Boolean);
  if (candidates.length > 1 && map.getZoom() < 15) {
    const nearest = candidates.map(shop => ({shop, point: map.project([Number(shop.lon), Number(shop.lat)])}))
      .sort((a,b) => Math.hypot(a.point.x-event.point.x,a.point.y-event.point.y)-Math.hypot(b.point.x-event.point.x,b.point.y-event.point.y))[0];
    if (nearest) { selectShop(nearest.shop); return; }
  }
  if (candidates.length === 1) { selectShop(candidates[0]); return; }
  if (candidates.length > 1) {
    const menu = document.createElement('div');
    for (const shop of candidates) {
      const button = document.createElement('button');
      button.style.minHeight = '44px'; button.style.fontSize = '15px';
      button.textContent = `${names[shop.chain] || shop.chain || 'Сеть не указана'} · ${shop.address || shop.hint || shop.id}`;
      button.onclick = () => { popup.remove(); selectShop(shop); };
      menu.append(button, document.createElement('br'));
    }
    const popup = new maplibregl.Popup().setLngLat(event.lngLat).setDOMContent(menu).addTo(map);
  }
});

async function load(initial = false) {
  const number = ++requestNumber;
  if(desktop) document.body.classList.add('searching');
  if (searchController) searchController.abort();
  searchController = new AbortController();
  const params = buildParams();
  let response,data;
  try {
    if(cityMode){
      if(!cityIndex)return;
      data=citySearch(params);
      response={ok:true};
    }else response = await AlcoData.request('/api/search?' + params, { signal: searchController.signal });
    if(response.ok && !cityMode){
      data=await response.json();
      if(desktop && !data.facets)await legacySearch(data,params);
    }
  } catch (error) {
    if (number !== requestNumber || error.name === 'AbortError') return;
    throw error;
  } finally {
    if(number===requestNumber)document.body.classList.remove('searching');
  }
  if (number !== requestNumber) return;
  if (!response.ok) { let message = `Ошибка ${response.status}`; try { message = (await response.json()).error || message; } catch {} document.querySelector('#error').textContent = message; return; }
  document.querySelector('#error').textContent = '';
  shops = data.shops;
  updateFacets(data.facets);
  if (desktop) results.scrollTop = 0;
  currentRunId = data.run_id;
  currentSnapshotAt = data.snapshot_at;
  syncStamp();
  visibleCount = 50;
  selected = null;
  document.querySelector('#coverage').textContent = 'Выгрузка: ' + (data.snapshot_at ? new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(data.snapshot_at)) : 'нет данных') + '; карточек загружено ' + (data.coverage?.loaded ?? 0) + ' из ' + (data.coverage?.total ?? 0);
  if (initial || !document.querySelector('#chains input')) {
    const chains = [...new Set(shops.map(shop => shop.chain).filter(Boolean))].sort();
    if(desktop)for(const chain of Object.keys(names))if(!chains.includes(chain))chains.push(chain);
    for (const chain of chains) {
      const label = document.createElement('label'), input = document.createElement('input');
      input.type = 'checkbox'; input.name = 'chain'; input.value = chain;
      label.append(input, ' ' + (names[chain] || chain));
      document.querySelector('#chains').append(label);
    }
  }
  renderChips(params);
  render();
}

function buildParams() {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(form)) if (String(value).trim()) params.append(key, String(value).trim());
  if (document.querySelector('#bboxEnabled').checked) {
    if (!map) return params;
    const b = map.getBounds();
    params.set('bbox', [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].join(','));
  }
  return params;
}
function renderChips(params) {
  const host = document.querySelector('#chips'); host.replaceChildren();
  const labels = {q:'Поиск',min_discount:'Скидка от',max_discount:'Скидка до',min_price:'Цена от',max_price:'Цена до',vol_min:'Объём от, мл',vol_max:'Объём до, мл',abv_min:'Крепость от',abv_max:'Крепость до',ppl_max:'Цена за литр до',sort:'Сортировка',bbox:'В границах карты'};
  for (const [key,value] of params) {
    if(desktop && (['bbox','chain','sort','q'].includes(key)||Object.hasOwn(facetNames,key))) continue;
    const chip=document.createElement('span'); chip.className='chip';
    if (facetNames[key]) chip.dataset.facetName = facetNames[key];
    const title=key==='chain' ? (names[value]||value) : `${labels[key]||key}: ${key==='sort'?({min_price:'минимальная цена',price_per_liter:'цена за литр',max_discount:'скидка'}[value]||value):value}`;
    chip.append(document.createTextNode(title+' ')); const remove=document.createElement('button'); remove.type='button'; remove.textContent='×'; remove.setAttribute('aria-label','Снять фильтр '+title);
    if (facetNames[key]) chip.firstChild.textContent = `${facetNames[key]}: ${value} `;
    remove.onclick=()=>{ if(Object.hasOwn(facetNames,key)){chosenFacets[key].delete(value);applyFacets();} else if(key==='chain'){const c=form.querySelector(`[name="chain"][value="${CSS.escape(value)}"]`);if(c)c.checked=false;} else if(key==='bbox') document.querySelector('#bboxEnabled').checked=false; else {const input=form.elements.namedItem(key);if(input)input.value='';} if(!Object.hasOwn(facetNames,key))load().catch(e=>{if(e.name!=='AbortError')throw e;}); }; chip.append(remove);host.append(chip);
  }
}

document.querySelector('#color-mode').onchange = ()=>{document.body.classList.toggle('discountMode',$('#color-mode').value==='discount');render()};
document.querySelector('#unloaded').onchange = render;
form.onsubmit = event => { event.preventDefault(); load().catch(error => { if (error.name !== 'AbortError') document.querySelector('#error').textContent = error.message; }); };
form.onreset = () => setTimeout(() => { document.querySelector('#bboxEnabled').checked=false; load().catch(error => { if (error.name !== 'AbortError') document.querySelector('#error').textContent = error.message; }); }, 0);
document.querySelector('#bboxEnabled').onchange=()=>load().catch(()=>{});
if (map) map.on('moveend',()=>{ renderPrices(); if(movingFromRow){movingFromRow=false;return;} if(document.querySelector('#bboxEnabled').checked){clearTimeout(mapTimer);mapTimer=setTimeout(()=>load().catch(()=>{}),300);} });
document.querySelectorAll('[data-volume]').forEach(button=>button.onclick=()=>{const v=Number(button.dataset.volume);form.elements.vol_min.value=v;form.elements.vol_max.value=v;});
form.querySelectorAll('input[type="number"],input[type="checkbox"],select').forEach(input=>input.addEventListener('change',()=>{
  if(input.name==='sort' && nearbyPoint){nearbyPoint=null;userMarker?.remove();userMarker=null;nearbyButton.setAttribute('aria-pressed','false');nearbyStatus.textContent='';render();}
  load().catch(error=>{if(error.name!=='AbortError')document.querySelector('#error').textContent=error.message;});
}));
const query = form.querySelector('[name=q]');
const clear = document.createElement('button');
clear.type = 'button'; clear.id = 'clearQuery'; clear.setAttribute('aria-label', 'Очистить поиск'); clear.textContent = '×';
const queryWrap = document.createElement('span'); queryWrap.className = 'query-wrap';
query.parentNode.insertBefore(queryWrap, query); queryWrap.append(query, clear);
clear.onclick = () => { query.value = ''; load().catch(error => { if (error.name !== 'AbortError') alert(error); }); query.focus(); };
query.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); form.requestSubmit(); } });
let queryTimer;
query.oninput = () => { clearTimeout(queryTimer); clear.hidden = !query.value; queryTimer = setTimeout(() => load().catch(error => { if (error.name !== 'AbortError') document.querySelector('#error').textContent = error.message; }), 320); };
form.addEventListener('submit', () => clearTimeout(queryTimer));
initCatalog();
if (desktop) initDesktop();
if(!cityMode)load(true).catch(error => { document.querySelector('#error').textContent = error.message; });

function moscowTime(value) {
  return value ? new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : 'нет данных';
}
function stopUpdatePolling() { clearTimeout(updateTimer); updateTimer = null; }
function scheduleUpdatePolling() {
  stopUpdatePolling();
  if (updateKnownState === 'running' && !document.hidden) updateTimer = setTimeout(refreshUpdateStatus, 3000);
}
async function refreshUpdateStatus() {
  if (document.hidden) { stopUpdatePolling(); return; }
  try {
    const response = await AlcoData.request('/api/update/status');
    const data = await response.json();
    const status = document.querySelector('#updateStatus');
    updateKnownState = data.state;
    document.querySelector('#resumeUpdate').hidden = !data.can_resume;
    syncStamp(data.last_success_at);
    document.querySelector('#updateErrors').textContent = data.errors ? `Ошибок загрузки: ${data.errors}` : '';
    if (data.state === 'running') status.textContent = `Идёт: ${data.stage || 'обновление'}, ${data.loaded || 0} из ${data.total || 0}`;
    else if (data.state === 'failed') status.textContent = 'Ошибка: ' + (data.message || 'неизвестная ошибка');
    else if (data.state === 'done') status.textContent = 'Готово';
    else status.textContent = 'Простаивает';
    if (data.state === 'done' && updatePreviousState === 'running') {
      try {
        const check = await AlcoData.request('/api/search?' + buildParams());
        const fresh = await check.json();
        if (fresh.run_id !== currentRunId || fresh.snapshot_at !== currentSnapshotAt) {
          await load();
          document.querySelector('#updateStatus').textContent = 'Данные обновлены';
        }
      } catch (error) { document.querySelector('#error').textContent = error.message; }
    }
  } catch (error) {
    document.querySelector('#updateStatus').textContent = 'Ошибка: ' + error.message;
  }
  updatePreviousState = updateKnownState;
  scheduleUpdatePolling();
}
async function startUpdate(resume = false) {
  if (!resume && !confirm('Запустить загрузку? Нагрузка на сайт — до 1 запроса/с.')) return;
  try {
    const body = resume ? { rate: 1, resume: true } : { rate: 1 };
    const response = await AlcoData.request('/api/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) document.querySelector('#updateStatus').textContent = `Ошибка: ${data.error || `HTTP ${response.status}`}`;
    await refreshUpdateStatus();
  } catch (error) { document.querySelector('#updateStatus').textContent = 'Ошибка: ' + error.message; }
}
document.querySelector('#startUpdate').onclick = () => startUpdate(false);
document.querySelector('#resumeUpdate').onclick = () => startUpdate(true);
if(cityMode)bootCity().catch(cityError);
else {
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopUpdatePolling(); else refreshUpdateStatus(); });
  refreshUpdateStatus();
}
