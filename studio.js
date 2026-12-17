const $=id=>document.getElementById(id)
const say=t=>$('msg').textContent=t
const cv=$('canvas'), ctx=cv.getContext('2d'), box=$('box')
let pdf, crop, start, worker, side, timeout, xml, toolkit, events=[], audio, frame, group, url
if (!crossOriginIsolated && 'serviceWorker' in navigator && location.protocol==='https:') {
  navigator.serviceWorker.register('./isolation.js').then(()=>navigator.serviceWorker.ready).then(()=>{
    if(!sessionStorage.getItem('isolation-retry')&&!xml&&$('sheet').hidden){
      sessionStorage.setItem('isolation-retry','1');location.reload()
    }
  }).catch(()=>say('Seitenisolierung fehlt. Für Safari bitte den Gerätetest öffnen.'))
}
function lock(on){
  for(const id of ['open','photo','demo','scan','page','reset','part']) $(id).disabled=on
  $('busy').hidden=!on
}
function finish(){
  clearTimeout(timeout);worker?.terminate();side?.terminate();worker=side=null
  $('cancel').hidden=true;lock(false)
}
function fail(err){
  finish()
  const t='Hinweis · '+(err.message||err)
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
  const viewport=p.getViewport({scale:Math.min(200/72,2600/Math.max(v.width,v.height))})
  size(viewport.width,viewport.height)
  await p.render({canvasContext:ctx,viewport}).promise
  p.cleanup();lock(false)
}
$('page').onchange=()=>page().catch(fail)
const cdn='https://cdn.jsdelivr.net/npm/'
async function read(file){
  clear();lock(true);$('sheet').hidden=true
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
    const s=Math.min(1,2600/Math.max(img.width,img.height))
    size(img.width*s,img.height*s);ctx.drawImage(img,0,0,cv.width,cv.height);img.close()
  }
  $('sheet').hidden=false;lock(false);say('Ganze Seite verwenden oder einen Ausschnitt markieren.')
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
  stop();lock(true);$('music').hidden=true
  const [x,y,w,h]=(crop||[0,0,1,1]).map((f,i)=>Math.round(f*(i%2?cv.height:cv.width)))
  const out=document.createElement('canvas'),g=out.getContext('2d')
  out.width=w+64;out.height=Math.max(h+64,Math.min(900,w))
  g.fillStyle='white';g.fillRect(0,0,out.width,out.height);g.drawImage(cv,x,y,w,h,32,(out.height-h)/2,w,h)
  const blob=await new Promise(resolve=>out.toBlob(resolve))
  const bytes=await blob.arrayBuffer()
  const status=t=>{$('status').textContent=t;say(t)}
  $('cancel').hidden=false;status('Erkennung startet …')
  const launch=path=>{
    const w=new Worker('./engine/'+path+'.worker.js',{type:'module'})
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
async function show(text,name){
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
  if(url)URL.revokeObjectURL(url)
  url=URL.createObjectURL(new Blob([text],{type:'application/xml'}));$('save').href=url
  if(!toolkit){
    const base=cdn+'verovio@5.6.0/dist/'
    const [mod,lib]=await Promise.all([import(base+'verovio-module.mjs'),import(base+'verovio.mjs')])
    toolkit=new lib.VerovioToolkit(await mod.default())
  }
  render()
}
// Standardgriff in der engen ersten Lage, bezogen auf klingende MIDI-Töne.
function grip(p){
  for(const [string,open] of [['C',36],['G',43],['D',50],['A',57]]){
    const finger=[0,null,1,2,3,4][p-open]
    if(finger!=null)return {string,finger}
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
  if($('fingers').checked)parts.push(!g?(short?'–':'anderer Griff nötig'):short?g.string+'·'+g.finger:g.string+'-Saite · '+(g.finger?g.finger+'. Finger':'leer'))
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
panel.innerHTML='<div class="row"><label><input id="names" type="checkbox"> Notennamen</label><label><input id="fingers" type="checkbox"> Saite und Fingersatz</label></div><div id="legend" hidden>1. Lage · D·3 bedeutet D-Saite, 3. Finger · 0 = leere Saite · – = anderer Griff</div>'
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
    const resume=playing?Math.max(0,elapsed()):null
    try{render(false);if(resume!==null)play(resume).catch(fail)}catch(e){fail(e)}
  }
}
function guideFor(notes){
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
    el.onclick=async()=>{stop();await sound();tone(note.p,audio.currentTime,.65);highlight([note]);frame=setTimeout(()=>{highlight([]);guideFor([note])},680)}
  })
  events.sort((a,b)=>a.t-b.t)
  if(!events.length)throw Error('Keine spielbaren Noten in dieser Stimme.')
  $('music').hidden=false;lock(false)
  say('Bereit · '+events.length+' Noten. Bitte mit der Vorlage vergleichen.')
  $('position').textContent=events.length+' Noten'
  if(scroll)$('music').scrollIntoView({block:'start'})
}
$('part').onchange=()=>{try{render()}catch(e){fail(e)}}
async function sound(){
  audio??=new AudioContext()
  await audio.resume()
  group=audio.createGain();group.gain.value=.18;group.connect(audio.destination)
}
function tone(p,t,d){
  const o=audio.createOscillator(),g=audio.createGain()
  o.type='triangle';o.frequency.value=440*2**((p-69)/12)
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.8,t+Math.min(.018,d/4))
  g.gain.linearRampToValueAtTime(.56,t+d*.8);g.gain.linearRampToValueAtTime(0,t+d)
  o.connect(g).connect(group);o.start(t);o.stop(t+d+.01)
}
let active=[],playing=false,offset=0,base=0,speed=1
function highlight(notes){
  if(notes.length===active.length&&notes.every((n,i)=>n===active[i]))return
  guideFor(notes)
  active.forEach(n=>n.el.classList.remove('active'))
  notes.forEach(n=>n.el.classList.add('active'))
  if(notes.length&&notes[0]!==active[0]){
    const r=notes[0].el.getBoundingClientRect()
    if(r.top<0||r.bottom>innerHeight-115)notes[0].el.scrollIntoView({block:'center'})
  }
  active=notes
}
function stop(){
  playing=false;clearTimeout(frame);group?.disconnect();highlight([])
  $('play').textContent='▶ Vorspielen';offset=0
}
function elapsed(){return offset+(audio.currentTime-base)*speed}
async function play(from=0){
  stop();await sound()
  offset=from;speed=+$('speed').value/100;base=audio.currentTime+.05;playing=true
  $('play').textContent='↻ Von vorn'
  let i=0
  const end=Math.max(...events.map(n=>n.t+n.d))
  function tick(){
    const t=elapsed()
    if(t>end)return stop()
    while(i<events.length&&events[i].t<t+.18){
      const n=events[i++],when=Math.max(n.t,from)
      if(n.t+n.d>when)tone(n.p,Math.max(audio.currentTime,base+(when-from)/speed),(n.t+n.d-when)/speed)
    }
    highlight(events.filter(n=>n.t<=t&&t<n.t+n.d))
    frame=setTimeout(tick,25)
  }
  tick()
}
$('play').onclick=()=>play().catch(fail)
$('stop').onclick=stop
$('speed').oninput=()=>{$('rate').textContent=$('speed').value+' %'}
$('speed').onchange=()=>{if(playing)play(Math.max(0,elapsed())).catch(fail)}
$('demo').onclick=async()=>{
  clear();$('sheet').hidden=true
  const melody=['G2 G2 D3 D3','E3 E3 D3','C3 C3 B2 B2','A2 A2 G2']
  const notes=melody.map((bar,i)=>'<measure number="'+(i+1)+'">'+(i?'':'<attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes>')+bar.split(' ').map(([p,o],j)=>{
    const h=i%2&&j===2
    return '<note><pitch><step>'+p+'</step><octave>'+o+'</octave></pitch><duration>'+(h?2:1)+'</duration><type>'+(h?'half':'quarter')+'</type></note>'
  }).join('')+'</measure>').join('')
  try{
    await sound()
    await show('<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Cello</part-name></score-part></part-list><part id="P1">'+notes+'</part></score-partwise>','Morgen kommt der Weihnachtsmann')
    await play()
  }catch(e){fail(e)}
}
