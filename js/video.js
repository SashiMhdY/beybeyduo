/* ===== BeyBeyDuo : vidéo des rounds =====
   La caméra filme chaque round : l'enregistrement démarre avec le 3, 2, 1 et s'arrête 2 s après le point
   (ou le round nul). Le ralenti passe ensuite à l'écran. Les clips sont gardés dans l'appli (IndexedDB).
   Photos : une web app ne peut pas écrire seule dans l'app Photos ; le bouton « Photos » ouvre la feuille
   de partage d'iOS, où « Enregistrer la vidéo » range le clip dans Photos. */

const VKEY={on:'arene_vid',cam:'arene_vcam',mic:'arene_vmic',q:'arene_vq',inc:'arene_vinc'};
const VCFG={on:true,cam:'user',mic:true,q:1080,inc:false};
function vidCfgLoad(){
  const g=(k,d)=>{ try{ const v=localStorage.getItem(k); return v===null?d:v; }catch(e){ return d; } };
  VCFG.on=g(VKEY.on,'1')==='1'; VCFG.cam=g(VKEY.cam,'user')==='environment'?'environment':'user';
  VCFG.mic=g(VKEY.mic,'1')==='1'; VCFG.q=g(VKEY.q,'1080')==='720'?720:1080; VCFG.inc=g(VKEY.inc,'0')==='1';
}
vidCfgLoad();
const VTAIL=2000, VMAX=180000, VCOL=['#39ff8c','#ff2d95'];
const VID={stream:null,asking:false,rec:null,stopT:0,maxT:0,last:null,rate:.5,mk:0,cache:{},src:null,cv:null,cs:null,raf:0,wake:null,n:0,reopen:null,toastT:0,persist:false};

const vidOn=()=>VCFG.on&&!!VID.stream;

/* ----- stockage des clips (IndexedDB, base séparée des toupies) ----- */
const VDB={p:null};
function vdb(){
  if(!VDB.p) VDB.p=new Promise((res,rej)=>{ try{ const r=indexedDB.open('beybeyduo-videos',1);
    r.onupgradeneeded=()=>{ const d=r.result; if(!d.objectStoreNames.contains('clips')) d.createObjectStore('clips',{keyPath:'id'}); };
    r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }catch(e){ rej(e); } });
  return VDB.p;
}
function vTx(mode,fn){
  return vdb().then(d=>new Promise((res,rej)=>{ const tx=d.transaction('clips',mode), q=fn(tx.objectStore('clips')); let out;
    if(q) q.onsuccess=()=>{ out=q.result; }; tx.oncomplete=()=>res(out); tx.onerror=()=>rej(tx.error); tx.onabort=()=>rej(tx.error); }));
}
const vClean=c=>{ const o={}; for(const k in c) if(k[0]!=='_') o[k]=c[k]; return o; };
const vPut=c=>vTx('readwrite',s=>s.put(vClean(c)));
const vAll=()=>vTx('readonly',s=>s.getAll()).then(a=>a||[]);
const vDel=id=>vTx('readwrite',s=>s.delete(id));
const vCnt=()=>vTx('readonly',s=>s.count()).then(n=>n||0);
/* fiches anciennes ou incomplètes : valeurs par défaut pour l'affichage */
function vNorm(c){ if(!Array.isArray(c.n)) c.n=['','']; if(!Array.isArray(c.s)) c.s=[0,0]; if(c.p===undefined) c.p=null; return c; }
function vUrl(c){ if(!c._u) c._u=URL.createObjectURL(c.blob); return c._u; }
function vFree(keep){ Object.values(VID.cache).forEach(c=>{ if(c._u&&!(keep&&keep(c))){ try{ URL.revokeObjectURL(c._u); }catch(e){} delete c._u; } }); }
const vMo=b=>(b/1048576).toFixed(b<1048576*10?1:0).replace('.',',')+' Mo';
function vPersist(){ if(VID.persist) return; VID.persist=true; try{ navigator.storage&&navigator.storage.persist&&navigator.storage.persist().catch(()=>{}); }catch(e){} }

/* ----- petit message flottant ----- */
function vidToast(t){
  let e=document.getElementById('vtoast'); if(!e){ e=document.createElement('div'); e.id='vtoast'; e.className='vtoast'; e.setAttribute('role','status'); document.body.appendChild(e); }
  e.textContent=t; e.classList.add('show'); clearTimeout(VID.toastT); VID.toastT=setTimeout(()=>e.classList.remove('show'),4200);
}

/* ----- caméra ----- */
function vidSrc(){
  if(!VID.src){ const v=document.createElement('video'); v.muted=true; v.playsInline=true; v.autoplay=true; v.setAttribute('playsinline',''); v.setAttribute('muted','');
    v.className='vsrc'; v.setAttribute('aria-hidden','true'); document.body.appendChild(v); VID.src=v; }
  VID.src.srcObject=VID.stream; const p=VID.src.play(); if(p&&p.catch) p.catch(()=>{});
}
async function vidCam(){
  if(VID.stream||VID.asking||!VCFG.on) return;
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){ vidToast('La caméra n\'est pas disponible ici : les rounds ne seront pas filmés.'); return; }
  VID.asking=true;
  const W=VCFG.q===720?1280:1920, H=VCFG.q===720?720:1080;
  const v={facingMode:{ideal:VCFG.cam},width:{ideal:W},height:{ideal:H},frameRate:{ideal:30}};
  try{
    let s;
    try{ s=await navigator.mediaDevices.getUserMedia({video:v,audio:VCFG.mic}); }
    catch(e){ if(!VCFG.mic) throw e; s=await navigator.mediaDevices.getUserMedia({video:v,audio:false}); }
    if(!G||!VCFG.on||VID.stream){ s.getTracks().forEach(t=>t.stop()); return; }
    VID.stream=s; vidSrc();
    /* caméra coupée par le système (appel, autre appli) : on la relance une fois, sans boucle */
    s.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>{ if(VID.stream!==s) return; VID.stream=null; if(VID.src) VID.src.srcObject=null;
      if(G&&G.phase!=='count') arena();
      if(G&&VCFG.on&&!VID.retry){ VID.retry=1; setTimeout(()=>{ if(G&&VCFG.on&&!VID.stream&&document.visibilityState==='visible') vidCam(); },1200); } }));
    if(G&&G.phase!=='count') arena();
  }catch(e){
    vidToast(e&&e.name==='NotAllowedError'?'Caméra refusée : autorise-la dans Réglages, Apps, Safari, Caméra pour filmer les rounds.':'Caméra indisponible : les rounds ne seront pas filmés.');
  }finally{ VID.asking=false; }
}
function vidCamOff(){
  if(VID.stream) VID.stream.getTracks().forEach(t=>{ try{ t.stop(); }catch(e){} });
  VID.stream=null; if(VID.src) VID.src.srcObject=null;
}
/* l'iPhone coupe la caméra quand l'appli passe en arrière-plan : on la relance au retour */
function vidRevive(){
  if(!G||!VCFG.on) return;
  if(VID.stream&&VID.stream.getVideoTracks().every(t=>t.readyState==='ended')) VID.stream=null;
  if(!VID.stream) vidCam();
}

/* ----- écran allumé pendant le match ----- */
async function wakeOn(){ try{ if('wakeLock' in navigator&&!VID.wake){ const w=await navigator.wakeLock.request('screen'); VID.wake=w; w.addEventListener('release',()=>{ if(VID.wake===w) VID.wake=null; }); } }catch(e){} }
function wakeOff(){ const w=VID.wake; VID.wake=null; try{ w&&w.release(); }catch(e){} }
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&G){ wakeOn(); vidRevive(); } });

/* image de la caméra : l'aperçu visible de l'arène s'il tourne (iOS peut mettre en pause une vidéo cachée), sinon la vidéo cachée */
function vSrcEl(){ const v=document.querySelector('#camw video.vlv'); return v&&v.videoWidth&&v.readyState>=2?v:VID.src; }
/* petite vignette JPEG (≈15 Ko) prise au moment du point, pour la liste Mes vidéos (plus léger qu'une vidéo par ligne) */
function vSnap(){
  try{ const v=vSrcEl(); if(!v||!v.videoWidth||v.readyState<2) return '';
    const k=320/Math.max(v.videoWidth,v.videoHeight), cv=document.createElement('canvas'); cv.width=Math.round(v.videoWidth*k); cv.height=Math.round(v.videoHeight*k);
    cv.getContext('2d').drawImage(v,0,0,cv.width,cv.height); return cv.toDataURL('image/jpeg',.72);
  }catch(e){ return ''; }
}

/* ----- enregistrement ----- */
function vidMime(){
  if(typeof MediaRecorder==='undefined') return null;
  const L=['video/mp4;codecs="avc1.640028,mp4a.40.2"','video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
  for(const m of L){ try{ if(MediaRecorder.isTypeSupported(m)) return m; }catch(e){} }
  return '';
}
function vidMeta(partial){
  const h=partial?{}:(G.hist[G.hist.length-1]||{});
  return {n:[G.M.names[0],G.M.names[1]],b:[cur(0).blade,cur(1).blade],s:[G.score[0],G.score[1]],p:typeof h.p==='number'?h.p:null,pts:h.pts||0,k:h.k||'',
    round:G.round,mn:G.mn,bo:G.bo>1?G.bo:0,cat:G.tour?'tournoi':'simple'};
}
function vidRecStart(){
  if(!vidOn()||!G) return;
  if(VID.rec) vidRecStop();
  const mime=vidMime();
  if(mime===null){ vidToast('Cet appareil ne sait pas enregistrer de vidéo ici.'); return; }
  let stream=VID.stream;
  if(VCFG.inc){ const cs=vidCanvasStream(); if(cs) stream=cs; }
  const opt={videoBitsPerSecond:VCFG.q===720?3500000:6000000}; if(VID.stream.getAudioTracks().length) opt.audioBitsPerSecond=128000; if(mime) opt.mimeType=mime;
  let r; try{ r=new MediaRecorder(stream,opt); }catch(e){ try{ r=new MediaRecorder(stream); }catch(e2){ vidCanvasStop(); vidToast('Impossible de lancer l\'enregistrement.'); return; } }
  const rec={r,chunks:[],mime:r.mimeType||mime||'video/mp4',t0:Date.now(),t1:0,mk:VID.mk,stopping:false,meta:null,th:'',disc:false,done:false};
  r.ondataavailable=e=>{ if(e.data&&e.data.size) rec.chunks.push(e.data); };
  /* arrêt imprévu (caméra coupée par le système, erreur) : on range quand même le clip */
  r.onstop=()=>{ if(VID.rec===rec){ VID.rec=null; clearTimeout(VID.stopT); clearTimeout(VID.maxT); vRecClose(rec); vidCanvasStop(); } vidRecDone(rec); };
  r.onerror=()=>{ if(VID.rec===rec) vidRecStop(); };
  try{ r.start(1000); }catch(e){ vidCanvasStop(); vidToast('Impossible de lancer l\'enregistrement.'); return; }
  VID.rec=rec; VID.reopen=null;
  clearTimeout(VID.maxT); VID.maxT=setTimeout(()=>{ if(VID.rec===rec) vidRecStop(); },VMAX);
  /* vignette de secours prise au lancer (remplacée par celle du point) */
  setTimeout(()=>{ if(VID.rec===rec&&!rec.stopping&&!rec.th) rec.th=vSnap(); },4500);
  vidMount();
}
/* point marqué ou round nul : on garde encore VTAIL ms d'images, le temps que la toupie s'arrête */
function vidRoundEnd(){
  const rec=VID.rec;
  if(rec&&!rec.stopping){ rec.meta=vidMeta(); rec.th=vSnap()||rec.th; rec.stopping=true; clearTimeout(VID.stopT); VID.stopT=setTimeout(()=>{ if(VID.rec===rec) vidRecStop(); },VTAIL); }
  else if(!rec&&VID.reopen){ const c=VID.cache[VID.reopen]; VID.reopen=null; if(c){ Object.assign(c,vidMeta()); vPut(c).catch(()=>{}); } }
}
/* « Annuler » : si le clip n'est pas fini, on continue de filmer ; sinon le prochain point corrigera sa fiche */
function vidUndo(){
  const rec=VID.rec;
  if(rec&&rec.stopping){ clearTimeout(VID.stopT); rec.stopping=false; rec.meta=null; return; }
  const c=VID.last; if(!rec&&c&&G&&c.mk===VID.mk&&c.mn===G.mn&&c.round===G.round) VID.reopen=c.id;
}
function vidRecStop(){
  const rec=VID.rec; if(!rec) return;
  VID.rec=null; clearTimeout(VID.stopT); clearTimeout(VID.maxT); vRecClose(rec);
  try{ if(rec.r.state!=='inactive') rec.r.stop(); else vidRecDone(rec); }catch(e){ vidRecDone(rec); }
  vidCanvasStop(); vidMount();
}
function vRecClose(rec){ rec.t1=Date.now(); if(!rec.meta&&!rec.disc){ if(G) rec.meta=vidMeta(true); else rec.disc=true; } if(!rec.disc&&!rec.th) rec.th=vSnap(); }
function vidRecCancel(){ const rec=VID.rec; if(!rec) return; rec.disc=true; vidRecStop(); }
async function vidRecDone(rec){
  if(rec.done) return; rec.done=true;
  if(rec.disc||!rec.chunks.length){ vidMount(); return; }
  const type=(rec.mime||'video/mp4').split(';')[0], blob=new Blob(rec.chunks,{type});
  const c=vNorm(Object.assign({id:rec.t0+'-'+(++VID.n),t:rec.t0,dur:(rec.t1||Date.now())-rec.t0,mime:type,size:blob.size,mk:rec.mk,sh:0,blob,th:rec.th||''},rec.meta||{}));
  VID.cache[c.id]=c; VID.last=c;
  /* caméra coupée pendant les 2 s de fin : le ralenti s'affiche quand même dès que le clip est prêt */
  if(G&&!document.getElementById('camw')&&vidRoundClip()===c&&(G.phase==='scored'||G.phase==='over')&&typeof arena==='function') arena(); else vidMount();
  try{ await vPut(c); c._db=1; vPersist(); }catch(e){ vidToast('Plus assez de place pour garder la vidéo dans l\'appli : envoie-la dans Photos maintenant.'); }
}

/* ----- score incrusté dans la vidéo (option) ----- */
function vidCanvasStream(){
  try{
    const src=VID.src; if(!src||!src.videoWidth) return null;
    const cv=VID.cv||(VID.cv=document.createElement('canvas')); if(!cv.captureStream) return null;
    cv.width=src.videoWidth; cv.height=src.videoHeight;
    const cx=cv.getContext('2d'); vidCanvasStop();
    let last=0; const loop=t=>{ if(!VID.raf) return; if(t-last>=30){ last=t; vidDraw(cx,cv,vSrcEl()); } VID.raf=requestAnimationFrame(loop); };
    vidDraw(cx,cv,src); VID.raf=requestAnimationFrame(loop);
    const s=cv.captureStream(30); VID.stream.getAudioTracks().forEach(t=>s.addTrack(t)); VID.cs=s;
    return s;
  }catch(e){ vidCanvasStop(); return null; }
}
function vidCanvasStop(){
  if(VID.raf) cancelAnimationFrame(VID.raf); VID.raf=0;
  if(VID.cs){ VID.cs.getVideoTracks().forEach(t=>{ try{ t.stop(); }catch(e){} }); VID.cs=null; }
}
function vidDraw(cx,cv,src){
  const W=cv.width,H=cv.height,u=Math.min(W,H)/720,F='"Chakra Petch",system-ui,sans-serif';
  try{ cx.drawImage(src,0,0,W,H); }catch(e){}
  if(!G) return;
  const bh=96*u, g=cx.createLinearGradient(0,H-bh*1.7,0,H);
  g.addColorStop(0,'rgba(0,0,0,0)'); g.addColorStop(1,'rgba(0,0,0,.78)'); cx.fillStyle=g; cx.fillRect(0,H-bh*1.7,W,bh*1.7);
  cx.textBaseline='middle'; const y=H-bh/2;
  cx.font=`700 ${36*u}px ${F}`;
  const a=typeof LP==='function'?LP():0, b=1-a;
  cx.textAlign='left'; cx.fillStyle=VCOL[a]; cx.fillText(`${G.M.names[a]}  ${G.score[a]}`,26*u,y);
  cx.textAlign='right'; cx.fillStyle=VCOL[b]; cx.fillText(`${G.score[b]}  ${G.M.names[b]}`,W-26*u,y);
  cx.textAlign='center'; cx.fillStyle='#fff'; cx.font=`600 ${22*u}px ${F}`; cx.fillText(`ROUND ${G.round}`,W/2,y);
  cx.textAlign='left'; cx.fillStyle='rgba(255,255,255,.85)'; cx.font=`600 ${20*u}px ${F}`; cx.fillText('BEYBEYDUO',22*u,32*u);
  const r=VID.rec, m=r&&r.stopping&&r.meta;
  if(m){
    cx.textAlign='center'; cx.lineWidth=6*u; cx.strokeStyle='rgba(0,0,0,.6)';
    const big=m.p===null||m.p<0?'ROUND NUL':m.k?`${m.k.toUpperCase()} FINISH`:`+${m.pts}`;
    cx.font=`700 ${70*u}px ${F}`; cx.fillStyle=m.p>=0?VCOL[m.p]:'#fff'; cx.strokeText(big,W/2,H*.42); cx.fillText(big,W/2,H*.42);
    if(m.p>=0){ const s=`${m.n[m.p]} +${m.pts}`; cx.font=`700 ${40*u}px ${F}`; cx.fillStyle='#fff'; cx.strokeText(s,W/2,H*.42+72*u); cx.fillText(s,W/2,H*.42+72*u); }
  }
}

/* ----- affichage dans l'arène ----- */
function vidStage(){ const rp=G&&(G.phase==='scored'||G.phase==='over')&&vidRoundClip(); return vidOn()||rp?'<div class="cam" id="camw"></div>':''; }
function vidRoundClip(){ const c=VID.last; return c&&G&&!VID.rec&&c.mk===VID.mk&&c.mn===G.mn&&c.round===G.round?c:null; }
function vidMount(){
  const w=document.getElementById('camw');
  if(w&&G){
    const ph=G.phase, c=(ph==='scored'||ph==='over')?vidRoundClip():null, mode=c?'rp:'+c.id:'live';
    if(w.dataset.mode!==mode){
      w.dataset.mode=mode;
      if(c){
        w.innerHTML='<video class="vrp" muted playsinline autoplay loop></video><button class="vtag" id="vtag" onclick="vidRate()" aria-label="Changer la vitesse du ralenti"></button><button class="vphb" id="vphb" onclick="vidShareLast()">Photos</button><button class="vbgb" onclick="vidBig()" aria-label="Agrandir la vidéo">'+VIC_BIG+'<b class="vtl">Agrandir</b></button>';
        const v=w.querySelector('video'), fix=()=>{ try{ v.playbackRate=VID.rate; }catch(e){} };
        v.addEventListener('click',()=>vidBig());
        v.defaultPlaybackRate=VID.rate; v.addEventListener('loadedmetadata',fix); v.addEventListener('play',fix);
        v.src=vUrl(c); const p=v.play(); if(p&&p.catch) p.catch(()=>{});
      }else{
        w.innerHTML='<video class="vlv" muted playsinline autoplay></video><span class="vrec" id="vrec" hidden>REC</span>';
        const v=w.querySelector('video'); v.muted=true; v.srcObject=VID.stream; v.classList.toggle('mir',VCFG.cam==='user');
        const p=v.play(); if(p&&p.catch) p.catch(()=>{});
      }
    }
    const rb=document.getElementById('vrec'); if(rb) rb.hidden=!VID.rec;
    const tg=document.getElementById('vtag'); if(tg) tg.innerHTML=VID.rate===1?'<span class="vtl">Vitesse </span>×1':'<span class="vtl">Ralenti </span>×'+String(VID.rate).replace('.',',');
    const pb=document.getElementById('vphb'); if(pb&&c) pb.textContent='Photos'+(c.sh?' ✓':'');
  }
  const ch=document.getElementById('vch'); if(ch) ch.innerHTML=vidChipsIn();
}
const vRateL=r=>r===1?'Vitesse normale':'Ralenti ×'+String(r).replace('.',',');
function vidChipsIn(){
  if(!G||(G.phase!=='scored'&&G.phase!=='over')) return '';
  const c=vidRoundClip(); if(!VCFG.on&&!c) return ''; let h='';
  const fd=typeof arenaSplit==='function'&&!!arenaSplit();
  if(c&&fd) h+=`<button class="chip" onclick="vidRate()">${vRateL(VID.rate)}</button><button class="chip vph" onclick="vidShareLast()">Photos${c.sh?' ✓':''}</button><button class="chip vbgc" onclick="vidBig()">${VIC_BIG}Agrandir</button>`;
  else if(VID.rec) h+='<button class="chip" disabled>Vidéo en cours…</button>';
  if(G.phase==='over'){ const n=Object.values(VID.cache).filter(x=>x.mk===VID.mk).length; if(n>1) h+=`<button class="chip vph" onclick="vidShareMatch()">Tout le match dans Photos (${n})</button>`; }
  return h;
}
function vidChips(){ return `<span class="vch" id="vch">${vidChipsIn()}</span>`; }
function vidRate(){
  const L=[.5,.25,1]; VID.rate=L[(L.indexOf(VID.rate)+1)%L.length];
  document.querySelectorAll('#camw video.vrp,#vpl,#vbv').forEach(v=>{ try{ v.defaultPlaybackRate=VID.rate; v.playbackRate=VID.rate; }catch(e){} });
  vidMount(); vplRefresh();
}

/* ----- vidéo agrandie : sur l'arène coupée, la vidéo prend toute la moitié haute (ou gauche) et les commandes la moitié basse (ou droite) ;
   sinon elle prend tout l'écran avec les commandes en bas. Le lecteur de l'iPhone (barre de lecture, plein écran) reste disponible. ----- */
const VIC_BIG='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
let VBIG=null, VBF=null;
const vRateChips=()=>[1,.5,.25].map(r=>`<button class="chip ${VID.rate===r?'on':''}" onclick="vidRateSet(${r})" aria-pressed="${VID.rate===r}">${r===1?'Vitesse ×1':'×'+String(r).replace('.',',')}</button>`).join('');
function vbCls(){ const sp=typeof arenaSplit==='function'?arenaSplit():''; return 'vbig'+(sp==='h'?' sh':sp==='v'?' sv':''); }
function vidBig(id){
  const c=id?VID.cache[id]:vidRoundClip(); if(!c||!c.blob) return;
  VBIG=c.id; VBF=document.activeElement;
  let e=document.getElementById('vbig');
  if(!e){ e=document.createElement('div'); e.id='vbig'; e.setAttribute('role','dialog'); e.setAttribute('aria-modal','true'); e.setAttribute('aria-label','Vidéo agrandie'); document.body.appendChild(e); }
  e.className=vbCls();
  e.innerHTML=`<div class="vbw"><video id="vbv" playsinline autoplay loop controls src="${vUrl(c)}"></video></div><div class="vbc"><div class="vbi">${esc(c.n[0])} ${c.s[0]} – ${c.s[1]} ${esc(c.n[1])}${c.p>=0&&c.k?` · ${esc(c.k)} Finish`:''}</div><div class="vbr" id="vbr">${vRateChips()}</div><div class="vbb"><button class="chip vph" onclick="vidShare(['${c.id}'])">Photos${c.sh?' ✓':''}</button><button class="go" onclick="vidBigClose()">Fermer</button></div></div><button class="vbx" onclick="vidBigClose()" aria-label="Fermer la vidéo agrandie">✕</button>`;
  const v=document.getElementById('vbv'), fix=()=>{ try{ v.playbackRate=VID.rate; }catch(e){} };
  v.defaultPlaybackRate=VID.rate; v.addEventListener('loadedmetadata',fix); v.addEventListener('play',fix);
  /* ouverte par un toucher : le son du clip peut jouer ; si le navigateur refuse, on la lance sans le son */
  const p=v.play(); if(p&&p.catch) p.catch(()=>{ v.muted=true; v.play().catch(()=>{}); });
  const sm=document.querySelector('#camw video.vrp'); if(sm) try{ sm.pause(); }catch(x){}
  setTimeout(()=>{ const b=e.querySelector('.vbx'); if(b) b.focus(); },50);
}
function vidBigClose(){
  const e=document.getElementById('vbig'); if(!e) return;
  const v=document.getElementById('vbv'); if(v){ try{ v.pause(); v.removeAttribute('src'); v.load(); }catch(x){} }
  e.remove(); VBIG=null;
  const sm=document.querySelector('#camw video.vrp'); if(sm){ const p=sm.play(); if(p&&p.catch) p.catch(()=>{}); }
  try{ if(VBF&&VBF.isConnected) VBF.focus(); }catch(x){} VBF=null;
}
addEventListener('keydown',ev=>{ if(ev.key==='Escape'&&document.getElementById('vbig')){ ev.stopPropagation(); vidBigClose(); } },true);
addEventListener('resize',()=>{ const e=document.getElementById('vbig'); if(e) e.className=vbCls(); });

/* ----- vers l'app Photos (feuille de partage) ----- */
function vName(c){
  const d=new Date(c.t),p=n=>String(n).padStart(2,'0'),cl=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,16)||'J';
  return `BeyBeyDuo_${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}_${cl(c.n&&c.n[0])}-vs-${cl(c.n&&c.n[1])}_M${c.mn||1}R${c.round||1}.${/webm/.test(c.mime)?'webm':'mp4'}`;
}
async function vidShare(ids){
  const cs=ids.map(i=>VID.cache[i]).filter(c=>c&&c.blob); if(!cs.length) return;
  const files=cs.map(c=>new File([c.blob],vName(c),{type:c.mime||'video/mp4'}));
  let can=false; try{ can=!!(navigator.canShare&&navigator.canShare({files})); }catch(e){}
  if(can){
    try{ await navigator.share({files}); }
    catch(e){ if(e&&e.name==='AbortError') return; vidToast('Le partage n\'a pas marché : réessaie depuis Mes vidéos.'); return; }
  }else{
    cs.forEach(c=>{ const a=document.createElement('a'); a.href=vUrl(c); a.download=vName(c); document.body.appendChild(a); a.click(); a.remove(); });
    vidToast(cs.length>1?cs.length+' vidéos téléchargées.':'Vidéo téléchargée.');
  }
  const now=Date.now(); cs.forEach(c=>{ c.sh=now; vPut(c).catch(()=>{}); });
  vidMount(); if(document.getElementById('vgal')) vidGallery();
  const bp=document.querySelector('#vbig .vph'); if(bp) bp.textContent='Photos ✓';
}
function vidShareLast(){ const c=vidRoundClip(); if(c) vidShare([c.id]); }
function vidShareMatch(){ vidShare(Object.values(VID.cache).filter(c=>c.mk===VID.mk).sort((a,b)=>a.t-b.t).map(c=>c.id)); }

/* ----- Mes vidéos ----- */
function vDesc(c){
  const d=new Date(c.t), dt=d.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  const fin=c.p===null||c.p===undefined?'Sans résultat':c.p<0?'Round nul':`${c.k?c.k+' Finish · ':''}${esc(c.n[c.p])} +${c.pts}`;
  return `${dt} · ${c.bo?'Match '+(c.mn||1)+' · ':''}Round ${c.round||1} · ${fin} · ${Math.round((c.dur||0)/1000)} s · ${vMo(c.size||0)}`;
}
async function vidGallery(){
  let L=[]; try{ L=await vAll(); }catch(e){}
  const mem=Object.values(VID.cache);
  L=L.map(c=>{ const m=VID.cache[c.id]; if(m){ m.sh=c.sh||m.sh; m._db=1; return m; } vNorm(c); c._db=1; VID.cache[c.id]=c; return c; });
  mem.forEach(m=>{ if(!L.some(c=>c.id===m.id)) L.push(m); });
  L.sort((a,b)=>b.t-a.t);
  const keep=c=>G&&c.mk===VID.mk; vFree(keep);
  const tot=L.reduce((s,c)=>s+(c.size||0),0), todo=L.filter(c=>!c.sh).slice(0,10), sent=L.filter(c=>c.sh);
  const q=a=>JSON.stringify(a.map(c=>c.id)).replace(/"/g,"'");
  const rows=L.map(c=>`<div class="vcard"><button class="vth" onclick="vidPlay('${c.id}')" aria-label="Voir la vidéo">${/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(c.th||'')?`<img src="${c.th}" alt="" loading="lazy">`:`<video muted playsinline preload="metadata" src="${vUrl(c)}#t=0.5"></video>`}<span aria-hidden="true">▶</span></button><div class="vinf"><b>${esc(c.n[0])} ${c.s[0]} – ${c.s[1]} ${esc(c.n[1])}</b><small>${vDesc(c)}</small></div><div class="vbt"><button class="chip" onclick="vidShare(['${c.id}'])">Photos${c.sh?' ✓':''}</button><button class="chip dng" onclick="vidDel('${c.id}',this)">Supprimer</button></div></div>`).join('');
  shOpen(`<div class="fwrap" id="vgal"><div class="fh"><h2>Mes vidéos</h2><button class="chip sq" onclick="vidGalClose()" aria-label="Fermer">✕</button></div>
    <div class="fhelp">${L.length?`${L.length} vidéo${L.length>1?'s':''} · ${vMo(tot)}. <b>Photos</b> ouvre le partage de l'iPhone : choisis « Enregistrer la vidéo ». ✓ = déjà envoyée.`:'Aucune vidéo pour l\'instant. Active la vidéo et lance un match : chaque round est filmé.'}</div>
    <div class="vlist">${rows}</div>
    ${L.length?`<div class="fact vfa">${todo.length?`<button class="go sm" onclick="vidShare(${q(todo)})">Envoyer ${todo.length>1?'les '+todo.length+' vidéos':'la vidéo'} pas encore dans Photos</button>`:''}${sent.length?`<button class="chip dng" onclick="vidDelSent(this)">Supprimer les ${sent.length} vidéo${sent.length>1?'s':''} déjà envoyée${sent.length>1?'s':''}</button>`:''}</div>`:''}</div>`);
}
function vidGalClose(){ vFree(c=>G&&c.mk===VID.mk); fmClose(); }
function vAsk(btn){ if(btn.dataset.ok&&Date.now()-btn.dataset.ok<3500) return true; btn.dataset.ok=Date.now(); btn.dataset.txt=btn.textContent; btn.textContent='Confirmer ?'; setTimeout(()=>{ if(btn.isConnected&&btn.dataset.txt){ btn.textContent=btn.dataset.txt; delete btn.dataset.ok; } },3500); return false; }
async function vidDel(id,btn){
  if(btn&&!vAsk(btn)) return;
  const c=VID.cache[id]; if(c&&c._u){ try{ URL.revokeObjectURL(c._u); }catch(e){} }
  delete VID.cache[id]; if(VID.last&&VID.last.id===id) VID.last=null;
  try{ await vDel(id); }catch(e){}
  if(document.getElementById('vgal')) vidGallery(); else if(document.getElementById('vpw')) vidGallery();
}
async function vidDelSent(btn){
  if(!vAsk(btn)) return;
  const ids=Object.values(VID.cache).filter(c=>c.sh).map(c=>c.id);
  for(const id of ids){ const c=VID.cache[id]; if(c&&c._u){ try{ URL.revokeObjectURL(c._u); }catch(e){} } delete VID.cache[id]; if(VID.last&&VID.last.id===id) VID.last=null; try{ await vDel(id); }catch(e){} }
  vidGallery();
}
let VPL=null;
function vidPlay(id){
  const c=VID.cache[id]; if(!c) return; VPL=id;
  shOpen(`<div class="fwrap" id="vpw"><div class="fh"><h2>${esc(c.n[0])} ${c.s[0]} – ${c.s[1]} ${esc(c.n[1])}</h2><button class="chip sq" onclick="vidGallery()" aria-label="Retour">✕</button></div>
    <div class="vpl"><video id="vpl" controls playsinline autoplay loop src="${vUrl(c)}"></video></div>
    <div class="mut note">${vDesc(c)}</div>
    <div class="fact vfa"><div class="vrt" id="vrt"></div><button class="go sm" onclick="vidShare(['${c.id}'])">Photos${c.sh?' ✓':''}</button><button class="chip vbgc" onclick="vidBig('${c.id}')">${VIC_BIG}Agrandir</button><button class="chip" onclick="vidGallery()">Retour à mes vidéos</button></div></div>`);
  const v=document.getElementById('vpl'), fix=()=>{ try{ v.playbackRate=VID.rate; }catch(e){} };
  v.defaultPlaybackRate=VID.rate; v.addEventListener('loadedmetadata',fix); v.addEventListener('play',fix);
  vplRefresh();
}
function vplRefresh(){ const b=document.getElementById('vbr'); if(b) b.innerHTML=vRateChips(); const e=document.getElementById('vrt'); if(e) e.innerHTML=[1,.5,.25].map(r=>`<button class="chip ${VID.rate===r?'on':''}" onclick="vidRateSet(${r})">${r===1?'×1':'×'+String(r).replace('.',',')}</button>`).join(''); }
function vidRateSet(r){ VID.rate=r; document.querySelectorAll('#vpl,#vbv,#camw video.vrp').forEach(v=>{ try{ v.defaultPlaybackRate=r; v.playbackRate=r; }catch(e){} }); vplRefresh(); vidMount(); }

/* ----- réglages ----- */
function vidSet(k,v){
  try{ localStorage.setItem(VKEY[k],v); }catch(e){}
  vidCfgLoad(); if(k!=='inc') vidCamOff();
  if(typeof draw==='function') draw();
}
function vidOptsUI(){
  const seg=(k,list,cur)=>'<div class="frame">'+list.map(([v,l])=>`<button class="${String(cur)===String(v)?'on':''}" onclick="vidSet('${k}','${v}')"><span>${l}</span></button>`).join('')+'</div>';
  setTimeout(vidCount,0);
  return '<div class="optl">Vidéo des rounds</div>'+seg('on',[['1','Activée'],['0','Désactivée']],VCFG.on?'1':'0')
    +(VCFG.on?'<div class="op2"><div><div class="optl">Caméra</div>'+seg('cam',[['user','Avant'],['environment','Arrière']],VCFG.cam)+'</div><div><div class="optl">Son de la vidéo</div>'+seg('mic',[['1','Micro'],['0','Muet']],VCFG.mic?'1':'0')+'</div></div>'
      +'<div class="op2"><div><div class="optl">Qualité</div>'+seg('q',[['720','720p'],['1080','1080p']],VCFG.q)+'</div><div><div class="optl">Score incrusté</div>'+seg('inc',[['1','Oui'],['0','Non']],VCFG.inc?'1':'0')+'</div></div>':'')
    +'<div class="mut note">La caméra filme chaque round, du 3, 2, 1 jusqu\'à 2 secondes après le point, puis le ralenti passe à l\'écran. Pour le mettre dans l\'app Photos : touche <b>Photos</b>, puis « Enregistrer la vidéo ». Avant = la caméra côté écran, face aux joueurs.</div>'
    +'<div class="frame"><button onclick="vidGallery()"><span>Mes vidéos</span><small id="vcount"></small></button></div>';
}
async function vidCount(){ const e=document.getElementById('vcount'); if(!e) return; try{ const n=await vCnt(); e.textContent=n?String(n):''; }catch(x){} }
/* bouton Caméra dans l'arène : filmer ou non, à tout moment (le choix est gardé pour les prochains matchs) */
function vidCamBtn(){
  const on=VCFG.on, ic='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10.5l6-3.5v10l-6-3.5z"/>'+(on?'':'<path d="M3 3l18 18"/>')+'</svg>';
  return `<button class="chip vcb${on?' on':''}" onclick="vidToggle()" aria-pressed="${on}" aria-label="${on?'Caméra activée : toucher pour ne plus filmer':'Caméra coupée : toucher pour filmer les rounds'}">${ic}<b class="vcl">${on?'Caméra':'Sans caméra'}</b></button>`;
}
function vidToggle(){
  const on=!VCFG.on;
  try{ localStorage.setItem(VKEY.on,on?'1':'0'); }catch(e){}
  vidCfgLoad();
  if(!on){ const r=VID.rec; if(r){ if(r.stopping) vidRecStop(); else vidRecCancel(); } VID.reopen=null; vidCamOff(); vidToast('Caméra coupée : les rounds ne sont plus filmés.'); }
  else{ vidToast('Caméra activée : les prochains rounds seront filmés.'); if(G) vidCam(); }
  if(G&&G.phase!=='count'&&typeof arena==='function') arena(); else if(typeof draw==='function') draw();
}
/* raccourcis sur l'écran Match */
function vidMatchChips(){
  const pf=typeof PLI!=='undefined'?PLI:'auto';
  return `<div class="vmc"><button class="chip ${VCFG.on?'on':''}" onclick="vidSet('on','${VCFG.on?'0':'1'}')">Caméra : ${VCFG.on?'oui':'non'}</button><button class="chip" onclick="vidGallery()">Mes vidéos</button><button class="chip ${pf==='on'?'on':''}" onclick="pliSet('${pf==='on'?'auto':'on'}')">Arène posée : ${pf==='on'?'oui':'auto'}</button></div>`;
}

/* ----- début et fin de match ----- */
function vTrim(){ Object.values(VID.cache).forEach(c=>{ if(!c._db) return; if(c._u){ try{ URL.revokeObjectURL(c._u); }catch(e){} } delete VID.cache[c.id]; if(VID.last===c) VID.last=null; }); }
function vidMatchStart(){ if(VID.rec) vidRecStop(); vTrim(); VID.mk=Date.now(); VID.reopen=null; VID.retry=0; wakeOn(); if(VCFG.on) vidCam(); }
function vidMatchStop(){
  const r=VID.rec; if(r){ if(!r.stopping) r.disc=true; vidRecStop(); }
  VID.reopen=null; vidCamOff(); wakeOff();
}
