(function(){
"use strict";
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let client=null,auth=null,user=null,rows=[],groups=[],groupIndex=0,itemIndex=0,timer=null,progressTimer=null,activeStoryAudio=null,voiceBlob=null,voiceStream=null,voiceRecorder=null;
const BUCKET="rocy-stories";
function publicUrl(path){if(!path||!client)return "";const r=client.storage.from(BUCKET).getPublicUrl(path);return r&&r.data&&r.data.publicUrl||"";}
function groupRows(data){
 const map=new Map();
 (Array.isArray(data)?data:[]).filter(s=>s.type_contenu!=="vocal").forEach(s=>{
  const key=s.est_rocyinter?"rocyinter":s.auteur_id;
  if(!map.has(key))map.set(key,{id:key,name:s.auteur_nom||"Vendeur ROCYINTER",photo:s.auteur_photo||"",items:[]});
  map.get(key).items.push(Object.assign({},s,{url:publicUrl(s.media_path)}));
 });
 return Array.from(map.values()).sort((a,b)=>new Date(b.items[b.items.length-1].created_at)-new Date(a.items[a.items.length-1].created_at));
}
function ensureViewer(){
 let v=$("storyViewer");
 if(!v){
  v=document.createElement("div");v.id="storyViewer";v.setAttribute("role","dialog");v.setAttribute("aria-modal","true");v.setAttribute("aria-label","Lecture des stories");
  v.innerHTML='<div class="viewer-card"><div class="viewer-progress" id="viewerProgress"></div><div class="viewer-head"><img id="viewerAvatar" alt=""><strong id="viewerName">ROCYINTER</strong><button class="viewer-close" id="viewerClose" type="button">×</button></div><div class="viewer-body" id="viewerBody"></div><div class="viewer-caption" id="viewerCaption"></div><div class="viewer-tap prev" id="viewerPrev"></div><div class="viewer-tap next" id="viewerNext"></div></div>';
  document.body.appendChild(v);
 }
 if(v.dataset.controlsReady!=="1"){
  const close=$("viewerClose"),prev=$("viewerPrev"),nextButton=$("viewerNext");
  if(close)close.addEventListener("click",closeViewer);
  if(prev)prev.addEventListener("click",previous);
  if(nextButton)nextButton.addEventListener("click",next);
  v.addEventListener("click",e=>{if(e.target===v)closeViewer();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")closeViewer();if(e.key==="ArrowRight")next();if(e.key==="ArrowLeft")previous();});
  v.dataset.controlsReady="1";
 }
 return v;
}
function attachSwipe(v){
 if(!v||v.dataset.swipeReady==="1")return;
 v.dataset.swipeReady="1";
 let startX=0,startY=0,tracking=false;
 v.addEventListener("touchstart",e=>{
  if(!e.touches||e.touches.length!==1)return;
  startX=e.touches[0].clientX;startY=e.touches[0].clientY;tracking=true;
 },{passive:true});
 v.addEventListener("touchend",e=>{
  if(!tracking||!e.changedTouches||!e.changedTouches.length)return;
  tracking=false;
  const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;
  if(Math.abs(dx)<48||Math.abs(dx)<Math.abs(dy)*1.25)return;
  if(dx<0)next();else previous();
  e.preventDefault();
 },{passive:false});
}
function closeViewer(){if(timer)clearTimeout(timer);if(progressTimer)clearInterval(progressTimer);timer=null;progressTimer=null;stopStoryAudio();const v=$("storyViewer");if(v)v.classList.remove("open");const body=$("viewerBody");if(body){body.querySelectorAll("audio,video").forEach(m=>{m.pause();m.currentTime=0;});body.replaceChildren();}}
function renderProgress(durationMs=5000){
 const p=$("viewerProgress");if(!p)return;
 p.innerHTML=groups[groupIndex].items.map((_,i)=>'<span><i style="width:'+(i<itemIndex?"100%":i===itemIndex?"0%":"0%")+'"></i></span>').join("");
 const bar=p.children[itemIndex]&&p.children[itemIndex].querySelector("i");
 if(bar){bar.style.transition="width "+durationMs+"ms linear";requestAnimationFrame(()=>bar.style.width="100%");}
}
function stopStoryAudio(){
 if(!activeStoryAudio)return;
 try{activeStoryAudio.pause();activeStoryAudio.currentTime=0;activeStoryAudio.removeAttribute("src");activeStoryAudio.load();}catch(e){}
 activeStoryAudio=null;
}
async function showStory(){
 if(!groups.length)return;
 const g=groups[groupIndex],s=g.items[itemIndex];if(!s){nextGroup();return;}
 if(user&&user.id!==s.auteur_id)client.rpc("rocy_story_marquer_vue",{p_story_id:s.id}).then(({error})=>{if(!error){s.deja_vue=true;renderHome();}}).catch(()=>{});
 if(timer)clearTimeout(timer);timer=null;if(progressTimer)clearInterval(progressTimer);progressTimer=null;
 stopStoryAudio();
 const v=ensureViewer();v.classList.add("open");attachSwipe(v);
 $("viewerName").textContent=g.name;
 const avatar=$("viewerAvatar");avatar.src=g.photo||"Logo%20e-commerce%20Rocyinter%20dynamique.png";avatar.onerror=()=>avatar.removeAttribute("src");
 const body=$("viewerBody");body.replaceChildren();
 if(s.type_contenu==="texte"){
  const t=document.createElement("div");t.className="viewer-text";t.textContent=s.texte||"";t.style.background=s.couleur_fond||"#123b5d";t.style.width="100%";t.style.height="100%";t.style.display="flex";t.style.alignItems="center";t.style.justifyContent="center";body.appendChild(t);
 }else if(s.type_contenu==="image"){
  const img=document.createElement("img");img.src=s.url;img.alt="Story de "+g.name;body.appendChild(img);
  if(s.musique_path){const audio=document.createElement("audio");audio.src=publicUrl(s.musique_path);audio.autoplay=true;audio.controls=false;audio.removeAttribute("controls");audio.preload="auto";audio.hidden=true;audio.style.display="none";audio.setAttribute("aria-hidden","true");body.appendChild(audio);activeStoryAudio=audio;audio.play().catch(()=>{});}
 }else if(s.type_contenu==="video"){
  const video=document.createElement("video");video.src=s.url;video.autoplay=true;video.playsInline=true;video.controls=false;video.addEventListener("ended",next,{once:true});video.addEventListener("error",()=>{timer=setTimeout(next,5000);},{once:true});body.appendChild(video);
 }
 $("viewerCaption").textContent=s.type_contenu==="image"?(s.texte||""):"";
 renderProgress(s.type_contenu==="image"&&s.musique_path?30000:5000);
 if(s.type_contenu==="image"&&s.musique_path){timer=setTimeout(next,30000);}else if(s.type_contenu!=="video")timer=setTimeout(next,5000);
}
function next(){if(!groups.length)return;const g=groups[groupIndex];if(itemIndex+1<g.items.length){itemIndex++;showStory();}else nextGroup();}
function nextGroup(){
 if(groupIndex+1<groups.length){groupIndex++;itemIndex=0;showStory();return;}
 closeViewer();
 const path=(window.location.pathname||"").toLowerCase();
 if(/\/stories(?:\.html)?\/?$/.test(path))window.location.href="index.html";
}
function previous(){if(!groups.length)return;if(itemIndex>0){itemIndex--;showStory();}else if(groupIndex>0){groupIndex--;itemIndex=groups[groupIndex].items.length-1;showStory();}}
function openGroup(index){if(!groups[index])return;groupIndex=index;itemIndex=0;showStory();}
function renderHome(){
 const zone=$("homeStories");if(!zone)return;
 if(!groups.length){zone.innerHTML="";zone.hidden=true;return;}
 zone.hidden=false;
 zone.innerHTML='<div class="home-stories-head"><h2>Stories</h2></div><div class="home-stories-track">'+groups.map((g,i)=>{
  const preview=g.photo|| (g.items[0]&&g.items[0].url)||"Logo%20e-commerce%20Rocyinter%20dynamique.png";
  return '<button type="button" class="home-story" data-story-index="'+i+'"><span class="home-story-ring'+(g.items.every(s=>s.deja_vue)?" seen":"")+'"><img src="'+esc(preview)+'" alt="" loading="lazy"></span><span>'+esc(g.name)+'</span></button>';
 }).join("")+'</div>';
 zone.querySelectorAll("[data-story-index]").forEach(b=>b.addEventListener("click",()=>openGroup(Number(b.dataset.storyIndex))));
}
function renderPageList(){
 const zone=$("storiesList");if(!zone)return;
 if(!groups.length){zone.innerHTML='<p class="note">Aucune story active pour le moment.</p>';return;}
 zone.innerHTML=groups.map((g,i)=>'<div class="story-row"><img src="'+esc(g.photo||"Logo%20e-commerce%20Rocyinter%20dynamique.png")+'" alt=""><div class="meta"><b>'+esc(g.name)+'</b><small>'+g.items.length+' story(s) · expire après 24 h</small></div><button type="button" data-open-story="'+i+'">Voir</button></div>'+g.items.filter(s=>user&&s.auteur_id===user.id).map(s=>'<div class="story-owner-tools"><span>'+esc(s.type_contenu==='texte'?'Story texte':'Story publiée')+'</span><button type="button" data-story-views="'+s.id+'">◉ Voir les vues</button><button type="button" data-story-menu="'+s.id+'">⋮</button></div>').join('')).join("");
 zone.querySelectorAll("[data-open-story]").forEach(b=>b.addEventListener("click",()=>openGroup(Number(b.dataset.openStory))));
 zone.querySelectorAll("[data-story-menu]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.storyMenu;if(!confirm("Supprimer définitivement cette story ?"))return;const story=groups.flatMap(g=>g.items).find(x=>x.id===id);const {data,error}=await client.rpc("rocy_story_supprimer",{p_story_id:id});if(error){alert(error.message);return;}if(data&&story){const paths=[story.media_path,story.musique_path].filter(Boolean);if(paths.length)await client.storage.from(BUCKET).remove(paths);}await loadStories();}));
 zone.querySelectorAll("[data-story-views]").forEach(b=>b.addEventListener("click",async()=>{const {data,error}=await client.rpc("rocy_story_mes_vues",{p_story_id:b.dataset.storyViews});if(error){alert(error.message);return;}const list=data||[];const content=list.length?list.map(x=>x.lecteur_role==="vendeur"?"<a href='boutique.html?vendeur="+encodeURIComponent(x.lecteur_id)+"'>"+esc(x.lecteur_nom)+"</a>":esc(x.lecteur_nom)).join("\\n"):"Personne n’a encore vu cette story.";const w=window.open("","_blank","width=380,height=520");if(w){w.document.write("<title>Vues de la story</title><h2>"+(list[0]?.total||0)+" vues</h2><div style='font:16px Arial;line-height:2;padding:16px'>"+(list.length?list.map(x=>x.lecteur_role==="vendeur"?"<p><a href='boutique.html?vendeur="+encodeURIComponent(x.lecteur_id)+"'>"+esc(x.lecteur_nom)+"</a></p>":"<p>"+esc(x.lecteur_nom)+"</p>").join(""):"Personne n’a encore vu cette story.")+"</div>");w.document.close();}else alert(content);}));
}
async function loadStories(){
 const zone=$("storiesList");if(zone)zone.innerHTML='<p class="note">Chargement des stories…</p>';
 const c=client||window.RocySupabasePublic||window.RocySupabase;
 if(!c){groups=[];renderHome();if(zone)zone.textContent="Service temporairement indisponible.";return;}
 const {data,error}=await c.rpc("rocy_story_lister_accueil");
 if(error){console.error(error);groups=[];renderHome();if(zone)zone.textContent="Impossible de charger les stories.";return;}
 rows=Array.isArray(data)?data:[];
 groups=groupRows(rows);renderHome();renderPageList();
}
async function initComposer(){
 if(!$("composer"))return;
 const notice=$("permissionNotice"),btn=$("publishStory"),form=$("composer");
 client=window.RocySupabase||window.supabaseClient;
 if(window.RocyActualiserAcces)await window.RocyActualiserAcces();
 const access=window.RocyAcces||{};
 if(!access.connecte){location.href="connexion.html";return;}
 // Tous les comptes ordinaires peuvent accéder au module ; la publication reste
 // strictement contrôlée côté serveur par le statut PRO et les permissions admin.
 const {data:userData}=await client.auth.getUser();user=userData&&userData.user;
 const {data:canPublish,error}=await client.rpc("rocy_story_peut_publier");
 const allowed=!error&&canPublish===true;
 if(allowed){
  notice.textContent=access.est_admin_principal||access.role==="gestionnaire_annonces"?"Vous publiez au nom de ROCYINTER.":"Votre abonnement PRO est actif : vous pouvez publier des stories.";
  btn.disabled=false;
 }else{
  notice.textContent="Votre compte peut consulter les stories, mais la publication est réservée aux vendeurs ayant un abonnement PRO actif. Passez PRO pour publier du texte, des photos ou des vidéos.";
  btn.disabled=true;
  $("storyType").disabled=true;$("storyText").disabled=true;$("storyFile").disabled=true;
 }
 $("storyType").addEventListener("change",()=>{
  const type=$("storyType").value;$("mediaField").hidden=type==="texte";$("textColorField").hidden=type!=="texte";$("musicField").hidden=type!=="image";$("editorStage").hidden=type==="video";$("editorStage").classList.toggle("text-mode",type==="texte");$("editorStage").classList.toggle("caption-mode",type==="image");$("storyText").placeholder=type==="image"?"Ajouter un texte à la photo…":"Écrivez votre statut…";$("storyText").setAttribute("aria-label",type==="image"?"Texte sur la photo":"Votre statut");if(type==="video")$("storyText").value="";
  $("storyFile").accept=type==="image"?"image/jpeg,image/png,image/webp,image/gif":"video/mp4,video/webm,video/quicktime";
 });
 $("storyType").dispatchEvent(new Event("change"));
 document.querySelectorAll("[data-story-kind]").forEach(tab=>tab.addEventListener("click",()=>{
  const type=tab.dataset.storyKind;$("storyType").value=type;$("storyType").dispatchEvent(new Event("change"));
  document.querySelectorAll("[data-story-kind]").forEach(x=>x.setAttribute("aria-pressed",String(x===tab)));
  const stage=$("editorStage");if(stage)stage.classList.toggle("text-mode",type==="texte");
 }));
 $("storyColor").addEventListener("input",()=>{const stage=$("editorStage");if(stage)stage.style.backgroundColor=$("storyColor").value;});
 $("storyMusic").addEventListener("change",()=>{
  const file=$("storyMusic").files[0],crop=$("musicCrop"),preview=$("musicPreview"),range=$("musicStart");
  if(musicPreviewUrl){URL.revokeObjectURL(musicPreviewUrl);musicPreviewUrl=null;}
  if(!file){crop.hidden=true;preview.removeAttribute("src");return;}
  if(!file.type.startsWith("audio/")||file.size>15*1024*1024){$("storyMusic").value="";crop.hidden=true;alert("Choisissez un fichier audio valide de 15 Mo maximum.");return;}
  musicPreviewUrl=URL.createObjectURL(file);preview.src=musicPreviewUrl;crop.hidden=false;
  preview.onloadedmetadata=()=>{
   const duration=Number(preview.duration)||0,maxStart=Math.max(0,Math.floor(duration-Math.min(30,duration)));
   range.max=String(maxStart);range.value="0";range.disabled=maxStart===0;
   $("musicStartLabel").textContent="0:00";
   $("musicDuration").textContent="Durée : "+formatStoryTime(duration)+" · extrait : "+formatStoryTime(Math.min(30,duration))+" maximum";
  };
  preview.ontimeupdate=()=>{
   const end=Number(range.value)+Math.min(30,Number(preview.duration)||30);
   if(!preview.paused&&preview.currentTime>=end){preview.pause();preview.currentTime=Number(range.value);}
  };
 });
 $("musicStart").addEventListener("input",()=>{
  const start=Number($("musicStart").value)||0;
  $("musicStartLabel").textContent=formatStoryTime(start);
  const preview=$("musicPreview");if(preview&&preview.src){preview.pause();try{preview.currentTime=start;}catch(_){}}
 });
 $("storyFile").addEventListener("change",()=>{
  const preview=$("mediaPreview");if(!preview)return;preview.replaceChildren();const file=$("storyFile").files[0];if(!file)return;
  const url=URL.createObjectURL(file),el=document.createElement(file.type.startsWith("video/")?"video":"img");el.src=url;el.className="editor-preview";
  if(el.tagName==="VIDEO"){el.controls=true;el.playsInline=true;}preview.appendChild(el);
 });
 btn.addEventListener("click",publishStory);
}
function formatStoryTime(value){const n=Math.max(0,Math.floor(Number(value)||0));return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");}
async function audioToThirtySeconds(file,startSeconds){const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw new Error("Le traitement audio n’est pas pris en charge par ce navigateur.");const ctx=new Ctx();let decoded;try{decoded=await ctx.decodeAudioData(await file.arrayBuffer());}finally{await ctx.close();}const rate=decoded.sampleRate,from=Math.min(Math.floor(Math.max(0,startSeconds)*rate),decoded.length),length=Math.min(30*rate,decoded.length-from),channels=Math.min(2,decoded.numberOfChannels),size=length*channels*2,buffer=new ArrayBuffer(44+size),v=new DataView(buffer);const tag=(o,t)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i));};tag(0,"RIFF");v.setUint32(4,36+size,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,size,true);let p=44;for(let i=0;i<length;i++)for(let c=0;c<channels;c++){const x=Math.max(-1,Math.min(1,decoded.getChannelData(c)[from+i]));v.setInt16(p,x<0?x*32768:x*32767,true);p+=2;}return new Blob([buffer],{type:"audio/wav"});}
async function publishStory(){
 const btn=$("publishStory"),status=$("publishStatus"),type=$("storyType").value,text=$("storyText").value.trim(),file=$("storyFile").files[0],musicFile=$("storyMusic")&&$("storyMusic").files[0];
 btn.disabled=true;status.textContent="Publication en cours…";
 let path=null,musicPath=null;
 try{
  let mediaType=null;
  if(type==="texte"&&!text)throw new Error("Écrivez un texte avant de publier.");
  if(type!=="texte"&&type!=="vocal"){
   if(!file)throw new Error("Choisissez une photo ou une vidéo.");
   const isVideo=type==="video",max=isVideo?50*1024*1024:10*1024*1024;
   if(file.size>max)throw new Error(isVideo?"La vidéo dépasse 50 Mo.":"La photo dépasse 10 Mo.");
   if(isVideo&&!file.type.startsWith("video/"))throw new Error("Le fichier choisi n’est pas une vidéo.");
   if(!isVideo&&!file.type.startsWith("image/"))throw new Error("Le fichier choisi n’est pas une image.");
   mediaType=file.type;
   const ext=(file.name.split(".").pop()|| (isVideo?"mp4":"jpg")).toLowerCase().replace(/[^a-z0-9]/g,"");
   path=user.id+"/"+crypto.randomUUID()+"."+ext;
   const {error:uploadError}=await client.storage.from(BUCKET).upload(path,file,{contentType:file.type,upsert:false});
   if(uploadError)throw uploadError;
  }
  let musicType=null;
  if(type==="image"&&musicFile){if(!musicFile.type.startsWith("audio/"))throw new Error("Choisissez un fichier audio valide.");const clip=await audioToThirtySeconds(musicFile,Number($("musicStart").value)||0);musicPath=user.id+"/"+crypto.randomUUID()+".wav";musicType="audio/wav";const {error:audioError}=await client.storage.from(BUCKET).upload(musicPath,clip,{contentType:musicType,upsert:false});if(audioError)throw audioError;}
  const {error}=await client.rpc("rocy_story_creer",{p_type_contenu:type,p_texte:text||null,p_media_path:path,p_media_type:mediaType,p_couleur_fond:type==="texte"?$("storyColor").value:null,p_musique_path:musicPath,p_musique_type:musicType});
  if(error)throw error;
  $("storyText").value="";$("storyFile").value="";if($("mediaPreview"))$("mediaPreview").replaceChildren();if($("storyMusic"))$("storyMusic").value="";if($("musicCrop"))$("musicCrop").hidden=true;if(musicPreviewUrl){URL.revokeObjectURL(musicPreviewUrl);musicPreviewUrl=null;}
  status.textContent="Story publiée. Elle sera visible pendant 24 heures.";
  await loadStories();
 }catch(e){
  if(path)try{await client.storage.from(BUCKET).remove([path]);}catch(_){} if(musicPath)try{await client.storage.from(BUCKET).remove([musicPath]);}catch(_){}
  status.textContent=e.message||"Impossible de publier la story.";
 }finally{btn.disabled=false;}
}
async function startStories(){
 client=window.RocySupabase||window.supabaseClient||window.RocySupabasePublic||null;
 if(client&&client.auth){const {data}=await client.auth.getUser();user=data&&data.user||null;}
 await initComposer();
 await loadStories();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",startStories,{once:true});else startStories();
})();