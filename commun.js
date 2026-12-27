// ===== ROCYINTER - COMMUN.JS V9 =====
// Couche de compatibilité commune.
// Le code central (Supabase, accès, journalisation, traces, menu, langues)
// appartient exclusivement à rocy_devise.js.
// Ce fichier est chargé après rocy_devise.js et ne réinstalle aucun écouteur,
// ne crée aucun client Supabase et n'écrit directement dans aucune table.

(function(){
  "use strict";

  if(window.__ROCY_COMMUN_V9_CHARGE) return;
  window.__ROCY_COMMUN_V9_CHARGE = true;

  function enregistrerTrace(niveau,type,message,details){
    if(typeof window.RocyEnregistrerTrace !== "function") return Promise.resolve(null);
    return window.RocyEnregistrerTrace(
      niveau || "error",
      type || "diagnostic",
      String(message || "Erreur technique").slice(0,1200),
      details && typeof details === "object" ? details : {}
    );
  }

  window.RocyCommun = {
    version:"9",
    enregistrerTrace:enregistrerTrace,
    obtenirClientSupabase:function(){
      return window.RocySupabase || window.supabaseClient || null;
    }
  };

  // Compatibilité pour les anciens appels éventuels, sans écraser
  // les fonctions déjà définies par rocy_devise.js.
  if(typeof window.enregistrerTrace !== "function"){
    window.enregistrerTrace = enregistrerTrace;
  }
  // Visionneuse photo commune sur toutes les pages ROCYINTER.
  function installerVisionneusePhotos(){
    if(document.getElementById("rocyPhotoViewer"))return;
    var style=document.createElement("style");
    style.textContent="#rocyPhotoViewer{position:fixed;inset:0;z-index:1000000;display:none;align-items:center;justify-content:center;overflow:auto;background:rgba(5,10,18,.97);padding:54px 58px 64px;touch-action:pan-y}#rocyPhotoViewer.is-open{display:flex}#rocyPhotoViewer img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;user-select:none;-webkit-user-drag:none;cursor:zoom-in;transform:scale(1);transform-origin:center center;transition:transform .18s ease}#rocyPhotoViewer.is-zoomed img{max-width:none;max-height:none;cursor:zoom-out;transform:scale(1.8)}#rocyPhotoViewer button{position:absolute;display:grid;place-items:center;border:1px solid rgba(255,255,255,.28);border-radius:50%;background:rgba(255,255,255,.12);color:#fff;width:44px;height:44px;font-size:27px;cursor:pointer;z-index:3;pointer-events:auto;touch-action:manipulation}#rocyPhotoViewer button:focus-visible{outline:3px solid #D6A928;outline-offset:3px}#rocyPhotoClose{top:14px;right:14px}#rocyPhotoPrev{left:12px;top:50%;transform:translateY(-50%)}#rocyPhotoNext{right:12px;top:50%;transform:translateY(-50%)}#rocyPhotoViewer button{box-sizing:border-box!important;min-width:44px!important;min-height:44px!important;padding:0!important;line-height:1!important;font-family:Arial,sans-serif!important}#rocyPhotoViewer.has-multiple #rocyPhotoPrev,#rocyPhotoViewer.has-multiple #rocyPhotoNext{display:grid!important;visibility:visible!important;opacity:1!important}#rocyPhotoViewer:not(.has-multiple) #rocyPhotoPrev,#rocyPhotoViewer:not(.has-multiple) #rocyPhotoNext{display:none!important}#rocyPhotoCount{position:absolute;bottom:18px;left:0;right:0;text-align:center;color:#fff;font:600 14px Inter,Arial,sans-serif;pointer-events:none}@media(max-width:600px){#rocyPhotoViewer{padding:50px 46px 58px}#rocyPhotoViewer button{width:44px;height:44px;z-index:3}#rocyPhotoPrev{left:5px}#rocyPhotoNext{right:5px}}";
    document.head.appendChild(style);
    var box=document.createElement("div");box.id="rocyPhotoViewer";box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.setAttribute("aria-label","Galerie photos de l’article");
    box.innerHTML='<button type="button" id="rocyPhotoClose" aria-label="Fermer">×</button><button type="button" id="rocyPhotoPrev" aria-label="Photo précédente">‹</button><img alt="Photo de l’article — cliquer pour zoomer"><button type="button" id="rocyPhotoNext" aria-label="Photo suivante">›</button><div id="rocyPhotoCount" aria-live="polite"></div>';
    document.body.appendChild(box);
    var images=[],current=0,origin=null,startX=0,startY=0,img=box.querySelector("img"),count=box.querySelector("#rocyPhotoCount");
    function setZoom(enabled){box.classList.toggle("is-zoomed",!!enabled);img.setAttribute("aria-label",enabled?"Réduire l’image":"Cliquer pour zoomer");}
    function render(){setZoom(false);img.src=images[current];count.textContent=(current+1)+" / "+images.length;box.classList.toggle("has-multiple",images.length>1);}
    function close(){if(box.classList.contains("is-zoomed")){setZoom(false);return;}box.classList.remove("is-open");document.body.style.overflow="";if(origin&&origin.isConnected&&origin.focus)origin.focus();origin=null;images=[];img.removeAttribute("src");}
    function step(delta){if(images.length<2)return;setZoom(false);current=(current+delta+images.length)%images.length;render();}
    box.querySelector("#rocyPhotoClose").addEventListener("click",close);
    box.querySelector("#rocyPhotoPrev").addEventListener("click",function(e){e.preventDefault();e.stopImmediatePropagation();step(-1);},true);
    box.querySelector("#rocyPhotoNext").addEventListener("click",function(e){e.preventDefault();e.stopImmediatePropagation();step(1);},true);
    img.addEventListener("click",function(e){e.preventDefault();e.stopPropagation();setZoom(!box.classList.contains("is-zoomed"));});
    box.addEventListener("click",function(e){if(e.target===box){if(box.classList.contains("is-zoomed"))setZoom(false);else close();}});
    document.addEventListener("keydown",function(e){if(!box.classList.contains("is-open"))return;if(e.key==="Escape"){e.preventDefault();close();}if(e.key==="ArrowLeft")step(-1);if(e.key==="ArrowRight")step(1);});
    box.addEventListener("touchstart",function(e){if(!e.touches||e.touches.length!==1)return;startX=e.touches[0].clientX;startY=e.touches[0].clientY;},{passive:true});
    box.addEventListener("touchend",function(e){if(!e.changedTouches||!e.changedTouches.length)return;var dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.2)step(dx<0?1:-1);},{passive:true});
    document.addEventListener("click",function(e){var target=e.target&&e.target.closest?e.target.closest("img[data-rocy-gallery]"):null;if(!target)return;var list=[];try{list=JSON.parse(decodeURIComponent(target.dataset.photos||""));}catch(_){}if(!Array.isArray(list)||!list.length)list=[target.currentSrc||target.src];list=Array.from(new Set(list.filter(function(v){return typeof v==="string"&&v.trim();})));if(!list.length)return;e.preventDefault();e.stopPropagation();images=list;current=Math.max(0,Math.min(images.length-1,Number(target.dataset.index)||0));origin=target;render();box.classList.add("is-open");document.body.style.overflow="hidden";box.querySelector("#rocyPhotoClose").focus();},true);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",installerVisionneusePhotos);else installerVisionneusePhotos();

})();
