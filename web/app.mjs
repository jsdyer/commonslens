import {queryUrl,normalize,attribution,filterItems,csv,readReceipt,fetchJson,coordinates,placeUrl,places} from './model.mjs';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let config,result=null,request=null,shown=[],saved=[],view='results',lastRequest=0,busy=false;const cache=new Map();
const notes = new Map();
const noteKey = r => JSON.stringify([r.id,r.landing]);
function creditsFor(items) {
  return items.map(r=>attribution(r, notes.get(noteKey(r)) || '')).join('\n\n')+'\n';
}
$('credits').addEventListener('click',()=>{
  if (shown.length) saveFile(creditsFor(shown),'commons-lens-credits.txt','text/plain;charset=utf-8');
});
const saveFile=(text,name,type='application/json')=>{const a=el('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);};
function link(text,url){const a=el('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
function inputs(page=1){return {mode:$('search-mode').value,lat:$('near-lat').value,lon:$('near-lon').value,radius:$('near-radius').value,query:$('query').value,provider:'wikimedia',media:$('media').value,license:$('license').value,creator:$('creator').value,source:'',page};}
function card(r){const a=el('article',undefined,'card'),preview=el('div',undefined,'preview');if($('previews').checked&&r.thumbnail&&r.type!=='audio'){const img=el('img');img.src=r.thumbnail;img.alt=r.title;img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('error',()=>preview.replaceChildren(el('span','Preview unavailable','placeholder')),{once:true});preview.append(img);}else preview.append(el('span',r.type==='audio'?'∿':'◎','placeholder'));const body=el('div',undefined,'card-body');body.append(el('span',r.license||'Licence not recorded','license'),el('h3',r.title),el('p',r.creator),el('p',r.source));const buttons=el('div',undefined,'card-actions'),inspect=el('button','Inspect & credit'),pin=el('button',saved.some(x=>x.id===r.id)?'Remove from shortlist':'Shortlist','secondary');inspect.addEventListener('click',()=>open(r));pin.addEventListener('click',()=>{
  const index=shown.indexOf(r);
  if(saved.some(x=>x.id===r.id))saved=saved.filter(x=>x.id!==r.id);else if(saved.length<config.maximumSavedItems)saved.push(r);else{$('status').textContent=`Your shortlist holds ${config.maximumSavedItems} works. Export it before starting another.`;return;}
  render();
  const buttons=$('cards').querySelectorAll('.card-actions .secondary');
  (buttons[Math.min(index,buttons.length-1)]||$('show-saved')).focus({preventScroll:true});
});buttons.append(inspect,pin);body.append(buttons);a.append(preview,body);return a;}
function focusResults(){
  $('count').focus({preventScroll:true});
  $('count').scrollIntoView({block:'start'});
}
$('to-search').addEventListener('click',()=>{
  const target = $('search-mode').value==='nearby' ? $('place-name') : $('query');
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'center'});
});
function render(){
  shown = view==='saved'? saved : (result ? filterItems(result.items, request) : []);
  $('cards').replaceChildren(...shown.map(card));
  if (!shown.length) {
    const empty=el('div',undefined,'empty');
    if (view==='saved') {
      empty.append(el('h3','Your shortlist is empty.'),el('p','Choose Shortlist on a work to keep it in this tab.'));
    } else if (result) {
      empty.append(el('h3','No matching works on this page.'),el('p','Clear the creator and licence filters, try another search or check for a next page.'));
    } else {
      empty.append(el('h3','How to collect credits'),el('p','Choose Inspect & credit to read the source record. Shortlist your picks to save their credits together.'));
    }
    $('cards').append(empty);
  }
  $('count').textContent = view==='saved' ? `${saved.length} shortlisted ${saved.length===1?'work':'works'}`
    : result ? `${shown.length} of ${result.items.length} works · page ${request.page}` : 'No search yet';
  $('saved-count').textContent=saved.length;
  $('show-saved').firstChild.textContent=view==='saved'?'Back to results ':'View shortlist ';
  $('export').disabled=$('save').disabled=$('credits').disabled=!shown.length;
  $('credits').textContent=view==='saved'?'Save shortlist credits TXT':'Save credits TXT';
  $('previous').disabled=busy||view==='saved'||!request||request.page<=1||request.mode!==$('search-mode').value;
  $('next').disabled=busy||view==='saved'||!result?.next||request.mode!==$('search-mode').value;
  $('page').textContent=view==='saved'?'Shortlist':request?`Page ${request.page}`:'No search yet';
  $('to-search').hidden=!result&&view!=='saved';
  $('refine').hidden=$('filter-note').hidden=view==='saved';
}
function refine() {
  if (!result || view==='saved') return;
  request.license=$('license').value;
  request.creator=$('creator').value.trim();
  render();
}
$('license').addEventListener('change',refine);
$('creator').addEventListener('input',refine);
$('clear-filters').addEventListener('click',()=>{
  $('creator').value=$('license').value='';
  refine();
});
$('place-name').addEventListener('keydown',e=>{
  if(e.key==='Enter' && !e.isComposing) {
    e.preventDefault();
    $('find-place').click();
  }
});
async function search(page=1){if(!config||busy)return;const params=inputs(page);let url;try{url=queryUrl(params,config);}catch(e){$('status').textContent=e.message;return;}const cached=cache.get(url);if(!cached&&Date.now()-lastRequest<config.minimumRequestIntervalMs){$('status').textContent='Give the collection a moment before another request.';return;}let succeeded=false;busy=true;$('search').disabled=true;$('previous').disabled=true;$('next').disabled=true;$('status').textContent='Searching Wikimedia Commons…';try{let next=cached;if(!next){lastRequest=Date.now();next={...normalize(await fetchJson(url,config.requestTimeoutMs),'wikimedia'),capturedAt:new Date().toISOString()};cache.set(url,next);if(cache.size>30)cache.delete(cache.keys().next().value);}if(params.mode==='nearby')next={...next,next:false};if(view==='saved') $('creator').value=$('license').value='';result=next;request={...params,license:$('license').value,creator:$('creator').value.trim()};view='results';succeeded=true;$('status').textContent=`Wikimedia Commons · retrieved ${new Date(next.capturedAt).toLocaleString()}${cached?' · reused from this tab':''}. ${params.mode==='nearby'?'Up to 50 geotagged files near these coordinates; camera or subject position, not a complete local collection.':'Filters narrow only this page.'}`;}catch(e){$('status').textContent=`Search could not finish: ${e.message} Previous results are unchanged. You can also search directly on Wikimedia Commons.`;}finally{busy=false;$('search').disabled=false;if(result)render();if(succeeded)focusResults();}}
function open(r){const root=$('detail-body');root.replaceChildren(el('h2',r.title),el('p',r.creator),el('p',`Reported licence: ${r.license}`),el('p',r.attribution||r.credit||'No additional attribution wording was provided.'));if(r.width&&r.height)root.append(el('p',`${r.width} × ${r.height} pixels`));if(r.restrictions)root.append(el('p','Source restrictions: '+r.restrictions));const links=el('div',undefined,'detail-links');links.append(link('Original record',r.landing));if(r.licenseUrl)links.append(link('Read the licence',r.licenseUrl));root.append(links);if(r.type==='audio'&&r.media){const audio=el('audio');audio.controls=true;audio.preload='none';audio.src=r.media;root.append(audio);}const label=el('label','Your changes, if any'),changes=el('input');changes.placeholder='Cropped, colour adjusted…';label.append(changes);const box=el('textarea');box.readOnly=true;box.setAttribute('aria-label','Attribution text');box.value=attribution(r);changes.maxLength=500;
changes.value=notes.get(noteKey(r))||'';
box.value=attribution(r,changes.value);
changes.addEventListener('input',()=>{
  if (changes.value.trim()) notes.set(noteKey(r),changes.value);
  else notes.delete(noteKey(r));
  box.value=attribution(r,changes.value);
});
root.append(label,el('p','Change notes stay in this tab. Save credits TXT includes them. Receipts and CSV files keep the original metadata.'),el('h3','Attribution to keep with the work'),box);const copy=el('button','Copy attribution');copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(box.value);copy.textContent='Copied';}catch{box.focus();box.select();copy.textContent='Select and copy the attribution';}});root.append(copy,el('p','This text preserves reported metadata. Check the source for required credit wording, multiple licences and other rights before using the work.'));$('detail').showModal();}
$('search-form').addEventListener('submit',e=>{e.preventDefault();search();});$('previous').addEventListener('click',()=>search(request.page-1));$('next').addEventListener('click',()=>search(request.page+1));$('show-saved').addEventListener('click',()=>{view=view==='saved'?'results':'saved';render();focusResults();});$('clear-saved').addEventListener('click',()=>{saved=[];render();});$('previews').addEventListener('change',()=>{if(result||saved.length)render();});$('close').addEventListener('click',()=>$('detail').close());$('detail').addEventListener('close',()=>{const audio=$('detail-body').querySelector('audio');if(audio)audio.pause();});$('export').addEventListener('click',()=>saveFile(csv(shown),'commons-lens.csv','text/csv;charset=utf-8'));$('save').addEventListener('click',()=>saveFile(JSON.stringify({schema:'coolcode.commons.v1',capturedAt:result?.capturedAt||new Date().toISOString(),query:request,items:shown},null,2),'commons-lens.json'));$('import').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>5*1024*1024)throw Error('The receipt must be under 5 MB.');const receipt=readReceipt(JSON.parse(await file.text()));result={items:receipt.items,next:false,capturedAt:receipt.capturedAt};request={query:'Imported receipt',provider:'wikimedia',page:1};view='results';$('creator').value=$('license').value='';$('status').textContent=`Imported ${receipt.items.length} works captured ${new Date(receipt.capturedAt).toLocaleString()}. Nothing was uploaded.`;render();}catch(err){$('status').textContent=err.message+' Previous results are unchanged.';}e.target.value='';});
try{config=await fetchJson('./config.json',10000);config.maximumSavedItems=Math.max(1,Math.min(500,Number(config.maximumSavedItems)||100));config.requestTimeoutMs=Math.max(1000,Math.min(30000,Number(config.requestTimeoutMs)||20000));config.minimumRequestIntervalMs=Math.max(1500,Number(config.minimumRequestIntervalMs)||1500);for(const p of config.presets){const b=el('button',p.label);b.type='button';b.addEventListener('click',()=>{$('search-mode').value='text';modeChanged();$('query').value=p.query;$('query').focus();$('status').textContent='Starting search filled in. Choose Search collections to send it.';});$('presets').append(b);}}catch(e){$('status').textContent='Configuration could not load. Reload to try again.';$('search').disabled=true;}

function modeChanged(){const nearby=$('search-mode').value==='nearby';$('nearby-fields').hidden=!nearby;$('text-fields').hidden=nearby;$('query').required=!nearby;$('filter-note').textContent=nearby?'Licence and creator filters narrow the returned set of up to 50 files. Coordinates may refer to the camera or the subject.':'Filter this page by licence or creator without searching again. Later pages may have more matches.';$('presets').hidden=nearby;for (const id of ['near-lat','near-lon']) {
  $(id).required=nearby;
  $(id).disabled=!nearby;
}
$('finder-tip').textContent=nearby?'Find place sends the place name to English Wikipedia.':'Search words and media type go to Wikimedia Commons.';$('previous').disabled=true;$('next').disabled=true;}
$('search-mode').addEventListener('change',modeChanged);
$('find-place').addEventListener('click',async()=>{
 $('place-choices').replaceChildren();$('place-status').textContent='Finding place names on Wikipedia…';
 try{const found=places(await fetchJson(placeUrl($('place-name').value)));$('place-status').textContent=found.length?'Choose a place to fill coordinates. Then choose Search collections.':'No geotagged place found. Try a nearby landmark or enter coordinates.';
 for(const p of found){const b=el('button',p.title,'secondary');b.type='button';b.onclick=()=>{$('near-lat').value=p.lat;$('near-lon').value=p.lon;$('place-status').textContent=`Selected ${p.title} · ${p.lat}, ${p.lon}`;$('place-choices').replaceChildren();};$('place-choices').append(b);}
 }catch(e){$('place-status').textContent=e.message;}
});
$('copy-coordinates').onclick=async()=>{try{const c=coordinates($('near-lat').value,$('near-lon').value);await navigator.clipboard.writeText(`${c.lat}, ${c.lon}`);$('place-status').textContent='Coordinates copied. Paste them into Wiki Trails or another place tool.';}catch(e){$('place-status').textContent=e.message;}};
const incoming=new URLSearchParams(location.search);if(incoming.has('lat')&&incoming.has('lon')){try{const c=coordinates(incoming.get('lat'),incoming.get('lon'));$('search-mode').value='nearby';$('near-lat').value=c.lat;$('near-lon').value=c.lon;$('place-status').textContent='Coordinates received. Choose Search collections to send them to Wikimedia.';}catch(e){$('place-status').textContent=e.message;}}else if(incoming.get('q'))$('query').value=incoming.get('q').slice(0,250);modeChanged();
