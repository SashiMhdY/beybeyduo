/* ===== BeyBeyDuo : vidéo des rounds =====
   La caméra filme chaque round : l'enregistrement démarre avec le 3, 2, 1 et s'arrête 2 s après le point
   (ou le round nul). Le ralenti passe ensuite à l'écran. Les clips sont gardés dans l'appli (IndexedDB).
   Infos sur la vidéo (réglage, activé par défaut) : pseudos, toupies et score incrustés, le finish en grand à la fin.
   Highlight : en fin de match, les secondes -7 à -2 de chaque round recollées, montage en direct dans le téléphone.
   Caméra : avant sur le grand écran, arrière principale sur l'écran extérieur (réglable dans Options).
   Photos : une web app ne peut pas écrire seule dans l'app Photos ; le bouton « Photos » ouvre la feuille
   de partage d'iOS, où « Enregistrer la vidéo » range le clip dans Photos. */

const VKEY={on:'arene_vid',cam:'arene_vcam',camx:'arene_vcamx',mic:'arene_vmic',q:'arene_vq',inc:'arene_vinc'};
const VCFG={on:true,cam:'user',camx:'environment',mic:true,q:1080,inc:true};
function vidCfgLoad(){
  const g=(k,d)=>{ try{ const v=localStorage.getItem(k); return v===null?d:v; }catch(e){ return d; } };
  VCFG.on=g(VKEY.on,'1')==='1'; VCFG.cam=g(VKEY.cam,'user')==='environment'?'environment':'user'; VCFG.camx=g(VKEY.camx,'environment')==='user'?'user':'environment';
  VCFG.mic=g(VKEY.mic,'1')==='1'; VCFG.q=g(VKEY.q,'1080')==='720'?720:1080; VCFG.inc=g(VKEY.inc,'1')==='1';
}
vidCfgLoad();
const VTAIL=2000, VMAX=180000, VCOL=['#39ff8c','#ff2d95'];
const VID={stream:null,asking:false,rec:null,stopT:0,maxT:0,last:null,rate:.5,mk:0,cache:{},src:null,cv:null,cs:null,raf:0,wake:null,n:0,reopen:null,toastT:0,persist:false,hrate:1,fin:null,retry:0,face:'',faceT:0};

const vidOn=()=>VCFG.on&&!!VID.stream;
/* caméra selon l'écran : grand écran déplié = réglage « grand écran » (avant par défaut, face aux joueurs) ;
   écran extérieur (ou téléphone classique) = réglage « écran extérieur » (arrière par défaut : la caméra principale, la meilleure) */
const vFace=()=>(typeof duoScreen==='function'&&duoScreen())?VCFG.cam:VCFG.camx;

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
  vFonts();
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){ vidToast('La caméra n\'est pas disponible ici : les rounds ne seront pas filmés.'); return; }
  VID.asking=true;
  const W=VCFG.q===720?1280:1920, H=VCFG.q===720?720:1080;
  const face=vFace(), v={facingMode:{ideal:face},width:{ideal:W},height:{ideal:H},frameRate:{ideal:30}};
  try{
    let s;
    try{ s=await navigator.mediaDevices.getUserMedia({video:v,audio:VCFG.mic}); }
    catch(e){ if(!VCFG.mic) throw e; s=await navigator.mediaDevices.getUserMedia({video:v,audio:false}); }
    if(!G||!VCFG.on||VID.stream){ s.getTracks().forEach(t=>t.stop()); return; }
    VID.stream=s; VID.face=face; vidSrc();
    /* caméra coupée par le système (appel, autre appli) : on la relance une fois, sans boucle */
    s.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>{ if(VID.stream!==s) return;
      /* l'enregistrement du score incrusté filme le canevas, qui ne s'arrête pas seul : on range le clip tout de suite */
      if(VID.rec) vidRecStop();
      VID.stream=null; if(VID.src) VID.src.srcObject=null;
      if(G&&G.phase!=='count') arena();
      if(G&&VCFG.on&&!VID.retry){ VID.retry=1; setTimeout(()=>{ if(G&&VCFG.on&&!VID.stream&&document.visibilityState==='visible') vidCam(); },1200); } }));
    if(G&&G.phase!=='count') arena();
  }catch(e){
    vidToast(e&&e.name==='NotAllowedError'?'Caméra refusée : autorise-la dans Réglages, Apps, Safari, Caméra pour filmer les rounds.':'Caméra indisponible : les rounds ne seront pas filmés.');
  }finally{ VID.asking=false; }
}
/* écran plié ou déplié pendant le match : on passe à la caméra de cet écran, entre deux rounds */
function vidFaceCheck(){
  clearTimeout(VID.faceT);
  if(!G||!VCFG.on||!VID.stream||VID.asking||VID.face===vFace()) return;
  if(VID.rec||G.phase==='count'||G.phase==='fight'){ VID.faceT=setTimeout(vidFaceCheck,1500); return; }
  vidCamOff(); vidCam();
}
addEventListener('resize',()=>{ clearTimeout(VID.faceT); VID.faceT=setTimeout(vidFaceCheck,600); });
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
function vThumb(src,w,h){
  try{ if(!w||!h) return ''; const k=320/Math.max(w,h), cv=document.createElement('canvas'); cv.width=Math.round(w*k); cv.height=Math.round(h*k);
    cv.getContext('2d').drawImage(src,0,0,cv.width,cv.height); return cv.toDataURL('image/jpeg',.72);
  }catch(e){ return ''; }
}
function vSnap(){ const v=vSrcEl(); return v&&v.videoWidth&&v.readyState>=2?vThumb(v,v.videoWidth,v.videoHeight):''; }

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
  const inc=stream!==VID.stream?1:0;
  const opt={videoBitsPerSecond:VCFG.q===720?3500000:6000000}; if(VID.stream.getAudioTracks().length) opt.audioBitsPerSecond=128000; if(mime) opt.mimeType=mime;
  let r; try{ r=new MediaRecorder(stream,opt); }catch(e){ try{ r=new MediaRecorder(stream); }catch(e2){ vidCanvasStop(); vidToast('Impossible de lancer l\'enregistrement.'); return; } }
  const rec={r,chunks:[],mime:r.mimeType||mime||'video/mp4',t0:Date.now(),t1:0,mk:VID.mk,stopping:false,meta:null,th:'',disc:false,done:false,inc};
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
  VID.fin=rec; setTimeout(()=>{ if(VID.fin===rec){ VID.fin=null; vidMount(); } },5000);
  try{ if(rec.r.state!=='inactive') rec.r.stop(); else vidRecDone(rec); }catch(e){ vidRecDone(rec); }
  vidCanvasStop(); vidMount();
}
function vRecClose(rec){ rec.t1=Date.now(); if(!rec.meta&&!rec.disc){ if(G) rec.meta=vidMeta(true); else rec.disc=true; } if(!rec.disc&&!rec.th) rec.th=vSnap(); }
function vidRecCancel(){ const rec=VID.rec; if(!rec) return; rec.disc=true; vidRecStop(); }
async function vidRecDone(rec){
  if(rec.done) return; rec.done=true; if(VID.fin===rec) VID.fin=null;
  if(rec.disc||!rec.chunks.length){ vidMount(); return; }
  const type=(rec.mime||'video/mp4').split(';')[0], blob=new Blob(rec.chunks,{type});
  const c=vNorm(Object.assign({id:rec.t0+'-'+(++VID.n),t:rec.t0,dur:(rec.t1||Date.now())-rec.t0,mime:type,size:blob.size,mk:rec.mk,sh:0,blob,th:rec.th||'',inc:rec.inc},rec.meta||{}));
  VID.cache[c.id]=c; VID.last=c;
  /* caméra coupée pendant les 2 s de fin : le ralenti s'affiche quand même dès que le clip est prêt */
  if(G&&!document.getElementById('camw')&&vidRoundClip()===c&&(G.phase==='scored'||G.phase==='over')&&typeof arena==='function') arena(); else vidMount();
  try{ await vPut(c); c._db=1; vPersist(); }catch(e){ vidToast('Plus assez de place pour garder la vidéo dans l\'appli : envoie-la dans Photos maintenant.'); }
}

/* ----- infos incrustées dans la vidéo (option, activée par défaut) : pseudos, toupies et score pendant le round, finish en grand à la fin ----- */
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
/* textes sur la vidéo (enregistrement et highlight) */
const VFT='"Chakra Petch",system-ui,sans-serif';
function vTxt(cx,t,x,y,font,fill,stroke){ cx.font=font; if(stroke){ cx.lineWidth=stroke; cx.strokeStyle='rgba(0,0,0,.6)'; cx.strokeText(t,x,y); } cx.fillStyle=fill; cx.fillText(t,x,y); }
function vFit(cx,t,max,size,wt){ let s=size; cx.font=`${wt} ${s}px ${VFT}`; const w=cx.measureText(t).width; if(w>max) s=Math.max(10,Math.floor(s*max/w)); return `${wt} ${s}px ${VFT}`; }
/* calques : ce qui ne change pas d'une image à l'autre (bandeau, logo) est dessiné une seule fois, puis recopié
   (30 fois par seconde, le texte détouré coûte cher au téléphone pendant qu'il filme) */
const VLY={};
function vLayer(cx,id,k,x,y,w,h,draw){
  const L=VLY[id]||(VLY[id]={k:null,cv:document.createElement('canvas')}); x=Math.floor(x); y=Math.floor(y);
  if(L.k!==k){ L.cv.width=Math.max(1,Math.ceil(w)); L.cv.height=Math.max(1,Math.ceil(h)); const o=L.cv.getContext('2d'); o.translate(-x,-y); draw(o); L.k=k; }
  cx.drawImage(L.cv,x,y);
}
/* police chargée après coup : les calques sont redessinés avec la bonne */
if(document.fonts&&document.fonts.addEventListener) document.fonts.addEventListener('loadingdone',()=>{ for(const id in VLY) VLY[id].k=null; });
function vFonts(){ try{ if(document.fonts&&document.fonts.load) ['600','700'].forEach(w=>document.fonts.load(`${w} 20px "Chakra Petch"`).catch(()=>{})); }catch(e){} }
const vBarL=(cx,W,H,u,n,bl,s,label)=>{ const y=Math.floor(H-150*u); vLayer(cx,'bar',JSON.stringify([W,H,n,bl,s,label,typeof LP==='function'?LP():0]),0,y,W,H-y,o=>vBar(o,W,H,u,n,bl,s,label)); };
const vBannerL=(cx,W,H,u,p,k,pts,n)=>{ const y=Math.floor(H*.4-48*u); vLayer(cx,'ban',JSON.stringify([W,H,p,k,pts,n]),0,y,W,160*u,o=>vBanner(o,W,H,u,p,k,pts,n)); };
const vLogo=(cx,W,H,u,t,right,col,wt)=>vLayer(cx,'lg'+t,[W,H].join('|'),right?W-240*u:0,0,240*u,64*u,o=>{ o.textBaseline='middle'; o.textAlign=right?'right':'left'; vTxt(o,t,right?W-22*u:22*u,32*u,`${wt} ${20*u}px ${VFT}`,col,4*u); });
function vidDraw(cx,cv,src){
  const W=cv.width,H=cv.height,u=Math.min(W,H)/720;
  try{ cx.drawImage(src,0,0,W,H); }catch(e){}
  if(!G) return;
  let bl=['','']; try{ bl=[cur(0).blade||'',cur(1).blade||'']; }catch(e){}
  vBarL(cx,W,H,u,G.M.names,bl,G.score,`${G.bo>1?'M'+G.mn+' · ':''}ROUND ${G.round}`);
  vLogo(cx,W,H,u,'BEYBEYDUO',0,'rgba(255,255,255,.85)',600);
  const r=VID.rec, m=r&&r.stopping&&r.meta;
  if(m) vBannerL(cx,W,H,u,m.p,m.k,m.pts,m.n);
}
/* bandeau du bas : pseudo et score de chaque joueur, sa toupie dessous, le round au milieu */
function vBar(cx,W,H,u,n,bl,s,label){
  const a=typeof LP==='function'?LP():0, b=1-a, bh=150*u, g=cx.createLinearGradient(0,H-bh,0,H);
  g.addColorStop(0,'rgba(0,0,0,0)'); g.addColorStop(.45,'rgba(0,0,0,.55)'); g.addColorStop(1,'rgba(0,0,0,.82)'); cx.fillStyle=g; cx.fillRect(0,H-bh,W,bh);
  cx.textBaseline='middle'; const y1=H-76*u, y2=H-34*u, x=26*u, gap=16*u;
  const side=(p,al)=>{
    const nm=String(n[p]||''), sc=String(s[p]), x0=al==='left'?x:W-x;
    cx.textAlign=al; vTxt(cx,nm,x0,y1,vFit(cx,nm,W*.27,36*u,700),VCOL[p],4*u);
    const wn=cx.measureText(nm).width, xs=al==='left'?x0+wn+gap:x0-wn-gap;
    vTxt(cx,sc,xs,y1-2*u,`700 ${48*u}px ${VFT}`,'#fff',5*u);
    if(bl&&bl[p]){ const t=String(bl[p]); vTxt(cx,t,x0,y2,vFit(cx,t,W*.4,24*u,600),'rgba(255,255,255,.85)',4*u); }
  };
  side(a,'left'); side(b,'right');
  if(label){ cx.textAlign='center'; vTxt(cx,label,W/2,y1,vFit(cx,label,W*.18,22*u,600),'#fff',4*u); }
}
/* au point : le finish en grand, puis le joueur et ses points */
function vBanner(cx,W,H,u,p,k,pts,n){
  cx.textBaseline='middle'; cx.textAlign='center';
  const big=p===null||p===undefined||p<0?'ROUND NUL':k?`${String(k).toUpperCase()} FINISH`:`+${pts||0}`;
  vTxt(cx,big,W/2,H*.4,vFit(cx,big,W*.92,76*u,700),p>=0?VCOL[p]:'#fff',7*u);
  if(p>=0){ const t=`${n[p]} +${pts||0}`; vTxt(cx,t,W/2,H*.4+78*u,vFit(cx,t,W*.9,42*u,700),'#fff',6*u); }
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
        const v=w.querySelector('video'); v.muted=true; v.srcObject=VID.stream; v.classList.toggle('mir',VID.face==='user');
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
  const c=vidRoundClip(); let h='';
  const fd=typeof arenaSplit==='function'&&!!arenaSplit();
  if(c&&fd) h+=`<button class="chip" onclick="vidRate()">${vRateL(VID.rate)}</button><button class="chip vph" onclick="vidShareLast()">Photos${c.sh?' ✓':''}</button><button class="chip vbgc" onclick="vidBig()">${VIC_BIG}Agrandir</button>`;
  else if(VID.rec&&VCFG.on) h+='<button class="chip" disabled>Vidéo en cours…</button>';
  if(G.phase==='over'&&!VID.rec&&!VID.fin){
    const L=vHlSrc(VID.mk); if(L.length>1) h+=vHlChip(VID.mk,L);
    const n=Object.values(VID.cache).filter(x=>x.mk===VID.mk&&!x.hl).length; if(n>1) h+=`<button class="chip vph" onclick="vidShareMatch()">Tout<span class="vlx"> le match</span> dans Photos (${n})</button>`;
  }
  return h;
}
function vidChips(){ return `<span class="vch" id="vch">${vidChipsIn()}</span>`; }
function vidRate(){
  const L=[.5,.25,1]; VID.rate=L[(L.indexOf(VID.rate)+1)%L.length];
  vRateApply(0); vidMount(); vplRefresh();
}
/* le ralenti vaut pour les rounds ; le highlight a sa propre vitesse (×1 au départ) */
const vRt=c=>c&&c.hl?VID.hrate:VID.rate;
function vRateApply(hl){ document.querySelectorAll('#camw video.vrp,#vpl,#vbv').forEach(v=>{ const c=VID.cache[v.dataset.id]; if(!!(c&&c.hl)!==!!hl) return; const r=hl?VID.hrate:VID.rate; try{ v.defaultPlaybackRate=r; v.playbackRate=r; }catch(e){} }); }

/* ----- vidéo agrandie : sur l'arène coupée, la vidéo prend toute la moitié haute (ou gauche) et les commandes la moitié basse (ou droite) ;
   sinon elle prend tout l'écran avec les commandes en bas. Le lecteur de l'iPhone (barre de lecture, plein écran) reste disponible. ----- */
const VIC_BIG='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
let VBIG=null, VBF=null;
const vRateChips=c=>{ const cur=vRt(c), hl=c&&c.hl?1:0; return [1,.5,.25].map(r=>`<button class="chip ${cur===r?'on':''}" onclick="vidRateSet(${r},${hl})" aria-pressed="${cur===r}">${r===1?'Vitesse ×1':'×'+String(r).replace('.',',')}</button>`).join(''); };
function vbCls(){ const sp=typeof arenaSplit==='function'?arenaSplit():''; return 'vbig'+(sp==='h'?' sh':sp==='v'?' sv':''); }
function vidBig(id){
  const c=id?VID.cache[id]:vidRoundClip(); if(!c||!c.blob) return;
  VBIG=c.id; VBF=document.activeElement;
  let e=document.getElementById('vbig');
  if(!e){ e=document.createElement('div'); e.id='vbig'; e.setAttribute('role','dialog'); e.setAttribute('aria-modal','true'); e.setAttribute('aria-label','Vidéo agrandie'); document.body.appendChild(e); }
  e.className=vbCls();
  e.innerHTML=`<div class="vbw"><video id="vbv" data-id="${c.id}" playsinline autoplay loop controls src="${vUrl(c)}"></video></div><div class="vbc"><div class="vbi">${c.hl?`Highlight · ${c.nr||''} rounds · `:''}${esc(c.n[0])} ${c.s[0]} – ${c.s[1]} ${esc(c.n[1])}${c.p>=0&&c.k?` · ${esc(c.k)} Finish`:''}</div><div class="vbr" id="vbr">${vRateChips(c)}</div><div class="vbb"><button class="chip vph" onclick="vidShare(['${c.id}'])">Photos${c.sh?' ✓':''}</button><button class="go" onclick="vidBigClose()">Fermer</button></div></div><button class="vbx" onclick="vidBigClose()" aria-label="Fermer la vidéo agrandie">✕</button>`;
  const v=document.getElementById('vbv'), fix=()=>{ try{ v.playbackRate=vRt(c); }catch(e){} };
  v.defaultPlaybackRate=vRt(c); v.addEventListener('loadedmetadata',fix); v.addEventListener('play',fix);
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
addEventListener('keydown',ev=>{ if(ev.key!=='Escape') return; if(document.getElementById('vhl')){ ev.stopPropagation(); vidHlCancel(); } else if(document.getElementById('vbig')){ ev.stopPropagation(); vidBigClose(); } },true);
addEventListener('resize',()=>{ const e=document.getElementById('vbig'); if(e) e.className=vbCls(); const h=document.getElementById('vhl'); if(h) h.className=vbCls()+' vhl'; });

/* ----- vers l'app Photos (feuille de partage) ----- */
function vName(c){
  const d=new Date(c.t),p=n=>String(n).padStart(2,'0'),cl=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,16)||'J';
  return `BeyBeyDuo_${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}_${cl(c.n&&c.n[0])}-vs-${cl(c.n&&c.n[1])}_${c.hl?'Highlight':'M'+(c.mn||1)+'R'+(c.round||1)}.${/webm/.test(c.mime)?'webm':'mp4'}`;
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
function vidShareMatch(){ vidShare(Object.values(VID.cache).filter(c=>c.mk===VID.mk&&!c.hl).sort((a,b)=>a.t-b.t).map(c=>c.id)); }

/* ----- Mes vidéos ----- */
function vDesc(c){
  const d=new Date(c.t), dt=d.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  if(c.hl) return `${dt} · Highlight · ${c.nr||'?'} rounds · ${Math.round((c.dur||0)/1000)} s · ${vMo(c.size||0)}`;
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
  const rows=L.map(c=>`<div class="vcard"><button class="vth" onclick="vidPlay('${c.id}')" aria-label="Voir la vidéo">${/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(c.th||'')?`<img src="${c.th}" alt="" loading="lazy">`:`<video muted playsinline preload="metadata" src="${vUrl(c)}#t=0.5"></video>`}<span aria-hidden="true">▶</span></button><div class="vinf"><b>${c.hl?'<i class="vhlt">Highlight</i> ':''}${esc(c.n[0])} ${c.s[0]} – ${c.s[1]} ${esc(c.n[1])}</b><small>${vDesc(c)}</small></div><div class="vbt"><button class="chip" onclick="vidShare(['${c.id}'])">Photos${c.sh?' ✓':''}</button><button class="chip dng" onclick="vidDel('${c.id}',this)">Supprimer</button></div></div>`).join('');
  const nu=L.filter(c=>!c.sh).length;
  shOpen(`<div class="fwrap" id="vgal"><div class="fh"><h2>Mes vidéos</h2>${L.length?`<button class="chip dng vda" onclick="vidDelAll(this)" data-cf="${nu?`Confirmer ? ${nu} pas dans Photos`:'Confirmer ?'}">Tout supprimer</button>`:''}<button class="chip sq" onclick="vidGalClose()" aria-label="Fermer">✕</button></div>
    <div class="fhelp">${L.length?`${L.length} vidéo${L.length>1?'s':''} · ${vMo(tot)}. <b>Photos</b> ouvre le partage de l'iPhone : choisis « Enregistrer la vidéo ». ✓ = déjà envoyée.`:'Aucune vidéo pour l\'instant. Active la vidéo et lance un match : chaque round est filmé.'}</div>
    <div class="vlist">${rows}</div>
    ${L.length?`<div class="fact vfa">${todo.length?`<button class="go sm" onclick="vidShare(${q(todo)})">Envoyer ${todo.length>1?'les '+todo.length+' vidéos':'la vidéo'} pas encore dans Photos</button>`:''}${sent.length&&sent.length<L.length?`<button class="chip dng" onclick="vidDelSent(this)">Supprimer ${sent.length>1?'les '+sent.length+' vidéos déjà envoyées':'la vidéo déjà envoyée'}</button>`:''}</div>`:''}</div>`);
}
function vidGalClose(){ vFree(c=>G&&c.mk===VID.mk); fmClose(); }
function vAsk(btn){ if(btn.dataset.ok&&Date.now()-btn.dataset.ok<3500) return true; btn.dataset.ok=Date.now(); btn.dataset.txt=btn.textContent; btn.textContent=btn.dataset.cf||'Confirmer ?'; setTimeout(()=>{ if(btn.isConnected&&btn.dataset.txt){ btn.textContent=btn.dataset.txt; delete btn.dataset.ok; } },3500); return false; }
async function vidDel(id,btn){
  if(btn&&!vAsk(btn)) return;
  const c=VID.cache[id]; if(c&&c._u){ try{ URL.revokeObjectURL(c._u); }catch(e){} }
  delete VID.cache[id]; if(VID.last&&VID.last.id===id) VID.last=null;
  try{ await vDel(id); }catch(e){}
  if(document.getElementById('vgal')) vidGallery(); else if(document.getElementById('vpw')) vidGallery();
}
/* tout supprimer : deux appuis (le second confirme), le nombre de vidéos pas encore dans Photos est rappelé */
async function vidDelAll(btn){
  if(!vAsk(btn)) return;
  Object.values(VID.cache).forEach(c=>{ if(c._u){ try{ URL.revokeObjectURL(c._u); }catch(e){} } });
  VID.cache={}; VID.last=null; VID.reopen=null;
  try{ await vTx('readwrite',s=>s.clear()); }catch(e){ vidToast('La suppression n\'a pas marché : réessaie.'); }
  vidGallery(); vidCount();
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
  const L=c.hl?[]:vHlSrc(c.mk), hlB=L.length>1?vHlChip(c.mk,L,1):'';
  shOpen(`<div class="fwrap" id="vpw"><div class="fh"><h2>${esc(c.n[0])} ${c.s[0]} – ${c.s[1]} ${esc(c.n[1])}</h2><button class="chip sq" onclick="vidGallery()" aria-label="Retour">✕</button></div>
    <div class="vpl"><video id="vpl" data-id="${c.id}" controls playsinline autoplay loop src="${vUrl(c)}"></video></div>
    <div class="mut note">${vDesc(c)}</div>
    <div class="fact vfa"><div class="vrt" id="vrt"></div><button class="go sm" onclick="vidShare(['${c.id}'])">Photos${c.sh?' ✓':''}</button><button class="chip vbgc" onclick="vidBig('${c.id}')">${VIC_BIG}Agrandir</button>${hlB}<button class="chip" onclick="vidGallery()">Retour à mes vidéos</button></div></div>`);
  const v=document.getElementById('vpl'), fix=()=>{ try{ v.playbackRate=vRt(c); }catch(e){} };
  v.defaultPlaybackRate=vRt(c); v.addEventListener('loadedmetadata',fix); v.addEventListener('play',fix);
  vplRefresh();
}
function vplRefresh(){
  const b=document.getElementById('vbr'); if(b) b.innerHTML=vRateChips(VID.cache[VBIG]);
  const e=document.getElementById('vrt'), c=VID.cache[VPL], cur=vRt(c), hl=c&&c.hl?1:0;
  if(e) e.innerHTML=[1,.5,.25].map(r=>`<button class="chip ${cur===r?'on':''}" onclick="vidRateSet(${r},${hl})">${r===1?'×1':'×'+String(r).replace('.',',')}</button>`).join('');
}
function vidRateSet(r,hl){ if(hl) VID.hrate=r; else VID.rate=r; vRateApply(hl); vplRefresh(); vidMount(); }

/* ----- Highlight : pour chaque round, les secondes -7 à -2 de la vidéo (les 5 s qui précèdent l'appui sur le finish), collées bout à bout pour tout le match.
   Le montage se fait dans le téléphone, en temps réel : chaque extrait est rejoué dans un canevas qui est enregistré (image et son). ----- */
const VHL_A=7, VHL_B=2, VHL_CARD=1100, VHL_END=2600;
const VIC_HL='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M12 2.5l2.8 6 6.5.7-4.9 4.4 1.4 6.4L12 16.7 6.2 20l1.4-6.4L2.7 9.2l6.5-.7z"/></svg>';
let VHL=null;
/* un clip par round filmé (le plus récent si un round a été refilmé), dans l'ordre du match */
function vHlSrc(mk){
  const by={};
  Object.values(VID.cache).forEach(c=>{ if(!mk||c.mk!==mk||c.hl||!c.blob||c.p===null||c.p===undefined) return; const k=(c.mn||1)+'-'+(c.round||1); if(!by[k]||by[k].t<c.t) by[k]=c; });
  return Object.values(by).sort((a,b)=>a.t-b.t);
}
const vHlSig=L=>'w'+VHL_A+'-'+VHL_B+'|'+L.map(c=>c.id+':'+c.s.join('-')+':'+c.p).join('|');
function vHlFind(mk,L){ const s=vHlSig(L); return Object.values(VID.cache).find(c=>c.hl&&c.mk===mk&&c.sig===s&&c.blob)||null; }
function vHlChip(mk,L,big){ const o=vHlFind(mk,L); return `<button class="chip vhlc" onclick="vidHighlight(${mk})">${VIC_HL}${o?'Voir le highlight':big?'Highlight du match':'Highlight<span class="vlx2"> ('+L.length+' rounds)</span>'}</button>`; }
const vSleep=ms=>new Promise(r=>setTimeout(r,ms));
/* attend un évènement d'un élément vidéo, sans rester bloqué s'il ne vient pas */
function vEv(el,ev,ms){ return new Promise(res=>{ let t=0; const f=()=>{ clearTimeout(t); el.removeEventListener(ev,f); el.removeEventListener('error',f); res(true); };
  el.addEventListener(ev,f); el.addEventListener('error',f); t=setTimeout(()=>{ el.removeEventListener(ev,f); el.removeEventListener('error',f); res(false); },ms); if(VHL) VHL.wake=f; }); }

function vidHighlight(mk){
  if(VHL) return;
  mk=mk||VID.mk; const L=vHlSrc(mk); if(L.length<2) return;
  const old=vHlFind(mk,L); if(old) return vidBig(old.id);
  if(VID.rec||VID.fin){ vidToast('Attends la fin de la vidéo du round.'); return; }
  vFonts();
  const cv=document.createElement('canvas');
  if(typeof MediaRecorder==='undefined'||!cv.captureStream||vidMime()===null){ vidToast('Cet appareil ne sait pas monter de vidéo ici.'); return; }
  /* tout ce qui demande un toucher se fait tout de suite : son de la vidéo source et contexte audio */
  const v=document.createElement('video'); v.className='vhs'; v.playsInline=true; v.setAttribute('playsinline',''); v.preload='auto'; v.setAttribute('aria-hidden','true');
  let ac=null, dst=null;
  try{ const AC=window.AudioContext||window.webkitAudioContext; if(AC){ ac=new AC(); dst=ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(dst); if(ac.resume) ac.resume().catch(()=>{}); } }catch(e){ try{ ac&&ac.close(); }catch(x){} ac=null; dst=null; }
  if(!dst) v.muted=true;
  v.src=vUrl(L[0]); v.dataset.id=L[0].id;
  let unlock=null; try{ unlock=v.play(); }catch(e){}
  const est=L.reduce((s,c)=>s+Math.min(VHL_A-VHL_B,(c.dur||5000)/1000)+VHL_CARD/1000,0)+VHL_END/1000;
  const h=VHL={mk,L,v,cv,cx:cv.getContext('2d'),ac,dst,mode:'card',i:0,c:L[0],seg:null,stop:false,est,t0:0,raf:0,last:0,uiT:0,rec:null,chunks:[],th:'',wake:null};
  const e=document.createElement('div'); e.id='vhl'; e.className=vbCls()+' vhl'; e.setAttribute('role','dialog'); e.setAttribute('aria-modal','true'); e.setAttribute('aria-label','Montage du highlight');
  e.innerHTML=`<div class="vbw"></div><div class="vbc"><div class="vbi">Montage du highlight · <span id="vht">Round 1 sur ${L.length}</span></div><div class="vhp" role="progressbar" aria-label="Avancement du montage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="vhb"></i></div><div class="vhn">${L.length} rounds, environ ${Math.ceil(est)} s. Garde l'appli ouverte pendant le montage.</div><div class="vbb vb1"><button class="chip" onclick="vidHlCancel()">Annuler</button></div></div>`;
  cv.id='vhc'; e.querySelector('.vbw').append(cv,v); document.body.appendChild(e);
  const sm=document.querySelector('#camw video.vrp'); if(sm) try{ sm.pause(); }catch(x){}
  if(!G) wakeOn();
  setTimeout(()=>{ const b=e.querySelector('.vbb .chip'); if(b) b.focus(); },50);
  vHlRun(h,unlock);
}
async function vHlRun(h,unlock){
  const v=h.v;
  try{
    if(unlock&&unlock.then){ try{ await unlock; }catch(e){ if(!v.muted){ v.muted=true; } } }
    try{ v.pause(); }catch(e){}
    if(h.stop) return;
    if(v.readyState<1) await vEv(v,'loadedmetadata',5000);
    if(h.stop) return;
    /* taille de la vidéo : celle des clips (1080p au plus) */
    let w=v.videoWidth||1280, hh=v.videoHeight||720; const k=Math.min(1,1920/Math.max(w,hh));
    w=Math.max(2,Math.round(w*k/2)*2); hh=Math.max(2,Math.round(hh*k/2)*2);
    h.cv.width=w; h.cv.height=hh;
    vHlDraw(h);
    const cs=h.cv.captureStream(30); if(h.dst) h.dst.stream.getAudioTracks().forEach(t=>cs.addTrack(t)); h.cs=cs;
    const mime=vidMime(), opt={videoBitsPerSecond:Math.max(w,hh)>1300?6000000:3500000}; if(h.dst) opt.audioBitsPerSecond=128000; if(mime) opt.mimeType=mime;
    let r; try{ r=new MediaRecorder(cs,opt); }catch(e){ r=new MediaRecorder(cs); }
    h.rec=r; h.mime=r.mimeType||mime||'video/mp4';
    r.ondataavailable=ev=>{ if(ev.data&&ev.data.size) h.chunks.push(ev.data); };
    const stopped=new Promise(res=>{ r.onstop=res; });
    r.start(1000); h.t0=Date.now();
    const loop=t=>{ if(VHL!==h) return; if(h.mode==='seg'&&h.segEnd&&h.v.currentTime>=h.seg.end-.02){ const f=h.segEnd; h.segEnd=null; vHlDraw(h); f(); } if(t-h.last>=30){ h.last=t; vHlDraw(h); } if(t-h.uiT>=250){ h.uiT=t; vHlUi(h); } h.raf=requestAnimationFrame(loop); };
    h.raf=requestAnimationFrame(loop);
    for(let i=0;i<h.L.length&&!h.stop;i++) await vHlSeg(h,i);
    if(h.stop) return;
    h.mode='end'; v.pause(); vHlUi(h); await vSleep(VHL_END);
    if(h.stop) return;
    vHlDraw(h); h.mode='done';
    try{ r.stop(); }catch(e){}
    await Promise.race([stopped,vSleep(4000)]);
    if(h.stop) return;
    const dur=Date.now()-h.t0, type=(h.mime||'video/mp4').split(';')[0], blob=new Blob(h.chunks,{type});
    vHlEnd(h);
    if(!blob.size){ vRpPlay(); vidToast('Le montage du highlight n\'a pas marché.'); return; }
    const z=h.L[h.L.length-1], f=vHlFinal(h);
    const c=vNorm({id:'hl-'+Date.now()+'-'+(++VID.n),t:Date.now(),hl:1,sig:vHlSig(h.L),nr:h.L.length,dur,mime:type,size:blob.size,mk:h.mk,sh:0,blob,th:h.th||z.th||'',
      n:f.n.slice(),s:f.s.slice(),p:null,pts:0,k:'',round:z.round,mn:z.mn,bo:z.bo,cat:z.cat});
    VID.cache[c.id]=c;
    vidMount(); if(document.getElementById('vpw')&&VPL) vidPlay(VPL);
    vidBig(c.id);
    try{ await vPut(c); c._db=1; vPersist(); }catch(e){ vidToast('Plus assez de place pour garder le highlight dans l\'appli : envoie-le dans Photos maintenant.'); }
  }catch(e){
    if(VHL===h){ vHlEnd(h); vRpPlay(); vidToast('Le montage du highlight n\'a pas marché.'); }
  }
}
/* un round : carton « Round n » pendant que l'extrait se cale, puis les secondes -7 à -2 */
async function vHlSeg(h,i){
  const c=h.L[i], v=h.v, t0=performance.now();
  h.mode='card'; h.i=i; h.c=c; h.seg=null; vHlUi(h);
  if(v.dataset.id!==c.id){ v.dataset.id=c.id; v.src=vUrl(c); }
  if(v.readyState<1) await vEv(v,'loadedmetadata',5000);
  if(h.stop) return;
  let d=v.duration; if(!isFinite(d)||!d) d=(c.dur||0)/1000;
  /* round très court : on garde au moins 2 s, en reculant le début jusqu'à 0 */
  const end=Math.max(Math.min(d,2),d-VHL_B), st=Math.max(0,Math.min(d-VHL_A,end-2));
  try{ v.currentTime=st; }catch(e){}
  await vEv(v,'seeked',5000);
  const wait=VHL_CARD-(performance.now()-t0); if(wait>0) await vSleep(wait);
  if(h.stop) return;
  /* le résultat du round s'affiche sur la dernière seconde et demie de l'extrait */
  h.seg={st,end,d,pt:Math.max(st,end-1.5),shot:false}; h.mode='seg';
  try{ await v.play(); }catch(e){ v.muted=true; try{ await v.play(); }catch(e2){} }
  await new Promise(res=>{ let t=0; const f=()=>{ clearTimeout(t); v.removeEventListener('ended',f); h.wake=null; h.segEnd=null; res(); };
    v.addEventListener('ended',f); h.wake=f; h.segEnd=f; t=setTimeout(f,(end-st)*1000+3000); });
  try{ v.pause(); }catch(e){}
}
function vHlUi(h){
  if(VHL!==h) return;
  const n=h.L.length, el=document.getElementById('vht'), b=document.getElementById('vhb');
  if(el) el.textContent=h.mode==='end'||h.mode==='done'?'Finition…':`Round ${h.i+1} sur ${n}`;
  if(b){ const p=h.t0?Math.min(99,Math.round((Date.now()-h.t0)/10/h.est)):0; b.style.width=p+'%'; b.parentElement.setAttribute('aria-valuenow',p); }
}
/* score final du highlight : le match en cours s'il vient de finir, sinon d'après les clips */
function vHlFinal(h){
  const z=h.L[h.L.length-1];
  if(G&&h.mk===VID.mk) return {n:[G.M.names[0],G.M.names[1]],s:[G.score[0],G.score[1]],bo:G.bo>1?G.bo:0,wins:G.bo>1?[G.wins[0],G.wins[1]]:null,sw:G.bo>1?G.sw:-1};
  let wins=null; if(z.bo){ wins=[0,0]; const lm={}; h.L.forEach(c=>{ lm[c.mn||1]=c; }); Object.values(lm).forEach(c=>{ if(c.s[0]!==c.s[1]) wins[c.s[0]>c.s[1]?0:1]++; }); }
  return {n:z.n,s:z.s,bo:z.bo||0,wins,sw:-1};
}
function vHlEnd(h){
  if(h.raf) cancelAnimationFrame(h.raf); h.raf=0;
  if(h.wake) try{ h.wake(); }catch(e){}
  try{ h.v.pause(); h.v.removeAttribute('src'); h.v.load(); }catch(e){}
  if(h.cs) h.cs.getTracks().forEach(t=>{ try{ t.stop(); }catch(e){} });
  try{ h.ac&&h.ac.close(); }catch(e){}
  if(VHL===h) VHL=null;
  const e=document.getElementById('vhl'); if(e) e.remove();
  if(!G) wakeOff();
}
function vidHlCancel(){
  const h=VHL; if(!h) return; h.stop=true;
  try{ if(h.rec&&h.rec.state!=='inactive') h.rec.stop(); }catch(e){}
  vHlEnd(h); vRpPlay();
}
function vRpPlay(){ const sm=document.querySelector('#camw video.vrp'); if(sm){ const p=sm.play(); if(p&&p.catch) p.catch(()=>{}); } }
/* l'iPhone met en pause une page cachée : le montage ne peut pas continuer en arrière-plan */
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='hidden'&&VHL){ vidHlCancel(); vidToast('Highlight interrompu : garde l\'appli ouverte pendant le montage, puis relance-le.'); } });

/* dessin d'une image du highlight */
function vHlBg(cx,W,H){
  cx.fillStyle='#07080d'; cx.fillRect(0,0,W,H);
  let g=cx.createLinearGradient(0,0,W*.5,0); g.addColorStop(0,'rgba(57,255,140,.16)'); g.addColorStop(1,'rgba(57,255,140,0)'); cx.fillStyle=g; cx.fillRect(0,0,W*.5,H);
  g=cx.createLinearGradient(W,0,W*.5,0); g.addColorStop(0,'rgba(255,45,149,.16)'); g.addColorStop(1,'rgba(255,45,149,0)'); cx.fillStyle=g; cx.fillRect(W*.5,0,W*.5,H);
}
function vHlDraw(h){
  const cx=h.cx, W=h.cv.width, H=h.cv.height, u=Math.min(W,H)/720, a=typeof LP==='function'?LP():0, b=1-a;
  cx.textBaseline='middle'; cx.textAlign='center';
  if(h.mode==='seg'&&h.v.videoWidth&&h.v.readyState>=2){
    const v=h.v, c=h.c, sg=h.seg, k=Math.min(W/v.videoWidth,H/v.videoHeight), dw=v.videoWidth*k, dh=v.videoHeight*k;
    cx.fillStyle='#000'; cx.fillRect(0,0,W,H);
    try{ cx.drawImage(v,(W-dw)/2,(H-dh)/2,dw,dh); }catch(e){}
    const after=v.currentTime>=sg.pt;
    /* vidéo sans infos incrustées : bandeau (score avant puis après le point) ; dans tous les cas, le finish en grand sur la fin de l'extrait
       (dans la vidéo du round, il n'apparaît qu'après l'appui, hors de l'extrait) */
    if(!c.inc){ const s=c.s.slice(); if(!after&&c.p>=0) s[c.p]=Math.max(0,s[c.p]-(c.pts||0)); vBarL(cx,W,H,u,c.n,c.b,s,`${c.bo?'M'+(c.mn||1)+' · ':''}ROUND ${c.round||1}`); }
    if(after) vBannerL(cx,W,H,u,c.p,c.k,c.pts,c.n);
    /* « BEYBEYDUO » est déjà incrusté en haut à gauche des vidéos avec infos : HIGHLIGHT va en haut à droite */
    if(!c.inc) vLogo(cx,W,H,u,'BEYBEYDUO',0,'rgba(255,255,255,.85)',600);
    vLogo(cx,W,H,u,'HIGHLIGHT',1,'#f5b800',700);
    /* vignette de Mes vidéos : le dernier point du match */
    if(after&&!sg.shot&&v.currentTime>=sg.pt+.35){ sg.shot=true; const t=vThumb(h.cv,W,H); if(t) h.th=t; }
    return;
  }
  vHlBg(cx,W,H);
  cx.textAlign='center'; vTxt(cx,'BEYBEYDUO · HIGHLIGHT',W/2,H*.16,`600 ${24*u}px ${VFT}`,'rgba(255,255,255,.7)');
  if(h.mode==='end'||h.mode==='done'){
    const f=vHlFinal(h), [s0,s1]=f.s;
    let big, sub;
    if(f.bo&&f.sw>=0){ big=f.n[f.sw]; sub=`remporte la série ${f.wins[f.sw]} à ${f.wins[1-f.sw]}`; }
    else{ const w=s0>s1?0:s1>s0?1:-1; big=w<0?'ÉGALITÉ':f.n[w]; sub=w<0?`${s0} à ${s1}`:`gagne ${f.s[w]} à ${f.s[1-w]}`; }
    const col=f.bo&&f.sw>=0?VCOL[f.sw]:s0>s1?VCOL[0]:s1>s0?VCOL[1]:'#fff';
    vTxt(cx,big,W/2,H*.42,vFit(cx,big,W*.9,96*u,700),col);
    vTxt(cx,sub,W/2,H*.42+84*u,vFit(cx,sub,W*.9,40*u,600),'#fff');
    const sc=`${f.n[a]}  ${f.s[a]} – ${f.s[b]}  ${f.n[b]}`; vTxt(cx,sc,W/2,H*.42+150*u,vFit(cx,sc,W*.9,30*u,600),'rgba(255,255,255,.75)');
    if(f.bo&&f.wins&&!(f.sw>=0)){ const t=`Série ${f.wins[a]} – ${f.wins[b]}`; vTxt(cx,t,W/2,H*.42+200*u,`600 ${26*u}px ${VFT}`,'rgba(255,255,255,.6)'); }
    return;
  }
  /* carton avant chaque round : numéro du round et score avant le point */
  const c=h.c, s=c.s.slice(); if(c.p>=0) s[c.p]=Math.max(0,s[c.p]-(c.pts||0));
  if(c.bo) vTxt(cx,`MATCH ${c.mn||1}`,W/2,H*.32,`600 ${34*u}px ${VFT}`,'rgba(255,255,255,.75)');
  vTxt(cx,`ROUND ${c.round||1}`,W/2,H*.45,`700 ${110*u}px ${VFT}`,'#fff');
  cx.textAlign='right'; vTxt(cx,`${c.n[a]}  ${s[a]}`,W/2-28*u,H*.64,vFit(cx,`${c.n[a]}  ${s[a]}`,W*.42,44*u,700),VCOL[a]);
  cx.textAlign='center'; vTxt(cx,'–',W/2,H*.64,`700 ${44*u}px ${VFT}`,'#fff');
  cx.textAlign='left'; vTxt(cx,`${s[b]}  ${c.n[b]}`,W/2+28*u,H*.64,vFit(cx,`${s[b]}  ${c.n[b]}`,W*.42,44*u,700),VCOL[b]);
  if(Array.isArray(c.b)){ cx.textAlign='right'; if(c.b[a]) vTxt(cx,String(c.b[a]),W/2-28*u,H*.64+46*u,vFit(cx,String(c.b[a]),W*.42,26*u,600),'rgba(255,255,255,.7)');
    cx.textAlign='left'; if(c.b[b]) vTxt(cx,String(c.b[b]),W/2+28*u,H*.64+46*u,vFit(cx,String(c.b[b]),W*.42,26*u,600),'rgba(255,255,255,.7)'); }
  cx.textAlign='center'; vTxt(cx,`${h.i+1} / ${h.L.length}`,W/2,H*.84,`600 ${24*u}px ${VFT}`,'rgba(255,255,255,.5)');
}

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
    +(VCFG.on?'<div class="op2"><div><div class="optl">Caméra, grand écran</div>'+seg('cam',[['user','Avant'],['environment','Arrière']],VCFG.cam)+'</div><div><div class="optl">Caméra, écran extérieur</div>'+seg('camx',[['user','Avant'],['environment','Arrière']],VCFG.camx)+'</div></div>'
      +'<div class="op2"><div><div class="optl">Son de la vidéo</div>'+seg('mic',[['1','Micro'],['0','Muet']],VCFG.mic?'1':'0')+'</div><div><div class="optl">Qualité</div>'+seg('q',[['720','720p'],['1080','1080p']],VCFG.q)+'</div></div>'
      +'<div class="optl">Infos sur la vidéo</div>'+seg('inc',[['1','Oui'],['0','Non']],VCFG.inc?'1':'0'):'')
    +'<div class="mut note">La caméra filme chaque round, du 3, 2, 1 jusqu\'à 2 secondes après le point, puis le ralenti passe à l\'écran. <b>Infos sur la vidéo</b> : les pseudos, les toupies et le score sont incrustés pendant le round, puis le finish en grand à la fin (aussi dans Photos). Pour le mettre dans l\'app Photos : touche <b>Photos</b>, puis « Enregistrer la vidéo ». Grand écran : Avant = la caméra de l\'écran intérieur, face aux joueurs. Écran extérieur : Arrière = la caméra principale, la meilleure ; l\'appli change de caméra toute seule quand tu plies ou déplies le téléphone, entre deux rounds.</div>'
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
  if(VHL) vidHlCancel();
  /* l'arène reste dans la page, cachée : on arrête le ralenti qui tournait en boucle */
  const w=document.getElementById('camw'); if(w){ w.querySelectorAll('video').forEach(v=>{ try{ v.pause(); v.srcObject=null; v.removeAttribute('src'); v.load(); }catch(e){} }); w.innerHTML=''; w.dataset.mode=''; }
  VID.reopen=null; vidCamOff(); wakeOff();
}
