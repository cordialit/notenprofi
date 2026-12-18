const $=id=>document.getElementById(id)
const say=t=>$('msg').textContent=t
const cv=$('canvas'), ctx=cv.getContext('2d'), box=$('box')
let pdf, crop, start, worker, side, timeout, xml, toolkit, events=[], audio, frame, url
if (!crossOriginIsolated && 'serviceWorker' in navigator && location.protocol==='https:') {
  navigator.serviceWorker.register('./isolation.js').then(()=>navigator.serviceWorker.ready).then(()=>{
    if(!sessionStorage.getItem('isolation-retry')&&!xml&&$('sheet').hidden){
      sessionStorage.setItem('isolation-retry','1');location.reload()
    }
  }).catch(()=>say('Seitenisolierung fehlt. Für Safari bitte den Gerätetest öffnen.'))
}
const compact=document.createElement('input')
compact.type='checkbox'
compact.checked=/iPad|iPhone|iPod|Android/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints>1 && /Mac/.test(navigator.platform))
const option=document.createElement('label')
option.style.cssText='display:block;padding:12px 0;font-weight:600'
option.append(compact,' Speicher sparen · max. 1.600 Pixel')
$('preview').before(option)
compact.onchange=()=>{
  const text=compact.checked?'Sparmodus aktiv. Bei dichtem Notensatz möglichst eine Zeile auswählen.':'Für die volle Auflösung bitte die Datei erneut öffnen.'
  $('status').textContent=text;say(text)
}
const limit=()=>compact.checked?1600:2600
function fit(w,h,max){
  const scale=Math.min(1,max/Math.max(w,h))
  return [w,h].map(v=>Math.max(1,Math.round(v*scale)))
}
function lock(on){
  compact.disabled=on
  if($('compose'))$('compose').disabled=on
  document.querySelectorAll('#library button').forEach(b=>b.disabled=on)
  for(const id of ['open','photo','demo','scan','page','reset','part']) $(id).disabled=on
  $('busy').hidden=!on
}
function finish(){
  clearTimeout(timeout);worker?.terminate();side?.terminate();worker=side=null
  $('cancel').hidden=true;lock(false)
}
function fail(err){
  finish()
  const reason=String(err.message||err)
  const t=/out of memory|allocation failed|memory access out|cannot enlarge|wasm memory/i.test(reason)
    ? 'Speicherfehler. Bitte die Seite neu laden, im Sparmodus nur eine Notenzeile markieren und erneut versuchen.'
    : 'Hinweis · '+reason
  say(t);$('status').textContent=t
}
$('open').onclick=()=>$('file').click()
$('photo').onclick=()=>$('camera').click()
function reset(){crop=start=null;box.hidden=true}
$('reset').onclick=reset
function clear(){
  stop();reset();$('music').hidden=true;$('status').textContent='';xml=null
}
function size(w,h){
  cv.width=Math.ceil(w);cv.height=Math.ceil(h);ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height)
}
async function page(){
  lock(true);clear()
  const p=await pdf.getPage(+$('page').value)
  const v=p.getViewport({scale:1})
  const viewport=p.getViewport({scale:Math.min(200/72,limit()/Math.max(v.width,v.height))})
  size(viewport.width,viewport.height)
  await p.render({canvasContext:ctx,viewport}).promise
  p.cleanup();lock(false)
}
$('page').onchange=()=>page().catch(fail)
const cdn='https://cdn.jsdelivr.net/npm/'
async function read(file){
  $('editor').hidden=true
  clear();lock(true);$('sheet').hidden=true
  cv.width=cv.height=1
  $('score').replaceChildren();events=[]
  if(url){URL.revokeObjectURL(url);url=null}
  await pdf?.destroy();pdf=null
  say('Datei wird geöffnet …')
  $('name').textContent=file.name.slice(0,48)
  if(/\.(musicxml|xml)$/i.test(file.name))return show(await file.text(),file.name)
  const isPDF=file.type==='application/pdf'||/\.pdf$/i.test(file.name)
  $('page').hidden=!isPDF
  if(isPDF){
    const base=cdn+'pdfjs-dist@4.10.38/build/'
    const lib=await import(base+'pdf.min.mjs')
    lib.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs'
    pdf=await lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
    $('page').replaceChildren()
    for(let i=1;i<=pdf.numPages;i++)$('page').add(new Option('Seite '+i+' von '+pdf.numPages,i))
    await page()
  }else{
    const img=await createImageBitmap(file)
    try{
      size(...fit(img.width,img.height,limit()))
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(img,0,0,cv.width,cv.height)
    }finally{img.close()}
  }
  $('sheet').hidden=false;lock(false);say('Vorschau · '+cv.width+' × '+cv.height+' Pixel. Ganze Seite verwenden oder eine Zeile markieren.')
}
for(const id of ['camera','file'])$(id).onchange=e=>{
  const f=e.target.files[0];e.target.value='';if(f)read(f).catch(fail)
}
function point(e){
  const r=cv.getBoundingClientRect()
  return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]
}
cv.onpointerdown=e=>{
  if(!e.isPrimary||$('scan').disabled)return
  reset();start=point(e);cv.setPointerCapture(e.pointerId)
}
cv.onpointermove=e=>{
  if(!start||!e.isPrimary)return
  const [a,b]=point(e),[x,y]=start
  crop=[Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)]
  ;['left','top','width','height'].forEach((k,i)=>box.style[k]=crop[i]*100+'%')
  box.hidden=false
}
cv.onpointerup=e=>{
  if(!start||!e.isPrimary)return
  cv.onpointermove(e);start=null
  if(crop[2]*cv.width<100||crop[3]*cv.height<40)reset()
}
cv.onpointercancel=reset
$('cancel').onclick=()=>{finish();say('Erkennung abgebrochen.');$('status').textContent='Abgebrochen'}
async function scan(){
  stop();bank.clear();lock(true);$('music').hidden=true
  const [x,y,w,h]=(crop||[0,0,1,1]).map((f,i)=>Math.round(f*(i%2?cv.height:cv.width)))
  const out=document.createElement('canvas'),g=out.getContext('2d')
  const [dw,dh]=fit(w,h,compact.checked?1536:2600)
  out.width=dw+64;out.height=Math.max(dh+64,Math.min(compact.checked?640:900,dw))
  const dimensions=out.width+' × '+out.height+' px'
  let bytes
  try{
    g.fillStyle='white';g.fillRect(0,0,out.width,out.height)
    g.imageSmoothingQuality='high'
    g.drawImage(cv,x,y,w,h,32,Math.floor((out.height-dh)/2),dw,dh)
    const blob=await new Promise(resolve=>out.toBlob(resolve))
    if(!blob)throw Error('Bild zu groß. Bitte eine einzelne Zeile auswählen.')
    bytes=await blob.arrayBuffer()
  }finally{out.width=out.height=1}
  const status=t=>{$('status').textContent=dimensions+' · '+t;say(t)}
  $('cancel').hidden=false;status('Erkennung startet …')
  const launch=path=>{
    const w=new Worker('./engine/'+path+'.worker.js',{type:'module',name:compact.checked?'np-compact':'np-standard'})
    w.onerror=e=>fail(Error(e.message||'Erkennungsmodul nicht erreichbar. Bitte Seite neu laden.'))
    return w
  }
  let port
  if(typeof WebAssembly.Suspending!=='function'){
    if(typeof SharedArrayBuffer==='undefined')throw Error('Gemeinsamer Speicher fehlt. Bitte Seite neu laden.')
    side=launch('ort')
    const ch=new MessageChannel();port=ch.port2
    side.postMessage({port:ch.port1},[ch.port1])
  }
  worker=launch('omr')
  timeout=setTimeout(()=>fail(Error('Zeitlimit erreicht. Bitte eine einzelne Zeile auswählen.')),300000)
  worker.onmessage=({data:d})=>{
    if(d.type==='error')return fail(Error(/no music/i.test(d.text)?'Keine Noten erkannt. Bitte den Ausschnitt vergrößern.':d.text))
    if(d.type==='status'){
      status(/Downloading/.test(d.text)?'Modelle laden · '+Math.round(d.done/1048576)+' MB':/Reading/.test(d.text)?'Notenzeilen werden gelesen …':/Python/.test(d.text)?'Laufzeitumgebung laden …':/image/.test(d.text)?'Bildverarbeitung laden …':'Erkennung vorbereiten …')
    }
    if(d.type==='result'){
      finish();$('status').textContent='Scan abgeschlossen'
      show(d.xml,$('name').textContent).catch(fail)
    }
  }
  worker.postMessage({pages:[bytes],port},port?[bytes,port]:[bytes])
}
$('scan').onclick=()=>scan().catch(fail)
let librarySource=null
async function show(text,name,source=null){
  librarySource=source
  lock(true);say('Notenbild wird vorbereitet …')
  xml=new DOMParser().parseFromString(text,'application/xml')
  const parts=[...xml.querySelectorAll('score-partwise > part')]
  if(!parts.length||xml.querySelector('parsererror'))throw Error('Keine lesbare MusicXML-Partitur.')
  $('title').textContent=name
  $('part').replaceChildren()
  parts.forEach((p,i)=>{
    const label=xml.querySelectorAll('score-part part-name')[i]?.textContent||''
    const clef=p.querySelector('clef sign')?.textContent
    $('part').add(new Option('Stimme '+(i+1)+(clef==='F'?' · Bassschlüssel':'')+' '+label,i))
  })
  $('part').hidden=parts.length<2
  $('save').download=name.replace(/\.(pdf|musicxml|xml|jpg|jpeg|png)$/i,'')+'.musicxml'
  if(url)URL.revokeObjectURL(url)
  url=URL.createObjectURL(new Blob([text],{type:'application/xml'}));$('save').href=url
  if(!toolkit){
    const base=cdn+'verovio@5.6.0/dist/'
    const [mod,lib]=await Promise.all([import(base+'verovio-module.mjs'),import(base+'verovio.mjs')])
    toolkit=new lib.VerovioToolkit(await mod.default())
  }
  render()
}
// Erste Lage mit Erweiterung nach oben, bezogen auf klingende MIDI-Töne.
function grip(p){
  for(const [string,open] of [['C',36],['G',43],['D',50],['A',57]]){
    const finger=[0,null,1,2,3,4,4][p-open]
    if(finger!=null)return {string,finger,wide:p-open===6}
  }
  return null
}
function german(step,a){
  if(step==='B')return a===-1?'B':'H'+(a>0?'is'.repeat(a):a<0?'eses':'')
  if(a<0)return step+(['A','E'].includes(step)?'s':'es')+'es'.repeat(-a-1)
  return step+'is'.repeat(a)
}
function label(p,step,a,short=false){
  const g=grip(p), parts=[]
  if($('names').checked)parts.push(step?german(step,a):'C Cis D Dis E F Fis G Gis A B H'.split(' ')[p%12])
  if($('fingers').checked){
    if(!g)parts.push(short?'–':'Kein Griffvorschlag in der 1. Lage')
    else if(short)parts.push(g.string+'·'+g.finger+(g.wide?'+':''))
    else parts.push(g.string+'-Saite · '+(g.finger?g.finger+'. Finger':'leer')+(g.wide?' · weiter Griff nach oben':''))
  }
  return parts.join(short?'  ':' · ')
}
function annotate(doc){
  doc.querySelectorAll('note').forEach((note,i)=>{
    const pitch=note.querySelector('pitch')
    if(!pitch)return
    const step=pitch.querySelector('step')?.textContent
    const a=Number(pitch.querySelector('alter')?.textContent||0)
    const p=(1+Number(pitch.querySelector('octave')?.textContent))*12+({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[step]+a
    if(!Number.isInteger(p)||!Number.isInteger(a)||Math.abs(a)>2)return
    const id='npnote'+i
    note.setAttribute('id',id)
    spellings.set(id,{step,a,p})
    if(note.querySelector('chord,grace'))return
    const text=label(p,step,a,true)
    if(!text)return
    const lyric=doc.createElement('lyric')
    lyric.setAttribute('number','1')
    const word=doc.createElement('text')
    word.textContent=text
    lyric.append(word)
    note.querySelectorAll('lyric').forEach(l=>l.remove())
    note.insertBefore(lyric,note.querySelector('play,listen'))
  })
}
const spellings=new Map()
const panel=document.createElement('div')
panel.innerHTML='<div class="row"><label><input id="names" type="checkbox"> Notennamen</label><label><input id="fingers" type="checkbox"> Saite und Fingersatz</label></div><div id="legend" hidden>1. Lage · D·3 bedeutet D-Saite, 3. Finger · 0 = leere Saite · 4+ = 4. Finger im weiten Griff nach oben · – = kein Vorschlag</div>'
$('score').before(panel)
const guide=document.createElement('div')
guide.style.cssText='flex-basis:100%;font-size:20px;font-weight:650;color:#15564b'
document.querySelector('.controls').prepend(guide)
for(const input of panel.querySelectorAll('input')){
  input.style.cssText='width:21px;height:21px;margin:0 6px 0 0'
  input.parentElement.style.cssText='background:#e8eee8;border-radius:12px;padding:13px;font-weight:600;cursor:pointer'
  try{input.checked=localStorage.getItem('np-'+input.id)==='1'}catch{}
  input.onchange=()=>{
    try{localStorage.setItem('np-'+input.id,input.checked?'1':'0')}catch{}
    const resume=playing||loading,at=elapsed()
    try{render(false);if(resume)play(at);else if(at)seek(at)}catch(e){fail(e)}
  }
}
function guideFor(notes){
  const wide=$('fingers').checked && notes.some(n=>grip(n.p)?.wide)
  guide.style.color=wide?'#993e0b':'#15564b'
  guide.hidden=!$('names').checked&&!$('fingers').checked
  guide.textContent=notes.length?notes.map(n=>label(n.p,n.step,n.a)).join('  /  '):'Tippe eine Note an oder starte die Wiedergabe.'
}

function render(scroll=true){
  stop()
  const doc=xml.cloneNode(true),n=+$('part').value
  for(const s of ['score-partwise > part','part-list > score-part']){
    doc.querySelectorAll(s).forEach((el,i)=>{if(i!==n)el.remove()})
  }
  doc.querySelectorAll('part-group,print,credit,defaults').forEach(e=>e.remove())
  spellings.clear()
  $('legend').hidden=!$('fingers').checked
  guideFor([])
  if($('names').checked||$('fingers').checked)annotate(doc)
  const tk=toolkit,score=$('score')
  tk.setOptions({pageWidth:Math.max(1250,Math.min(2400,innerWidth*2.35)),pageHeight:3800,adjustPageHeight:true,header:'none',footer:'none',breaks:'auto',svgViewBox:true})
  if(!tk.loadData(new XMLSerializer().serializeToString(doc)))throw Error('Die Stimme konnte nicht gesetzt werden.')
  score.replaceChildren()
  for(let i=1;i<=tk.getPageCount();i++){
    const svg=new DOMParser().parseFromString(tk.renderToSVG(i),'image/svg+xml').documentElement
    if(svg.localName!=='svg')throw Error('Notenbild konnte nicht erstellt werden.')
    svg.querySelectorAll('script,foreignObject,image,a').forEach(el=>el.remove())
    for(const el of [svg,...svg.querySelectorAll('*')])for(const a of [...el.attributes]){
      if(/^on/i.test(a.name)||(a.localName==='href'&&!a.value.startsWith('#')))el.removeAttributeNode(a)
    }
    svg.setAttribute('width','100%');svg.removeAttribute('height');score.append(svg)
  }
  tk.renderToMIDI()
  events=[]
  score.querySelectorAll('g.note[id]').forEach(el=>{
    const v=tk.getMIDIValuesForElement(el.id)
    if(!v||!Number.isFinite(v.pitch)||!(v.duration>0))return
    const note={el,t:v.time/1000,d:v.duration/1000,p:v.pitch}
    const info=spellings.get(el.id)
    if(info?.p===note.p)Object.assign(note,info)
    events.push(note)
    el.onclick=()=>seek(note.t,note)
 })
  events.sort((a,b)=>a.t-b.t)
  if(!events.length)throw Error('Keine spielbaren Noten in dieser Stimme.')
  $('music').hidden=false;lock(false)
  say('Bereit · '+events.length+' Noten. Bitte mit der Vorlage vergleichen.')
  configure(tk,score,scroll,doc)
  if(scroll)$('music').scrollIntoView({block:'start'})
}
$('part').onchange=()=>{try{render()}catch(e){fail(e)}}
const controls=document.querySelector('.controls')
document.querySelector('header small').textContent='CELLO  /  0.4.3'
const toolbar=document.createElement('div')
toolbar.className='row'
toolbar.style.cssText='width:100%;gap:8px'
toolbar.innerHTML=`
<button class="alt" id="home" aria-label="Zum Anfang">|◀</button>
<button class="alt" id="prev" aria-label="Voriger Takt">−1 Takt</button>
<button class="alt" id="next" aria-label="Nächster Takt">+1 Takt</button>
<select id="instrument" aria-label="Klang"><option value="section">Cello · Ensemble</option><option value="synth">Cello · Synthese</option><option value="tone">Übungston</option></select>
<label><input type="checkbox" id="repeat"> ↻ Schleife</label>
<label>Von <select aria-label="Erster Takt" id="first"></select></label>
<label>bis <select aria-label="Letzter Takt" id="last"></select></label>`
controls.append(toolbar)
const rhythm=document.createElement('div')
rhythm.className='row'
rhythm.innerHTML=`
<label><input type="checkbox" id="bounce" checked> Notenball</label>
<label><input type="checkbox" id="metro"> Metronom</label>
<label>Einzählen <select id="lead"><option value="0">Aus</option><option value="1">1 Takt</option><option value="2">2 Takte</option></select></label>
<label>Klick <input type="range" id="clickLevel" min="0" max="100" value="45" aria-label="Klicklautstärke"></label>
<output id="count" aria-label="Einzählen"></output>`
controls.append(rhythm)
const audioHint=document.createElement('div')
audioHint.setAttribute('role','status')
controls.append(audioHint)
controls.nextElementSibling.textContent='Tippe eine Note an, um sie zu hören und dort zu starten. Während der Wiedergabe springst du direkt zur Note. Prüfe erkannte Noten am Original.'
document.querySelector('footer').insertAdjacentHTML('beforeend','<span>Cello-Ensemble und Synthese · <a href="https://github.com/sgossner/VSCO-2-CE">VSCO 2 CE (CC0)</a></span>')
const style=document.createElement('style')
style.textContent=`
.controls button,.controls select{padding:9px 12px;min-height:44px}
.controls label{white-space:nowrap}
#count{font-weight:700;color:#15564b}
#clickLevel{width:105px}
#score{position:relative}
#noteBall{position:absolute;top:0;left:0;width:14px;height:14px;border-radius:50%;pointer-events:none;
background:radial-gradient(circle at 32% 26%,#ffe8ab,#ff9219 38%,#e54a09 85%);
box-shadow:0 0 0 1.5px white,0 2px 4px #73340055;will-change:transform}
#bounce,#metro,#repeat{width:20px;height:20px}
#position{font-variant-numeric:tabular-nums;font-weight:600}
#score .practice .staff>path{stroke:#328678}
@media(max-height:600px){.controls{position:static}}
@media(max-width:600px){.controls{gap:6px}.controls button,.controls select{padding:7px}.controls label{font-size:14px}}
`
document.head.append(style)
let bars=[],end=0,active=[],playing=false,offset=0,base=0,speed=1,generation=0,loading=false
const bank=new Map(),voices=new Set(),voicesGain=new WeakMap()
// VSCO 2 CE, soft sustained cellos. File octaves are one below scientific pitch.
// MIDI: [file, median tuning adjustment in cents, gain, source offset].
const section={
  36:['C1',0,4,.37],40:['E1',0,8,.35],43:['G1',0,3,.34],
  47:['B1',-2,2.5,.32],50:['D2',-2,4,.32],53:['F2',0,5,.36],
  57:['A2',0,4,.32],60:['C3',0,5,.25],64:['E3',-4,5,.18],
  67:['G3',0,3.4,.22],71:['B3',-2,6,.28],74:['D4',2,6,.32],77:['F4',-4,4.5,.28]
}
const positions=Object.keys(section).map(Number)
const sectionURL='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/susvib/susvib_'
// Relative harmonic amplitudes measured from the first three seconds of each recording.
const spectra={
  36:[2,46,94,30,100,39,11,12,18,10,15,12,10,5,4,6,4,4,4,5,5,2,2,1],
  40:[39,72,100,83,16,8,22,14,13,10,4,4,2,3,4,2,2,1,1,2,1,1,2,1],
  43:[100,56,18,16,2,11,5,4,3,2,3,1,1,1,1,1,1,1,1,1,0,1,0,0],
  47:[100,38,83,11,20,11,7,3,8,5,2,2,1,1,1,1,1,0,0,1,1,0,0,0],
  50:[100,58,36,41,23,4,7,6,3,2,2,3,2,1,1,1,1,1,1,0,0,0,0,0],
  53:[65,100,26,69,63,20,17,6,4,15,5,4,2,4,2,2,2,1,1,1,1,1,0,0],
  57:[100,86,18,19,11,5,2,3,5,2,2,1,2,1,0,0,0,0,0,0,0,0],
  60:[100,31,62,44,23,13,11,6,4,4,5,4,2,1,1,1,1,0],
  64:[100,45,49,21,16,2,4,3,1,1,2,1,1,0],
  67:[100,43,14,9,5,5,1,2,1,1,1,0],
  71:[100,43,39,17,12,6,7,4,2],
  74:[100,36,33,16,7,3,2],
  77:[100,14,16,7,3,1]
}
function celloWave(p){
  const hi=positions.find(k=>k>=p)??positions.at(-1)
  const lo=positions.slice().reverse().find(k=>k<=p)??positions[0]
  const mix=(p-lo)/(hi-lo||1),imag=new Float32Array(25)
  for(let i=1;i<imag.length;i++){
    imag[i]=((spectra[lo][i-1]||0)*(1-mix)+(spectra[hi][i-1]||0)*mix)/100
  }
  return audio.createPeriodicWave(new Float32Array(25),imag)
}
function smoothLoop(buffer,root){
  // Match a similar waveform near the end of the sustained sound.
  const sr=buffer.sampleRate,x=buffer.getChannelData(0)
  const start=Math.floor(x.length*.33),center=Math.floor(x.length*.71)
  const fade=Math.min(Math.round(sr*.08),Math.floor(x.length*.08))
  const span=Math.ceil(sr/(440*2**((root-69)/12)))
  let best=-Infinity,end=center
  for(let k=center-span;k<=center+span;k++){
    let xy=0,xx=0,yy=0
    for(let i=1;i<=fade;i+=8){
      const a=x[start-i],b=x[k-i]
      xy+=a*b;xx+=a*a;yy+=b*b
    }
    const match=xy/Math.sqrt(xx*yy+1e-20)
    if(match>best){best=match;end=k}
  }
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const data=buffer.getChannelData(ch)
    for(let i=1;i<=fade;i++){
      const weight=.5+.5*Math.cos(Math.PI*(i-1)/(fade-1))
      data[end-i]+=weight*(data[start-i]-data[end-i])
    }
  }
  return {buffer,start:start/sr,end:end/sr}
}
function rootFor(p){return positions.reduce((a,b)=>Math.abs(a-p)<=Math.abs(b-p)?a:b)}
async function sound(){
  audio??=new AudioContext()
  await audio.resume()
}
async function prepare(notes,id){
  await sound()
  const mode=$('instrument').value
  if(id!==generation||mode==='tone')return
  if(mode==='synth'){audioHint.textContent='Cello · Synthese';return}
  const required=new Set(notes.map(n=>rootFor(n.p)))
  for(const key of bank.keys())if(!required.has(key)&&notes===events)bank.delete(key)
  try{
    for(const key of required){
      if(id!==generation)return
      if(bank.has(key))continue
      audioHint.textContent='Celloklang wird geladen …'
      const file=section[key][0]+'_v1_1.wav'
      const url=sectionURL+file
      const res=await fetch(url,{signal:AbortSignal.timeout(12000)})
      if(!res.ok)throw Error(file+' HTTP '+res.status)
      const buffer=await audio.decodeAudioData(await res.arrayBuffer())
      if(id!==generation)return
      // Retain only the sustained opening to limit iPad memory usage.
      const clip=audio.createBuffer(1,Math.min(buffer.length,3*buffer.sampleRate),buffer.sampleRate)
      clip.copyToChannel(buffer.getChannelData(0).subarray(0,clip.length),0)
      bank.set(key,smoothLoop(clip,key))
    }
    if(id===generation)audioHint.textContent='Cello · '+required.size+' Klangproben bereit'
  }catch(error){
    if(id!==generation)return
    $('instrument').value='synth'
    audioHint.textContent='Celloklang nicht erreichbar. Synthese ist aktiv. '+error.message
  }
}
function tone(p,t,d,previewMode){
  if(d<.003)return
  const mode=previewMode||$('instrument').value,ensemble=mode==='section'
  const root=rootFor(p),sample=ensemble&&bank.get(root)
  const skip=section[root][3]
  const o=sample?audio.createBufferSource():audio.createOscillator(),g=audio.createGain()
  if(sample){
    o.buffer=sample.buffer
    const ratio=2**(((p-root)*100+section[root][1])/1200)
    o.playbackRate.value=ratio
    if(skip+d*ratio>sample.end){
      o.loop=true;o.loopStart=sample.start;o.loopEnd=sample.end
    }
  }else{
    if(mode==='synth')o.setPeriodicWave(celloWave(p))
    else o.type='triangle'
    o.frequency.value=440*2**((p-69)/12)
  }
  const vol=sample ? section[root][2] : .14
  g.gain.setValueAtTime(0,t)
  if(sample){
    // Ease into the bow stroke, preserving articulation at faster tempos.
    const attack=Math.min(.096,d*.24),release=Math.min(.055,d*.18)
    for(const x of [.25,.5,.75,1]){
      g.gain.linearRampToValueAtTime(vol*x*x*(3-2*x),t+attack*x)
    }
    g.gain.setValueAtTime(vol,t+d-release)
    g.gain.linearRampToValueAtTime(vol*.5,t+d-release*.55)
    g.gain.linearRampToValueAtTime(0,t+d)
    // Let upper harmonics emerge gradually without changing the pitch.
    const bow=audio.createBiquadFilter()
    bow.type='highshelf'
    bow.frequency.value=1800
    bow.gain.setValueAtTime(-7,t)
    bow.gain.linearRampToValueAtTime(-1.5,t+attack)
    o.connect(bow).connect(g)
  }else{
    g.gain.linearRampToValueAtTime(vol,t+Math.min(mode==='synth' ? .032 : .015,d/4))
    g.gain.setValueAtTime(vol,t+d-Math.min(.065,d/3))
    g.gain.linearRampToValueAtTime(0,t+d)
    o.connect(g)
  }
  g.connect(audio.destination)
  voicesGain.set(o,g.gain);voices.add(o);o.onended=()=>{voices.delete(o);g.disconnect()}
  if(sample)o.start(t,skip)
  else o.start(t)
  o.stop(t+d)
}
const ball=document.createElement('div')
ball.id='noteBall'
ball.setAttribute('aria-hidden','true')
ball.hidden=true
let ballFrame=0,runBall=null
function hideBall(){
  cancelAnimationFrame(ballFrame)
  ball.hidden=true
}
$('bounce').onchange=()=>{
  hideBall()
  if($('bounce').checked&&playing)runBall?.()
}
function startBall(a,b,begin,interval,total){
  const score=$('score')
  score.append(ball)
  // Group chords into one landing and keep one target per onset.
  const path=[]
  for(const n of events){
    if(n.t<a||n.t>=b)continue
    const prev=path.at(-1)
    if(prev&&prev.t===n.t){
      prev.until=Math.max(prev.until,n.t+n.d)
      continue
    }
    path.push({t:n.t,until:n.t+n.d,head:n.el.querySelector('.notehead')||n.el,
      line:n.el.closest('.system')})
  }
  if(!path.length){runBall=null;return}
  function draw(){
    if(!playing||!$('bounce').checked)return
    const now=audio.currentTime,t=elapsed()
    let lo=0,hi=path.length
    while(lo<hi){
      const mid=(lo+hi)>>1
      if(path[mid].t<=t)lo=mid+1
      else hi=mid
    }
    const here=path[Math.max(0,lo-1)]
    const next=path[lo]
    let u=0,lift=0
    if(total&&now<base){
      const phase=Math.max(0,now-begin)/interval%1
      lift=22*4*phase*(1-phase)
    }else if(lo&&next){
      const target=next.t
      // Hold during a written rest and cue the next entry just before it sounds.
      const launch=target-here.until>.045?Math.max(here.t,target-.22*speed):here.t
      u=Math.max(0,Math.min(1,(t-launch)/(target-launch)))
      lift=Math.min(32,13+20*(target-launch)/speed)*4*u*(1-u)
    }
    const finalNote=lo>0&&!next&&now>=base
    // Never move back to the first note before the audio clock wraps.
    const release=Math.min(here.until,b)
    if((finalNote&&t>=release)||(!lo&&now>=base&&$('repeat').checked)){
      ball.hidden=true
      if($('repeat').checked)ballFrame=requestAnimationFrame(draw)
      return
    }
    const box=score.getBoundingClientRect()
    const pos=n=>{
      const r=n.head.getBoundingClientRect()
      return [r.left+r.width/2-box.left+score.scrollLeft,r.top-box.top+score.scrollTop-11]
    }
    let [x,y]=pos(here)
    if(finalNote){
      // Start at the notehead and rise for the entire written duration.
      const progress=(t-here.t)/(release-here.t)
      y+=4
      lift=Math.max(0,Math.min(42,y-9))*progress*(1.4-.4*progress)
    }else if(next===path.at(-1)){
      lift-=4*u
    }
    if(u>0){
      const [nx,ny]=pos(next)
      if(here.line!==next.line||nx<x-3){
        // Cross a line break at the apex instead of sweeping across the page.
        if(u>=.5){x=nx;y=ny}
      }else{x+=(nx-x)*u;y+=(ny-y)*u}
    }
    ball.style.transform='translate3d('+Math.max(1,x-7)+'px,'+Math.max(2,y-lift-7)+'px,0)'
    ball.hidden=false
    ballFrame=requestAnimationFrame(draw)
  }
  runBall=draw
  draw()
}
function highlight(notes){
  if(notes.length===active.length&&notes.every((n,i)=>n===active[i]))return
  guideFor(notes)
  active.forEach(n=>n.el.classList.remove('active'))
  notes.forEach(n=>n.el.classList.add('active'))
  if(notes.length&&notes[0]!==active[0]){
    const r=notes[0].el.getBoundingClientRect()
    if(r.top<0||r.bottom>innerHeight-controls.offsetHeight)notes[0].el.scrollIntoView({block:'center'})
  }
  active=notes
}
let pulses=[],meters=[]
function buildRhythm(map,measures,doc){
  let beats=4,unit=4
  const signatures=[...doc.querySelectorAll('score-partwise > part > measure')].map(m=>{
    const time=m.querySelector('attributes > time')
    if(time){
      const n=time.querySelector('beats')?.textContent.split('+').reduce((a,b)=>a+Number(b),0)
      const u=Number(time.querySelector('beat-type')?.textContent)
      if(Number.isInteger(n)&&n>0&&n<=64&&u>=1&&u<=128){beats=n;unit=u}
    }
    const group=unit===8&&beats>=6&&beats%3===0?3:1
    return {count:beats/group,step:4*group/unit}
  })
  const ids=new Map(measures.map((m,i)=>[m.id,i]))
  const starts=new Map(map.filter(m=>m.measureOn).map(m=>[m.tstamp/1000,m.measureOn]))
  const points=map.filter(m=>Number.isFinite(m.qstamp))
  let cursor=0
  pulses=[]
  meters=bars.map((start,i)=>{
    const stop=bars[i+1]??end
    const meter=signatures[ids.get(starts.get(start))??i]??signatures.at(-1)??{count:4,step:1}
    const {count,step}=meter
    while(cursor<points.length&&points[cursor].tstamp/1000<start-.0001)cursor++
    const first=points[cursor]
    let j=cursor
    const times=[]
    // Interpolate quarter-note positions on the same timeline as the notes.
    for(let k=0;k<=count;k++){
      let t=start+(stop-start)*k/count
      if(first&&Math.abs(first.tstamp/1000-start)<.0001){
        const q=first.qstamp+k*step
        while(j+1<points.length&&points[j+1].qstamp<q-1e-6)j++
        const a=points[j],b=points[j+1]
        if(b&&b.qstamp>a.qstamp)t=(a.tstamp+(b.tstamp-a.tstamp)*(q-a.qstamp)/(b.qstamp-a.qstamp))/1000
        else if(k)t=stop
      }
      times.push(t)
      if(k<count&&t<stop-.0001)pulses.push({t,strong:k===0})
    }
    return {count,interval:times[1]-start}
  })
}
function clickBeat(at,strong){
  const level=+$('clickLevel').value/100
  if(!level||at<audio.currentTime-.035)return
  at=Math.max(at,audio.currentTime)
  const o=audio.createOscillator(),g=audio.createGain()
  o.frequency.value=strong?1320:880
  g.gain.setValueAtTime(0,at)
  g.gain.linearRampToValueAtTime(level*(strong ? .24 : .16),at+.002)
  g.gain.exponentialRampToValueAtTime(.0001,at+.045)
  o.connect(g).connect(audio.destination)
  voices.add(o);voicesGain.set(o,g.gain)
  o.onended=()=>{voices.delete(o);g.disconnect()}
  o.start(at);o.stop(at+.05)
}
function configure(tk,score,reset,doc){
  const marks=tk.renderToTimemap({includeMeasures:true,includeRests:true})
  const map=typeof marks==='string'?JSON.parse(marks):marks
  // MIDI timestamps can drift across bar lines. Use the same timeline
  // for note attacks, releases, measure boundaries and metronome clicks.
  const attacks=new Map(),releases=new Map()
  for(const mark of map){
    for(const id of mark.on||[])if(!attacks.has(id))attacks.set(id,mark.tstamp)
    for(const id of mark.off||[])if(!releases.has(id))releases.set(id,mark.tstamp)
  }
  for(const note of events){
    const id=note.el.id,on=attacks.get(id),off=releases.get(id)
    if(!Number.isFinite(on))continue
    note.t=on/1000
    if(off>on)note.d=(off-on)/1000
  }
  events.sort((a,b)=>a.t-b.t)
  end=Math.max(map.at(-1).tstamp/1000,...events.map(n=>n.t+n.d))
  const measures=[...score.querySelectorAll('g.measure')]
  bars=map.filter(m=>m.measureOn).map(m=>m.tstamp/1000)
  if(!bars.length)bars=measures.map(m=>events.find(n=>m.contains(n.el))?.t).filter(Number.isFinite)
  if(!bars.length||bars[0]>0)bars.unshift(0)
  buildRhythm(map,measures,doc)
  if(reset||$('last').length!==bars.length){
    offset=0
    for(const key of ['first','last']){
      $(key).replaceChildren()
      bars.forEach((_,i)=>$(key).add(new Option(String(i+1),i)))
    }
    $('last').value=bars.length-1
    $('repeat').checked=false
    audioHint.textContent=''
  }
  measures.forEach((m,i)=>m.classList.toggle('practice',$('repeat').checked&&i>=+$('first').value&&i<=+$('last').value))
  display(0)
}
function range(){
  return $('repeat').checked?[bars[+$('first').value],bars[+$('last').value+1]??end]:[0,end]
}
function indexAt(t){return Math.max(0,bars.findLastIndex(v=>v<=t+.0001))}
function display(t){
  const text='Takt '+(indexAt(t)+1)+' / '+bars.length
  if($('position').textContent!==text)$('position').textContent=text
}
function elapsed(){
  if(!playing)return offset
  const t=offset+Math.max(0,audio.currentTime-base)*speed
  const [a,b]=range()
  return $('repeat').checked&&t>=b?a+(t-b)%(b-a):Math.min(t,end)
}
function halt(){
  hideBall();runBall=null
  generation++;clearTimeout(frame);$('count').textContent=''
  for(const o of voices){
    const gain=voicesGain.get(o),now=audio.currentTime
    if(gain&&gain.cancelAndHoldAtTime){
      gain.cancelAndHoldAtTime(now);gain.linearRampToValueAtTime(0,now+.012)
      o.stop(now+.013)
    }else{o.stop();o.disconnect()}
  }
  voices.clear();playing=loading=false
  if(audioHint.textContent.includes('geladen'))audioHint.textContent=''
}
function stop(){
  halt();offset=0;highlight([]);guideFor([])
  $('play').textContent='▶ Vorspielen'
  if(bars.length){offset=range()[0];display(offset)}
}
function seek(t,preview=null){
  const resume=playing||loading
  halt()
  const [a,b]=range()
  if(t<a||t>=b){
    $('repeat').checked=false
    document.querySelectorAll('#score .practice').forEach(m=>m.classList.remove('practice'))
  }
  offset=Math.max(0,Math.min(end,t))
  display(offset)
  if(resume)return play(offset)
  $('play').textContent=offset?'▶ Weiter':'▶ Vorspielen'
  highlight(preview?[preview]:events.filter(n=>n.t<=offset&&offset<n.t+n.d))
  if(preview){
    const id=generation
    prepare([preview],id).then(()=>{if(id===generation)tone(preview.p,audio.currentTime,.78)}).catch(fail)
  }
}
function pause(){
  offset=elapsed();halt();display(offset);$('play').textContent='▶ Weiter'
}
async function play(from=offset,withLead=false){
  halt()
  const id=generation
  const [a,b]=range()
  if(!(b>a)){stop();audioHint.textContent='Bitte einen längeren Abschnitt wählen.';return}
  offset=from>=a&&from<b?from:a
  loading=true;$('play').textContent='Abbrechen'
  try{await prepare(events,id)}catch(e){if(id===generation){stop();fail(e)}return}
  if(id!==generation)return
  loading=false;playing=true;speed=+$('speed').value/100
  const meter=meters[indexAt(offset)]
  const interval=meter.interval/speed
  const total=withLead&&interval>0?+$('lead').value*meter.count:0
  const begin=audio.currentTime+.04
  base=begin+total*interval
  let leadIndex=0,beat=0
  if(total)highlight([])
  startBall(a,b,begin,interval,total)
  $('play').textContent='Ⅱ Pause'
  let origin=offset,clock=base,i=0
  function tick(){
    if(id!==generation)return
    const now=audio.currentTime,t=elapsed()
    if(!$('repeat').checked&&t>=b)return stop()
    while(leadIndex<total&&begin+leadIndex*interval<=now+.15){
      clickBeat(begin+leadIndex*interval,leadIndex%meter.count===0)
      leadIndex++
    }
    const counting=total>0&&now<base
    const label=counting?'Einzählen · '+(1+Math.floor(Math.max(0,now-begin)/interval)%meter.count):''
    if($('count').textContent!==label)$('count').textContent=label
    // Schedule over the loop boundary on the audio clock.
    while(true){
      while(beat<pulses.length&&pulses[beat].t<b){
        const pulse=pulses[beat],at=clock+(pulse.t-origin)/speed
        if(at>now+.15)break
        if(pulse.t>=origin-.0001&&$('metro').checked)clickBeat(at,pulse.strong)
        beat++
      }
      while(i<events.length&&events[i].t<b){
        const n=events[i],start=Math.max(n.t,origin),finish=Math.min(n.t+n.d,b)
        const when=clock+(start-origin)/speed
        if(when>now+.15)break
        i++
        const at=Math.max(now,when)
        tone(n.p,at,clock+(finish-origin)/speed-at)
      }
      const boundary=clock+(b-origin)/speed
      if(!$('repeat').checked||boundary>now+.15||b<=a)break
      clock=boundary;origin=a;i=0;beat=0
      const length=(b-a)/speed
      if(clock<now-length)clock+=Math.floor((now-clock)/length)*length
    }
    display(t);if(!counting)highlight(events.filter(n=>n.t<=t&&t<n.t+n.d))
    frame=setTimeout(tick,25)
  }
  tick()
}
$('play').onclick=()=>playing?pause():loading?stop():play(offset,true)
$('stop').onclick=stop
$('home').onclick=()=>seek(0)
$('prev').onclick=()=>seek(bars[Math.max(0,indexAt(elapsed())-1)])
$('next').onclick=()=>seek(bars[Math.min(bars.length-1,indexAt(elapsed())+1)])
$('speed').oninput=()=>{$('rate').textContent=$('speed').value+' %'}
$('speed').onchange=()=>{if(playing)play(elapsed())}
$('instrument').onchange=()=>{
  audioHint.textContent=''
  if(playing||loading)play(elapsed())
  else halt()
}
for(const key of ['repeat','first','last'])$(key).onchange=()=>{
  if(key!=='repeat')$('repeat').checked=true
  if(+$('first').value>+$('last').value)$(key==='first'?'last':'first').value=$(key).value
  document.querySelectorAll('#score g.measure').forEach((m,i)=>m.classList.toggle('practice',$('repeat').checked&&i>=+$('first').value&&i<=+$('last').value))
  seek($('repeat').checked?range()[0]:elapsed())
}
// Eigene einstimmige Übungsfassungen. Stufen ab G2, Dauern in Achteln.
const songs=[
 ['Alle meine Entchen','Volksweise','Melodie',4,4,1,92,
 '1:12:13:14:155|6:16:16:16:15:4|6:16:16:16:15:4|4:14:14:14:133|2:12:12:12:11:4'],
 ['Bruder Jakob','Französischer Kanon','Eine Stimme',4,4,1,88,
 '1231|1231|345:4|345:4|5:16:15:14:131|5:16:15:14:131|101:4|101:4'],
 ['Hänschen klein','Volksweise','Melodie',4,4,1,92,
 '5:13:13:24:12:12:2|1:12:13:14:15:15:15|5:13:13:24:12:12:2|1:13:15:15:11:4|2:12:12:12:12:13:14|3:13:13:13:13:14:15|5:13:13:24:12:12:2|1:13:15:15:11:4'],
 ['Morgen kommt der Weihnachtsmann','Französische Volksweise','Melodie',4,4,1,90,
 '1155|665:4|4433|221:4|5544|332:4|5544|332:4|1155|665:4|4433|221:4'],
 ['Jingle Bells','James Lord Pierpont','Refrain',4,4,1,108,
 '333:4|333:4|3512|3:8|4444|333:13:13|3223|2:45:4|333:4|333:4|3512|3:8|4444|333:13:13|3554|2:41:4'],
 ['Stille Nacht','Franz Xaver Gruber','Melodie',6,8,0,66,
 '1:32:11|L:6|1:32:11|L:6|5:45|3:6|4:44|1:6|2:42|4:33:12|1:32:11|L:6|2:42|4:33:12|1:32:11|L:6|5:45|V:35:13|4:6|6:6|4:31:1L|1:3F:10|C:6|C:6'],
 ['Freude schöner Götterfunken','Ludwig van Beethoven','Thema',4,4,1,92,
 '3345|5432|1123|3:32:12:4|3345|5432|1123|2:31:11:4|2231|23:14:131|23:14:132|120:4|3345|5432|1123|2:31:11:4'],
 ['Can-Can','Jacques Offenbach','Eröffnung · vereinfacht',4,4,1,96,
 '1:15:15:16:15:14:14:16:1|7:19:1B:19:19:18:18|9:13:13:19:18:16:16:17:1'],
 ['Kanon in D','Johann Pachelbel','Bassfigur · in D',4,4,2,76,
 '5:42:4|3:4X:4|1:40:4|1:42:4'],
 ['Prélude BWV 1007','Johann Sebastian Bach','Anfang · vereinfacht',4,4,1,92,
 '15A9A5A5|15A9A5A5|16BAB6B6|16BAB6B6|17BAB7B7|17BAB7B7|18A9A8A8|18A9A8A8'],
 ['Eine kleine Nachtmusik','Wolfgang Amadeus Mozart','Eröffnungsmotiv',4,4,1,96,
 '1:30:11:30:1|1:10:11:13:15:4|4:32:14:32:1|4:12:1X:12:11:4'],
 ['Greensleeves','Traditionell','Anfang · in a-Moll',6,8,0,72,
 'r:4r:12:1|4:356:1|V:36:15|3:31:12|3:34:13|2:3Z:12|3:3Z:1L|2:6']
]
function arrangement([name,composer,section,beats,unit,key,bpm,score]){
  const pitches={C:'C2',0:'D2',L:'E2',F:'F2',X:'F#2',1:'G2',Z:'G#2',2:'A2',3:'B2',4:'C3',5:'D3',6:'E3',7:'F#3',V:'F3',8:'G3',9:'A3',A:'B3',B:'C4'}
  const bars=score.split('|').map((bar,i)=>{
    let sum=0
    const notes=bar.match(/[A-Z0-9r](:\d)?/g).map(token=>{
      const duration=Number(token[2]||(name.startsWith("Prélude")?1:2))
      sum+=duration
      const pitch=pitches[token[0]]
      const body=token[0]==='r'?'<rest/>':'<pitch><step>'+pitch[0]+'</step>'+(pitch.includes('#')?'<alter>1</alter>':'')+'<octave>'+pitch.at(-1)+'</octave></pitch>'
      const type=['','eighth','quarter','quarter','half','','half','','whole'][duration]
      return '<note>'+body+'<duration>'+duration+'</duration><type>'+type+'</type>'+([3,6].includes(duration)?'<dot/>':'')+'</note>'
    }).join('')
    if(sum!==beats*8/unit)throw Error(name+' · Takt '+(i+1)+' · '+sum)
    const head='<attributes><divisions>2</divisions><key><fifths>'+key+'</fifths></key><time><beats>'+beats+'</beats><beat-type>'+unit+'</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes><sound tempo="'+bpm+'"/>'
    return '<measure number="'+(i+1)+'">'+(i?'':head)+notes+'</measure>'
  })
  return '<score-partwise version="4.0"><work><work-title>'+name+' – '+section+'</work-title></work><identification><creator type="composer">'+composer+'</creator><creator type="arranger">Notenprofi</creator></identification><part-list><score-part id="P1"><part-name>Cello</part-name></score-part></part-list><part id="P1">'+bars.join('')+'</part></score-partwise>'
}
const library=document.createElement('section')
library.id='library'
library.hidden=true
library.innerHTML='<small>CELLO SOLO · BASSSCHLÜSSEL</small><h2>Musikbibliothek</h2><p>Wähle ein Stück zum Üben. Alle zwölf Fassungen lassen sich direkt öffnen und als MusicXML speichern.</p>'
$('msg').before(library)
const toggle=document.createElement('button')
toggle.textContent='♫ Musikbibliothek'
toggle.className='alt'
toggle.setAttribute('aria-controls','library')
toggle.setAttribute('aria-expanded','false')
$('demo').before(toggle)
toggle.onclick=()=>{
  library.hidden=!library.hidden
  toggle.setAttribute('aria-expanded',String(!library.hidden))
  if(!library.hidden)library.scrollIntoView({block:'nearest'})
}
async function openSong(song,listen=false){
  $('editor').hidden=true
  clear();$('sheet').hidden=true
  library.hidden=true;toggle.setAttribute('aria-expanded','false')
  try{
    if(listen)await sound()
    await show(arrangement(song),song[0],song)
    say(song[1]+' · '+song[2]+' · '+events.length+' Noten')
    if(listen)await play(offset,true)
  }catch(e){fail(e)}
}
let grid
songs.forEach((song,i)=>{
  if([0,3,6].includes(i)){
    const title=document.createElement('h3')
    title.textContent=({0:'Zum Einstieg',3:'Weihnachtslieder',6:'Klassik und traditionelle Melodien'})[i]
    grid=document.createElement('div')
    grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,255px),1fr));gap:10px'
    library.append(title,grid)
  }
  const b=document.createElement('button')
  b.className='alt'
  b.style.cssText='display:block;text-align:left;padding:17px;border-left:4px solid '+(i<3?'#388878':i<6?'#d66839':'#e9ad56')
  b.textContent=song[0]
  const info=document.createElement('span')
  info.style.cssText='display:block;font:14px/1.5 system-ui;margin-top:6px'
  info.textContent=song[1]+' · '+song[2]
  b.append(info);grid.append(b)
  b.onclick=()=>openSong(song)
})
$('demo').onclick=()=>openSong(songs[3],true)


// Single-voice bass-clef editor. One quarter equals eight ticks.
function draftXML(notes,title,composer,meter,bpm,key){
  const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const [beats,unit]=meter.split('/').map(Number),size=beats*32/unit
  const types={32:'whole',16:'half',8:'quarter',4:'eighth',2:'16th',1:'32nd'}
  let left=0,bar=0,out='<score-partwise version="4.0"><work><work-title>'+esc(title)+'</work-title></work><identification><creator type="composer">'+esc(composer)+'</creator></identification><part-list><score-part id="P1"><part-name>Cello</part-name></score-part></part-list><part id="P1">'
  for(const [index,n] of notes.entries()){
    let remain=n.d
    while(remain){
      if(!left){
        if(bar)out+='</measure>'
        out+='<measure number="'+(++bar)+'">'
        if(bar===1)out+='<attributes><divisions>8</divisions><key><fifths>'+key+'</fifths></key><time><beats>'+beats+'</beats><beat-type>'+unit+'</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes><sound tempo="'+bpm+'"/>'
        left=size
      }
      const d=[48,32,24,16,12,8,6,4,3,2,1].find(v=>v<=Math.min(left,remain))
      const ties=n.rest?[]:[...(remain<n.d?['stop']:[]),...(remain>d?['start']:[])]
      out+='<note id="draft-'+index+'-'+(n.d-remain)+'">'+(n.rest?'<rest/>':'<pitch><step>'+n.step+'</step><alter>'+n.a+'</alter><octave>'+n.o+'</octave></pitch>')+'<duration>'+d+'</duration>'
      out+=ties.map(t=>'<tie type="'+t+'"/>').join('')+'<type>'+(types[d]||types[d/1.5])+'</type>'+(types[d]?'':'<dot/>')
      if(ties.length)out+='<notations>'+ties.map(t=>'<tied type="'+t+'"/>').join('')+'</notations>'
      out+='</note>'
      left-=d;remain-=d
    }
  }
  return out+'</measure></part></score-partwise>'
}
function installEditor(){
  const launch=document.createElement('button')
  launch.textContent='✎ Noten-Editor'
  launch.id='compose'
  $('demo').before(launch)
  const ed=document.createElement('section')
  ed.id='editor';ed.hidden=true
  $('msg').after(ed)
  ed.innerHTML=`
  <div class="row"><h2>Mein Notenblatt</h2><select id="sessionsEd" aria-label="Entwürfe dieser Sitzung" hidden></select><button id="fresh" class="alt">Neues Stück</button><button id="closeEd" class="alt">Schließen</button></div>
  <div class="row">
    <input id="piece" aria-label="Titel" placeholder="Titel" maxlength="100">
    <input id="author" aria-label="Komponist" placeholder="Komponist/in" maxlength="100">
    <select id="meter" aria-label="Taktart"><option>4/4</option><option>3/4</option><option>2/4</option><option>6/8</option></select>
    <select id="tonic" aria-label="Tonart"><option value="0">C-Dur</option><option value="1">G-Dur</option><option value="2">D-Dur</option><option value="-1">F-Dur</option><option value="-2">B-Dur</option></select>
    <label>♩ = <input id="bpm" type="number" min="30" max="240" value="88"></label>
  </div>
  <p>Wähle die Länge und tippe ins freie Feld im Bassschlüssel oder auf eine Taste. Zum Ändern eine Note auswählen und neu eingeben.</p>
  <div id="draft" tabindex="0" aria-label="Notenblatt"></div>
  <div id="desk">
    <div class="row"><select id="lengthEd" aria-label="Notenwert"><option value="32">Ganze</option><option value="16">Halbe</option><option value="8" selected>Viertel</option><option value="4">Achtel</option><option value="2">Sechzehntel</option></select>
    <label><input id="dotEd" type="checkbox"> Punktiert</label>
    <select id="alterEd" aria-label="Vorzeichen"><option value="">Tonart</option><option value="1">♯ Kreuz</option><option value="-1">♭ Be</option><option value="0">♮ Auflösen</option></select>
    <button id="restEd">Pause</button><button id="deleteEd" class="alt">Löschen</button>
    <button id="undoEd" class="alt" aria-label="Rückgängig">↶</button><button id="redoEd" class="alt" aria-label="Wiederholen">↷</button>
    <button id="appendEd" class="alt">Ans Ende</button></div>
    <div class="row"><output id="editInfo"></output><label><input type="checkbox" checked id="keysEd"> Klaviatur</label>
    <select id="octEd" aria-label="Startoktave"><option value="2">C2 – C4</option><option value="3">C3 – C5</option></select></div>
    <div id="pianoEd"><div id="ivories"></div></div>
    <div class="row"><button id="listenEd">▶ Zum Üben</button><button id="saveEd" title="Als MusicXML speichern" disabled>Speichern</button><a id="downloadEd" download hidden></a><button id="loadEd" class="alt">Entwurf öffnen</button><input id="draftFile" type="file" accept=".xml,.musicxml" hidden></div>
  </div>`
  style.textContent+=`
  #editor input:not([type=checkbox]){font:inherit;border:1px solid #becfc7;border-radius:10px;padding:9px;max-width:100%;width:180px}
  #editor #bpm{width:80px}
  #editor button,#editor select{min-height:44px;padding:8px 12px}
  #save,#editor #saveEd{min-height:48px;padding:12px 22px;text-decoration:none;color:white;background:#15564b}
  #draft{max-height:42vh;overflow:auto;background:#fffdf6;border-radius:14px}
  #draft svg{display:block;width:100%;touch-action:manipulation;cursor:crosshair}
  #desk .row{gap:7px;margin:9px 0}
  #editInfo{font-weight:600;color:#15564b;margin-right:auto}
  #pianoEd{overflow:auto}
  #ivories{position:relative;display:flex;min-width:510px;height:110px}
  #ivories button{flex:1;padding:0 0 7px;background:white;color:#16483f;border:1px solid #8a9e97;border-radius:0 0 7px 7px;align-items:end;box-shadow:inset 0 -4px #dce5df}
  #ivories button.black{position:absolute;height:62%;width:4%;background:#163631;color:white;box-shadow:inset 0 -4px #081c19;z-index:1}
  #ivories button:active{background:#ffbc74}
  `
  let notes=[],selected=-1,undo=[],redo=[],link
  const steps='CDEFGAB',semi=[0,2,4,5,7,9,11]
  const pitch=n=>(n.o+1)*12+semi[steps.indexOf(n.step)]+n.a
  const title=()=>$('piece').value.trim()||'Mein Stück'
  function snapshot(){return {notes,selected}}
  function change(list,at=-1){
    undo.push(snapshot());if(undo.length>80)undo.shift()
    redo=[];notes=list;selected=at;paint()
  }
  function history(from,to){
    if(!from.length)return
    to.push(snapshot());({notes,selected}=from.pop());paint()
  }
  function hear(n){
    halt()
    if(n.rest)return
    const id=generation
    sound().then(()=>{
      if(id===generation)tone(pitch(n),audio.currentTime,.45,'synth')
    }).catch(fail)
  }
  function put(n){
    n.d=+$('lengthEd').value*($('dotEd').checked?1.5:1)
    const list=notes.slice()
    list.splice(selected<0?list.length:selected,selected<0?0:1,n)
    change(list);hear(n)
  }
  function natural(i){
    const step=steps[i%7],o=Math.floor(i/7),k=+$('tonic').value
    const a=$('alterEd').value
    put({step,o,a:a!==''?+a:(k<0?'BE':'FC').slice(0,Math.abs(k)).includes(step)?Math.sign(k):0})
  }
  function piano(){
    const keys=$('ivories'),oct=+$('octEd').value
    keys.replaceChildren()
    for(let i=0;i<=24;i++){
      const b=document.createElement('button'),v=i%12,o=oct+Math.floor(i/12)
      const black=!semi.includes(v),flat=+$('tonic').value<0
      const step=steps[semi.indexOf(v+(black?(flat?1:-1):0))]
      const a=black?(flat?-1:1):0
      b.setAttribute('aria-label',german(step,a)+o)
      if(black){
        b.className='black'
        b.style.left=((Math.floor(i/12)*7+semi.filter(x=>x<v).length)*100/15-2)+'%'
      }else b.textContent=german(step,0)+(v===0?o:'')
      b.onclick=()=>put({step,o,a})
      keys.append(b)
    }
  }
  function serialize(){
    return draftXML(notes,title(),$('author').value,$('meter').value,Math.min(240,Math.max(30,Math.round(+$('bpm').value||88))),+$('tonic').value)
  }
  function exportFile(){
    if(link)URL.revokeObjectURL(link)
    $('saveEd').disabled=!notes.length
    if(!notes.length)return
    link=URL.createObjectURL(new Blob([serialize()],{type:'application/xml'}))
    $('downloadEd').href=link;$('downloadEd').download=title()+'.musicxml'
  }
  function paint(preserveScroll=false){
    const area=$('draft'),w=Math.max(260,area.clientWidth),cols=Math.max(3,Math.floor((w-52)/56))
    const [num,den]=$('meter').value.split('/').map(Number),size=num*32/den
    const width=(w-52)/cols,rows=Math.ceil((notes.length+1)/cols)
    let svg='',sum=0
    for(let row=0;row<rows;row++){
      const y=row*200+98
      for(let j=0;j<5;j++)svg+='<path stroke="#81948c" d="M5 '+(y+j*12)+'H'+(w-4)+'"/>'
      svg+='<text x="6" y="'+(y+32)+'" font-size="40">𝄢</text>'
      for(let c=0;c<cols;c++){
        const i=row*cols+c,x=52+c*width,cx=x+width/2,n=notes[i]
        if(i>notes.length)break
        if(!n||i===selected)svg+='<rect x="'+x+'" y="'+(y-86)+'" width="'+width+'" height="184" rx="8" fill="'+(n?'#ffcd91':'#cbe8de')+'" opacity=".65"/>'
        if(!c||sum%size===0)svg+='<text x="'+x+'" y="'+(y-71)+'" font-size="13">'+(1+Math.floor(sum/size))+'</text>'
        if(!n){svg+='<text x="'+(cx-7)+'" y="'+(y-18)+'" font-size="22">+</text>';break}
        if(sum%size===0&&c)svg+='<path stroke="#163631" d="M'+x+' '+y+'v48"/>'
        const base=[32,16,8,4,2].includes(n.d)?n.d:n.d/1.5
        if(base!==n.d)svg+='<circle cx="'+(cx+12)+'" cy="'+(n.rest?y+24:y+48+(18-7*n.o-steps.indexOf(n.step))*6-3)+'" r="2.4"/>'
        if(n.rest)svg+='<text x="'+(cx-8)+'" y="'+(y+33)+'" font-size="24">'+({32:'𝄻',16:'𝄼',8:'𝄽',4:'𝄾',2:'𝄿'})[base]+'</text>'
        else{
          const h=18-(7*n.o+steps.indexOf(n.step)),ny=y+48+6*h
          for(let j=2;j<=Math.max(h,-h-8);j+=2)svg+='<path stroke="#163631" d="M'+(cx-12)+' '+(h>0?y+48+6*j:y-6*j)+'h24"/>'
          svg+='<ellipse cx="'+cx+'" cy="'+ny+'" rx="7" ry="5" stroke="#163631" stroke-width="2" fill="'+(base>=16?'white':'#163631')+'"/>'
          const dir=h<=-4?1:-1,sx=cx-dir*7
          if(base<32)svg+='<path stroke="#163631" stroke-width="2" d="M'+sx+' '+ny+'v'+(dir*32)+'"/>'
          for(let j=0;j<(base===2?2:base===4?1:0);j++)svg+='<path fill="none" stroke="#163631" stroke-width="2" d="M'+sx+' '+(ny+dir*(32-j*7))+'q12 '+(-dir*5)+' 9 '+(-dir*14)+'"/>'
          if(n.a)svg+='<text font-size="19" x="'+(cx-23)+'" y="'+(ny+6)+'">'+(n.a>0?'♯':'♭')+'</text>'
        }
        svg+='<text x="'+cx+'" y="'+(y+80)+'" font-size="12" text-anchor="middle">'+(n.rest?'Pause':german(n.step,n.a)+n.o)+' · '+(32/base)+(base!==n.d?'.':'')+'</text>'
        sum+=n.d
      }
    }
    area.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" height="'+(rows*200)+'" fill="#163631">'+svg+'</svg>'
    area.firstChild.onclick=e=>{
      const r=e.currentTarget.getBoundingClientRect(),x=e.clientX-r.left-52,y=e.clientY-r.top
      if(x<0||x>=width*cols)return
      const i=Math.floor(y/200)*cols+Math.floor(x/width)
      if(i<notes.length){
        selected=i;const n=notes[i],plain=[32,16,8,4,2].includes(n.d)
        $('dotEd').checked=!plain;$('lengthEd').value=plain?n.d:n.d/1.5
        paint();hear(n)
      }else if(i===notes.length){
        selected=-1
        natural(Math.max(14,Math.min(35,18+Math.round((146-y%200)/6))))
      }
    }
    if(selected<0&&!preserveScroll)area.scrollTop=area.scrollHeight
    $('editInfo').textContent=selected<0?'Takt '+(1+Math.floor(sum/size))+' · '+notes.length+' Einträge':'Ersetzen · Nr. '+(selected+1)
    $('undoEd').disabled=!undo.length;$('redoEd').disabled=!redo.length
    $('deleteEd').disabled=!notes.length;$('listenEd').disabled=!notes.some(n=>!n.rest)
    exportFile()
  }
  $('keysEd').onchange=()=>{$('pianoEd').hidden=$('octEd').hidden=!$('keysEd').checked}
  $('octEd').onchange=piano
  $('meter').onchange=()=>paint()
  $('tonic').onchange=()=>{piano();paint()}
  for(const id of ['piece','author','bpm'])$(id).oninput=exportFile
  $('undoEd').onclick=()=>history(undo,redo)
  $('redoEd').onclick=()=>history(redo,undo)
  $('restEd').onclick=()=>put({rest:true})
  $('appendEd').onclick=()=>{selected=-1;paint()}
  $('deleteEd').onclick=()=>change(notes.filter((_,i)=>i!==(selected<0?notes.length-1:selected)))
  $('fresh').onclick=()=>{
    if(current!=='own'){switchDraft('own');if(notes.length){say('Dein eigener Entwurf ist wieder geöffnet.');return}}
    if(notes.length&&!confirm('Entwurf ersetzen? Speichere ihn vorher als MusicXML.'))return
    notes=[];selected=-1;undo=[];redo=[]
    if($('sessionsEd').length)$('sessionsEd').options[0].text='Mein Stück'
    $('piece').value=$('author').value='';$('meter').value='4/4';$('tonic').value='0';$('bpm').value=88
    piano();paint()
  }
  $('saveEd').onclick=()=>$('downloadEd').click()
  $('loadEd').onclick=()=>$('draftFile').click()
  function loadScore(doc,song=null){
      const val=k=>doc.querySelector(k)?.textContent
      const meter=val('beats')+'/'+val('beat-type')
      if(doc.querySelector('parsererror,chord,backup,forward,grace,time-modification')||doc.querySelectorAll('score-partwise > part').length!==1||!['2','8'].includes(val('divisions'))||doc.querySelectorAll('divisions').length!==1||!['4/4','3/4','2/4','6/8'].includes(meter)||!['0','1','2','-1','-2'].includes(val('fifths')))throw Error()
      const list=[]
      for(const node of doc.querySelectorAll('note')){
        const d=Number(node.querySelector('duration')?.textContent)*8/Number(val('divisions'))
        const n=node.querySelector('rest')?{rest:true,d}:{step:node.querySelector('step').textContent,o:Number(node.querySelector('octave').textContent),a:Number(node.querySelector('alter')?.textContent||0),d}
        if(!Number.isInteger(d)||d<1||d>48||(!n.rest&&(!/^[A-G]$/.test(n.step)||!Number.isInteger(n.o)||n.o<2||n.o>5||![-1,0,1].includes(n.a))))throw Error()
        if(n.rest&&/^draft-\d+-[1-9]\d*$/.test(node.id)&&list.at(-1)?.rest)list.at(-1).d+=d
        else if(node.querySelector('tie[type="stop"]')&&list.length&&pitch(list.at(-1))===pitch(n))list.at(-1).d+=d
        else list.push(n)
      }
      if(!list.length||list.some(n=>![2,3,4,6,8,12,16,24,32,48].includes(n.d)))throw Error()
      if(!song&&current!=='own')switchDraft('own')
      if(!song&&notes.length&&!confirm('Aktuellen Entwurf durch die Datei ersetzen?'))return
      $('piece').value=song?.[0]||val('work-title')||'';$('author').value=song?.[1]||val('creator')||''
      $('bpm').value=Number(doc.querySelector('sound')?.getAttribute('tempo'))||88
      $('meter').value=meter;$('tonic').value=val('fifths')
      notes=list;selected=-1;undo=[];redo=[];piano();paint()
  }
  const drafts=new Map(),fields=['piece','author','meter','tonic','bpm']
  let current='own'
  function switchDraft(key,song=null){
    if(key===current)return
    drafts.set(current,{notes,undo,redo,selected,values:fields.map(id=>$(id).value)})
    const saved=drafts.get(key)
    if(saved){
      ;({notes,undo,redo,selected}=saved)
      fields.forEach((id,i)=>$(id).value=saved.values[i])
    }else loadScore(xml,song)
    current=key
    drafts.delete(key)
    const menu=$('sessionsEd')
    menu.replaceChildren(new Option(title(),key))
    for(const [id,d] of drafts)menu.add(new Option(d.values[0]||'Mein Stück',id))
    menu.hidden=false
    piano();paint();$('draft').scrollTop=0
  }
  $('sessionsEd').onchange=e=>{halt();switchDraft(e.target.value)}
  $('piece').addEventListener('input',()=>{
    if($('sessionsEd').length)$('sessionsEd').options[0].text=title()
  })
  $('draftFile').onchange=async e=>{
    const f=e.target.files[0];if(!f)return
    e.target.value=''
    try{
      loadScore(new DOMParser().parseFromString(await f.text(),'application/xml'))
      if($('sessionsEd').length)$('sessionsEd').options[0].text=title()
    }catch{alert('Bitte hier nur Entwürfe aus diesem Editor öffnen. Für andere MusicXML-Dateien nutze „Datei öffnen“.')}
  }
  $('listenEd').onclick=async()=>{
    stop();ed.hidden=true
    try{await show(serialize(),title())}catch(e){fail(e);ed.hidden=false}
  }
  $('closeEd').onclick=()=>{halt();ed.hidden=true;say('Entwurf bleibt bis zum Neuladen im Editor. Zum Behalten als MusicXML speichern.')}
  launch.onclick=()=>{
    const song=!$('music').hidden&&librarySource
    stop()
    if(song){
      try{switchDraft('song'+songs.indexOf(song),song)}
      catch{say('Das Stück konnte nicht in den Editor übernommen werden.');return}
    }
    $('music').hidden=$('sheet').hidden=library.hidden=true
    ed.hidden=false;piano();paint();if(song)$('draft').scrollTop=0
    ed.scrollIntoView({block:'start'})
    say('Entwurf vor dem Neuladen als MusicXML speichern.')
  }
  const back=document.createElement('button')
  back.className='alt';back.textContent='✎ Zum Editor';back.onclick=launch.onclick
  $('save').after(back)
  document.addEventListener('keydown',e=>{
    if(ed.hidden||e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target.matches('input,select,textarea'))return
    const k=e.key.toUpperCase()
    if(k==='BACKSPACE' || k==='DELETE')$('deleteEd').click()
    else if(/^[CDEFGAH]$/.test(k))natural((+$('octEd').value+(e.shiftKey?1:0))*7+steps.indexOf(k==='H'?'B':k))
    else return
    e.preventDefault()
  })
  new ResizeObserver(()=>{if(!ed.hidden)paint(true)}).observe($('draft'))
}
installEditor()
