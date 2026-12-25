(function(){
"use strict";
if(window.__ROCY_GALERIE_INIT)return;window.__ROCY_GALERIE_INIT=true;
var overlay=null,image=null,count=null,title=null,photos=[],index=0,origin=null,touchX=0;
function parse(v){if(!v)return[];try{return JSON.parse(v)}catch(e){}try{return JSON.parse(decodeURIComponent(v))}catch(e){}return[]}
function clean(a){return Array.isArray(a)?Array.from(new Set(a.filter(v=>typeof v==="string"&&v.trim()).map(v=>v.trim()))).slice(0,3):[]}
function build(){
 if(overlay)return;
 var st=document.createElement("style");
 st.textContent='#rocyPhotoViewer{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(5,10,18,.97);color:#fff}#rocyPhotoViewer.open{display:flex}#rocyPhotoViewer .rocy-image{display:block;max-width:min(100%,1400px);max-height:calc(100dvh - 112px);width:auto;height:auto;object-fit:contain;user-select:none;-webkit-user-drag:none}#rocyPhotoViewer .rocy-top{position:absolute;top:14px;left:16px;right:16px;display:flex;align-items:center;gap:12px;z-index:2}#rocyPhotoViewer .rocy-title{flex:1;min-width:0;font:700 14px/1.4 Inter,Arial,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#rocyPhotoViewer button{display:grid;place-items:center;border:1px solid #ffffff55;border-radius:50%;width:44px;height:44px;background:#182638;color:#fff;font:700 25px/1 Arial;cursor:pointer}#rocyPhotoViewer .rocy-prev,#rocyPhotoViewer .rocy-next{position:absolute;top:50%;transform:translateY(-50%)}#rocyPhotoViewer .rocy-prev{left:18px}#rocyPhotoViewer .rocy-next{right:18px}#rocyPhotoViewer .rocy-count{position:absolute;bottom:18px;left:50%;transform:translateX(-50%);padding:7px 12px;border-radius:999px;background:#182638dd;font:700 13px Inter,Arial,sans-serif}#rocyPhotoViewer button[hidden]{display:none}@media(max-width:600px){#rocyPhotoViewer{padding:12px}#rocyPhotoViewer .rocy-image{max-width:100%;max-height:calc(100dvh - 130px)}#rocyPhotoViewer .rocy-prev{left:8px}#rocyPhotoViewer .rocy-next{right:8px}#rocyPhotoViewer .rocy-prev,#rocyPhotoViewer .rocy-next{width:38px;height:38px;background:#101c2ccc}#rocyPhotoViewer .rocy-top{top:9px;left:10px;right:10px}}';
 document.head.appendChild(st);overlay=document.createElement("div");overlay.id="rocyPhotoViewer";overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");overlay.setAttribute("aria-label","Visionneuse des photos de l’article");
 overlay.innerHTML='<div class="rocy-top"><div class="rocy-title"></div><button type="button" class="rocy-close" aria-label="Fermer">×</button></div><button type="button" class="rocy-prev" aria-label="Photo précédente">‹</button><img class="rocy-image" alt=""><button type="button" class="rocy-next" aria-label="Photo suivante">›</button><div class="rocy-count" aria-live="polite"></div>';
 document.body.appendChild(overlay);image=overlay.querySelector(".rocy-image");count=overlay.querySelector(".rocy-count");title=overlay.querySelector(".rocy-title");
 overlay.querySelector(".rocy-close").addEventListener("click",close);overlay.querySelector(".rocy-prev").addEventListener("click",()=>show(index-1));overlay.querySelector(".rocy-next").addEventListener("click",()=>show(index+1));overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
 overlay.addEventListener("touchstart",e=>{if(e.touches&&e.touches.length===1)touchX=e.touches[0].clientX},{passive:true});
 overlay.addEventListener("touchend",e=>{if(!touchX||!e.changedTouches||!e.changedTouches.length)return;var dx=e.changedTouches[0].clientX-touchX;touchX=0;if(Math.abs(dx)>45)show(index+(dx<0?1:-1))},{passive:true});
}
function show(i){if(!photos.length)return;index=(i+photos.length)%photos.length;image.src=photos[index];image.alt=(title.textContent||"Photo de l’article")+" — photo "+(index+1);count.textContent=(index+1)+" / "+photos.length;overlay.querySelector(".rocy-prev").hidden=photos.length<2;overlay.querySelector(".rocy-next").hidden=photos.length<2}
function open(list,i,name,source){photos=clean(list);if(!photos.length)return;build();origin=source||document.activeElement;if(source&&source.id==="photoProduit"&&typeof rotationGalerieProduit!=="undefined"&&rotationGalerieProduit){clearInterval(rotationGalerieProduit);rotationGalerieProduit=null}title.textContent=name||"Photos de l’article";show(Number.isFinite(i)?i:0);overlay.classList.add("open");document.body.style.overflow="hidden";overlay.querySelector(".rocy-close").focus()}
function close(){if(!overlay||!overlay.classList.contains("open"))return;overlay.classList.remove("open");document.body.style.overflow="";image.removeAttribute("src");if(origin&&origin.focus)origin.focus();if(origin&&origin.id==="photoProduit"&&typeof relancerRotationGalerie==="function")relancerRotationGalerie()}
window.RocyOuvrirGalerie=open;
document.addEventListener("click",function(e){
 var img=e.target&&e.target.closest?e.target.closest("img[data-photos],img[data-rocy-photos],#photoProduit,#detailPhoto"):null;if(!img)return;
 var list=clean(parse(img.getAttribute("data-rocy-photos")||img.getAttribute("data-photos")));
 if(!list.length&&(img.id==="photoProduit"||img.id==="detailPhoto"))list=clean([img.currentSrc||img.src]);
 if(!list.length)return;
 var n=Number(img.dataset.index)||0;if(img.id==="photoProduit"&&typeof window.indexPhotoProduit==="number")n=window.indexPhotoProduit;
 e.preventDefault();e.stopPropagation();open(list,n,img.alt||"Photos de l’article",img);
},true);
document.addEventListener("keydown",e=>{if(!overlay||!overlay.classList.contains("open"))return;if(e.key==="Escape"){e.preventDefault();close()}else if(e.key==="ArrowLeft"){e.preventDefault();show(index-1)}else if(e.key==="ArrowRight"){e.preventDefault();show(index+1)}});
})();