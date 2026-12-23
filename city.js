const cityMode=!!(window.cityService||window.packedCity);
let mapVersion=0;
async function portableMap(style){
  const version=++mapVersion;
  const warning=()=>{
    if(!$('#tileStatus'))part($('#map'),'div','tileStatus','Подложка недоступна · точки и поиск работают').id='tileStatus';
  };
  try{
    const r=await fetch('https://tiles.openfreemap.org/styles/'+style);
    if(!r.ok)throw Error('style');
    const spec=await r.json();
    if(version!==mapVersion)return;
    $('#tileStatus')?.remove();
    if(!map.getSource('openmaptiles')){
      map.addSource('openmaptiles',{type:'vector',url:'https://tiles.openfreemap.org/planet',
        attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> © OpenMapTiles © OpenStreetMap contributors'});
      map.on('error',e=>{if(e.sourceId==='openmaptiles')warning()});
    }
    for(const layer of map.getStyle().layers)if(layer.id.startsWith('base-'))map.removeLayer(layer.id);
    for(const layer of spec.layers){
      if(layer.type!=='background'&&layer.source!=='openmaptiles')continue;
      if(layer.type==='fill-extrusion')continue;
      if(layer.type==='symbol'){
        if(!layer.layout?.['text-field'])continue;
        delete layer.layout['icon-image'];
        if(layer['source-layer']!=='transportation_name'||!layer.id.includes('shield')){
          layer.layout['text-field']=['coalesce',['get','name:ru'],['get','name'],['get','name:latin']];
        }
      }
      if(layer.paint)delete layer.paint['fill-pattern'];
      map.addLayer({...layer,id:'base-'+layer.id},'shops');
    }
  }catch{warning()}
}
let cityIndex=null,cityCode='',cityList={},generation=0,pollTimer,cityVersion='',lastSuccess=null;
function shopAddress(s){
  return String(s.address||s.hint||('Магазин '+s.id)).replace(/,?\s+(?:дом|д\.)\s*/i,', ');
}
function syncStamp(stamp){
  if(stamp!==undefined)lastSuccess=stamp;
  const time=currentSnapshotAt||lastSuccess;
  $('#updateLastSuccess').textContent=time?'Данные на '+moscowTime(time)+' МСК':'Выгрузка ещё не завершена';
}
function localCard(s){
  const offers=(s.matches||[]).map(([id,price,discount_pct,volume_ml,abv_min,abv_max,price_per_liter])=>({
    ...cityIndex.products[id],price,discount_pct,volume_ml,abv_min,abv_max,price_per_liter
  }));
  const key={min_price:'price',max_discount:'discount_pct',price_per_liter:'price_per_liter'}[form.elements.sort.value];
  if(key)offers.sort((a,b)=>a[key]==null?Number(b[key]!=null):b[key]==null?-1:(a[key]-b[key])*(key==='discount_pct'?-1:1));
  return {...s,offers};
}
function citySearch(params){
  const box=params.get('bbox')?.split(',').map(Number);
  const chains=params.getAll('chain');
  const locations=cityIndex.locations;
  const rows=locations.filter(s=>(!chains.length||chains.includes(s.chain))&&
    (!box||(s.lat>=box[0]&&s.lat<=box[2]&&s.lon>=box[1]&&s.lon<=box[3])))
    .map(s=>({...s,offer_count:cityIndex.shops[s.id].length,matches:[]}));
  const data={shops:rows,run_id:cityIndex.code,snapshot_at:cityIndex.stamp,
    coverage:{total:locations.length,loaded:locations.filter(s=>s.loaded).length}};
  filterIndex(data,params,cityIndex);
  if(cityIndex.partial&&!params.get('q'))for(const s of data.shops)if(!s.offer_count)s.pending=true;
  return data;
}
function cityHome(){
  if(!map)return;
  if(!cityIndex||cityCode==='moskva')return map.easeTo({center:[37.62,55.75],zoom:10,duration:200});
  const bounds=new maplibregl.LngLatBounds();
  for(const s of cityIndex.locations)bounds.extend([s.lon,s.lat]);
  if(!bounds.isEmpty())map.fitBounds(bounds,{maxZoom:14,padding:55,duration:0});
}
function cityError(e){
  $('#error').textContent='Ошибка загрузки: '+e.message;
  $('#updateStatus').textContent=e.message;
  $('#cityStatus').textContent=e.message;
  $('#cityStatus').hidden=false;
  $('#startUpdate').disabled=false;
  $('#stamp').textContent='Ошибка · повторить загрузку';
}
async function decodeCity(bytes){
  const stream=new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}
async function installCity(data){
  const first=!cityIndex;
  cityIndex=data;
  cityCode=data.code;
  const date=data.stamp?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(data.stamp)):'нет данных';
  const priceStamp=$('#priceStamp');
  if(priceStamp)priceStamp.textContent='Цены на '+date+' · 18+';
  document.title=data.name+' · Карта скидок';
  $('#chooseCity').textContent=data.name+(window.packedCity?'':' ▾');
  $('#chooseCity').title=data.name;
  if(first){
    $('#chains').replaceChildren();
    $('#bboxEnabled').checked=false;
    cityHome();
  }
  await load(first);
}
async function openCity(code,force=false){
  if(!Object.hasOwn(cityList,code))return;
  clearTimeout(pollTimer);
  const token=++generation;
  $('#cityStatus').hidden=true;
  if(code!==cityCode){
    cityIndex=null;currentSnapshotAt=null;lastSuccess=null;
    cityCode=code;shops=[];selected=null;
    $('#card').close();
    form.reset();
    $('#chooseCity').textContent=cityList[code]+' ▾';
    $('#coverage').textContent='';
    $('#error').textContent='';
    render();
  }
  cityVersion='';
  $('#startUpdate').disabled=true;
  $('#cityExport').hidden=true;
  $('#stamp').textContent='Загрузка · '+cityList[code];
  try{localStorage.setItem('alco-city',code)}catch{}
  const read=async(first)=>{
    if(first) await window.AlcoData.openCity(code, {force});
    const state=await window.AlcoData.getProgress(code);
    if(token!==generation)return;
    if(state.state==='failed')throw Error(state.error||'Не удалось подготовить данные города');
    if(state.state==='unavailable')throw Error('Город недоступен');
    if(state.state!=='ready'){
      let message='Готовим данные города…';
      if(state.shops_found>0 && !(cityIndex && !cityIndex.partial)){
        message='Готовим цены… магазинов: '+state.shops_found;
        try{
          const data=await window.AlcoData.getSnapshot(code,part=>{if(token===generation&&part.code===code)installCity(part)});
          if(token!==generation)return;
          if(data.code!==code)throw Error('Выгрузка другого города');
          await installCity(data);
        }catch(error){
          if(token!==generation)return;
          message='Ошибка загрузки цен: '+error.message;
        }
      }
      $('#cityStatus').textContent=message;
      $('#cityStatus').hidden=false;
      $('#stamp').textContent='Готовим данные города…';
      $('#updateStatus').textContent='Готовим данные города…';
      pollTimer=setTimeout(()=>read(false).catch(error=>{if(token===generation)cityError(error)}),3000);
      return;
    }
    const version=state.version||code;
    if(version!==cityVersion){
      const data=await window.AlcoData.getSnapshot(code);
      if(token!==generation)return;
      if(data.code!==code)throw Error('Выгрузка другого города');
      await installCity(data);
      cityVersion=version;
    }
    if(token!==generation)return;
    $('#cityStatus').hidden=true;
    $('#updateStatus').textContent=state.total?'Загрузка · '+state.loaded+' / '+state.total:'Загружено';
    $('#cityExport').hidden=true;
    $('#startUpdate').disabled=true;
    $('#startUpdate').textContent='Снимок данных';
  };
  await read(true);
}
function cityHeading(){
  const place=desktop?$('h1 span'):$('#panelHandle');
  const btn=document.createElement('button');
  btn.id='chooseCity';btn.type='button';btn.textContent='Москва ▾';
  if(desktop)place.replaceWith(btn);else place.after(btn);
  const stamp=document.createElement('span');
  stamp.id='priceStamp';
  stamp.textContent='Цены на нет данных · 18+';
  btn.after(stamp);
  if(!cityMode) btn.disabled=true;
}
async function bootCity(){
  if(!desktop)cityHeading();
  $('#resumeUpdate').hidden=true;
  const status=$('#updatePanel');
  const source=part(status,'a','origin','Источник · alkogolikam.ru · 18+');
  source.href='https://alkogolikam.ru/';source.target='_blank';source.rel='noopener';
  part(status,'p','','Данные могут быть неполными; цены и наличие могут измениться.');
  if(window.packedCity){
    $('#chooseCity').disabled=true;
    $('#startUpdate').hidden=true;
    $('#updateTitle').textContent='О файле';
    $('#updateStatus').textContent='Сохранённая копия города. Цены могут измениться.';
    return installCity(await decodeCity(Uint8Array.from(atob(window.packedCity),c=>c.charCodeAt(0))));
  }
  if(window.cityService){$('#startUpdate').hidden=true;$('#updateStatus').hidden=true;}
  const exportLink=part($('#dataButton').parentNode,'a','exportLink','↓ HTML');
  exportLink.title='Скачать выбранный город одним HTML-файлом';
  const bottom=part($('#dataButton').parentNode,'div','cityBottom');
  bottom.append($('#dataButton'),exportLink);
  exportLink.id='cityExport';exportLink.hidden=true;
  const picker=part(document.body,'dialog','cities');
  picker.innerHTML='<header><b>Выберите город</b><button aria-label="Закрыть">×</button></header><input type="search" placeholder="Поиск города" aria-label="Поиск города"><div class="cityList"></div>';
  const input=picker.querySelector('input');
  function list(){
    const host=picker.querySelector('.cityList');
    host.replaceChildren();
    const norm=s=>s.toLowerCase().replaceAll('ё','е');
    for(const [code,name] of Object.entries(cityList)){
      if(!norm(name).includes(norm(input.value.trim())))continue;
      const btn=part(host,'button',code===cityCode?'active':'',name);
      btn.onclick=()=>{picker.close();if(code!==cityCode)openCity(code).catch(cityError)};
    }
    if(!host.children.length)part(host,'p','','Город не найден');
  }
  input.oninput=list;
  input.onkeydown=e=>{if(e.key==='Enter')picker.querySelector('.cityList button')?.click()};
  picker.querySelector('header button').onclick=()=>picker.close();
  $('#chooseCity').onclick=()=>{list();picker.showModal();input.focus();input.select()};
  $('#startUpdate').onclick=()=>{
    if(confirm('Загрузить данные города заново? До 1 запроса в секунду.'))openCity(cityCode,true).catch(cityError);
  };
  cityList=Object.fromEntries((await window.AlcoData.getCities()).map(city=>[city.code,city.name]));
  let code='moskva';
  try{code=localStorage.getItem('alco-city')||code}catch{}
  await openCity(Object.hasOwn(cityList,code)?code:'moskva');
  if(location.search==='?choose=1')$('#chooseCity').click();
}
