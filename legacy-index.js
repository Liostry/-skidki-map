// Compatibility only for the existing process started before the API upgrade.
let legacyIndex=null;
const legacyRun='bc4b643e3b3443d281009120f6899425';
function facetChecks(params){
  return Object.keys(facetNames).filter(k=>params.has(k)).map(k=>[k,new Set(params.getAll(k))]);
}
async function legacySearch(data,params){
  if(data.run_id!==legacyRun)throw Error('Для новой выгрузки требуется перезапуск сервера через start.bat');
  if(!legacyIndex){
    const res=await fetch('catalog-'+legacyRun+'.gz');
    if(!res.ok)throw Error('Не удалось открыть локальный справочник');
    const buffer=await res.arrayBuffer();
    const response=new Response(buffer);
    const json=new Uint8Array(buffer)[0]===31?new Response(response.body.pipeThrough(new DecompressionStream('gzip'))):response;
    const index=await json.json();
    index.byName=new Map(index.products.map(p=>[p.name,p]));
    legacyIndex=index;
  }
  filterIndex(data,params,legacyIndex);
}
function filterIndex(data,params,index){
  const {products,shops:rows}=index;
  const checks=facetChecks(params);
  const fields=Object.keys(facetNames);
  const counts=Object.fromEntries(fields.map(k=>[k,Object.create(null)]));
  const q=(params.get('q')||'').toLowerCase();
  const test=products.map(p=>p.name.toLowerCase().includes(q)?checks.filter(([k,v])=>!v.has(p[k])).map(([k])=>k):null);
  const freq=new Uint32Array(products.length);
  const f=Object.fromEntries([...params].map(([k,v])=>[k,Number(v)]));
  for(const s of data.shops){
    if(!s.offer_count)continue;
    let min=Infinity,unit=Infinity,best=0,n=0;
    for(const row of rows[s.id]||[]){
      const [id,p,d,v,a,b,l]=row;
      const misses=test[id];
      if(!misses||misses.length>1)continue;
      if((d??0)<f.min_discount||(d??0)>f.max_discount)continue;
      if(p==null?('min_price' in f||'max_price' in f):p<f.min_price||p>f.max_price)continue;
      if(v==null?('vol_min' in f||'vol_max' in f):v<f.vol_min||v>f.vol_max)continue;
      if(a==null||b==null?('abv_min' in f||'abv_max' in f):b<f.abv_min||a>f.abv_max)continue;
      if('ppl_max' in f&&(l==null||l>f.ppl_max))continue;
      freq[id]++;
      if(misses.length)continue;
      n++;
      if(s.matches)s.matches.push(row);
      min=Math.min(min,p??Infinity);
      unit=Math.min(unit,l??Infinity);
      best=Math.max(best,d??0);
    }
    s.offer_count=n;s.min_price=isFinite(min)?min:null;
    s.min_price_per_liter=isFinite(unit)?unit:null;s.max_discount=n?best:null;
  }
  freq.forEach((value,i)=>{
    if(!value)return;
    for(const k of test[i].length?test[i]:fields){
      const key=products[i][k];
      counts[k][key]=(counts[k][key]||0)+value;
    }
  });
  data.facets=counts;
}
function legacyCard(detail,params){
  const checks=facetChecks(params);
  detail.offers=detail.offers.map(o=>({...o,...legacyIndex.byName.get(o.name)})).filter(o=>checks.every(([k,v])=>v.has(o[k])));
}
