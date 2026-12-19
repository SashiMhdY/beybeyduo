/* ===== État de l'interface, icônes et tri ===== */
const SI={att:0,def:1,end:2};
let EDV='all'; try{ const e=localStorage.getItem('arene_ed'); if(e==='hasbro'||e==='tt') EDV=e; }catch(e){}
const st={tab:'home',view:'collection',cat:'blades',ed:EDV,key:'nom',desc:false,q:'',a:0,b:1,son:true,voix:true};
try{ if(localStorage.getItem('arene_son')==='0') st.son=false; }catch(e){}
function zoomSet(v){ try{ localStorage.setItem('arene_zoom',v?'1':'0'); }catch(e){} document.querySelector('meta[name=viewport]').content=v?'width=device-width, initial-scale=1, viewport-fit=cover':'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'; draw(); }
function zoomOn(){ try{ return localStorage.getItem('arene_zoom')==='1'; }catch(e){ return false; } }
/* Écran plié (iPhone Duo) : Auto = détecte le pli (Safari : Réglages > Apps > Safari > Avancé > Fonctionnalités > Device Posture), Activé = forcé */
let PLI='auto'; try{ const v=localStorage.getItem('arene_pli'); if(v==='on'||v==='off') PLI=v; }catch(e){}
function foldNow(){ if(PLI==='off') return false; /* le pli horizontal (pose ordinateur) ne concerne que l'orientation portrait : en paysage on garde le plein écran */ if(innerWidth>innerHeight) return false; if(PLI==='on') return true; try{ return !!((navigator.devicePosture&&navigator.devicePosture.type==='folded')||matchMedia('(device-posture: folded)').matches||matchMedia('(vertical-viewport-segments: 2)').matches||matchMedia('(screen-spanning: single-fold-horizontal)').matches); }catch(e){ return false; } }
/* position du pli : mesurée si le navigateur donne les segments d'écran, sinon milieu de la fenêtre + réglage manuel (arene_pld, en px) */
const APPV='duo-v12';
let PLD=0; try{ PLD=Math.max(-150,Math.min(150,parseInt(localStorage.getItem('arene_pld')||'0',10)||0)); }catch(e){}
function foldGeom(){ const r=document.documentElement.style, V=innerHeight; let hn=40, hy=V/2;
  /* sans API de pli : le pli est au milieu de l'ÉCRAN physique (la page démarre tout en haut grâce à viewport-fit=cover), pas au milieu de la fenêtre qui s'arrête au-dessus de la barre Safari */
  try{ const sh=screen.height; if(sh>V&&sh-V<V*0.3) hy=sh/2; }catch(e){} hy+=PLD;
  try{ const sg=window.getViewportSegments&&getViewportSegments(); if(sg&&sg.length===2&&sg[1].top>=sg[0].bottom){ hn=Math.max(hn,sg[1].top-sg[0].bottom+8); hy=(sg[0].bottom+sg[1].top)/2+PLD; } }catch(e){}
  r.setProperty('--hn',Math.round(hn)+'px'); if(Math.round(hy)!==Math.round(V/2)) r.setProperty('--hb',Math.round(V-hy)+'px'); else r.removeProperty('--hb'); }
/* BeyBeyDuo : sur l'écran intérieur de l'iPhone Duo (presque carré), l'arène se coupe toujours au pli, même sans
   détection de posture : en portrait affichage en haut et boutons en bas, en paysage affichage à gauche et boutons à droite.
   Les menus, eux, ne se coupent qu'avec le vrai pli détecté (ou le réglage Activé). */
function duoScreen(){ const w=innerWidth,h=innerHeight,a=Math.max(w,h)/Math.max(1,Math.min(w,h)); let c=false; try{ c=matchMedia('(pointer:coarse)').matches; }catch(e){} return c&&Math.min(w,h)>=500&&a<1.6; }
function arenaSplit(){ if(PLI==='off') return ''; if(document.documentElement.classList.contains('fold')) return 'h'; if(PLI==='on'||duoScreen()) return innerWidth>innerHeight?'v':'h'; return ''; }
let SPL=null;
function foldApply(){ const was=document.documentElement.classList.contains('fold'), now=foldNow(); document.documentElement.classList.toggle('fold',now); foldGeom(); try{ if(typeof fitStage==='function') fitStage(); }catch(e){} const sp=arenaSplit(), spc=SPL!==null&&sp!==SPL; SPL=sp; if(was!==now||spc){ try{ if(typeof G!=='undefined'&&G&&G.phase!=='count'&&typeof arena==='function') arena(); }catch(e){} } }
function foldDiag(){ let a=[]; try{ a.push('Version '+APPV); a.push('fenêtre '+innerWidth+'×'+innerHeight+' · écran '+screen.width+'×'+screen.height); a.push('pli '+(document.documentElement.classList.contains('fold')?'actif':'inactif')); a.push('posture '+(navigator.devicePosture?navigator.devicePosture.type:'non dispo')); a.push('segments '+(matchMedia('(vertical-viewport-segments: 2)').matches?'2 (haut/bas)':matchMedia('(horizontal-viewport-segments: 2)').matches?'2 (gauche/droite)':'1')); }catch(e){} return a.join(' · '); }
function pldSet(d){ PLD=d===0?0:Math.max(-150,Math.min(150,PLD+d)); try{ if(PLD) localStorage.setItem('arene_pld',String(PLD)); else localStorage.removeItem('arene_pld'); }catch(e){} foldApply(); draw(); }
/* filtre sombre pendant les rounds filmés : Safari ne laisse pas régler la vraie luminosité, alors un voile noir couvre l'affichage
   après le 3, 2, 1, seulement quand la caméra enregistre (sur l'écran OLED, les pixels noirs sont éteints). Sur l'arène coupée, il ne couvre
   que la partie haute (ou gauche en paysage) : les boutons restent normaux. Le premier appui, où que ce soit, le lève. */
let DIM=true; try{ DIM=localStorage.getItem('arene_dim')!=='0'; }catch(e){}
function dimSet(v){ DIM=!!v; try{ localStorage.setItem('arene_dim',DIM?'1':'0'); }catch(e){} if(!DIM) dimOff(); draw(); }
/* zone couverte : jusqu'au pli sur l'arène coupée, tout l'écran sinon */
function dimGeo(e){
  const a=document.querySelector('#ov .arena.fd'), m=a&&a.querySelector('.mid'); let b='0', r='0';
  if(m){ const mr=m.getBoundingClientRect(), hn=parseFloat(getComputedStyle(a).getPropertyValue('--hn'))||40;
    if(a.classList.contains('fdv')){ const s=a.querySelector('.side,.nulb'); const x=s?(mr.right+s.getBoundingClientRect().left)/2:mr.right+hn/2; r=Math.max(0,Math.round(innerWidth-x))+'px'; }
    else b=Math.max(0,Math.round(innerHeight-(mr.bottom-hn/2)))+'px'; }
  e.style.bottom=b; e.style.right=r;
}
function dimOn(){
  /* seulement sur l'arène coupée (écran plié) : rien sur l'écran extérieur */
  if(!DIM||!arenaSplit()||typeof VID==='undefined'||!VID.rec||!(typeof vidOn==='function'&&vidOn())) return;
  let e=document.getElementById('dimv');
  if(!e){ e=document.createElement('div'); e.id='dimv'; e.className='dimv'; e.setAttribute('aria-hidden','true'); document.body.appendChild(e); }
  dimGeo(e); void e.offsetWidth; e.classList.add('on');
}
function dimOff(){ const e=document.getElementById('dimv'); if(e) e.classList.remove('on'); }
addEventListener('resize',()=>{ const e=document.getElementById('dimv'); if(e&&e.classList.contains('on')) setTimeout(()=>dimGeo(e),60); });
document.addEventListener('pointerdown',dimOff,true);
document.addEventListener('keydown',dimOff,true);
function pliSet(v){ PLI=v; try{ if(v==='auto') localStorage.removeItem('arene_pli'); else localStorage.setItem('arene_pli',v); }catch(e){} foldApply(); draw(); }
foldApply(); addEventListener('resize',foldApply); try{ if(navigator.devicePosture) navigator.devicePosture.addEventListener('change',foldApply); }catch(e){}
function sonSet(v){ st.son=!!v; try{ localStorage.setItem('arene_son',v?'1':'0'); }catch(e){} draw(); }
let AC=null,run=0;
const sv=(p)=>`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const IC={home:sv('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h4.5v-5.5h4V20h4.5V10"/>'),grid:sv('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  build:sv('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>'),
  bolt:sv('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  opts:sv('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
  search:'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>'};
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const hit=(s)=>!st.q||s.toLowerCase().includes(st.q.trim().toLowerCase());

function sortList(list,key,desc,val){
  const d=desc?-1:1;
  return [...list].sort((x,y)=>{
    const a=val(x,key),b=val(y,key);
    const c=typeof a==='string'?a.localeCompare(b,'fr'):a-b;
    return c?d*c:x.n.localeCompare(y.n,'fr');
  });
}
function keysFor(){
  const S=[['att','Attaque'],['def','Défense'],['end','Stamina']];
  if(st.view==='collection') return [['nom','Nom'],['poids','Poids'],['ligne','Ligne'],['type','Type'],...S];
  return st.cat==='ratchets'?[['nom','Nom'],['poids','Poids'],['haut','Hauteur'],...S]:st.cat==='bits'?[['nom','Nom'],['poids','Poids'],['type','Type'],['dash','Dash'],['burst','Burst'],...S]:[['nom','Nom'],['poids','Poids'],['type','Type'],...S];
}
function curKey(){ return keysFor().some(a=>a[0]===st.key)?st.key:'nom'; }
function flipLbl(){ const t=['nom','ligne','type'].includes(curKey()); return st.desc?(t?'Z→A':'9→1'):(t?'A→Z':'1→9'); }
function setKey(k){ st.key=k; st.desc=DEF_DESC[k]; const f=document.getElementById('fl'); if(f) f.textContent=flipLbl(); renderList(); }
function flip(){ st.desc=!st.desc; draw(); }
function setView(v){ st.view=v; draw(); }
function setCat(c){ st.cat=c; draw(); }
function setMc(){ st.mc=!st.mc; draw(); }
function setEd(e){ st.ed=e; try{ localStorage.setItem('arene_ed',e); }catch(x){} draw(); }
const TF=()=>st.ed==='all'?T:T.filter(x=>x.ed===st.ed);
function setQ(v){ st.q=v; renderList(); }
/* ===== Options : notice, thème, fond, son ===== */
const NOTICE=[
 ['Arène posée et vidéo des rounds (iPhone Duo)','<p>Déplie le téléphone, tourne-le en portrait et plie-le à moitié, comme un petit ordinateur posé au sol face aux joueurs. En haut : le score, le chrono et la caméra. En bas : les boutons <b>Prêt</b>, puis les finishs de chaque joueur et <b>Round nul</b>.</p><p>Sur le grand écran, l\'arène se coupe toute seule au niveau de la pliure : en portrait, affichage en haut et boutons en bas ; en paysage (comme un livre), affichage à gauche et boutons à droite. Le bouton <b>⇄</b> en haut de l\'arène échange les côtés des deux joueurs (score, toupie, Prêt et finishs), selon où chacun est assis ; le choix est gardé. Le réglage <b>Position du pli</b> (Options) cale la coupure pile sur la pliure. Options, Arène posée, Désactivé remet l\'écran entier.</p><p>La caméra est facultative : le bouton <b>Caméra</b> en haut de l\'arène, à côté du ✕, la coupe ou la rallume à tout moment (le choix est gardé pour les matchs suivants). Sans caméra, rien n\'est filmé et l\'animation de l\'arène reprend sa place.</p><p>Quand elle est allumée, la caméra filme chaque round, du 3, 2, 1 jusqu\'à 2 secondes après le point, puis le ralenti passe en haut. Touche la vitesse pour la changer, et <b>Agrandir</b> (ou la vidéo elle-même) pour la voir en grand. <b>Photos</b> ouvre le partage de l\'iPhone : choisis <b>Enregistrer la vidéo</b> pour la ranger dans l\'app Photos. En fin de match, <b>Tout le match dans Photos</b> envoie tous les rounds d\'un coup.</p><p>Toujours en fin de match, <b>Highlight</b> monte une seule vidéo avec, pour chaque round, les 5 secondes qui précèdent l\'appui sur le finish (de 7 à 2 secondes avant la fin de la vidéo du round), un carton « Round n » avant chacun et le vainqueur à la fin. Le montage se fait dans le téléphone, en direct (environ 6 secondes par round) : garde l\'appli ouverte pendant ce temps. Le highlight s\'ouvre ensuite en grand, prêt pour Photos, et reste dans Mes vidéos. Tu peux aussi le faire plus tard : ouvre un round du match dans Mes vidéos, puis <b>Highlight du match</b>.</p><p>Quand la caméra filme, l\'affichage s\'assombrit presque au noir après le 3, 2, 1 : sur l\'écran plié, seulement la partie haute, les boutons du bas restent normaux. Le premier appui, sur un finish ou n\'importe où, le lève. Options, <b>Filtre sombre pendant l\'enregistrement</b>, pour le couper.</p><p>Sur l\'écran extérieur (téléphone fermé), la vidéo passe par la caméra arrière principale, la meilleure, et l\'écran ne s\'assombrit pas ; l\'appli change de caméra toute seule quand tu plies ou déplies, entre deux rounds (Options, Caméra). Les pseudos, les toupies et le score sont incrustés dans la vidéo pendant le round, puis le finish en grand à la fin (Options, <b>Infos sur la vidéo</b>).</p><p>Les vidéos restent aussi dans BeyBeyDuo (Options, Mes vidéos) : supprime celles déjà envoyées pour libérer de la place, ou tout d\'un coup avec <b>Tout supprimer</b> (deux appuis). Elles ne sont pas dans la sauvegarde (Exporter).</p>'],
 ['Installer l\'appli (iPhone et Android)','<p><b>iPhone</b> : ouvre le site dans <b>Safari</b>, touche le bouton Partager, puis <b>Sur l\'écran d\'accueil</b>.</p><p><b>Android</b> : ouvre le site dans <b>Chrome</b>, touche le menu (les 3 points), puis <b>Installer l\'application</b> ou <b>Ajouter à l\'écran d\'accueil</b>.</p><p>L\'icône s\'ouvre ensuite en plein écran, comme une vraie appli. Si l\'ancien nom ou l\'ancienne icône reste affiché après une mise à jour, supprime le raccourci et rajoute-le. Joue toujours depuis l\'icône : le navigateur et l\'icône ne partagent pas leurs données.</p>'],
 ['Ajouter une toupie','<p>Onglet <b>Toupies</b>, bouton <b>+ Ajouter une toupie</b>.</p><ul><li>Remplis la ligne (BX, UX ou CX), les types, les noms et les poids en grammes.</li><li>Pas de ratchet (ratchet intégré à la blade) : laisse la partie Ratchet vide.</li><li>Les stats sont au dos de la boîte : chaque pièce (blade, ratchet, bit) a 3 barres Attack, Defense et Stamina avec un chiffre à côté. Recopie-les dans Att, Déf et End, les 3 ou aucun. Le ratchet a aussi une Height, le bit un Dash et un Burst.</li><li><b>Après chaque ajout (ou modification), pense à sauvegarder</b> : Options, puis Exporter. Tes toupies et tes photos sont gardées dans le navigateur, elles peuvent disparaître s\'il nettoie ses données.</li><li>3 photos : une pour la blade (elle sert aussi pour la toupie), une pour le ratchet, une pour le bit. Après le choix de la photo, tu la déplaces et la zoomes pour la centrer (bouton Recadrer pour la reprendre ensuite). Elle est ensuite allégée toute seule.</li></ul><p>Pour changer ou supprimer une toupie ajoutée, ouvre sa fiche et touche <b>Modifier</b>.</p>'],
 ['Sauvegarde et autre appareil','<p>Tes toupies ajoutées, ton historique et tes réglages sont gardés <b>uniquement sur cet appareil</b>. Sur iPhone, Safari et l\'icône de l\'écran d\'accueil ne partagent rien : joue toujours depuis l\'icône.</p><ul><li><b>Exporter</b> crée un fichier de sauvegarde (sur iPhone : « Enregistrer dans Fichiers »).</li><li><b>Importer</b> ajoute le contenu d\'un fichier à ce que tu as déjà, sans rien écraser.</li></ul><p>Pense à exporter de temps en temps, surtout avant de vider les données du navigateur.</p>'],
 ['Match et historique','<ul><li><b>Match simple</b> : une toupie par joueur.</li><li><b>Match 3v3</b> : trois toupies par joueur, une par round, chacune une seule fois.</li><li><b>Tournoi</b> : arrive plus tard.</li><li>Points : Spin Finish 1, Over Finish 2, Burst Finish 2, Xtreme Finish 3. Premier à 4 par défaut.</li><li>La croix ✕ quitte le match en cours (avec confirmation). Un match quitté n\'est pas enregistré.</li></ul><p>L\'historique des matchs terminés apparaît sous le bouton Lancer le match, séparé par catégorie. Annuler le dernier point d\'un match fini le retire de l\'historique.</p>'],
 ['Build et comparatif','<p>Compose deux builds (blade, ratchet, bit) et compare-les. Sur chaque ligne, le gagnant prend la couleur de son camp : vert pour A, rose pour B. Les égalités sont grisées. Pour le poids, la toupie la plus lourde gagne.</p>']
];
function ntToggle(i){ const e=document.getElementById('nt'+i); if(!e) return; const o=e.classList.toggle('open'); e.querySelector('.nth').setAttribute('aria-expanded',o); }
function noticeUI(){ return '<div class="optl">Notice</div><div class="nts">'+NOTICE.map(([t,b],i)=>`<div class="ntc" id="nt${i}"><button class="nth" onclick="ntToggle(${i})" aria-expanded="false"><span>${t}</span><i aria-hidden="true">+</i></button><div class="ntb">${b}</div></div>`).join('')+'</div>'; }
function optSet(k,v){ if(k==='lang'){ setLang(v); return; } if(k==='theme') setTheme(v); else setBg(v); draw(); }
function optsUI(){
  const th=document.documentElement.dataset.theme||'futur';
  const seg=(k,list,cur,f3)=>'<div class="frame'+(f3?' f3':'')+'">'+list.map(([v,l])=>`<button class="${cur===v?'on':''}" onclick="optSet('${k}','${v}')"><span>${l}</span></button>`).join('')+'</div>';
  const thS='<div class="frame thi">'+[['futur','Sombre',IC_MOON],['futurl','Clair',IC_SUN]].map(([v,l,i])=>`<button class="${th===v?'on':''}" onclick="optSet('theme','${v}')" aria-label="${l}" title="${l}"><span>${i}</span></button>`).join('')+'</div>';
  const son='<div class="frame"><button class="'+(st.son?'on':'')+'" onclick="sonSet(1)"><span>Activé</span></button><button class="'+(st.son?'':'on')+'" onclick="sonSet(0)"><span>Désactivé</span></button></div>';
  const pli='<div class="frame f3">'+[['auto','Auto'],['on','Activé'],['off','Désactivé']].map(([v,l])=>`<button class="${PLI===v?'on':''}" onclick="pliSet('${v}')"><span>${l}</span></button>`).join('')+'</div>';
  const pld=PLI==='off'?'':'<div class="optl">Position du pli</div><div class="frame f3"><button onclick="pldSet(-10)" aria-label="Remonter le pli"><span>▲ Plus haut</span></button><button onclick="pldSet(0)"><span>'+(PLD>0?'+':'')+PLD+' px</span></button><button onclick="pldSet(10)" aria-label="Descendre le pli"><span>▼ Plus bas</span></button></div><div class="mut note">Si l\'animation touche encore la pliure, descends ou monte ce réglage jusqu\'à ce que ce soit pile. Toucher la valeur remet à 0.</div>';
  const bgS='<select class="bgsel" onchange="optSet(\'bg\',this.value)" aria-label="Fond d\'écran">'+[['actuel','Grille'],['hex','Hexagones'],['sparks','Particules']].map(([v,l])=>'<option value="'+v+'"'+(bgMode===v?' selected':'')+'>'+l+'</option>').join('')+'</select>';
  return '<div class="ops"><div class="optl">Mes données</div><div class="frame bkf"><button onclick="backupExport()"><span>Exporter</span></button><button onclick="document.getElementById(\'imp\').click()"><span>Importer</span></button></div><input type="file" id="imp" accept="application/json,.json" hidden onchange="backupImport(this)"><div class="mut note" id="bkmsg" aria-live="polite">'+CUSTOM.length+' toupie'+(CUSTOM.length>1?'s':'')+' ajoutée'+(CUSTOM.length>1?'s':'')+' · '+hLoad().length+' match'+(hLoad().length>1?'s':'')+' dans l\'historique. Exporte pour sauvegarder ou changer d\'appareil.</div><div class="op2"><div><div class="optl">Langue</div>'+seg('lang',[['fr','Français'],['en','English']],LANG,false)+'</div><div><div class="optl">Son</div>'+son+'</div></div><div class="op2"><div><div class="optl">Fond d\'écran</div>'+bgS+'</div><div><div class="optl">Thème</div>'+thS+'</div></div>'+(typeof vidOptsUI==='function'?vidOptsUI():'')+'<div class="optl">Arène posée (écran plié)</div>'+pli+'<div class="mut note">iPhone Duo posé à moitié plié, comme un petit ordinateur : le score et la caméra en haut, les boutons en bas. Auto détecte le pli si l\'option Device Posture est activée dans Réglages, Apps, Safari, Avancé, Fonctionnalités. Sinon choisis Activé.</div><div class="mut note" id="pliDiag">'+foldDiag()+'</div>'+pld+'<div class="optl">Filtre sombre pendant l\'enregistrement</div><div class="frame"><button class="'+(DIM?'on':'')+'" onclick="dimSet(1)"><span>Activé</span></button><button class="'+(DIM?'':'on')+'" onclick="dimSet(0)"><span>Désactivé</span></button></div><div class="mut note">Quand la caméra filme le round, l\'affichage s\'assombrit presque au noir après le 3, 2, 1. Sur l\'écran plié, seule la partie haute (l\'affichage) est couverte : les boutons du bas restent normaux. Sur l\'écran extérieur, tout l\'écran. Le premier appui, sur un finish ou n\'importe où, le lève. Sans caméra, rien ne change. Safari ne permet pas de régler la vraie luminosité : c\'est un voile noir, qui éteint presque tous les pixels.</div>'+'<div class="mut note">Les réglages et les données sont gardés sur cet appareil.</div>'+(HID.length?'<div class="optl">Toupies de base</div><div class="frame"><button onclick="bsRestore()"><span>Remettre les toupies de base</span><small>'+HID.length+'</small></button></div>':'')+'<div class="mut note">BeyBeyDuo 1.0, adapté de <a href="https://github.com/bqni/beybey" target="_blank" rel="noopener">Beybey</a> (bqni, licence PolyForm Noncommercial). Catalogue des toupies : Beydex (données et images de la communauté, github.com/catgamer109/Beydex-Public-Resources). Mesures et stats (diamètres, bits, ATK/DEF/STA) : Beyblade X Viewer (beyblade.phstudy.org) et 競技玩具研究所 (kyoganken.web.fc2.com), avec leur accord. Projet de fan, non affilié à Takara Tomy ni à Hasbro.</div>'+'<div class="mut note"><a href="https://github.com/catgamer109/Beydex-Public-Resources" target="_blank" rel="noopener">Beydex</a> · <a href="https://beyblade.phstudy.org/" target="_blank" rel="noopener">Beyblade X Viewer (PH Study)</a> · <a href="http://kyoganken.web.fc2.com/" target="_blank" rel="noopener">競技玩具研究所</a></div>'+'<div class="mut note"><a href="CREDITS.txt" target="_blank" rel="noopener">Crédits et licences</a></div>'+'<div class="zmo"><span class="mut">Zoom de la page (pincer pour agrandir)</span><span class="zmb"><button class="'+(zoomOn()?'':'on')+'" onclick="zoomSet(0)" aria-pressed="'+(!zoomOn())+'">Bloqué</button><button class="'+(zoomOn()?'on':'')+'" onclick="zoomSet(1)" aria-pressed="'+zoomOn()+'">Autorisé</button></span></div>'+noticeUI()+'</div>';
}
/* ===== Accessibilité : fenêtres, Échap, états des boutons ===== */
let FMO=null;
function fmShown(f){
  if(!f.classList.contains('show')) FMO=document.activeElement&&document.activeElement!==document.body?document.activeElement:null;
  f.setAttribute('role','dialog'); f.setAttribute('aria-modal','true'); f.setAttribute('aria-label','Fenêtre');
  const wt=!!f.querySelector('.hall'), tb=document.getElementById('tabs'); f.classList.toggle('wtabs',wt); document.body.classList.toggle('fmt',wt); f.style.bottom=wt&&tb?tb.offsetHeight+'px':''; f.setAttribute('aria-modal',wt?'false':'true');
  f.classList.add('show'); f.scrollTop=0; document.documentElement.style.overflow='hidden'; a11yPass(f);
}
function a11yPass(root){
  (root||document).querySelectorAll('.frame button,.chips .chip').forEach(b=>{ if(b.hasAttribute('onclick')) b.setAttribute('aria-pressed',b.classList.contains('on')?'true':'false'); });
  const t=document.getElementById('tabs'); if(t&&!root) t.querySelectorAll('button').forEach(b=>{ if(b.classList.contains('on')) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
}
addEventListener('keydown',e=>{ if(e.key!=='Escape') return; if(document.getElementById('cr')||(typeof csOpen!=='undefined'&&csOpen)) return; const f=document.getElementById('fm'); if(f&&f.classList.contains('show')){ e.preventDefault(); fmClose(); } });
