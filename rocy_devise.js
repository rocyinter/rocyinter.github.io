
// ===== ROCYINTER - ROCY_DEVISE.JS - V11 CORRIGE =====
// Langues : fr, en, es, pt, de, ar, yo
// Traduction automatique sans dictionnaire.
// Menu et accès vérifiés avec la session Supabase.
// Un acheteur ou vendeur peut aussi être collaborateur.
// Les rôles et permissions du localStorage ne donnent aucun accès.
// Connexion/inscription : langue uniquement.

(function(){
  if(window.__ROCY_UNIFIE_CHARGE) return;
  window.__ROCY_UNIFIE_CHARGE = true;

  // ========== 0. CONFIGURATION SUPABASE ==========

  var ROCY_SUPABASE_URL =
    "https://ahoxxzmdjxqvvpphxeow.supabase.co";

  var ROCY_SUPABASE_KEY =
    "sb_publishable_Q2oaPQMj4H_cTlZCKKh6Jg_FVIa7VE3";

  var PRINCIPAL_ADMIN_ID =
    "70220846-67a5-4f26-ac18-59adf380d9a0";

  var rocySupabase = null;
  var rocyAuthListener = null;

  // Une seule vérification peut tourner à la fois.
  // Les autres appels attendent la même Promise.
  var rocyActualisationPromise = null;

  // Une seule visite connectée est journalisée par chargement de page.
  var rocyVisiteJournalisee = false;

  function clientCompatible(client){
    if(!client || !client.auth || !client.rpc) return false;

    // Si l'URL du client est connue, vérifier qu'elle
    // correspond bien au projet ROCYINTER.
    if(client.supabaseUrl &&
       client.supabaseUrl.replace(/\/$/,"") !==
       ROCY_SUPABASE_URL.replace(/\/$/,"")){
      return false;
    }

    return true;
  }

  function publierClient(client){
    rocySupabase = client;
    window.RocySupabase = client;
    window.supabaseClient = client;
    return client;
  }

  function obtenirClientSupabasePublic(){
  if(window.RocySupabasePublic &&
     window.RocySupabasePublic.auth &&
     window.RocySupabasePublic.from){
    return window.RocySupabasePublic;
  }

  if(window.supabase && typeof window.supabase.createClient==="function"){
    try{
      var clientPublic=window.supabase.createClient(
        ROCY_SUPABASE_URL,
        ROCY_SUPABASE_KEY,
        {
          auth:{
            persistSession:false,
            autoRefreshToken:false,
            detectSessionInUrl:false,
            storageKey:"rocyinter-public-catalogue-auth"
          }
        }
      );

      window.RocySupabasePublic=clientPublic;
      return clientPublic;

    }catch(e){
      console.error("ROCYINTER : client public catalogue indisponible.",e);
    }
  }

  return null;
}

  function obtenirClientSupabase(){
    if(clientCompatible(rocySupabase)){
      return rocySupabase;
    }

    // Réutiliser le client partagé de ROCYINTER.
    if(clientCompatible(window.RocySupabase)){
      return publierClient(window.RocySupabase);
    }

    if(clientCompatible(window.supabaseClient)){
      return publierClient(window.supabaseClient);
    }

    // Ne jamais utiliser supabaseAdmin dans le navigateur.
    // Créer uniquement un client avec la clé publique.
    if(window.supabase &&
       typeof window.supabase.createClient === "function"){
      try{
        var client = window.supabase.createClient(
          ROCY_SUPABASE_URL,
          ROCY_SUPABASE_KEY
        );

        return publierClient(client);

      }catch(e){
        console.error(
          "ROCYINTER : création du client Supabase impossible.",
          e
        );
      }
    }

    console.error(
      "ROCYINTER : client Supabase public indisponible."
    );

    return null;
  }

  // Client authentifié pour les actions de compte.
  obtenirClientSupabase();

  // Client anonyme séparé pour le catalogue public : aucune session utilisateur.
  obtenirClientSupabasePublic();

  function etatVisiteur(){
    return {
      charge:true,
      connecte:false,
      user:null,
      user_id:null,
      role:"visiteur",
      role_profil:"visiteur",
      actif:false,
      compte_bloque:false,
      est_admin_principal:false,
      est_collaborateur:false,
      permissions:{}
    };
  }

  // État d'accès conservé uniquement en mémoire.
  window.RocyAcces = {
    charge:false,
    connecte:false,
    user:null,
    user_id:null,
    role:"visiteur",
    role_profil:"visiteur",
    actif:false,
    compte_bloque:false,
    est_admin_principal:false,
    est_collaborateur:false,
    permissions:{}
  };

  function estPageAuth(){
    var p = (window.location.pathname.split("/").pop()||"")
      .toLowerCase()
      .split("?")[0];

    return p === "connexion.html" ||
           p === "inscription.html";
  }

  function valeurVraie(v){
    return v === true || v === "true";
  }

  function possedePermission(permission){
    var acces = window.RocyAcces || {};

    if(!acces.connecte || !acces.actif) return false;

    if(acces.est_admin_principal) return true;

    return valeurVraie(
      acces.permissions &&
      acces.permissions[permission]
    );
  }

  function aAuMoinsUnePermission(){
    var acces = window.RocyAcces || {};

    if(!acces.connecte || !acces.actif) return false;
    if(acces.est_admin_principal) return true;

    var permissions = acces.permissions || {};

    return Object.keys(permissions).some(function(k){
      return valeurVraie(permissions[k]);
    });
  }

  function nomUtilisateurSupabase(user,profil){
    if(!user) return "Visiteur";

    var p = profil || {};
    var typeVendeur = String(p.type_vendeur || "").toLowerCase();
    var nomEntreprise = String(p.nom_entreprise || "").trim();
    var nomPersonnel = String(p.nom_complet || p.nom || "").trim();

    if(typeVendeur === "entreprise"){
      return nomEntreprise || "Entreprise";
    }
    if(nomPersonnel){
      return nomPersonnel;
    }

    var metadata = user.user_metadata || {};
    var nomMetadata = String(
      metadata.full_name || metadata.name || metadata.nom || ""
    ).trim();

    return nomMetadata || "Utilisateur";
  }

  // ========== 1. CSS COMMUN ==========

  var css = `
  :root{--rocy-brand-gold:#D6A928;--rocy-ink:#101C2C;--rocy-sapphire:#123B5D;--rocy-petrol:#347C83;--rocy-ivory:#F7F5EF;--rocy-muted:#536273;--rocy-header-bg:var(--rocy-ink);--rocy-header-ink:#fff;--rocy-menu-surface:#fff;--rocy-menu-ink:var(--rocy-ink);--rocy-menu-line:#E7EAF0;--rocy-menu-accent:var(--rocy-brand-gold);--rocy-menu-shadow:0 24px 70px rgba(16,28,44,.18)}
  #rocyHeader{position:sticky;top:0;z-index:1200;width:100%;min-height:66px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px clamp(16px,3vw,32px);box-sizing:border-box;background:var(--rocy-header-bg);color:var(--rocy-header-ink);border-bottom:1px solid rgba(255,255,255,.08);box-shadow:0 8px 24px rgba(15,23,42,.12)}
  #rocyHeader>a{display:inline-flex;align-items:center;min-width:0;color:#fff;text-decoration:none;font-family:var(--rocy-font-display,Manrope,sans-serif);font-size:clamp(17px,1.5vw,20px);font-weight:800;letter-spacing:.045em;white-space:nowrap}
  #rocyHeader a .inter{color:var(--rocy-brand-gold)}
  #rocyHeader>a{flex:0 1 auto;height:44px;max-width:132px;overflow:hidden}
  #rocyHeader .rocyLogoHeader{display:block;width:100%;height:100%;max-height:44px;object-fit:contain;object-position:left center}
  #menuBox .menuHead{min-height:66px}
  #menuBox .menuLogoWrap{display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:0;background:transparent}
  #menuBox .rocyLogoMenu{display:block;width:132px;height:44px;max-width:100%;object-fit:contain;pointer-events:none;user-select:none}
  #rocyHeader .hr{display:flex;align-items:center;justify-content:flex-end;gap:8px}
  #rocyHeader .langBtn,#rocyHeader .menuBtn,#rocyHeader .notifBtn{min-width:42px;min-height:42px;padding:0 12px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid rgba(255,255,255,.16);border-radius:12px;background:rgba(255,255,255,.09);color:#fff;font:600 13px/1.2 var(--rocy-font-ui,Inter,sans-serif);cursor:pointer;transition:background .18s ease,border-color .18s ease,transform .18s ease}
  #rocyHeader .langBtn{min-width:116px;justify-content:space-between}
  #rocyHeader .menuBtn{width:44px;padding:0;font-size:20px}
  #rocyHeader .notifBtn{font-size:17px}
  #rocyHeader .langBtn:hover,#rocyHeader .menuBtn:hover,#rocyHeader .notifBtn:hover,#rocyHeader button[aria-expanded="true"]{background:rgba(214,169,40,.18);border-color:rgba(214,169,40,.72)}
  #rocyHeader button:focus-visible,#langBox button:focus-visible,#menuBox button:focus-visible,#menuBox a:focus-visible{outline:3px solid #D6A928;outline-offset:3px}
  .popMenu#langBox{display:none;position:fixed;top:74px;right:clamp(12px,2.5vw,28px);width:min(270px,calc(100vw - 24px));max-height:min(72vh,480px);overflow:auto;z-index:1300;padding:9px;background:var(--rocy-menu-surface);color:var(--rocy-menu-ink);border:1px solid #e8ebf0;border-radius:18px;box-shadow:var(--rocy-menu-shadow)}
  .popMenu#langBox.menu-inline-languages{position:static;top:auto;right:auto;width:100%;max-width:none;max-height:none;margin:0 0 8px;padding:7px;background:rgba(16,28,44,.035);border:1px solid var(--rocy-menu-line);border-radius:12px;box-shadow:none;z-index:auto}
  #langBox .lang-option{width:100%;min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:0;border-radius:11px;background:transparent;color:var(--rocy-menu-ink);text-align:start;font:500 14px/1.4 var(--rocy-font-ui,Inter,sans-serif);cursor:pointer;transition:background .16s ease,color .16s ease}
  #langBox .lang-option:hover{background:#f5f6f8}
  #langBox .lang-option[aria-pressed="true"]{background:#F8F0D9;color:#594300;font-weight:700}
  #langBox .lang-check{width:20px;text-align:center;color:#765900;font-weight:800}
  #menuOverlay{display:none;position:fixed;inset:0;z-index:1400;background:rgba(9,15,26,.56);backdrop-filter:blur(3px);opacity:0;transition:opacity .2s ease}
  #menuOverlay.open{display:block;opacity:1}
  #menuBox{display:none;position:fixed;top:0;right:0;z-index:1401;width:min(380px,calc(100vw - 32px));height:100vh;height:100dvh;flex-direction:column;gap:4px;overflow-y:auto;overscroll-behavior:contain;padding:16px 18px max(20px,env(safe-area-inset-bottom));box-sizing:border-box;background:var(--rocy-menu-surface);color:var(--rocy-menu-ink);border-left:1px solid #e8ebf0;border-radius:20px 0 0 20px;box-shadow:var(--rocy-menu-shadow);transform:translateX(102%);transition:transform .24s cubic-bezier(.2,.75,.25,1)}
  #menuBox.open{display:flex;transform:translateX(0)}
  #menuBox[hidden],#menuBox [hidden]{display:none!important}
  #menuBox .menuHead{position:relative;display:flex;align-items:center;justify-content:center;min-height:68px;margin:-16px -18px 8px;padding:10px 52px 10px 18px;background:#101C2C;border:0}#menuBox .menuCloseBtn{position:absolute;top:50%;right:14px;transform:translateY(-50%);width:38px;height:38px;display:grid;place-items:center;padding:0;border:1px solid rgba(255,255,255,.24);border-radius:11px;background:rgba(255,255,255,.09);color:#fff;font:400 27px/1 Arial,sans-serif;cursor:pointer}#menuBox .menuCloseBtn:hover{background:rgba(214,169,40,.2);border-color:#D6A928}
  #menuBox .menuHead b{color:var(--rocy-menu-ink);font:800 21px/1.2 var(--rocy-font-display,Manrope,sans-serif);letter-spacing:.035em}
  #menuBox .inter{color:var(--rocy-brand-gold)}
  #menuBox .menuBonjour{margin:8px 2px 10px;padding:12px 13px;border-radius:12px;background:#F8F0D9;color:#594300;font-size:13px;font-weight:600;line-height:1.45}
  #menuBox .menuSection{display:flex;flex-direction:column;gap:4px;margin-top:7px;padding-top:9px;border-top:1px solid var(--rocy-menu-line)}#menuBox .menuSection[hidden]{display:none!important}#menuBox .menuSectionTitle{padding:3px 12px 5px;color:#8a6b13;font:750 11px/1.3 var(--rocy-font-ui,Inter,sans-serif);letter-spacing:.09em;text-transform:uppercase}#menuBox .menuLangBtn{justify-content:space-between}
  #menuBox .menuLangBtn #langLabel{margin-left:auto;color:#687789;font-weight:600}
  #menuBox a,#menuBox .menuLink{width:100%;min-height:46px;display:flex;align-items:center;gap:10px;padding:11px 13px;border:0;border-radius:11px;background:transparent;color:var(--rocy-menu-ink);text-align:start;text-decoration:none;font:550 14px/1.35 var(--rocy-font-ui,Inter,sans-serif);cursor:pointer;transition:background .16s ease,color .16s ease}
  #menuBox a:hover,#menuBox .menuLink:hover{background:#f5f6f8}
  #menuBox a[aria-current="page"]{background:#F8F0D9;color:#594300;font-weight:700}
  #menuBox .menuLink#rocyThemeToggle{margin:0 0 8px;background:#f5f6f8;font-weight:650}
  #menuBox .menuLink.rouge{margin-top:8px;background:#fff5f3;color:#a52b20;font-weight:700}
  body.rocy-has-bottom-nav{padding-bottom:calc(94px + env(safe-area-inset-bottom))!important}
  body footer{display:none!important}
  #rocyBottomNav{position:fixed;z-index:1250;left:0;right:0;bottom:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-items:end;gap:5px;padding:9px 15px calc(9px + env(safe-area-inset-bottom));background:rgba(255,255,255,.97);border-top:1px solid rgba(16,28,44,.09);box-shadow:0 -8px 28px rgba(16,28,44,.10);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);font-family:var(--rocy-font-ui,Inter,sans-serif)}
  #rocyBottomNav a{min-width:0;min-height:56px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:3px 4px;color:#647181;text-decoration:none;font-size:12px;font-weight:650;line-height:1.15;letter-spacing:0;white-space:nowrap}
  #rocyBottomNav a svg{width:24px;height:24px;display:block;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  #rocyBottomNav a.navAccount{font-size:11px;letter-spacing:-.02em;padding-left:2px;padding-right:2px}
  #rocyBottomNav a[aria-current="page"]{color:#347C83;font-weight:800}
  #rocyBottomNav a.navReward{color:#A77B16}
  #rocyBottomNav a.navReward[aria-current="page"]{color:#347C83}
  #rocyBottomNav a[aria-current="page"] svg{stroke-width:2.3}
  #rocyBottomNav .navSell{position:relative;transform:translateY(-9px);gap:5px;color:#101C2C;font-size:13px;font-weight:800}
  #rocyBottomNav .navSell .navSellIcon{width:46px;height:46px;display:grid;place-items:center;border-radius:15px;background:linear-gradient(145deg,#347C83,#123B5D);color:#fff;border:2px solid #fff;box-shadow:0 6px 16px rgba(18,59,93,.24),0 0 0 1px rgba(214,169,40,.35)}
  #rocyBottomNav .navSell svg{width:22px;height:22px;stroke:#fff;stroke-width:2.2}
  #rocyBottomNav .navSell[aria-current="page"] .navSellIcon{background:linear-gradient(145deg,#D6A928,#B88B18)}
  #rocyBottomNav a:focus-visible{outline:3px solid #D6A928;outline-offset:2px;border-radius:12px}
  html[data-rocy-theme="dark"] #rocyBottomNav{background:rgba(16,28,44,.97);border-color:rgba(255,255,255,.1)}
  html[data-rocy-theme="dark"] #rocyBottomNav a{color:#C7D0DA}
  html[data-rocy-theme="dark"] #rocyBottomNav a[aria-current="page"]{color:#E8C65C}
  @media(min-width:760px){#rocyBottomNav{left:50%;right:auto;bottom:16px;width:min(680px,calc(100% - 40px));transform:translateX(-50%);border:1px solid rgba(16,28,44,.10);border-radius:22px;padding:8px 16px;box-shadow:0 12px 38px rgba(16,28,44,.16)}body.rocy-has-bottom-nav{padding-bottom:110px!important}}
  @media(max-width:380px){#rocyBottomNav{padding-left:8px;padding-right:8px;gap:3px}#rocyBottomNav a{font-size:10px;padding-left:2px;padding-right:2px}#rocyBottomNav a.navAccount{font-size:9px}#rocyBottomNav .navSell .navSellIcon{width:44px;height:44px}}

  html[data-rocy-theme="dark"] #menuBox{background:#1B2A3B;color:#F8FAFC;border-color:#34465A}
  html[data-rocy-theme="dark"] #menuBox .menuHead b,html[data-rocy-theme="dark"] #menuBox a,html[data-rocy-theme="dark"] #menuBox .menuLink{color:#F8FAFC}
  html[data-rocy-theme="dark"] #menuBox .menuBonjour{background:#403719;color:#F8E7B0}
  html[data-rocy-theme="dark"] #menuBox a:hover,html[data-rocy-theme="dark"] #menuBox .menuLink:hover{background:#34465A}
  html[data-rocy-theme="dark"] #menuBox .menuLink#rocyThemeToggle{background:#34465A}
  html[data-rocy-theme="dark"] #menuBox .menuLink.rouge{background:#492b2b;color:#fecaca}
  html[data-rocy-theme="dark"] #langBox{background:#1B2A3B;border-color:#34465A}
  html[data-rocy-theme="dark"] #langBox .lang-option{color:#f9fafb}
  html[data-rocy-theme="dark"] #langBox .lang-option:hover{background:#34465A}
  html[data-rocy-theme="dark"] #langBox .lang-option[aria-pressed="true"]{background:#51451e;color:#ffe58a}
  html[dir="rtl"] #menuBox{right:auto;left:0;border-left:0;border-right:1px solid #e8ebf0;border-radius:0 22px 22px 0;transform:translateX(-102%)}
  html[dir="rtl"] #menuBox.open{transform:translateX(0)}
  html[dir="rtl"] #langBox{right:auto;left:clamp(12px,2.5vw,28px)}
  html[dir="rtl"] #menuBox .menuBonjour{text-align:right}
  @media(max-width:600px){#menuBox .menuHead{margin:-16px -14px 8px;padding:10px 48px 10px 14px}#rocyHeader>a{height:40px;max-width:120px}#rocyHeader .rocyLogoHeader{max-height:40px}#menuBox .rocyLogoMenu{width:132px;height:44px;pointer-events:none;user-select:none}#rocyHeader{min-height:60px;padding:8px 12px}#rocyHeader .hr{gap:6px}#rocyHeader .langBtn{min-width:98px;min-height:40px;padding:0 9px;font-size:12px}#rocyHeader .menuBtn,#rocyHeader .notifBtn{min-width:40px;min-height:40px}.popMenu#langBox{top:68px;right:10px;width:min(260px,calc(100vw - 20px))}#menuBox{width:min(320px,calc(100vw - 48px))!important;max-width:calc(100vw - 48px);padding:16px 14px max(18px,env(safe-area-inset-bottom))}}
  @media(prefers-reduced-motion:reduce){#rocyHeader button,#langBox .lang-option,#menuBox,#menuOverlay{transition:none!important}}
  `;

  function installerCSS(){
    if(document.getElementById("rocyStyle")) return;

    var parent = document.head || document.documentElement;
    if(!parent) return;

    var style = document.createElement("style");
    style.id = "rocyStyle";
    style.textContent = css;
    parent.appendChild(style);
  }

  installerCSS();

  // Charger les polices et la feuille typographique après les styles propres
  // aux pages, afin d'appliquer une identité cohérente à tout le site.
  function installerDesignSystem(){
    if(!document.head) return;
    if(!document.getElementById("rocyFonts")){
      var fonts = document.createElement("link");
      fonts.id = "rocyFonts";
      fonts.rel = "stylesheet";
      fonts.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Manrope:wght@400;500;600;700;800&family=Noto+Sans+Arabic:wght@400;500;600;700&display=swap";
      document.head.appendChild(fonts);
    }
    var design = document.getElementById("rocyDesignSystem") ||
      document.querySelector('link[href*="rocy_design_system.css"]');
    if(design){
      design.id = "rocyDesignSystem";
      design.href = "rocy_design_system.css?v=4";
    }else{
      design = document.createElement("link");
      design.id = "rocyDesignSystem";
      design.rel = "stylesheet";
      design.href = "rocy_design_system.css?v=4";
      document.head.appendChild(design);
    }
  }

  function appliquerThemeRocy(theme){
    var choix = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-rocy-theme",choix);
    try{ localStorage.setItem("rocy_theme",choix); }catch(e){}
    var bouton = document.getElementById("rocyThemeToggle");
    if(bouton){
      bouton.textContent = choix === "dark" ? "☀ Activer le mode clair" : "◐ Activer le mode sombre";
      bouton.setAttribute("data-original",choix === "dark" ? "Activer le mode clair" : "Activer le mode sombre");
    }
  }
  window.RocyBasculerTheme = function(){
    var actuel = document.documentElement.getAttribute("data-rocy-theme") || "light";
    appliquerThemeRocy(actuel === "dark" ? "light" : "dark");
  };

  // ========== 2. ENTETE + MENU + CONVERTISSEUR + PIED DE PAGE ==========

  window.RocyInjecterEntetePied = function(){
    if(!document.body) return;

    var auth = estPageAuth();
    var h = document.getElementById("rocyHeader");

    if(!h){
      h = document.createElement("header");
      h.id = "rocyHeader";

      if(auth){
        h.innerHTML =
          '<a href="index.html" aria-label="ROCYINTER - Accueil"><img class="rocyLogoHeader" src="Logo%20e-commerce%20Rocyinter%20dynamique.png" alt="ROCYINTER"></a>' +
          '<div class="hr">' +
          '<button type="button" class="langBtn" onclick="toggleLang(event)">' +
          '<span id="langLabel">Français</span> ⌄' +
          '</button></div>';
      }else{
        h.innerHTML =
          '<a href="index.html" aria-label="ROCYINTER - Accueil"><img class="rocyLogoHeader" src="Logo%20e-commerce%20Rocyinter%20dynamique.png" alt="ROCYINTER"></a>' +
          '<div class="hr">' +
          '<button type="button" class="notifBtn" onclick="rocyOuvrirNotifications()" aria-label="Notifications" title="Notifications">🔔</button>' +
          '<button type="button" class="langBtn" onclick="toggleLang(event)">' +
          '<span id="langLabel">Français</span> ⌄' +
          '</button>' +
          '<button type="button" class="menuBtn" onclick="toggleMenu(event)" aria-controls="menuBox" aria-expanded="false" aria-label="Ouvrir le menu">☰</button>' +
          '</div>';
      }

      document.body.insertBefore(h,document.body.firstChild);
    }

    // Connexion et inscription : langue uniquement.
    if(auth){
      var notif = h.querySelector(".notifBtn");
      if(notif) notif.remove();

      var menuBtn = h.querySelector(".menuBtn");
      if(menuBtn) menuBtn.remove();

      if(!h.querySelector(".langBtn")){
        var hr = h.querySelector(".hr") || h;
        var b = document.createElement("button");
        b.type = "button";
        b.className = "langBtn";
        b.setAttribute("onclick","toggleLang(event)");
        b.setAttribute("aria-controls","langBox");b.setAttribute("aria-expanded","false");b.setAttribute("aria-label","Choisir la langue");
        b.innerHTML = '<span id="langLabel">Français</span><span aria-hidden="true">⌄</span>';
        hr.appendChild(b);
      }
    }else{
      var zone = h.querySelector(".hr");

      if(zone && !zone.querySelector(".notifBtn")){
        var n = document.createElement("button");
        n.type = "button";
        n.className = "notifBtn";
        n.setAttribute("onclick","rocyOuvrirNotifications()");
        n.setAttribute("aria-label","Notifications");n.setAttribute("title","Notifications");
        n.textContent = "🔔";
        zone.insertBefore(n,zone.firstChild);
      }

      if(zone && !zone.querySelector(".langBtn")){
        var lb = document.createElement("button");
        lb.type = "button";
        lb.className = "langBtn";
        lb.setAttribute("onclick","toggleLang(event)");
        lb.setAttribute("aria-controls","langBox");lb.setAttribute("aria-expanded","false");lb.setAttribute("aria-label","Choisir la langue");
        lb.innerHTML = '<span id="langLabel">Français</span><span aria-hidden="true">⌄</span>';
        zone.appendChild(lb);
      }

      if(zone && !zone.querySelector(".menuBtn")){
        var mb = document.createElement("button");
        mb.type = "button";
        mb.className = "menuBtn";
        mb.setAttribute("onclick","toggleMenu(event)");
        mb.setAttribute("aria-controls","menuBox");mb.setAttribute("aria-expanded","false");mb.setAttribute("aria-label","Ouvrir le menu");
        mb.textContent = "☰";
        zone.appendChild(mb);
      }
    }


    var langTrigger = h.querySelector(".langBtn");
    if(langTrigger){
      langTrigger.setAttribute("aria-controls","langBox");
      langTrigger.setAttribute("aria-expanded","false");
      langTrigger.setAttribute("aria-label","Choisir la langue");
    }
    var menuTrigger = h.querySelector(".menuBtn");
    if(menuTrigger){
      menuTrigger.setAttribute("aria-controls","menuBox");
      menuTrigger.setAttribute("aria-expanded","false");
      menuTrigger.setAttribute("aria-label","Ouvrir le menu");
    }

    // Menu des langues.
    if(!document.getElementById("langBox")){
      var langBox = document.createElement("div");
      langBox.id = "langBox";
      langBox.className = "popMenu";
      langBox.setAttribute("role","group");
      langBox.setAttribute("aria-label","Choisir la langue");
      langBox.innerHTML =
        '<button type="button" class="lang-option" data-lang="fr" onclick="changerLangue(\'fr\')"><span>Français</span><span class="lang-check" aria-hidden="true">✓</span></button>' +
        '<button type="button" class="lang-option" data-lang="en" onclick="changerLangue(\'en\')"><span>English</span><span class="lang-check" aria-hidden="true">✓</span></button>' +
        '<button type="button" class="lang-option" data-lang="es" onclick="changerLangue(\'es\')"><span>Español</span><span class="lang-check" aria-hidden="true">✓</span></button>' +
        '<button type="button" class="lang-option" data-lang="pt" onclick="changerLangue(\'pt\')"><span>Português</span><span class="lang-check" aria-hidden="true">✓</span></button>' +
        '<button type="button" class="lang-option" data-lang="de" onclick="changerLangue(\'de\')"><span>Deutsch</span><span class="lang-check" aria-hidden="true">✓</span></button>' +
        '<button type="button" class="lang-option" data-lang="ar" onclick="changerLangue(\'ar\')"><span lang="ar" dir="rtl">العربية</span><span class="lang-check" aria-hidden="true">✓</span></button>' +
        '<button type="button" class="lang-option" data-lang="yo" onclick="changerLangue(\'yo\')"><span>Yorùbá</span><span class="lang-check" aria-hidden="true">✓</span></button>';
      document.body.appendChild(langBox);
    }
    document.querySelectorAll("#langBox [data-lang]").forEach(function(option){
      var active=option.getAttribute("data-lang")===(window.LANGUE_ACTUELLE||"fr");
      option.setAttribute("aria-pressed",active?"true":"false");
      var check=option.querySelector(".lang-check");
      if(check)check.textContent=active?"✓":"";
    });

    // Menu principal.
    if(!auth && !document.getElementById("menuBox")){
      var overlay = document.createElement("div");
      overlay.id = "menuOverlay";
      overlay.onclick = function(){
        window.fermerMenu();
      };
      document.body.appendChild(overlay);

      var menu = document.createElement("div");
      menu.id = "menuBox";
      menu.setAttribute("role","navigation");menu.setAttribute("aria-label","Navigation principale");menu.setAttribute("aria-hidden","true");

      menu.innerHTML =
        '<div class="menuHead"><b class="menuLogoWrap"><img class="rocyLogoMenu" src="Logo%20e-commerce%20Rocyinter%20dynamique.png" alt="ROCYINTER"></b><button type="button" class="menuCloseBtn" onclick="fermerMenu()" aria-label="Fermer le menu" title="Fermer">×</button></div>' +
        '<div class="menuBonjour" id="menuBonjour" aria-live="polite">Bienvenue</div>' +
        '<a href="index.html" data-original="Accueil" data-menu="accueil">Accueil</a>' +
        '<button type="button" class="menuLink" id="rocyThemeToggle" onclick="window.RocyBasculerTheme()" data-original="Activer le mode sombre">🌙 Activer le mode sombre</button>' +
        '<div class="menuSection" id="menuCompteSection"><div class="menuSectionTitle">Mon espace</div>' +
        '<a href="profil.html" data-original="Mon ROCYINTER" data-menu="profil">Mon ROCYINTER</a>' +
        '<a href="messages.html" data-original="Messages" data-menu="messages">Messages</a>' +
        '<a href="notifications.html" data-original="Notifications" data-menu="notifications">Notifications</a>' +
        '<a href="commande.html" data-original="Mes commandes" data-menu="vendeur">Mes commandes</a>' +
        '<a href="mes-produits-vendeur.html" data-original="Mes produits" data-menu="mes_produits_vendeur">Mes produits</a>' +
        '<a href="releves-vendeur.html" data-original="Mes relevés" data-menu="releves_vendeur">Mes relevés</a>' +
        '<a href="comptes-suivis.html" data-original="Comptes suivis" data-menu="comptes_suivis">Comptes suivis</a>' +
        '<a href="stories.html" data-original="Stories" data-menu="stories">Stories</a></div>' +
        '<div class="menuSection" id="menuAdminSection"><div class="menuSectionTitle" id="menuAdminHeading">Administration</div>' +
        '<a href="admin.html" data-original="Tableau de bord administrateur" data-menu="admin">Tableau de bord administrateur</a>' +
        '<a href="gestion-annonces.html" data-original="Gestion des annonces" data-menu="gestion_annonces">Gestion des annonces</a>' +
        '<a href="gestion-commandes.html" data-original="Gestion des commandes et livraisons" data-menu="admin_commandes">Gestion des commandes et livraisons</a>' +
        '<a href="gestion-publicites.html" data-original="Gestion des campagnes publicitaires" data-menu="gestion_publicites">Gestion des campagnes publicitaires</a>' +
        '<a href="admin-dokun-recompenses.html" data-original="Gestion des récompenses Dɔ̀kùn" data-menu="admin_dokun">Gestion des récompenses Dɔ̀kùn</a>' +
        '<a href="gestion-avis.html" data-original="Avis et évaluations des vendeurs" data-menu="gestion_avis">Avis et évaluations des vendeurs</a>' +
        '<a href="comptes.html" data-original="Gestion des comptes" data-menu="comptes">Gestion des comptes</a>' +
        '<a href="centre_admin.html" data-original="Centre administratif" data-menu="centre_admin">Centre administratif</a>' +
        '<a href="collaborateurs.html" data-original="Espace des collaborateurs" data-menu="collaborateur">Espace des collaborateurs</a>' +
        '<a href="admin.html?module=collaborateurs" data-original="Gestion des collaborateurs" data-menu="gestion_collaborateurs">Gestion des collaborateurs</a>' +
        '<a href="finances.html" data-original="Gestion financière" data-menu="finances">Gestion financière</a>' +
        '<a href="litiges.html" data-original="Gestion des litiges" data-menu="litiges">Gestion des litiges</a></div>' +
        '<div class="menuSection" id="menuPublicSection"><div class="menuSectionTitle">Informations</div>' +
        '<a href="contact.html" data-original="Aide et contact" data-menu="contact">Aide et contact</a>' +
        '<a href="conditions.html" data-original="Conditions générales" data-menu="conditions">Conditions générales</a>' +
        '<a href="apropos.html" data-original="À propos de ROCYINTER" data-menu="apropos">À propos de ROCYINTER</a>' +
        '<a href="inscription.html" data-original="Créer un compte" data-menu="inscription">Créer un compte</a></div>' +
        '<button class="menuLink rouge" id="btnAuth" onclick="gererAuth()" data-original="Se connecter">Se connecter</button>' +
        '';

      document.body.appendChild(menu);
    }

    if(auth){
      var vieuxMenu = document.getElementById("menuBox");
      if(vieuxMenu) vieuxMenu.remove();

      var vieuxOverlay = document.getElementById("menuOverlay");
      if(vieuxOverlay) vieuxOverlay.remove();
    }

    // Convertisseur absent sur connexion et inscription.
    if(auth){
      var vieuxDevise = document.getElementById("devise");
      if(vieuxDevise && vieuxDevise.parentElement){
        vieuxDevise.parentElement.remove();
      }
    }else if(!document.getElementById("devise")){
      var conv = document.createElement("div");

      conv.id = "rocyConvertisseur";
      conv.style.cssText =
        "max-width:520px;margin:10px auto;padding:0 12px;" +
        "display:flex;gap:8px;align-items:center;justify-content:flex-end";

      conv.innerHTML =
        '<div style="font-size:13px">💰 ' +
        '<select id="devise" onchange="convertirPrix()">' +
        '<option value="XOF">FCFA</option>' +
        '<option value="EUR">Euro €</option>' +
        '<option value="USD">Dollar $</option>' +
        '<option value="NGN">Naira ₦</option>' +
        '<option value="GHS">Cedi GH₵</option>' +
        '<option value="GBP">Livre £</option>' +
        '</select>' +
        '<div id="tauxInfo" style="font-size:11px;color:#666;margin-top:4px">Taux en cours...</div>' +
        '</div>';

      if(h.nextSibling){
        h.parentNode.insertBefore(conv,h.nextSibling);
      }else{
        document.body.appendChild(conv);
      }
    }

    // Ancien pied de page supprimé au profit de la navigation principale basse.
    document.querySelectorAll("body > footer, body footer").forEach(function(el){el.remove();});

    if(!auth && !document.getElementById("rocyBottomNav")){
      var currentPage = (location.pathname.split("/").pop() || "index.html").toLowerCase();
      var navItems = [
        {href:"index.html",label:"Accueil",key:["index.html"],icon:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'},
        {href:"messages.html",label:"Messages",key:["messages.html"],icon:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>'},
        {href:"publier.html",label:"Vendre",key:["publier.html"],sell:true,icon:'<path d="M12 5v14M5 12h14"/>'},
        {href:"dokun.html",label:"Dɔ̀kùn",key:["dokun.html"],reward:true,icon:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.8"/><path d="m12 7.8 1.25 2.55 2.82.41-2.04 1.99.48 2.81L12 14.23l-2.51 1.33.48-2.81-2.04-1.99 2.82-.41z"/>'},
        {href:"profil.html",label:"Mon ROCYINTER",key:["profil.html","vendeur.html"],icon:'<circle cx="12" cy="8" r="3.5"/><path d="M4 20c.8-3.2 3.5-5 8-5s7.2 1.8 8 5"/>'}
      ];
      var nav = document.createElement("nav");
      nav.id = "rocyBottomNav";
      nav.setAttribute("aria-label","Navigation principale");
      nav.innerHTML = navItems.map(function(item){
        var active = item.key.indexOf(currentPage) !== -1;
        return '<a href="'+item.href+'"'+(active?' aria-current="page"':'')+(item.sell?' class="navSell"':(item.reward?' class="navReward"':(item.label==="Mon ROCYINTER"?' class="navAccount"':'')))+' aria-label="'+item.label+'">'+
          (item.sell?'<span class="navSellIcon"><svg viewBox="0 0 24 24" aria-hidden="true">'+item.icon+'</svg></span>':'<svg viewBox="0 0 24 24" aria-hidden="true">'+item.icon+'</svg>')+
          '<span>'+item.label+'</span></a>';
      }).join("");
      document.body.appendChild(nav);
      document.body.classList.add("rocy-has-bottom-nav");
    }
  };

  // ========== 3. CONVERTISSEUR V4 - CONSERVE ==========

  // Aucun taux de secours approximatif : hors XOF, une conversion
  // n'est affichée que si un taux live ou un cache récent est disponible.
  window.RocyTaux = {XOF:1};

  window.RocySymboles = {
    XOF:" F CFA",
    EUR:" €",
    USD:" $",
    NGN:" ₦",
    GHS:" GH₵",
    GBP:" £"
  };

  window.RocyTauxDateTxt = "";
  window.RocyTauxSource = "reference";
  window.RocyTauxMaj = 0;
  window.ROCY_TAUX_AGE_MAX = 36 * 60 * 60 * 1000;

  function rocyTauxValides(rates){
    var devises = ["EUR","USD","NGN","GHS","GBP"];
    return !!rates && rates.XOF === 1 && devises.every(function(code){
      var valeur = Number(rates[code]);
      return Number.isFinite(valeur) && valeur > 0;
    });
  }

  function rocyDateTaux(timestamp){
    var date = new Date(timestamp);
    if(!Number.isFinite(date.getTime())) return "";
    return date.toLocaleDateString("fr-FR") + " à " +
      date.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"});
  }

  try{
    var s = JSON.parse(localStorage.getItem("rocy_taux")||"null");
    var dateMaj = Number(s && s.updatedAt);
    var age = Date.now() - dateMaj;

    if(s && rocyTauxValides(s.rates) &&
       Number.isFinite(dateMaj) && age >= -5*60*1000 &&
       age <= window.ROCY_TAUX_AGE_MAX){
      window.RocyTaux = s.rates;
      window.RocyTauxMaj = dateMaj;
      window.RocyTauxDateTxt = rocyDateTaux(dateMaj);
      window.RocyTauxSource = "cache";
    }
  }catch(e){}

  window.rocy_taux = window.RocyTaux;
  window.taux = window.RocyTaux;
  window.symboles = window.RocySymboles;
  window.RocySymbolesAlias = window.RocySymboles;

  window.RocyDevise = function(){
    var ds = localStorage.getItem("rocy_devise");
    if(ds) return ds;

    var el = document.getElementById("devise");
    if(el && el.value) return el.value;

    return "XOF";
  };

  window.getDevise = window.RocyDevise;

  window.fmtMontant = function(fcfa){
    var dev = window.RocyDevise();
    var t = Number(window.RocyTaux && window.RocyTaux[dev]);
    var sym = window.RocySymboles[dev] || "";
    if(dev !== "XOF" && (!Number.isFinite(t) || t <= 0)){
      return "Équivalent indisponible";
    }
    var v = Number(fcfa||0) * (dev === "XOF" ? 1 : t);
    if(!Number.isFinite(v)) return "Équivalent indisponible";

    if(dev === "XOF"){
      return Math.round(v).toLocaleString("fr-FR") + sym;
    }

    return v.toLocaleString("fr-FR",{
      minimumFractionDigits:2,
      maximumFractionDigits:2
    }) + sym;
  };

  // Formate un montant dans la devise source de l'annonce sans le convertir.
  window.RocyFormatMontantDevise = function(montant, devise){
    var code = String(devise || "XOF").toUpperCase();
    var n = Number(montant || 0);
    var symboles = {XOF:"FCFA",EUR:"€",USD:"$",GBP:"£",NGN:"₦",GHS:"GH₵"};
    if(!Number.isFinite(n)) n = 0;
    var decimales = code === "XOF" ? 0 : 2;
    return n.toLocaleString("fr-FR",{minimumFractionDigits:decimales,maximumFractionDigits:decimales}) + " " + (symboles[code] || code);
  };

  // Convertit un montant source vers la devise choisie par le visiteur.
  // RocyTaux exprime la valeur d'une unité XOF dans chaque devise.
  window.RocyConvertirMontantDevise = function(montant, source, cible){
    var src = String(source || "XOF").toUpperCase();
    var dst = String(cible || window.RocyDevise()).toUpperCase();
    var n = Number(montant || 0);
    var taux = window.RocyTaux || {};
    if(!Number.isFinite(n) || !Number.isFinite(Number(taux[src])) ||
       !Number.isFinite(Number(taux[dst])) || Number(taux[src]) <= 0 || Number(taux[dst]) <= 0) return null;
    return n / Number(taux[src]) * Number(taux[dst]);
  };

  window.RocyFormaterEquivalentDevise = function(montant, source){
    var cible = window.RocyDevise();
    var converti = window.RocyConvertirMontantDevise(montant, source, cible);
    return converti === null ? "Équivalent indisponible" : window.RocyFormatMontantDevise(converti, cible);
  };

  window.RocyActualiserEquivalents = function(){
    document.querySelectorAll("[data-rocy-equivalent]").forEach(function(el){
      var montant = Number(el.getAttribute("data-rocy-amount"));
      var source = el.getAttribute("data-rocy-currency") || "XOF";
      el.textContent = "≈ " + window.RocyFormaterEquivalentDevise(montant,source);
    });
  };

  window.RocyTauxCommission = function(totalFCFA){
    var total = Number(totalFCFA||0);

    if(total <= 500000) return 0.085;
    if(total <= 2000000) return 0.075;

    return 0.065;
  };

  window.RocyCalculCommande = function(totalFCFA){
    var total = Number(totalFCFA||0);
    var tauxComm = window.RocyTauxCommission(total);
    var commission = total * tauxComm;
    var vendeurTouche = total - commission;

    return {
      total:total,
      tauxCommission:tauxComm,
      commission:commission,
      vendeurTouche:vendeurTouche
    };
  };

  window.RocyRestaurerDevise = function(){
    var ds = localStorage.getItem("rocy_devise");
    var el = document.getElementById("devise");

    if(el && ds) el.value = ds;

    var sel2 = document.getElementById("selectDevise");
    if(sel2 && ds) sel2.value = ds;

    var lbl = document.getElementById("deviseLabel");

    if(lbl){
      lbl.textContent =
        (window.RocySymboles[ds||"XOF"]||"F CFA").trim();
    }
  };

  window.RocyAfficherTaux = function(){
    var info = document.getElementById("tauxInfo");

    if(info){
      var dev = window.RocyDevise();

      if(dev === "XOF"){
        info.textContent = "Devise de base • FCFA";
      }else{
        var prefixe = window.RocyTauxSource === "live"
          ? "Taux actualisés le "
          : (window.RocyTauxSource === "cache" || window.RocyTauxSource === "cache_serveur")
            ? "Derniers taux disponibles du "
            : "Taux de référence • actualisation indisponible";
        info.textContent = (window.RocyTauxSource === "reference" ||
          window.RocyTauxSource === "indisponible")
          ? (window.RocyTauxSource === "indisponible"
              ? "Taux indisponibles • conversion temporairement suspendue"
              : prefixe)
          : prefixe + (window.RocyTauxDateTxt || "date inconnue") +
            " • 1 FCFA = " + Number(window.RocyTaux[dev]).toLocaleString("fr-FR",{maximumFractionDigits:6}) + " " + dev;
      }
    }

    var info2 = document.getElementById("tauxInfoProfil");

    if(info2){
      var dev2 = window.RocyDevise();

      if(dev2 === "XOF"){
        info2.textContent = "Devise : FCFA - pas de conversion";
      }else{
        var statut = window.RocyTauxSource === "live" ? "Taux actualisé" :
          (window.RocyTauxSource === "cache" || window.RocyTauxSource === "cache_serveur")
            ? "Dernier taux disponible" : "Taux de référence";
        info2.textContent = window.RocyTauxSource === "indisponible"
          ? "Taux indisponibles • conversion temporairement suspendue"
          : window.RocyTauxSource === "reference"
            ? "Chargement des taux de change…"
            : statut + " : 1 FCFA = " +
              Number(window.RocyTaux[dev2]).toLocaleString("fr-FR",{maximumFractionDigits:6}) +
              " " + dev2 + (window.RocyTauxDateTxt ? " • " + window.RocyTauxDateTxt : "");
      }
    }
  };

  window.RocyConvertirPrixPage = function(){
    document.querySelectorAll(".prix, [data-prix]").forEach(function(el){
      var fcfa = parseFloat(el.getAttribute("data-prix"));

      if(!isNaN(fcfa)){
        el.innerText = window.fmtMontant(fcfa);
      }
    });

    if(typeof soldeFCFAActuel !== "undefined" &&
       document.getElementById("soldeProfil")){
      if(typeof afficherSolde === "function"){
        afficherSolde(soldeFCFAActuel);
      }
    }

    window.RocyAfficherTaux();
    if(typeof window.RocyActualiserEquivalents === "function") window.RocyActualiserEquivalents();

    if(typeof window.afficherTotaux === "function"){
      try{
        window.afficherTotaux();
      }catch(e){}
    }

    if(typeof window.afficherBilan === "function" &&
       typeof window.periodeBilan !== "undefined"){
      try{
        window.afficherBilan(window.periodeBilan);
      }catch(e){}
    }
  };

  window.convertirPrix = function(){
    var el = document.getElementById("devise");

    if(el){
      localStorage.setItem("rocy_devise",el.value);
    }

    window.RocyConvertirPrixPage();
  };

  window.RocyChargerTauxLive = async function(){
    var erreurLive = null;

    // 1) Source principale : API publique de taux.
    try{
      var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timeout = controller ? setTimeout(function(){controller.abort();},8000) : null;
      var options = {cache:"no-store"};
      if(controller) options.signal = controller.signal;
      var res = await fetch("https://open.er-api.com/v6/latest/XOF",options);
      if(timeout) clearTimeout(timeout);
      if(!res.ok) throw new Error("Service de taux indisponible");
      var data = await res.json();

      var dateMaj = Number(data && data.time_last_update_unix) * 1000;
      var age = Date.now() - dateMaj;
      var rates = data && data.rates ? {
        XOF:1,
        EUR:Number(data.rates.EUR),
        USD:Number(data.rates.USD),
        NGN:Number(data.rates.NGN),
        GHS:Number(data.rates.GHS),
        GBP:Number(data.rates.GBP)
      } : null;

      if(data.result !== "success" || data.base_code !== "XOF" ||
         !Number.isFinite(dateMaj) || age < -5*60*1000 ||
         age > window.ROCY_TAUX_AGE_MAX || !rocyTauxValides(rates)){
        throw new Error("Réponse de taux invalide ou trop ancienne");
      }

      window.RocyTaux = rates;
      window.RocyTauxMaj = dateMaj;
      window.RocyTauxDateTxt = rocyDateTaux(dateMaj);
      window.RocyTauxSource = "live";

      try{
        localStorage.setItem("rocy_taux",JSON.stringify({
          rates:rates,updatedAt:dateMaj,savedAt:Date.now(),
          dateTxt:window.RocyTauxDateTxt
        }));
      }catch(storageError){
        console.warn("Cache local des taux indisponible :",storageError);
      }
    }catch(e){
      erreurLive = e;
      console.warn("API de taux indisponible, essai du cache serveur :",e);
    }

    // 2) Secours serveur : cache Supabase.
    if(erreurLive){
      var cacheServeurValide = false;
      try{
        var clientCache = obtenirClientSupabasePublic();
        if(!clientCache || typeof clientCache.rpc !== "function"){
          throw new Error("Client public Supabase indisponible");
        }
        var resultatCache = await clientCache.rpc("rocy_lire_taux_change_cache");
        if(resultatCache.error) throw resultatCache.error;

        var cache = resultatCache.data;
        var dateCache = cache && Date.parse(cache.provider_updated_at);
        var ageCacheServeur = Date.now() - dateCache;
        var ratesCache = cache && cache.rates;
        if(typeof ratesCache === "string") ratesCache = JSON.parse(ratesCache);

        if(!cache || !Number.isFinite(dateCache) ||
           ageCacheServeur < -5*60*1000 ||
           ageCacheServeur > window.ROCY_TAUX_AGE_MAX ||
           !rocyTauxValides(ratesCache)){
          throw new Error("Cache serveur absent, invalide ou trop ancien");
        }

        window.RocyTaux = ratesCache;
        window.RocyTauxMaj = dateCache;
        window.RocyTauxDateTxt = rocyDateTaux(dateCache);
        window.RocyTauxSource = "cache_serveur";
        cacheServeurValide = true;

        try{
          localStorage.setItem("rocy_taux",JSON.stringify({
            rates:ratesCache,updatedAt:dateCache,savedAt:Date.now(),
            dateTxt:window.RocyTauxDateTxt
          }));
        }catch(storageError){
          console.warn("Mise en cache locale impossible :",storageError);
        }
      }catch(cacheError){
        console.warn("Cache serveur des taux indisponible :",cacheError);
      }

      // 3) Dernier secours : cache local encore valide.
      if(!cacheServeurValide){
        var ageLocal = Date.now() - Number(window.RocyTauxMaj || 0);
        if(window.RocyTauxSource === "cache" &&
           ageLocal >= -5*60*1000 &&
           ageLocal <= window.ROCY_TAUX_AGE_MAX &&
           rocyTauxValides(window.RocyTaux)){
          // Conserver les derniers taux locaux encore valides.
        }else{
          window.RocyTaux = {XOF:1};
          window.RocyTauxMaj = 0;
          window.RocyTauxDateTxt = "";
          window.RocyTauxSource = "indisponible";
        }
      }
    }

    window.rocy_taux = window.RocyTaux;
    window.taux = window.RocyTaux;
    window.RocyAfficherTaux();
    if(typeof window.RocyConvertirPrixPage === "function"){
      window.RocyConvertirPrixPage();
    }
    if(typeof window.RocyActualiserEquivalents === "function"){
      window.RocyActualiserEquivalents();
    }
  };

  window.chargerTauxLive = window.RocyChargerTauxLive;
  window.chargerTaux = window.RocyChargerTauxLive;
  window.chargerTauxInstantT = window.RocyChargerTauxLive;

  window.majTexteCommission =
    window.majTexteCommission || function(){};

  // ========== 4. MOTEUR DE TRADUCTION CENTRAL ==========
  // Les textes d'interface sont traduits sans remplacer le HTML des composants.
  // Les conversations et zones contenant des données privées restent locales.

  window.LANGUE_ACTUELLE = (function(){
    try{
      var saved = localStorage.getItem("rocy_lang") || "fr";
      return ["fr","en","es","pt","de","ar","yo"].indexOf(saved) !== -1 ? saved : "fr";
    }catch(e){ return "fr"; }
  })();
  window.LANGUE = window.LANGUE_ACTUELLE;

  window.NOMS_LANG = {
    fr:"Français", en:"English", es:"Español", pt:"Português",
    de:"Deutsch", ar:"العربية", yo:"Yoruba"
  };

  function appliquerLangueDocument(langue){
    var code = window.NOMS_LANG[langue] ? langue : "fr";
    document.documentElement.lang = code;
    document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
    document.documentElement.setAttribute("data-rocy-lang",code);
  }

  var ROCY_TRAD_CACHE_VERSION = "v2";
  var ROCY_TRAD_CACHE_MAX = 1200;
  var rocyTradTextes = new WeakMap();
  var rocyTradAttributs = new WeakMap();
  var rocyTradEtat = new WeakMap();
  var rocyTradGeneration = 0;
  var rocyTradObserver = null;
  var rocyTradScanProgramme = false;

  window.cacheTraduction = {};
  try{
    var cacheStocke = JSON.parse(localStorage.getItem("rocy_trad_cache_v2") || "{}");
    if(cacheStocke && typeof cacheStocke === "object" && !Array.isArray(cacheStocke)){
      window.cacheTraduction = cacheStocke;
    }
  }catch(e){ window.cacheTraduction = {}; }

  window.sauverCacheTrad = function(){
    try{
      var cles = Object.keys(window.cacheTraduction);
      if(cles.length > ROCY_TRAD_CACHE_MAX){
        cles.slice(0,cles.length-ROCY_TRAD_CACHE_MAX).forEach(function(k){
          delete window.cacheTraduction[k];
        });
      }
      localStorage.setItem("rocy_trad_cache_v2",JSON.stringify(window.cacheTraduction));
    }catch(e){}
  };

  function texteTraduisible(texte){
    var t = String(texte || "").trim();
    if(!t || t.length < 2 || !/[A-Za-zÀ-ÿ\u00C0-\u024F]/.test(t)) return false;
    if(/^(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|[A-F0-9-]{24,})$/i.test(t)) return false;
    if(/^[\d\s.,:;/%()+\-€$£¥₦₵]+$/.test(t)) return false;
    if(/^(ROCYINTER|ROCY INTER)$/i.test(t)) return false;
    return true;
  }

  function elementProtegeDeTraduction(el){
    if(!el || el.nodeType !== 1) return false;
    if(el.closest(
      'script,style,noscript,code,pre,[contenteditable="true"],' +
      '[data-rocy-no-translate],[data-rocy-private],[data-private],' +
      '[data-user-content],[data-dynamic-private],.user-generated-private,.private-content,' +
      '#langBox,#langLabel,.lang-option,.lang-check,' +
      '.chat,.conversation,.conversation-list,.conversation-messages,.chat-message,' +
      '.message,.message-content,.message-bubble,.notification-item,' +
      '.order-card,.transaction-row,' +
      '.withdrawal-row,.account-row,.kyc-record,.litige-item,.document-list,' +
      '#fil,#zoneMsg,#messagesList,#conversationList,#teteNom,#teteProduit,' +
      '#listeCommandes,#listeTransactions,#listeRetraits,#listeJournal,' +
      '#accountRows,#dossiers,#liste,#list,#detail,' +
      '#villeProduit,#nomVendeur,#infoVendeur,#zoneDocuments,#documentsEnvoyes,' +
      '#listeDocuments,#listeNotifications,#emailCompte,#telephoneCompte,' +
      '#nomComplet,#donneesProfil,#vueNom,#vueEmail,#vueTel,#vueVille,' +
      '#nomAcheteur,#villeAcheteur,#villeVendeur,#profilNomEntreprise,' +
      '#profilIfuEntreprise,#profilRccmEntreprise,#profilTelEntreprise,' +
      '#profilEmailEntreprise,#profilGerantEntreprise,#profilStatutEntreprise,' +
      '#identiteProfil,#listeDocumentsEntreprise,#listeProduitsVendeur,#listeAchats,#listeVentes,' +
      '#mesRetraits,#detailBox,#detailNom,#detailLieu,#detailDesc,' +
      '#profileDetails,#profileTitle,#companyDocsList,#listeRapports,' +
      '#miniaturesProduit,#photoProduit,#selectionQuotaBox,#kycVue,#cible,' +
      '#listeConnexionsUtilisateurs,#listeVerificationsTelephoneAdmin,' +
      '#resultatsCollaborateurs,#compteSelectionne,#listeCollaborateurs,#listeLitiges,' +
      '#detailLitige,#listeProImpaye,#tableHistoriqueAvantages,#tableCommandes,' +
      '#detailSuiviCommande,#listeTracesTechniques,#listeAlertes,#listeMessagesArchives,' +
      '#tableHistoriqueAdministratif,#nomUtilisateur,#emailUtilisateur,#telephonesContenu,' +
      '#produitsContenu,#commandesContenu,#livraisonsContenu,#suiviLivraisonDetail,' +
      '#messagesContenu,#litigesContenu,#dossierLitige,#resume,table td,dd'
    )) return true;
    return false;
  }

  window.traduireAuto = async function(texte,langueCible){
    var source = String(texte == null ? "" : texte);
    var langue = window.NOMS_LANG[langueCible] ? langueCible : "fr";
    if(langue === "fr" || !texteTraduisible(source)) return source;

    var debut = (source.match(/^\s*/) || [""])[0];
    var fin = (source.match(/\s*$/) || [""])[0];
    var contenu = source.slice(debut.length,source.length-fin.length);
    if(!contenu || !texteTraduisible(contenu)) return source;

    var cle = langue + "||" + contenu;
    if(window.cacheTraduction[cle]) return debut + window.cacheTraduction[cle] + fin;

    try{
      var url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=fr&tl=" +
        langue + "&dt=t&q=" + encodeURIComponent(contenu);
      var reponse = await fetch(url,{method:"GET",credentials:"omit"});
      if(!reponse.ok) return source;
      var json = await reponse.json();
      var traduction = "";
      if(json && Array.isArray(json[0])){
        json[0].forEach(function(part){
          if(part && typeof part[0] === "string") traduction += part[0];
        });
      }
      if(!traduction.trim()) return source;
      traduction = traduction
        .replace(/Rocy Inter/gi,"ROCYINTER")
        .replace(/Rocyinter/gi,"ROCYINTER")
        .trim();
      window.cacheTraduction[cle] = traduction;
      window.sauverCacheTrad();
      return debut + traduction + fin;
    }catch(e){
      return source;
    }
  };

  function originalAttribut(el,nom){
    var valeurs = rocyTradAttributs.get(el);
    if(!valeurs){ valeurs = {}; rocyTradAttributs.set(el,valeurs); }
    if(!Object.prototype.hasOwnProperty.call(valeurs,nom)){
      valeurs[nom] = el.getAttribute(nom);
    }
    return valeurs[nom];
  }

  function traiterNoeudTexte(noeud,langue,generation,taches){
    if(!noeud || noeud.nodeType !== 3 || !noeud.parentElement) return;
    if(elementProtegeDeTraduction(noeud.parentElement)) return;
    var parent=noeud.parentElement;
    if(parent.closest("input,textarea,select,option") && parent.tagName !== "OPTION") return;

    var etatPrecedent=rocyTradEtat.get(noeud);
    var original=rocyTradTextes.has(noeud) ? rocyTradTextes.get(noeud) : noeud.nodeValue;

    // Un script de la page peut remplacer le texte d'un noeud déjà traduit.
    // Dans ce cas, sa nouvelle valeur devient la nouvelle source.
    if(etatPrecedent &&
       noeud.nodeValue!==(etatPrecedent.traduction || etatPrecedent.original) &&
       noeud.nodeValue!==original){
      original=noeud.nodeValue;
      rocyTradTextes.set(noeud,original);
      rocyTradEtat.delete(noeud);
      etatPrecedent=null;
    }else if(!rocyTradTextes.has(noeud)){
      rocyTradTextes.set(noeud,original);
    }

    if(langue === "fr"){
      if(etatPrecedent && etatPrecedent.traduction &&
         noeud.nodeValue===etatPrecedent.traduction){
        noeud.nodeValue=etatPrecedent.original;
      }else if(noeud.nodeValue!==original){
        original=noeud.nodeValue;
        rocyTradTextes.set(noeud,original);
      }
      rocyTradEtat.delete(noeud);
      return;
    }

    if(!texteTraduisible(original)) return;
    var signature=langue+"|"+original;
    var etatActuel=rocyTradEtat.get(noeud);
    if(etatActuel && etatActuel.signature===signature &&
       etatActuel.traduction!==null) return;
    rocyTradEtat.set(noeud,{signature:signature,original:original,traduction:null});

    taches.push(async function(){
      var traduction=await window.traduireAuto(original,langue);
      var etatFinal=rocyTradEtat.get(noeud);
      if(generation===rocyTradGeneration && noeud.isConnected &&
         rocyTradTextes.get(noeud)===original &&
         etatFinal && etatFinal.signature===signature){
        noeud.nodeValue=traduction;
        rocyTradEtat.set(noeud,{signature:signature,original:original,traduction:traduction});
      }
    });
  }

  function traiterAttribut(el,nom,langue,generation,taches){
    if(elementProtegeDeTraduction(el)) return;
    if(!el.hasAttribute(nom)) return;
    if(nom==="value" &&
       !(el.tagName==="BUTTON" ||
         (el.tagName==="INPUT" && /^(button|submit|reset)$/i.test(el.type||"")))) return;

    var valeurs=rocyTradAttributs.get(el);
    if(!valeurs){valeurs={};rocyTradAttributs.set(el,valeurs);}
    var valeurActuelle=el.getAttribute(nom);
    var original=Object.prototype.hasOwnProperty.call(valeurs,nom) ? valeurs[nom] : valeurActuelle;
    var etat=rocyTradEtat.get(el);
    var precedent=etat && etat[nom];

    if(precedent &&
       valeurActuelle!==(precedent.traduction || precedent.original) &&
       valeurActuelle!==original){
      original=valeurActuelle;
      valeurs[nom]=original;
      precedent=null;
    }else if(!Object.prototype.hasOwnProperty.call(valeurs,nom)){
      valeurs[nom]=original;
    }

    if(original == null || !texteTraduisible(original)) return;
    if(langue === "fr"){
      if(precedent && precedent.traduction && valeurActuelle===precedent.traduction){
        el.setAttribute(nom,original);
      }else if(valeurActuelle!==original){
        valeurs[nom]=valeurActuelle;
      }
      if(etat) delete etat[nom];
      return;
    }

    var signature=langue+"|"+nom+"|"+original;
    if(precedent && precedent.signature===signature &&
       precedent.traduction!==null) return;
    if(!etat){etat={};rocyTradEtat.set(el,etat);}
    etat[nom]={signature:signature,original:original,traduction:null};

    taches.push(async function(){
      var traduction=await window.traduireAuto(original,langue);
      var etatFinal=rocyTradEtat.get(el);
      if(generation===rocyTradGeneration && el.isConnected &&
         valeurs[nom]===original && etatFinal &&
         etatFinal[nom] && etatFinal[nom].signature===signature){
        el.setAttribute(nom,traduction);
        etatFinal[nom]={signature:signature,original:original,traduction:traduction};
      }
    });
  }

  async function executerTachesTraduction(taches,generation){
    var index=0;
    var nombreWorkers=Math.min(4,taches.length);
    async function worker(){
      while(index<taches.length && generation===rocyTradGeneration){
        var i=index++;
        try{ await taches[i](); }catch(e){}
      }
    }
    await Promise.all(Array.from({length:nombreWorkers},worker));
  }

  window.traduireTouteLaPage = function(){
    var langue=window.NOMS_LANG[window.LANGUE_ACTUELLE] ? window.LANGUE_ACTUELLE : "fr";
    appliquerLangueDocument(langue);
    var generation=++rocyTradGeneration;
    var taches=[];
    var racine=document.body || document.documentElement;
    if(!racine) return Promise.resolve();

    // Restaurer les textes connus avant chaque changement de langue.
    var walker=document.createTreeWalker(racine,NodeFilter.SHOW_TEXT);
    var noeuds=[];
    while(walker.nextNode()) noeuds.push(walker.currentNode);
    noeuds.forEach(function(n){ traiterNoeudTexte(n,langue,generation,taches); });

    var elements=racine.querySelectorAll("*");
    var attributs=["placeholder","title","aria-label","alt","value"];
    elements.forEach(function(el){
      attributs.forEach(function(nom){ traiterAttribut(el,nom,langue,generation,taches); });
    });

    // Les métadonnées et le titre d'une fiche d'annonce peuvent contenir
    // le nom ou la description saisis par un membre : ne pas les transmettre
    // au service tiers de traduction.
    var cheminPage=(window.location.pathname||"").toLowerCase();
    var pageAnnonce=/\/article\.html$/.test(cheminPage) || /\/annonce\//.test(cheminPage);
    if(!pageAnnonce){
      var metas=document.querySelectorAll('meta[name="description"],meta[property="og:title"],meta[property="og:description"]');
      metas.forEach(function(el){ traiterAttribut(el,"content",langue,generation,taches); });

      if(!rocyTradTextes.has(document.documentElement)){
        rocyTradTextes.set(document.documentElement,document.title || "");
      }
      var titreOriginal=rocyTradTextes.get(document.documentElement);
      if(titreOriginal){
        if(langue==="fr") document.title=titreOriginal;
        else if(texteTraduisible(titreOriginal)){
          taches.push(async function(){
            var titre=await window.traduireAuto(titreOriginal,langue);
            if(generation===rocyTradGeneration) document.title=titre;
          });
        }
      }
    }
    return executerTachesTraduction(taches,generation);
  };

  window.traduireProduitsAffiches = window.traduireTouteLaPage;

  function programmerScanTraduction(){
    if(rocyTradScanProgramme) return;
    rocyTradScanProgramme=true;
    Promise.resolve().then(function(){
      rocyTradScanProgramme=false;
      if(window.LANGUE_ACTUELLE!=="fr") window.traduireTouteLaPage();
    });
  }

  function installerObservateurTraduction(){
    if(rocyTradObserver || !document.body || typeof MutationObserver==="undefined") return;
    rocyTradObserver=new MutationObserver(function(mutations){
      if(window.LANGUE_ACTUELLE==="fr") return;
      var utile=mutations.some(function(m){
        if(m.type==="childList") return true;
        if(m.type==="characterData"){
          var etat=rocyTradEtat.get(m.target);
          return !(etat && etat.traduction && m.target.nodeValue===etat.traduction);
        }
        return m.type==="attributes" &&
          ["placeholder","title","aria-label","alt","value"].indexOf(m.attributeName)!==-1;
      });
      if(utile) programmerScanTraduction();
    });
    rocyTradObserver.observe(document.body,{
      subtree:true,childList:true,characterData:true,attributes:true,
      attributeFilter:["placeholder","title","aria-label","alt","value"]
    });
  }

  window.changerLangue = function(v){
    if(!window.NOMS_LANG[v]) return;
    window.LANGUE_ACTUELLE=v;
    window.LANGUE=v;
    appliquerLangueDocument(v);
    try{localStorage.setItem("rocy_lang",v);}catch(e){}

    var box=document.getElementById("langBox");
    if(box) box.style.display="none";
    var ll=document.getElementById("langLabel");
    if(ll) ll.textContent=window.NOMS_LANG[v] || "Français";
    document.querySelectorAll("#langBox [data-lang]").forEach(function(option){
      var active=option.getAttribute("data-lang")===v;
      option.setAttribute("aria-pressed",active?"true":"false");
      var check=option.querySelector(".lang-check");
      if(check) check.textContent=active?"✓":"";
    });
    var bouton=document.querySelector("#menuBox .menuLangBtn")||document.querySelector("#rocyHeader .langBtn");
    if(bouton) bouton.setAttribute("aria-expanded","false");
    if(typeof window.fermerMenu==="function") window.fermerMenu();

    window.traduireTouteLaPage();
    if(typeof window.RocyChargerTauxLive==="function") window.RocyChargerTauxLive();
  };


  // ========== 5. MENU / LANGUE / AUTH SUPABASE ==========

  window.toggleLang = function(e){
    if(e) e.stopPropagation();
    var b=document.getElementById("langBox");
    var menuButton=document.querySelector("#menuBox .menuLangBtn");
    var bouton=menuButton||document.querySelector("#rocyHeader .langBtn");
    if(!menuButton) window.fermerMenu();
    if(b){
      var ouvrir=b.style.display!=="block";
      b.style.display=ouvrir?"block":"none";
      if(bouton) bouton.setAttribute("aria-expanded",ouvrir?"true":"false");
      if(ouvrir){var actif=b.querySelector('[data-lang="'+(window.LANGUE_ACTUELLE||"fr")+'"]');if(actif)actif.focus();}
    }
  };

  window.toggleMenu = function(e){
    if(estPageAuth()) return;
    if(e) e.stopPropagation();

    var m = document.getElementById("menuBox");
    var o = document.getElementById("menuOverlay");
    var l = document.getElementById("langBox");

    if(l) l.style.display = "none";
    var langButton=document.querySelector("#menuBox .menuLangBtn")||document.querySelector("#rocyHeader .langBtn");if(langButton)langButton.setAttribute("aria-expanded","false");
    if(!m) return;

    if(m.classList.contains("open")){
      window.fermerMenu();
    }else{
      m.classList.add("open");m.setAttribute("aria-hidden","false");
      if(o){o.style.display="block";o.classList.add("open");}
      var menuButton=document.querySelector("#rocyHeader .menuBtn");if(menuButton)menuButton.setAttribute("aria-expanded","true");
      var firstLink=m.querySelector('a:not([hidden]),button:not([hidden])');if(firstLink)setTimeout(function(){firstLink.focus();},30);

      window.majMenu();

      // Actualiser les accès au moment de l'ouverture
      // du menu, sans lancer une deuxième requête concurrente.
      window.RocyActualiserAcces();
    }
  };

  window.fermerMenu = function(){
    var m = document.getElementById("menuBox");
    var o = document.getElementById("menuOverlay");

    if(m){m.classList.remove("open");m.setAttribute("aria-hidden","true");}
    if(o){o.classList.remove("open");o.style.display="none";}
    var menuButton=document.querySelector("#rocyHeader .menuBtn");if(menuButton){menuButton.setAttribute("aria-expanded","false");if(m&&m.contains(document.activeElement))menuButton.focus();}
  };

  window.getRole = function(){
    return window.RocyAcces &&
           window.RocyAcces.connecte
      ? window.RocyAcces.role
      : "visiteur";
  };

  window.getRoleProfil = function(){
    return window.RocyAcces &&
           window.RocyAcces.connecte
      ? window.RocyAcces.role_profil
      : "visiteur";
  };

  function afficherLienMenu(cle,visible){
    var el = document.querySelector(
      '#menuBox [data-menu="' + cle + '"]'
    );

    if(el) el.hidden = !visible;
  }

  // ========== MENU SELON LES ACCÈS RÉELS ==========

  window.majMenu = function(){
    if(estPageAuth()) return;

    var acces = window.RocyAcces || {};
    var connecte = acces.connecte === true;
    var actif = acces.actif === true;

    var principal = acces.est_admin_principal === true;

    var bj = document.getElementById("menuBonjour");

    if(bj){bj.textContent=connecte?"Bonjour, "+nomUtilisateurSupabase(acces.user,acces.profil):"Bienvenue";}

    // Liens publics.
    afficherLienMenu("accueil",true);
    afficherLienMenu("conditions",true);
    afficherLienMenu("contact",true);
    afficherLienMenu("apropos",true);
    afficherLienMenu("inscription",!connecte && acces.charge === true);

    // Masquer tous les liens privés par défaut.
    afficherLienMenu("messages",false);
    afficherLienMenu("notifications",false);
    afficherLienMenu("publier",false);
    afficherLienMenu("vendeur",false);
    afficherLienMenu("commandes_vendeur",false);
    afficherLienMenu("historique_ventes_vendeur",false);
    afficherLienMenu("mes_produits_vendeur",false);
    afficherLienMenu("releves_vendeur",false);
    afficherLienMenu("stories",false);
    afficherLienMenu("acheteur",false);
    afficherLienMenu("admin",false);
    afficherLienMenu("gestion_annonces",false);
    afficherLienMenu("gestion_publicites",false);
    afficherLienMenu("admin_dokun",false);
    afficherLienMenu("admin_commandes",false);
    afficherLienMenu("gestion_avis",false);
    afficherLienMenu("comptes",false);
    afficherLienMenu("centre_admin",false);
    afficherLienMenu("collaborateur",false);
    afficherLienMenu("gestion_collaborateurs",false);
    afficherLienMenu("finances",false);
    afficherLienMenu("litiges",false);
    afficherLienMenu("profil",false);
    afficherLienMenu("comptes_suivis",false);

    if(connecte){
      afficherLienMenu("profil",true);
      afficherLienMenu("comptes_suivis",true);
      afficherLienMenu("notifications",true);
      // Un espace unique pour tous les membres : tableau de bord, commandes et historique.
      afficherLienMenu("vendeur",true);
      afficherLienMenu("commandes_vendeur",true);
      afficherLienMenu("historique_ventes_vendeur",true);
      afficherLienMenu("messages",true);
      if(actif){
        afficherLienMenu("mes_produits_vendeur",true);
        afficherLienMenu("releves_vendeur",true);
        afficherLienMenu("stories",true);
        if(actif) afficherLienMenu("publier",true);
      }
      if(actif && principal){
        afficherLienMenu("admin_commandes",true);
        afficherLienMenu("gestion_publicites",true);
        afficherLienMenu("admin_dokun",true);
        afficherLienMenu("stories",true);
        afficherLienMenu("messages",true);
        afficherLienMenu("publier",true);
        afficherLienMenu("vendeur",true);
        afficherLienMenu("admin",true);
        afficherLienMenu("gestion_annonces",true);
        afficherLienMenu("gestion_avis",true);
        afficherLienMenu("comptes",true);
        afficherLienMenu("centre_admin",true);
        afficherLienMenu("collaborateur",true);
        afficherLienMenu("gestion_collaborateurs",true);
        afficherLienMenu("finances",true);
        afficherLienMenu("litiges",true);
        afficherLienMenu("profil",true);
      }
      if(actif && !principal && acces.est_collaborateur === true){
        // Tous les collaborateurs administratifs actifs ont accès à la page
        // Gestion des annonces. Les actions restent contrôlées par les RPC.
        afficherLienMenu("gestion_annonces",true);
        if(possedePermission("avis.lire")) afficherLienMenu("gestion_avis",true);
        if(possedePermission("kyc.gerer")) afficherLienMenu("comptes",true);
        if(possedePermission("gestion_publicites")) afficherLienMenu("gestion_publicites",true);
        if(possedePermission("dokun.recompenses")) afficherLienMenu("admin_dokun",true);
        if(possedePermission("commandes.lire")) afficherLienMenu("admin_commandes",true);
        if(possedePermission("collaborateurs.gerer")) afficherLienMenu("gestion_collaborateurs",true);
        if(aAuMoinsUnePermission()) afficherLienMenu("collaborateur",true);

        if([
          "paiements.lire","commissions.lire","fonds.lire",
          "retraits.lire","retraits.modifier","retraits.refuser",
          "retraits.declarer_paiement_manuel","retraits.preuves.lire",
          "remboursements.traiter","journal_financier.lire","paiements.verifier"
        ].some(possedePermission)){
          afficherLienMenu("finances",true);
        }
        if(["litiges.lire","litiges.instruire","litiges.traiter"].some(possedePermission)){
          afficherLienMenu("litiges",true);
        }
      }
    }
    var menu=document.getElementById("menuBox");
    var accountSection=document.getElementById("menuCompteSection");
    if(accountSection){
      var accountLinks=accountSection.querySelectorAll('a[data-menu]');
      accountSection.hidden=!Array.prototype.some.call(accountLinks,function(link){return !link.hidden;});
    }
    var publicSection=document.getElementById("menuPublicSection");
    if(publicSection){
      var publicLinks=publicSection.querySelectorAll('a[data-menu]');
      publicSection.hidden=!Array.prototype.some.call(publicLinks,function(link){return !link.hidden;});
    }
    var adminSection=document.getElementById("menuAdminSection");
    if(adminSection){
      var adminLinks=adminSection.querySelectorAll('a[data-menu]');
      adminSection.hidden=!Array.prototype.some.call(adminLinks,function(link){return !link.hidden;});
    }
    var adminHeading=document.getElementById("menuAdminHeading");
    if(adminHeading){
      var adminLinks=menu?menu.querySelectorAll('[data-menu="admin"],[data-menu="gestion_annonces"],[data-menu="admin_commandes"],[data-menu="gestion_publicites"],[data-menu="gestion_avis"],[data-menu="comptes"],[data-menu="centre_admin"],[data-menu="collaborateur"],[data-menu="gestion_collaborateurs"],[data-menu="finances"],[data-menu="litiges"],[data-menu="admin_dokun"]'):[];
      adminHeading.hidden=!Array.prototype.some.call(adminLinks,function(link){return !link.hidden;});
    }

    var b = document.getElementById("btnAuth");

    if(b){
      b.textContent = connecte ? "Se déconnecter" : "Se connecter";

      b.setAttribute(
        "data-original",
        connecte ? "Se déconnecter" : "Se connecter"
      );
    }

    var notif = document.querySelector(
      "#rocyHeader .notifBtn"
    );

    if(notif){
      notif.onclick = window.rocyOuvrirNotifications;
    }

    if(window.LANGUE_ACTUELLE !== "fr"){
      window.traduireTouteLaPage();
    }
  };

  window.rocyOuvrirNotifications = function(){
    var acces = window.RocyAcces || {};
    if(!acces.connecte){
      location.href = "connexion.html";
      return;
    }
    location.href = "notifications.html";
  };

  window.rocyOuvrirMessages = function(){
    var acces = window.RocyAcces || {};

    if(!acces.connecte){
      location.href = "connexion.html";
      return;
    }

    if(!acces.actif && acces.compte_bloque !== true){
      alert("Votre compte n'a pas accès aux messages.");
      return;
    }

    var roleProfil = acces.role_profil || "visiteur";

    var accesMessagesBase =
      roleProfil === "acheteur" ||
      roleProfil === "vendeur" ||
      acces.est_admin_principal === true;

    var accesMessagesCollaborateur =
      possedePermission("messages.lire") ||
      possedePermission("messages.repondre");

    if(!accesMessagesBase && !accesMessagesCollaborateur){
      alert("Vous n'avez pas la permission d'accéder aux messages.");
      return;
    }

    location.href = "messages.html";
  };

  // ========== 6. VÉRIFICATION SUPABASE ==========

  window.RocyActualiserAcces = function(){

    if(estPageAuth()){
      return Promise.resolve();
    }

    // Si une vérification existe déjà, attendre son résultat.
    if(rocyActualisationPromise){
      return rocyActualisationPromise;
    }

    rocyActualisationPromise = (async function(){

      var etape = "initialisation";
      var client = obtenirClientSupabase();

      try{

        if(!client || !client.auth || !client.rpc){
          throw new Error(
            "Client Supabase public indisponible ou incompatible."
          );
        }

        // Étape 1 : récupérer la session.
        etape = "session";

        var sessionResult = await client.auth.getSession();

        if(sessionResult.error){
          throw sessionResult.error;
        }

        var session =
          sessionResult.data && sessionResult.data.session;

        if(!session){
          window.RocyAcces = etatVisiteur();
          window.majMenu();
          return;
        }

        // Étape 2 : confirmer l'identité auprès de Supabase Auth.
        etape = "getUser";

        var userResult = await client.auth.getUser();

        if(userResult.error){
          throw userResult.error;
        }

        var user =
          userResult.data && userResult.data.user;

        if(!user){
          window.RocyAcces = etatVisiteur();
          window.majMenu();
          return;
        }

        // Étape 3 : récupérer les droits calculés côté serveur.
        etape = "rocy_mes_acces";

        var accesResult = await client.rpc("rocy_mes_acces");

        if(accesResult.error){
          throw accesResult.error;
        }

        var donnees = accesResult.data || {};

        if(typeof donnees === "string"){
          try{
            donnees = JSON.parse(donnees);
          }catch(e){
            throw new Error(
              "La réponse de rocy_mes_acces n'est pas un JSON valide."
            );
          }
        }

        if(!donnees || typeof donnees !== "object"){
          throw new Error(
            "Réponse vide ou invalide de rocy_mes_acces."
          );
        }

        // Comparaison des identifiants sans dépendre
        // de la casse éventuelle de la chaîne UUID.
        var idRPC = String(donnees.user_id || "").toLowerCase();
        var idAuth = String(user.id || "").toLowerCase();

        var estConnecte =
          donnees.connecte === true &&
          idRPC !== "" &&
          idRPC === idAuth;

        if(!estConnecte){
          console.warn(
            "ROCYINTER : la session Auth et l'identité du RPC ne correspondent pas.",
            {
              rpc_connecte:donnees.connecte,
              rpc_user_id:donnees.user_id,
              auth_user_id:user.id
            }
          );

          window.RocyAcces = etatVisiteur();
          window.majMenu();
          return;
        }

        // Étape 4 : confirmer l'administrateur principal.
        var estPrincipal =
          donnees.est_admin_principal === true &&
          idAuth === PRINCIPAL_ADMIN_ID.toLowerCase();

        var compteBloque =
          !estPrincipal && donnees.compte_bloque === true;

        var compteActif =
          estPrincipal || (donnees.actif === true && !compteBloque);

        var roleServeur = estPrincipal
          ? "admin_principal"
          : (donnees.role || "utilisateur");

        // Étape 5 : récupérer le rôle de base du profil.
        // Le compte ROCYINTER (achat et vente) reste distinct du rôle
        // de collaborateur renvoyé par le RPC.
        var roleProfil = "utilisateur";
        var profilCompte = null;

        etape = "profils";

        try{
          var profilResult = await client
            .from("profils")
            .select("role,nom,nom_complet,nom_entreprise,type_vendeur")
            .eq("id",user.id)
            .maybeSingle();

          if(profilResult.error){
            console.warn(
              "ROCYINTER : lecture du rôle du profil impossible.",
              profilResult.error
            );
          }else if(profilResult.data){
            profilCompte = profilResult.data;
            if(profilResult.data.role){
              roleProfil = profilResult.data.role;
            }
          }else if(donnees.role){
            roleProfil = donnees.role;
          }

        }catch(e){
          console.warn(
            "ROCYINTER : rôle du profil non récupéré.",
            e
          );

          if(donnees.role){
            roleProfil = donnees.role;
          }
        }

        // L'administrateur principal garde son rôle spécifique.
        if(estPrincipal){
          roleProfil = "admin_principal";
        }

        // Étape 6 : permissions renvoyées par Supabase.
        var permissionsServeur =
          donnees.permissions &&
          typeof donnees.permissions === "object"
            ? donnees.permissions
            : {};

        // Liste blanche d'affichage de l'administrateur principal.
        // Les véritables autorisations restent contrôlées côté serveur.
        if(estPrincipal){
          permissionsServeur = {
            "produits.lire":true,
            "produits.valider":true,
            "produits.refuser":true,
            "produits.signaler":true,
            "commandes.lire":true,
            "commandes.modifier":true,
            "livraisons.lire":true,
            "livraisons.modifier":true,
            "paiements.lire":true,
            "commissions.lire":true,
            "fonds.lire":true,
            "retraits.lire":true,
            "retraits.modifier":true,
            "retraits.refuser":true,
            "retraits.declarer_paiement_manuel":true,
            "retraits.preuves.lire":true,
            "remboursements.traiter":true,
            "journal_financier.lire":true,
            "messages.lire":true,
            "messages.repondre":true,
            "reclamations.lire":true,
            "reclamations.traiter":true,
            "litiges.lire":true,
            "litiges.traiter":true,
            "litiges.instruire":true,
            "gestion_publicites":true
          };
        }

        // Enregistrer les accès confirmés.
        window.RocyAcces = {
          charge:true,
          connecte:true,
          user:user,
          user_id:user.id,
          role:roleServeur,
          role_profil:roleProfil,
          profil:profilCompte,
          actif:compteActif,
          compte_bloque:compteBloque,
          est_admin_principal:estPrincipal,
          est_collaborateur:estPrincipal || donnees.est_collaborateur === true,
          permissions:compteActif
            ? permissionsServeur
            : {}
        };

        // Journaliser une visite uniquement après confirmation de la session
        // par Supabase. Le compteur admin mesure ainsi les visites connectées.
        if(!rocyVisiteJournalisee){
          rocyVisiteJournalisee = true;
          try{
            var logVisite = await client.rpc("rocy_enregistrer_log",{
              p_action:"visite_page",
              p_page:window.location.pathname || "/"
            });
            if(logVisite && logVisite.error){
              console.warn("Journalisation de la visite impossible :",logVisite.error.message);
            }
          }catch(erreurVisite){
            console.warn("Journalisation de la visite impossible :",erreurVisite);
          }
        }

        // Mettre immédiatement à jour le menu.
        window.majMenu();

        document.dispatchEvent(
          new CustomEvent("rocy_acces_change",{
            detail:window.RocyAcces
          })
        );

      }catch(e){

        console.error(
          "ROCYINTER : échec de vérification des accès.",
          {
            etape:etape,
            erreur:e
          }
        );

        // En cas d'erreur, aucun accès privé n'est accordé.
        window.RocyAcces = etatVisiteur();
        window.majMenu();

      }

    })().finally(function(){
      // Libérer la vérification pour les prochains appels.
      rocyActualisationPromise = null;
    });

    return rocyActualisationPromise;
  };

  // ========== 7. ÉCOUTE DES CHANGEMENTS AUTH ==========

  function installerEcouteAuth(){
    var client = obtenirClientSupabase();

    if(!client || !client.auth ||
       typeof client.auth.onAuthStateChange !== "function"){
      return;
    }

    if(rocyAuthListener) return;

    try{
      var resultat = client.auth.onAuthStateChange(function(event){

        if(event === "SIGNED_IN" ||
           event === "SIGNED_OUT" ||
           event === "TOKEN_REFRESHED" ||
           event === "USER_UPDATED" ||
           event === "INITIAL_SESSION"){

          // Laisser Supabase terminer son traitement Auth
          // avant de relire la session et le RPC.
          setTimeout(function(){
            window.RocyActualiserAcces();
          },0);
        }
      });

      rocyAuthListener =
        resultat &&
        resultat.data &&
        resultat.data.subscription
          ? resultat.data.subscription
          : true;

    }catch(e){
      console.error(
        "ROCYINTER : écoute Auth indisponible.",
        e
      );
    }
  }

  // ========== 8. CONNEXION / DÉCONNEXION ==========

  window.gererAuth = async function(){
    var acces = window.RocyAcces || {};

    if(!acces.connecte){
      location.href = "connexion.html";
      return;
    }

    var client = obtenirClientSupabase();

    if(!client || !client.auth){
      alert("La connexion Supabase est indisponible. Réessayez.");
      return;
    }

    var confirmation = confirm(
      "Voulez-vous vraiment vous déconnecter ?"
    );

    if(!confirmation) return;

    try{
      if(client.rpc){
        try{
          await client.rpc("rocy_enregistrer_log",{
            p_action:"deconnexion",
            p_page:window.location.pathname || "/"
          });
        }catch(logError){
          console.warn("Journal de déconnexion non enregistré :",logError);
        }
      }
      var resultat = await client.auth.signOut();

      if(resultat && resultat.error){
        throw resultat.error;
      }

      window.RocyAcces = etatVisiteur();
      window.majMenu();

      [
        "email_user",
        "user_id",
        "role_user",
        "rocy_role",
        "nom_user",
        "telephone_user",
        "ville_user",
        "statut_user"
      ].forEach(function(k){
        localStorage.removeItem(k);
      });

      location.href = "index.html";

    }catch(e){
      console.error(
        "Erreur de déconnexion Supabase :",
        e
      );

      alert("La déconnexion a échoué. Réessayez.");
    }
  };

  // Fermer la liste des langues en cliquant ailleurs.
  document.addEventListener("click",function(e){
    if(!e.target.closest("#langBox")&&!e.target.closest(".langBtn")){
      var l=document.getElementById("langBox");if(l)l.style.display="none";
      var b=document.querySelector("#menuBox .menuLangBtn")||document.querySelector("#rocyHeader .langBtn");if(b)b.setAttribute("aria-expanded","false");
    }
  });
  document.addEventListener("keydown",function(e){
    if(e.key!=="Escape")return;
    var l=document.getElementById("langBox");
    if(l&&l.style.display==="block"){l.style.display="none";var lb=document.querySelector("#menuBox .menuLangBtn")||document.querySelector("#rocyHeader .langBtn");if(lb){lb.setAttribute("aria-expanded","false");lb.focus();}return;}
    var m=document.getElementById("menuBox");if(m&&m.classList.contains("open"))window.fermerMenu();
  });

  // ========== TRACES TECHNIQUES ROCYINTER ==========
  function installerTracesTechniques(){
    if(window.__rocyTraceHandlersInstalled) return;
    window.__rocyTraceHandlersInstalled = true;

    function nettoyerTexteTrace(value){
      return String(value == null ? "" : value)
        .replace(/Bearer\\s+[A-Za-z0-9._~+/=-]+/gi,"Bearer [masqué]")
        .replace(/(access_token|refresh_token|apikey|api_key|password|mot_de_passe)=([^&\\s]+)/gi,"$1=[masqué]")
        .slice(0,1200);
    }
    function nettoyerDetailsTrace(value,depth){
      depth=depth||0;
      if(depth>3)return "[profondeur limitée]";
      if(value===null||value===undefined)return value;
      if(typeof value==="string")return nettoyerTexteTrace(value).slice(0,500);
      if(typeof value==="number"||typeof value==="boolean")return value;
      if(Array.isArray(value))return value.slice(0,15).map(function(v){return nettoyerDetailsTrace(v,depth+1);});
      if(typeof value==="object"){
        var out={},keys=Object.keys(value).slice(0,30);
        keys.forEach(function(key){
          if(/token|secret|password|mot.?de.?passe|authorization|apikey|api.?key|cookie|email|telephone|phone/i.test(key)){
            out[key]="[masqué]";
          }else{
            out[key]=nettoyerDetailsTrace(value[key],depth+1);
          }
        });
        return out;
      }
      return String(value).slice(0,200);
    }
    function urlTraceSecurisee(value){
      try{
        var u=new URL(String(value||""),window.location.origin);
        return (u.origin===window.location.origin?u.pathname:u.origin+u.pathname).slice(0,300);
      }catch(e){return String(value||"").split("?")[0].slice(0,300);}
    }

    window.RocyEnregistrerTrace = async function(niveau,type,message,details){
      try{
        var client = obtenirClientSupabase();
        if(!client || !client.rpc || !client.auth) return;
        var sessionResult = await client.auth.getSession();
        if(sessionResult.error || !sessionResult.data || !sessionResult.data.session) return;
        var result = await client.rpc("rocy_enregistrer_trace",{
          p_niveau: niveau || "error",
          p_type_evenement: type || "diagnostic",
          p_source: window.location.pathname || "/",
          p_message: nettoyerTexteTrace(message || "Erreur technique"),
          p_details: nettoyerDetailsTrace(details && typeof details === "object" ? details : {}),
          p_request_id: null
        });
        if(result && result.error) console.warn("Trace technique non enregistrée :",result.error.message);
      }catch(e){
        console.warn("Trace technique indisponible :",e && e.message ? e.message : e);
      }
    };

    window.addEventListener("error",function(event){
      if(event && event.message){
        window.RocyEnregistrerTrace("error","js_error",event.message,{
          fichier:urlTraceSecurisee(event.filename),
          ligne:Number(event.lineno || 0),
          colonne:Number(event.colno || 0)
        });
        return;
      }
      var target=event&&event.target;
      if(target&&target!==window&&(target.src||target.href)){
        window.RocyEnregistrerTrace("warning","network_error","Ressource impossible à charger",{
          ressource:urlTraceSecurisee(target.src||target.href),
          element:String(target.tagName||"").slice(0,20)
        });
      }
    },true);

    window.addEventListener("unhandledrejection",function(event){
      var reason = event && event.reason;
      var message = reason && reason.message ? reason.message : String(reason || "Promesse rejetée sans détail");
      window.RocyEnregistrerTrace("error","unhandled_rejection",message,{});
    });

    window.addEventListener("offline",function(){
      window.RocyEnregistrerTrace("warning","network_error","Connexion réseau perdue",{etat_navigateur:"offline"});
    });

    if(!window.__rocyFetchTraceInstalled&&window.fetch){
      window.__rocyFetchTraceInstalled=true;
      var fetchOriginal=window.fetch;
      window.fetch=function(){
        var args=arguments;
        var url=typeof args[0]==="string"?args[0]:(args[0]&&args[0].url)||"";
        var urlSafe=urlTraceSecurisee(url);
        if(urlSafe.indexOf("/rest/v1/rpc/rocy_enregistrer_trace")!==-1)return fetchOriginal.apply(this,args);
        return fetchOriginal.apply(this,args).then(function(response){
          if(response&&response.status>=500){
            window.RocyEnregistrerTrace("error","network_error","Le serveur a répondu avec une erreur HTTP",{
              ressource:urlSafe,http_status:Number(response.status)
            });
          }
          return response;
        },function(error){
          window.RocyEnregistrerTrace("error","network_error",error&&error.message?error.message:"Échec de connexion réseau",{
            ressource:urlSafe
          });
          throw error;
        });
      };
    }
  }

  installerTracesTechniques();

  // ========== 9. INITIALISATION ROBUSTE ==========

  function installerVisionneuseImages(){
    if(window.__rocyImageViewerInstalled)return;
    window.__rocyImageViewerInstalled=true;
    var style=document.createElement("style");
    style.textContent="#rocyImageViewer{position:fixed;inset:0;z-index:1000000;background:rgba(5,10,18,.94);display:none;align-items:center;justify-content:center;padding:64px 16px 76px}#rocyImageViewer.open{display:flex}#rocyImageViewer img{max-width:100%;max-height:100%;object-fit:contain;transform:scale(var(--rocy-zoom,1));transform-origin:center;transition:transform .12s ease;cursor:grab;user-select:none}#rocyImageViewer .rv-close,#rocyImageViewer .rv-zoom{position:absolute;border:0;border-radius:50%;background:#fff;color:#101c2c;font-size:22px;font-weight:800;width:44px;height:44px;cursor:pointer}#rocyImageViewer .rv-close{top:14px;right:14px}#rocyImageViewer .rv-controls{position:absolute;bottom:16px;display:flex;gap:12px}#rocyImageViewer .rv-caption{position:absolute;top:20px;left:16px;color:#fff;font:600 13px Arial}#rocyImageViewer .rv-zoom{position:static}#rocyImageViewer .rv-hint{position:absolute;bottom:70px;color:#fff;font:12px Arial;opacity:.8}";
    document.head.appendChild(style);
    var viewer=document.createElement("div");
    viewer.id="rocyImageViewer";viewer.setAttribute("role","dialog");viewer.setAttribute("aria-modal","true");viewer.setAttribute("aria-label","Visionneuse d’image");
    viewer.innerHTML='<button class="rv-close" type="button" aria-label="Fermer">×</button><div class="rv-caption">Aperçu de l’image</div><img alt="Image agrandie"><div class="rv-hint">Utilisez + et − pour zoomer, ou la molette.</div><div class="rv-controls"><button class="rv-zoom" type="button" data-zoom="out">−</button><button class="rv-zoom" type="button" data-zoom="reset">100 %</button><button class="rv-zoom" type="button" data-zoom="in">+</button></div>';
    document.body.appendChild(viewer);
    var image=viewer.querySelector("img"),scale=1;
    function apply(){image.style.setProperty("--rocy-zoom",scale);viewer.querySelector('[data-zoom="reset"]').textContent=Math.round(scale*100)+" %";}
    function close(){viewer.classList.remove("open");image.removeAttribute("src");scale=1;apply();}
    function zoom(delta){scale=Math.max(1,Math.min(5,scale+delta));apply();}
    viewer.querySelector(".rv-close").addEventListener("click",close);
    viewer.addEventListener("click",function(e){if(e.target===viewer)close();});
    viewer.querySelectorAll("[data-zoom]").forEach(function(b){b.addEventListener("click",function(){var v=b.dataset.zoom;if(v==="in")zoom(.25);else if(v==="out")zoom(-.25);else{scale=1;apply();}});});
    viewer.addEventListener("wheel",function(e){e.preventDefault();zoom(e.deltaY<0?.2:-.2);},{passive:false});
    document.addEventListener("keydown",function(e){if(e.key==="Escape"&&viewer.classList.contains("open"))close();});
    document.addEventListener("click",function(e){
      var target=e.target;
      if(!target||target.tagName!=="IMG"||target.closest("#rocyImageViewer")||target.dataset.noZoom==="true"||target.closest("a,button,[data-no-image-zoom]"))return;
      var src=target.currentSrc||target.src;if(!src)return;
      e.preventDefault();e.stopPropagation();
      image.src=src;image.alt=target.alt||"Image agrandie";scale=1;apply();viewer.classList.add("open");
    },true);
  }

  function initialiserRocy(){
    if(!document.body) return;

    try{
      installerVisionneuseImages();
      installerCSS();
      installerDesignSystem();
      appliquerLangueDocument(window.LANGUE_ACTUELLE);
      window.RocyInjecterEntetePied();
      installerObservateurTraduction();

      var themeEnregistre = "light";
      try{ themeEnregistre = localStorage.getItem("rocy_theme") || "light"; }catch(e){}
      appliquerThemeRocy(themeEnregistre);

      window.RocyRestaurerDevise();
      window.RocyAfficherTaux();
      window.majMenu();

      var saved = localStorage.getItem("rocy_lang");

      if(saved && window.NOMS_LANG[saved]){
        window.LANGUE_ACTUELLE = saved;
        window.LANGUE = saved;

        var ll = document.getElementById("langLabel");

        if(ll){
          ll.innerText =
            window.NOMS_LANG[saved] || "Français";
        }

        document.querySelectorAll("#langBox [data-lang]").forEach(function(option){var active=option.getAttribute("data-lang")===saved;option.setAttribute("aria-pressed",active?"true":"false");var check=option.querySelector(".lang-check");if(check)check.textContent=active?"✓":"";});
        window.traduireTouteLaPage();
      }

      if(typeof window.RocyChargerTauxLive === "function"){
        window.RocyChargerTauxLive();
      }

      // Pas de menu Supabase sur connexion/inscription.
      if(!estPageAuth()){
        obtenirClientSupabase();
        installerEcouteAuth();
        window.RocyActualiserAcces();
      }

    }catch(e){
      console.error(
        "Erreur initialisation ROCYINTER :",
        e
      );
    }
  }

  if(document.readyState === "loading"){
    document.addEventListener(
      "DOMContentLoaded",
      initialiserRocy,
      {once:true}
    );
  }else{
    initialiserRocy();
  }

  // Deuxième vérification si un autre script modifie le body.
  setTimeout(function(){
    if(!document.getElementById("rocyHeader")){
      initialiserRocy();
    }else if(!estPageAuth() &&
             !window.RocyAcces.charge){
      window.RocyActualiserAcces();
    }
  },1000);

  // Réagir aux changements de devise.
  document.addEventListener("rocy_devise_change",function(){
    window.RocyConvertirPrixPage();
  });

})();
