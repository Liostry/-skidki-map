const facetNames={kind:'Вид напитка',brand:'Марка',country:'Страна',color:'Цвет вина',sugar:'Сахар',age:'Выдержка'};
const chosenFacets=Object.fromEntries(Object.keys(facetNames).map(key=>[key,new Set()]));
const unknown='Не определено';
let facetData={},activeFacet=null;
const kindHue={'Вино':338,'Игристое вино':47,'Виски':27,'Водка':202,'Коньяк':15,'Пиво':40,'Пивной напиток':76,'Сидр':101,'Джин':176,'Ликёр':283,'Ром':6,'Настойка':310,'Медовуха':56,'Коктейль':255,'Бренди':22,'Аперитив':351,'Другой напиток':224,'Спиртной напиток':187,'Текила':146,'Бальзам':124,'Портвейн':329,'Кальвадос':85,'Соджу':163,'Чача':240,'Пуаре':114,'Вермут':298,'Херес':32,'Граппа':264,'Плодовая продукция':132,'Винный напиток':318,'Самбука':192,'Арманьяк':10,'Набор':213};
function initCatalog(){
  const kindBar=part(form,'div','kindBar');
  queryWrap.after(kindBar);
  const bar=part(form,'div','facetBar');
  $('#advanced').append(bar);
  for(const [key,name] of Object.entries(facetNames)){
    const b=part(bar,'button','facetBtn',name);
    b.type='button'; b.dataset.facet=key;
    b.setAttribute('aria-expanded','false');
    b.onclick=()=>openFacet(key);
  }
  document.querySelector('[data-facet=kind]').classList.add('kindMain');
  $('#advanced').querySelector('summary').textContent='Другие фильтры';
  const popup=part(document.body,'section','facetPopup');
  popup.hidden=true;
  popup.innerHTML='<header><b></b><button aria-label="Закрыть">×</button></header><input type="search" aria-label="Поиск по значениям"><div class="facetOptions"></div><footer><button>Очистить</button><button>Готово</button></footer><small>Числа — предложения. Значения определены по названию товара и могут быть неточными.</small>';
  $('.facetPopup header button').onclick=closeFacet;
  $('.facetPopup footer button:last-child').onclick=closeFacet;
  $('.facetPopup footer button:first-child').onclick=()=>{chosenFacets[activeFacet].clear();applyFacets()};
  $('.facetPopup input').oninput=renderOptions;
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeFacet()});
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('.facetPopup,.facetBar'))closeFacet()});
  form.addEventListener('reset',()=>{
    for(const set of Object.values(chosenFacets))set.clear();
    syncInputs();
    closeFacet();
  });
}
function closeFacet(){
  $('.facetPopup').hidden=true;
  document.querySelectorAll('.facetBtn').forEach(b=>b.setAttribute('aria-expanded','false'));
  activeFacet=null;
}
function openFacet(key){
  if(activeFacet===key)return closeFacet();
  closeFacet();
  activeFacet=key;
  document.querySelector('[data-facet='+key+']').setAttribute('aria-expanded','true');
  $('.facetPopup').hidden=false;
  $('.facetPopup b').textContent=facetNames[key];
  const input=$('.facetPopup input');
  input.value=''; input.placeholder='Поиск · '+facetNames[key].toLowerCase();
  renderOptions();
  $('.facetOptions').scrollTop=0;
  if(desktop)input.focus();
}
function syncInputs(){
  form.querySelectorAll('.facetValue').forEach(n=>n.remove());
  for(const [key,set] of Object.entries(chosenFacets)){
    for(const value of set){
      const input=part(form,'input','facetValue');
      input.type='hidden';input.name=key;input.value=value;
    }
  }
}
function applyFacets(){
  syncInputs();
  form.requestSubmit();
}
function updateFacets(data){
  facetData=data||{};
  for(const [key,name] of Object.entries(facetNames)){
    const button=document.querySelector('[data-facet='+key+']');
    const set=chosenFacets[key];
    button.hidden=!set.size && !['kind','brand','country'].includes(key) && !Object.keys(facetData[key]||{}).some(s=>s!==unknown);
    button.classList.toggle('hasValue',!!set.size);
    button.textContent=set.size===1?[...set][0]:name+(set.size?' · '+set.size:'');
    button.title=name+(set.size?' — '+[...set].join(', '):'');
    button.disabled=!data;
  }
  renderKinds();
  if(activeFacet)renderOptions();
}
function renderKinds(){
  const host=$('.kindBar');
  if(!host)return;
  const counts=facetData.kind||{},set=chosenFacets.kind;
  const all=Object.keys(counts).filter(v=>v!==unknown).sort((a,b)=>Number(set.has(b))-Number(set.has(a))||(counts[b]||0)-(counts[a]||0));
  const desktop=matchMedia('(min-width:701px)').matches;
  const expanded=host.classList.contains('expanded');
  const values=desktop&&!expanded?all.filter((v,i)=>i<8||set.has(v)):all;
  const scroll=host.scrollLeft;
  host.replaceChildren();
  for(const value of values){
    const b=part(host,'button','kindChoice'+(set.has(value)?' selected':''),value+' · '+money(counts[value]||0));
    b.type='button';b.setAttribute('aria-pressed',String(set.has(value)));
    b.onclick=()=>{set.has(value)?set.delete(value):set.add(value);applyFacets()};
  }
  if(desktop&&all.length>8){
    const more=part(host,'button','kindMore',expanded?'Свернуть':'Ещё');
    more.type='button';more.onclick=()=>{host.classList.toggle('expanded');renderKinds()};
  }
  host.scrollLeft=scroll;
}
function renderOptions(){
  const host=$('.facetOptions'),key=activeFacet;
  const set=chosenFacets[key],counts=facetData[key]||{};
  const norm=s=>s.toLowerCase().replaceAll('ё','е');
  const query=norm($('.facetPopup input').value.trim());
  const keys=[...new Set([...set,...Object.keys(counts)])].filter(v=>norm(v).includes(query));
  keys.sort((a,b)=>Number(set.has(b))-Number(set.has(a))||Number(a===unknown)-Number(b===unknown)||(key==='age'?parseInt(a)-parseInt(b):key==='brand'?a.localeCompare(b,'ru'):counts[b]-counts[a]));
  const scroll=host.scrollTop;
  host.replaceChildren();
  if(!keys.length)part(host,'small','','Нет совпадений');
  let offset=0;
  function more(){
    for(const value of keys.slice(offset,offset+100)){
      const label=part(host,'label','');
      const check=part(label,'input','');
      check.type='checkbox';check.checked=set.has(value);
      check.onchange=()=>{if(check.checked)set.add(value);else set.delete(value);applyFacets()};
      const title=part(label,'span','',value);
      if(key==='kind')title.style.setProperty('--h',kindHue[value]??210);
      part(label,'small','',money(counts[value]||0));
    }
    offset+=100;
    if(offset<keys.length){
      const next=part(host,'button','','Показать ещё');
      next.onclick=()=>{next.remove();more()};
    }
  }
  more();
  host.scrollTop=scroll;
}
function compactOffer(row,link,o){
  const kind=o.kind||unknown;
  row.style.setProperty('--h',kindHue[kind]??210);
  link.title=o.name;
  let title=o.name;
  if(o.volume_ml && !/\d\s*[xх×]/i.test(title))
    title=title.replace(/(?:,\s*|\s+)\d+(?:[.,]\d+)?\s*(?:мл|ml|л|l)(?=\s|,|$)/i,'');
  if(o.abv_min!=null)
    title=title.replace(/(?:,\s*|\s+)(?:алк\.?\s*)?\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*%/i,'');
  if(title.toLowerCase().startsWith(kind.toLowerCase()+' ')) title=title.slice(kind.length+1);
  link.textContent=title.trim().replace(/,\s*$/,'')||o.name;
  row.append(link);
  const cost=part(row,'div','cost');
  if(o.discount_pct)part(cost,'span','saving','−'+money(o.discount_pct)+'%');
  part(cost,'strong','',money(o.price)+' ₽');
  const tags=part(row,'div','offerTags');
  part(tags,'span','kind',kind);
  if(o.volume_ml)part(tags,'span','volume',money(o.volume_ml)+' мл');
  if(o.abv_min!=null)part(tags,'span','strength',money(o.abv_min)+(o.abv_max!=null&&o.abv_max!==o.abv_min?'–'+money(o.abv_max):'')+'%');
  for(const field of ['country','age','color','sugar']){
    if(o[field]&&o[field]!==unknown)part(tags,'span',field,o[field]);
  }
  tags.title=[o.brand,...[...tags.children].map(c=>c.textContent)].filter(Boolean).join(' · ');
  part(row,'span','perLiter',o.price_per_liter==null?'':money(o.price_per_liter)+' ₽/л');
}
