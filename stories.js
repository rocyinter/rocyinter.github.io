(function(){
"use strict";
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let client=null,auth=null,user=null,rows=[],groups=[],groupIndex=0,itemIndex=0,timer=null,progressTimer=null,currentAudio=null,musicObjectUrl=null;
const BUCKET="rocy-stories";
function publicUrl(path){if(!path||!client)return "";const r=client.storage.from(BUCKET).getPublicUrl(path);return r&&r.data&&r.data.publicUrl||"";}
function groupRows(data){
 const map=new Map();
 (Array.isArray(data)?data:[]).forEach(s=>{
  const key=s.est_rocyinter?"rocyinter":s.auteur_id;
  if(!map.has(key))map.set(key,{id:key,name:s.auteur_nom||"Vendeur ROCYINTER",photo:s.auteur_photo||"",items:[]});
  map.get(key).items.push(Object.assign({},s,{url:publicUrl(s.media_path),musique_url:publicUrl(s.musique_path)}));
 });
 return Array.from(map.values()).sort((a,b)=>new Date(b.items[b.items.length-1].created_at)-new Date(a.items[a.items.length-1].created_at));
}
function ensureViewer(){
 let v=$("storyViewer");
 if(v)return v;
 v=document.createElement("div");v.id="storyViewer";v.setAttribute("role","dialog");v.setAttribute("aria-modal","true");v.setAttribute("aria-label","Lecture des stories");
 v.innerHTML='<div class="viewer-card"><div class="viewer-progress" id="viewerProgress"></div><div class="viewer-head"><img id="viewerAvatar" alt=""><strong id="viewerName">ROCYINTER</strong><button class="viewer-close" id="viewerClose" type="button">Fermer</button></div><div class="viewer-body" id="viewerBody"></div><div class="viewer-caption" id="viewerCaption"></div><div class="viewer-tap prev" id="viewerPrev"></div><div class="viewer-tap next" id="viewerNext"></div></div>';
 document.body.appendChild(v);
 $("viewerClose").addEventListener("click",closeViewer);
 $("viewerPrev").addEventListener("click",previous);
 $("viewerNext").addEventListener("click",next);
 v.addEventListener("click",e=>{if(e.target===v)closeViewer();});
 document.addEventListener("keydown",e=>{if(e.key==="Escape")closeViewer();if(e.key==="ArrowRight")next();if(e.key==="ArrowLeft")previous();});
 return v;
}
function closeViewer(){if(timer)clearTimeout(timer);if(progressTimer)clearInterval(progressTimer);if(currentAudio){currentAudio.pause();currentAudio=null;}timer=null;progressTimer=null;const v=$("storyViewer");if(v)v.classList.remove("open");const body=$("viewerBody");if(body)body.replaceChildren();}
function renderProgress(){
 const p=$("viewerProgress");if(!p)return;
 p.innerHTML=groups[groupIndex].items.map((_,i)=>'<span><i style="width:'+(i<itemIndex?"100%":i===itemIndex?"0%":"0%")+'"></i></span>').join("");
 const bar=p.children[itemIndex]&&p.children[itemIndex].querySelector("i");
 if(bar){bar.style.transition="width 5s linear";requestAnimationFrame(()=>bar.style.width="100%");}
}
function showStory(){
 if(!groups.length)return;
 const g=groups[groupIndex],s=g.items[itemIndex];if(!s){nextGroup();return;}
 if(timer)clearTimeout(timer);if(progressTimer)clearInterval(progressTimer);
 const v=ensureViewer();v.classList.add("open");
 $("viewerName").textContent=g.name;
 const avatar=$("viewerAvatar");avatar.src=g.photo||"Logo%20e-commerce%20Rocyinter%20dynamique.png";avatar.onerror=()=>avatar.removeAttribute("src");
 const body=$("viewerBody");body.replaceChildren();
 if(s.type_contenu==="texte"){
  const t=document.createElement("div");t.className="viewer-text";t.textContent=s.texte||"";t.style.background=s.couleur_fond||"#123b5d";t.style.width="100%";t.style.minHeight="100%";t.style.display="grid";t.style.placeItems="center";body.appendChild(t);
 }else if(s.type_contenu==="image"){
  const img=document.createElement("img");img.src=s.url;img.alt="Story de "+g.name;body.appendChild(img);
 }else if(s.type_contenu==="video"){
  const video=document.createElement("video");video.src=s.url;video.autoplay=true;video.playsInline=true;video.controls=false;video.addEventListener("ended",next,{once:true});video.addEventListener("error",()=>{timer=setTimeout(next,5000);},{once:true});body.appendChild(video);
 }
 $("viewerCaption").textContent=s.type_contenu==="texte"?"":(s.texte||"");
 renderProgress();
 if(s.type_contenu==="image"&&s.musique_url){
  currentAudio=new Audio(s.musique_url);currentAudio.preload="auto";
  const start=Math.max(0,Number(s.musique_debut)||0);
  const clipMs=Math.min(30,Number(s.musique_duree)||30)*1000;const finishClip=()=>{if(timer)clearTimeout(timer);timer=null;next();};
  const playClip=()=>{try{currentAudio.currentTime=start;const p=currentAudio.play();if(p&&p.catch)p.catch(()=>{});timer=setTimeout(finishClip,clipMs);}catch(_){timer=setTimeout(finishClip,clipMs);}};
  currentAudio.addEventListener("loadedmetadata",playClip,{once:true});currentAudio.addEventListener("ended",finishClip,{once:true});
  currentAudio.addEventListener("error",()=>{timer=setTimeout(next,5000);},{once:true});
  if(currentAudio.readyState>=1)playClip();
 }else if(s.type_contenu!=="video")timer=setTimeout(next,5000);
}
function next(){if(!groups.length)return;const g=groups[groupIndex];if(itemIndex+1<g.items.length){itemIndex++;showStory();}else nextGroup();}
function nextGroup(){if(groupIndex+1<groups.length){groupIndex++;itemIndex=0;showStory();}else closeViewer();}
function previous(){if(!groups.length)return;if(itemIndex>0){itemIndex--;showStory();}else if(groupIndex>0){groupIndex--;itemIndex=groups[groupIndex].items.length-1;showStory();}}
function openGroup(index){if(!groups[index])return;groupIndex=index;itemIndex=0;showStory();}
function renderHome(){
 const zone=$("homeStories");if(!zone)return;
 if(!groups.length){zone.innerHTML='<div class="home-stories-empty">Aucune story pour le moment.</div>';return;}
 zone.innerHTML='<div class="home-stories-head"><h2>Stories</h2><a href="stories.html">Créer une story</a></div><div class="home-stories-track">'+groups.map((g,i)=>{
  const preview=g.photo|| (g.items[0]&&g.items[0].url)||"Logo%20e-commerce%20Rocyinter%20dynamique.png";
  return '<button type="button" class="home-story" data-story-index="'+i+'"><span class="home-story-ring"><img src="'+esc(preview)+'" alt="" loading="lazy"></span><span>'+esc(g.name)+'</span></button>';
 }).join("")+'</div>';
 zone.querySelectorAll("[data-story-index]").forEach(b=>b.addEventListener("click",()=>openGroup(Number(b.dataset.storyIndex))));
}
function renderPageList(){
 const zone=$("storiesList");if(!zone)return;
 if(!groups.length){zone.innerHTML='<p class="note">Aucune story active pour le moment.</p>';return;}
 zone.innerHTML=groups.map((g,i)=>'<div class="story-row"><img src="'+esc(g.photo||"Logo%20e-commerce%20Rocyinter%20dynamique.png")+'" alt=""><div class="meta"><b>'+esc(g.name)+'</b><small>'+g.items.length+' story(s) · expire après 24 h</small></div><button type="button" data-open-story="'+i+'">Voir</button></div>').join("");
 zone.querySelectorAll("[data-open-story]").forEach(b=>b.addEventListener("click",()=>openGroup(Number(b.dataset.openStory))));
}
async function loadStories(){
 const zone=$("storiesList");if(zone)zone.innerHTML='<p class="note">Chargement des stories…</p>';
 const c=client||window.RocySupabasePublic||window.RocySupabase;
 if(!c){if(zone)zone.textContent="Service temporairement indisponible.";return;}
 const {data,error}=await c.rpc("rocy_story_lister_accueil");
 if(error){console.error(error);if(zone)zone.textContent="Impossible de charger les stories.";return;}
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
 const profileRole=access.role_profil||access.role;
 if(profileRole!=="vendeur"&&!access.est_admin_principal&&access.role!=="gestionnaire_annonces"){
  notice.textContent="Cette page est réservée aux vendeurs et à l’équipe de gestion des annonces.";
  form.style.display="none";return;
 }
 const {data:userData}=await client.auth.getUser();user=userData&&userData.user;
 const {data:canPublish,error}=await client.rpc("rocy_story_peut_publier");
 const allowed=!error&&canPublish===true;
 if(allowed){
  notice.textContent=access.est_admin_principal||access.role==="gestionnaire_annonces"?"Vous publiez au nom de ROCYINTER.":"Votre abonnement PRO est actif : vous pouvez publier des stories.";
  btn.disabled=false;
 }else{
  notice.textContent="Votre compte peut consulter les stories, mais la publication est réservée aux vendeurs ayant un abonnement PRO actif. Passez PRO pour publier du texte, des photos ou des vidéos.";
  btn.disabled=true;
  $("storyType").disabled=true;$("storyText").disabled=true;$("storyFile").disabled=true;$("storyColor").disabled=true;$("storyMusic").disabled=true;
 }
 const syncComposer=()=>{
  const type=$("storyType").value;
  $("mediaField").hidden=type==="texte";
  $("textStyleField").hidden=type!=="texte";
  $("musicField").hidden=type!=="image";
  $("storyFile").accept=type==="image"?"image/jpeg,image/png,image/webp,image/gif":"video/mp4,video/webm,video/quicktime";
 };
 $("storyType").addEventListener("change",syncComposer);syncComposer();
 $("storyColor").addEventListener("input",()=>{$("storyTextPreview").style.background=$("storyColor").value;});
 $("storyText").addEventListener("input",()=>{$("storyTextPreview").textContent=$("storyText").value||"Votre texte apparaîtra ici";});
 $("storyMusic").addEventListener("change",()=>{
  const file=$("storyMusic").files[0];if(musicObjectUrl)URL.revokeObjectURL(musicObjectUrl);
  musicObjectUrl=null;$("musicCrop").hidden=!file;
  if(!file)return;
  if(!file.type.startsWith("audio/")||file.size>15*1024*1024){$("storyMusic").value="";$("musicCrop").hidden=true;alert("Choisissez un fichier audio de 15 Mo maximum.");return;}
  musicObjectUrl=URL.createObjectURL(file);const audio=$("musicPreview");audio.src=musicObjectUrl;
  audio.onloadedmetadata=()=>{
   const max=Math.max(0,Math.floor(audio.duration-30));$("musicStart").max=max;$("musicStart").value=0;
   $("musicDuration").textContent="Durée du fichier : "+formatTime(audio.duration)+" · extrait : 30 secondes";
   $("musicStartLabel").textContent="0:00";
  };
 });
 $("musicStart").addEventListener("input",()=>{
  const start=Number($("musicStart").value);$("musicStartLabel").textContent=formatTime(start);
  const audio=$("musicPreview");audio.pause();audio.currentTime=start;
 });
 btn.addEventListener("click",publishStory);
}
async function trimAudioToWav(file,startSeconds,maxSeconds){
 const AudioCtx=window.AudioContext||window.webkitAudioContext;
 if(!AudioCtx)throw new Error("Votre navigateur ne permet pas de découper la musique.");
 const ctx=new AudioCtx();
 try{
  const decoded=await ctx.decodeAudioData(await file.arrayBuffer());
  const start=Math.min(Math.max(0,startSeconds),Math.max(0,decoded.duration-0.05));
  const duration=Math.min(maxSeconds,decoded.duration-start);
  if(duration<=0)throw new Error("Le passage musical sélectionné est vide.");
  const rate=decoded.sampleRate,frames=Math.floor(duration*rate),channels=Math.min(2,decoded.numberOfChannels);
  const bytesPerSample=2,dataSize=frames*channels*bytesPerSample,buffer=new ArrayBuffer(44+dataSize),view=new DataView(buffer);
  const write=(offset,str)=>{for(let i=0;i<str.length;i++)view.setUint8(offset+i,str.charCodeAt(i));};
  write(0,"RIFF");view.setUint32(4,36+dataSize,true);write(8,"WAVE");write(12,"fmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,rate,true);view.setUint32(28,rate*channels*bytesPerSample,true);view.setUint16(32,channels*bytesPerSample,true);view.setUint16(34,16,true);write(36,"data");view.setUint32(40,dataSize,true);
  let offset=44;
  for(let i=0;i<frames;i++)for(let ch=0;ch<channels;ch++){let sample=decoded.getChannelData(ch)[Math.floor(start*rate)+i]||0;sample=Math.max(-1,Math.min(1,sample));view.setInt16(offset,sample<0?sample*32768:sample*32767,true);offset+=2;}
  return {file:new File([buffer],"story-musique.wav",{type:"audio/wav"}),duration};
 }finally{await ctx.close();}
}
function formatTime(n){n=Math.max(0,Math.floor(Number(n)||0));return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");}
async function publishStory(){
 const btn=$("publishStory"),status=$("publishStatus"),type=$("storyType").value,text=$("storyText").value.trim(),file=$("storyFile").files[0],musicFile=type==="image"?$("storyMusic").files[0]:null,color=type==="texte"?$("storyColor").value:"#123b5d",musicStart=Number($("musicStart").value)||0;
 btn.disabled=true;status.textContent="Publication en cours…";
 let path=null,musicPath=null;
 try{
  let mediaType=null;
  if(type==="texte"&&!text)throw new Error("Écrivez un texte avant de publier.");
  if(type!=="texte"){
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
  let musicDuration=30;
  if(musicFile){
   if(!musicFile.type.startsWith("audio/")||musicFile.size>15*1024*1024)throw new Error("La musique doit être un fichier audio de 15 Mo maximum.");
   status.textContent="Découpage du passage musical…";
   const trimmed=await trimAudioToWav(musicFile,musicStart,30);
   musicDuration=Math.max(1,Math.min(30,Math.round(trimmed.duration)));
   const trimmedFile=trimmed.file;
   if(trimmedFile.size>15*1024*1024)throw new Error("L’extrait musical dépasse la taille autorisée.");
   musicPath=user.id+"/"+crypto.randomUUID()+".wav";
   const {error:musicUploadError}=await client.storage.from(BUCKET).upload(musicPath,trimmedFile,{contentType:"audio/wav",upsert:false});
   if(musicUploadError)throw musicUploadError;
  }
  const {error}=await client.rpc("rocy_story_creer_avec_style",{p_type_contenu:type,p_texte:text||null,p_media_path:path,p_media_type:mediaType,p_couleur_fond:color,p_musique_path:musicPath,p_musique_debut:0,p_musique_duree:musicDuration});
  if(error)throw error;
  $("storyText").value="";$("storyFile").value="";$("storyMusic").value="";$("musicCrop").hidden=true;
  status.textContent="Story publiée. Elle sera visible pendant 24 heures.";
  await loadStories();
 }catch(e){
  if(path)try{await client.storage.from(BUCKET).remove([path]);}catch(_){}
  if(musicPath)try{await client.storage.from(BUCKET).remove([musicPath]);}catch(_){}
  status.textContent=e.message||"Impossible de publier la story.";
 }finally{btn.disabled=false;}
}
document.addEventListener("DOMContentLoaded",async()=>{
 client=window.RocySupabasePublic||window.RocySupabase||null;
 await initComposer();
 await loadStories();
});
})();