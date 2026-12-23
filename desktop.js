const wide = matchMedia('(min-width:701px)');
const desktop = wide.matches;
wide.addEventListener('change', () => location.reload());
const $ = selector => document.querySelector(selector);
const money = v => v == null ? '—' : Number(v).toLocaleString('ru-RU',{maximumFractionDigits:2});
const palette = {'5ka':'#ff676b',magnit:'#ff941f',lenta:'#429aff',kb:'#36b96b'};
function storeColor(s){
  if($('#color-mode').value==='discount') return s.max_discount==null?'#9099a8':s.max_discount>=50?'#b780ff':s.max_discount>=25?'#ffad52':'#55cc98';
  return palette[s.chain] || '#9099a8';
}

// Recolour the existing raster only. MapLibre draws points above it in their original colours.
function darkTiles(){
  maplibregl.addProtocol('night',async ({url},controller)=>{
    const response=await fetch(url.replace('night://','https://'),{signal:controller.signal});
    if(!response.ok) throw Error('OSM '+response.status);
    const blob=await response.blob();
    const tile=await createImageBitmap(blob);
    const canvas=document.createElement('canvas');
    canvas.width=tile.width;
    canvas.height=tile.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(tile,0,0);
    tile.close();
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    const a=pixels.data;
    for(let i=0;i<a.length;i+=4){
      const r=a[i],g=a[i+1],b=a[i+2];
      const inv=Math.max(0,236-(r*.3+g*.55+b*.15));
      let shade=inv*.87;
      let rgb;
      if(g>r+9 && g>b+9) rgb=[13+inv*.12,24+inv*.25,24+inv*.23];
      else if(b>r+19 && g>r+12) rgb=[7+inv*.08,26+inv*.25,43+inv*.34];
      else {
        if(r>g+15 && r>b+20) shade=44+inv*.34;
        if(Math.min(r,g,b)>249) shade=21;
        rgb=[10+shade,14+shade,19+shade];
      }
      a[i]=rgb[0]; a[i+1]=rgb[1]; a[i+2]=rgb[2];
    }
    ctx.putImageData(pixels,0,0);
    const image=await new Promise(resolve=>canvas.toBlob(resolve));
    return {data:await image.arrayBuffer()};
  });
  return 'night://tile.openstreetmap.org/{z}/{x}/{y}.png';
}

function icon(path){
  return '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
}
function part(parent,tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  if(text!=null) node.textContent=text;
  parent.append(node);
  return node;
}
function formatStore(row,s){
  row.replaceChildren();
  const badge=part(row,'span','badge '+(s.chain==='5ka'?'five':s.chain),({'5ka':'5',magnit:'М',lenta:'✹',kb:'К'})[s.chain]||'•');
  badge.setAttribute('aria-hidden','true');
  const info=part(row,'span','storeInfo');
  part(info,'strong','',names[s.chain]||s.chain||'Магазин');
  const address=shopAddress(s);
  part(info,'small','',String(address).replace(/,? Дом /i,', '));
  const offer=s.sort_offer||s.min_offer;
  if(offer) part(info,'small','',`${offer.volume_ml==null?'Объём не указан':`${offer.volume_ml} мл`} · ${offer.name||'Товар не указан'}`);
  const price=part(row,'span','price');
  part(price,'strong','',offer?.price==null?'Цена не указана':`${money(offer.price)} ₽`);
  if(form.elements.sort.value==='price_per_liter' && offer?.price_per_liter!=null) part(price,'small','',`${money(offer.price_per_liter)} ₽/л`);
  if(offer?.discount_pct) part(price,'small','',`скидка ${offer.discount_pct}%`);
  row.title=address+' · Предложений: '+s.offer_count;
}
function orderStores(list){
  if (typeof nearbyPoint !== 'undefined' && nearbyPoint && !form.elements.sort.value) {
    list.sort((a,b) => distanceMeters(nearbyPoint,a) - distanceMeters(nearbyPoint,b));
    return;
  }
  const key={min_price:'min_price',price_per_liter:'min_price_per_liter',max_discount:'max_discount'}[form.elements.sort.value];
  const sortKey=key||'min_price';
  list.sort((a,b)=>a[sortKey]==null?Number(b[sortKey]!=null):b[sortKey]==null?-1:(a[sortKey]-b[sortKey])*(sortKey==='max_discount'?-1:1));
  if(selected){
    const index=list.findIndex(s=>String(s.id)===selected);
    if(index>=visibleCount) list.unshift(...list.splice(index,1));
  }
}
function focusStore(s){
  if(map && s.lon!=null && s.lat!=null){
    const point=[+s.lon,+s.lat];
    if(!map.getBounds().contains(point) || !$('#bboxEnabled').checked){
      movingFromRow=true;
      map.easeTo({center:point,duration:350});
    }
  }
  results.querySelector('.selected')?.scrollIntoView({block:'center'});
}
let labels=[];
function drawPrices(){
  labels.forEach(marker=>marker.remove());
  labels=[];
  if(!map || !map.getLayer('shops'))return;
  const w=map.getContainer().clientWidth,h=map.getContainer().clientHeight;
  const busy=[];
  const candidates=shops.filter(s=>s.loaded&&s.offer_count&&s.min_price!=null&&s.lat!=null&&s.lon!=null);
  const prices=new Set();
  if(form.elements.sort.value)orderStores(candidates);
  else candidates.sort((a,b)=>a.min_price-b.min_price);
  const chosen=candidates.find(s=>String(s.id)===selected);
  if(chosen)candidates.unshift(chosen);
  const zoom=map.getZoom();
  const gapX=zoom<11?200:135,gapY=zoom<11?150:85;
  for(const s of candidates){
    if(prices.size>=8)break;
    const price=money(s.min_price);
    if(prices.has(price))continue;
    const pos=[+s.lon,+s.lat];
    const {x,y}=map.project(pos);
    if(x<60 || x>w-60 || y<58 || y>h-32 || (x>w-380 && y<145) || (x>w-110&&y>h-200))continue;
    if(busy.some(p=>Math.abs(p.x-x)<gapX && Math.abs(p.y-y)<gapY))continue;
    busy.push({x,y});
    prices.add(price);
    const el=document.createElement('button');
    el.className='mapPrice'+(s===chosen?' picked':'');
    el.style.setProperty('--dot',storeColor(s));
    el.title=s.address||names[s.chain];
    el.textContent='от '+money(s.min_price)+' ₽';
    el.onclick=e=>{e.stopPropagation();selectShop(s)};
    labels.push(new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-10]}).setLngLat(pos).addTo(map));
  }
}
function desktopSummary(n,total,unloaded){
  $('#matchCount').textContent=money(n);
  $('#summary').title='Предложений: '+money(total)+' · Не загружено: '+unloaded;
  $('#sortList').value=form.elements.sort.value;
  $('#desktopStamp').textContent=currentSnapshotAt?'Обновлено '+new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'}).format(new Date(currentSnapshotAt)):shops.length?'Нет данных':'Загрузка…';
  $('#desktopStamp').title=$('#coverage').textContent;
  if(!n)part(results,'p','empty','В загруженных карточках совпадений нет. Попробуйте изменить запрос или фильтры.');
  document.querySelectorAll('.net').forEach(button=>{
    const checked=[...form.querySelectorAll('[name=chain]:checked')];
    button.disabled=!form.querySelector('[name=chain][value="'+button.dataset.key+'"]');
    button.classList.toggle('muted',checked.length>0&&!checked.some(c=>c.value===button.dataset.key));
    button.setAttribute('aria-pressed',String(checked.some(c=>c.value===button.dataset.key)));
  });
  $('#resetAll').hidden=!$('#chips').children.length&&!query.value&&!form.querySelector('[name=chain]:checked,.facetValue')&&!$('#bboxEnabled').checked&&!form.elements.sort.value;
  $('#clearQuery').hidden=!query.value;
  drawPrices();
}
function initDesktop(){
  const panel=$('#panel'),advanced=$('#advanced'),update=$('#updatePanel');
  const chevron=icon('<path d="m6 9 6 6 6-6"/>');
  $('h1').innerHTML=icon('<path d="M3 12 12 3h7a2 2 0 0 1 2 2v7l-9 9a3 3 0 0 1-4 0l-5-5a3 3 0 0 1 0-4Z"/><circle cx="16" cy="8" r="1.6"/>')+'Карта скидок<span>Москва</span>';
  cityHeading();
  query.placeholder='Поиск по названию товара';
  queryWrap.insertAdjacentHTML('afterbegin',icon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>'));
  queryWrap.insertAdjacentHTML('afterend','<div id="tools"><button type="button" data-focus="all">'+icon('<path d="M3 7h3m4 0h11M3 17h11m4 0h3"/><circle cx="8" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>')+'Фильтры</button><button type="button" data-focus="min_price">Цена '+chevron+'</button><button type="button" data-focus="min_discount">Скидка '+chevron+'</button></div><div id="nets"></div>');
  for(const key of ['5ka','magnit','lenta','kb']){
    const b=part($('#nets'),'button','net',names[key]);
    b.type='button'; b.dataset.key=key; b.style.setProperty('--dot',palette[key]);
    b.onclick=()=>{
      const input=form.querySelector('[name=chain][value="'+key+'"]');
      input.checked=!input.checked;
      form.requestSubmit();
    };
  }
  advanced.append($('#unloaded').parentNode);
  $('.actions').remove();
  const grid=part(advanced,'div','filterGrid');
  for(const node of [...advanced.children]){
    if(node!==grid && node.tagName!=='SUMMARY')grid.append(node);
  }
  advanced.open=false;
  const filterToggle=$('[data-focus=all]');
  advanced.ontoggle=()=>filterToggle.setAttribute('aria-expanded',String(advanced.open));
  filterToggle.setAttribute('aria-controls','advanced');
  filterToggle.setAttribute('aria-expanded','false');
  $('#nets').after(advanced);
  const reset=part($('#bboxLabel').parentNode,'button','', 'Сбросить');
  reset.id='resetAll';
  $('#bboxLabel').after(reset);
  reset.onclick=()=>form.reset();
  legend.replaceChildren($('#color-mode').parentNode);
  legend.id='modeBox';
  legend.querySelector('label').firstChild.remove();
  legend.insertAdjacentHTML('afterbegin',icon('<path d="M2 7 12 2l10 5-10 5Zm0 5 10 5 10-5M2 17l10 5 10-5"/>'));
  $('#color-mode').setAttribute('aria-label','Окраска точек');
  document.body.append(legend);
  legend.insertAdjacentHTML('beforeend','<div class="discountKey"><span>до 25%</span><span>25–49%</span><span>от 50%</span></div>');
  if(map){
    const base=part(legend,'select','base');
    base.setAttribute('aria-label','Подложка');
    base.add(new Option('Тёмный OSM','night'));
    base.add(new Option('Светлый OSM','https'));
    base.onchange=()=>{
      if(window.packedCity)return portableMap(base.value==='night'?'dark':'positron');
      const source=map.getSource('osm');
      source.setTiles([base.value+'://tile.openstreetmap.org/{z}/{x}/{y}.png']);
    };
    base.disabled=!map.getSource('osm');
    map.on('load',()=>base.disabled=false);
  }
  $('#results').insertAdjacentHTML('beforebegin','<div id="summary"><strong>Магазины</strong><span id="matchCount">…</span><select id="sortList" aria-label="Сортировка"><option value="">Сортировка</option><option value="min_price">По цене ↑</option><option value="price_per_liter">По ₽/л ↑</option><option value="max_discount">По скидке ↓</option></select></div>');
  $('#sortList').onchange=e=>{form.elements.sort.value=e.target.value;form.requestSubmit()};
  panel.insertAdjacentHTML('beforeend','<button id="dataButton" type="button" title="Управление обновлением"><span id="desktopStamp">Загрузка…</span>'+icon('<path d="M20 5v5h-5M4 19v-5h5M4 9a8 8 0 0 1 16 1M4 14a8 8 0 0 0 16 1"/>')+'</button>');
  update.append($('#coverage'));
  update.hidden=true;
  const hide=()=>{update.hidden=true};
  $('#dataButton').onclick=()=>{update.hidden=!update.hidden};
  document.querySelectorAll('[data-focus]').forEach(btn=>btn.onclick=()=>{
    update.hidden=true;
    advanced.open=btn.dataset.focus!=='all'||!advanced.open;
    if(advanced.open){
      advanced.scrollTop=0;
      form.elements.namedItem(btn.dataset.focus)?.focus();
    }
  });
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#tools,#advanced,#updatePanel,#dataButton'))hide()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()});
  form.addEventListener('submit',hide);
  form.addEventListener('reset',hide);
  form.addEventListener('invalid',()=>advanced.open=true,true);
  form.querySelectorAll('[data-volume]').forEach(b=>b.addEventListener('click',()=>load()));
  let timer;
  query.oninput=()=>{clearTimeout(timer);clear.hidden=!query.value;timer=setTimeout(()=>load().catch(e=>$('#error').textContent=e.message),320)};
  form.addEventListener('submit',()=>clearTimeout(timer));
  $('#close').textContent='×';
  $('#close').setAttribute('aria-label','Закрыть');
  if(map){
    map.on('moveend',drawPrices);
    map.on('resize',drawPrices);
    map.on('mouseenter','shops',()=>map.getCanvas().style.cursor='pointer');
    map.on('mouseleave','shops',()=>map.getCanvas().style.cursor='');
    const home=part(document.body,'button','home');
    home.innerHTML=icon('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>');
    home.title='Показать город';
    home.onclick=cityHome;
  }
}
