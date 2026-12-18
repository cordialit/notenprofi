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
  stop();lock(true);$('music').hidden=true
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
    const resume=playing?Math.max(0,elapsed()):null
    try{render(false);if(resume!==null)play(resume).catch(fail)}catch(e){fail(e)}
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
  clear();$('sheet').hidden=true
  library.hidden=true;toggle.setAttribute('aria-expanded','false')
  try{
    if(listen)await sound()
    await show(arrangement(song),song[0])
    say(song[1]+' · '+song[2]+' · '+events.length+' Noten')
    if(listen)await play()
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
