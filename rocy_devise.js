
// ===== ROCYINTER - ROCY_DEVISE.JS - V10 CORRIGE =====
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

  // Créer le client partagé dès le chargement du script.
  // Les scripts des pages s'exécutent parfois avant DOMContentLoaded.
  obtenirClientSupabase();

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

  function nomUtilisateurSupabase(user){
    if(!user) return "Visiteur";

    var metadata = user.user_metadata || {};

    return metadata.full_name ||
           metadata.name ||
           metadata.nom ||
           user.email ||
           "Utilisateur";
  }

  // ========== 1. CSS COMMUN ==========

  var css = `
  #rocyHeader{position:sticky;top:0;z-index:100;background:#111;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:10px 12px;width:100%;box-sizing:border-box}
  #rocyHeader a{color:#fff;text-decoration:none;font-weight:800;font-size:17px}
  #rocyHeader a .inter{color:#FFC107}
  .hr{display:flex;gap:6px;align-items:center}
  .langBtn,.menuBtn,.notifBtn{background:#fff;color:#000;border:none;height:32px;padding:0 10px;border-radius:8px;font-weight:600;font-size:11px;cursor:pointer;display:flex;align-items:center;gap:6px}
  .menuBtn{width:32px;padding:0;justify-content:center;font-size:17px;font-weight:900}
  .popMenu{display:none;position:fixed;top:56px;right:10px;background:#fff;color:#111;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.25);width:240px;z-index:1000;padding:8px}
  .popMenu button{display:block;width:100%;text-align:left;padding:11px 10px;border:none;background:none;cursor:pointer;font-size:15px;color:#111;border-radius:8px}
  #menuOverlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:1000}
  #menuBox{display:none;position:fixed;top:0;right:0;height:100%;width:85%;max-width:360px;background:#fff;color:#111;z-index:1001;flex-direction:column;padding:18px 16px 14px;overflow:auto;box-sizing:border-box}
  #menuBox.open{display:flex}
  #menuBox [hidden]{display:none!important}
  .menuHead b{font-size:22px;font-weight:900}
  #menuBox .inter{color:#FFC107}
  .menuBonjour{color:#666;font-size:14px;margin:6px 0 14px}
  #menuBox a,#menuBox .menuLink{display:block;padding:13px 4px;border-bottom:1px solid #eee;font-size:17px;color:#111;text-decoration:none;background:none;border:none;width:100%;text-align:left;cursor:pointer}
  #menuBox .rouge{color:#E40000;font-weight:700}
  #menuFermer{margin-top:auto;background:#000;color:#fff;border:none;padding:13px;border-radius:10px;font-weight:800;font-size:16px;cursor:pointer;width:100%}
  footer{background:#111;color:#fff;text-align:center;padding:10px 12px;font-size:9px;line-height:1.4;margin-top:8px;font-weight:500}
  footer a{color:#FFC107;text-decoration:none;font-weight:700;font-size:9px}
  footer p{margin:1px 0}
  @media(min-width:768px){#rocyHeader a{font-size:19px}}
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
    if(!document.getElementById("rocyDesignSystem")){
      var design = document.createElement("link");
      design.id = "rocyDesignSystem";
      design.rel = "stylesheet";
      design.href = "rocy_design_system.css?v=2";
      document.head.appendChild(design);
    }
  }

  function appliquerThemeRocy(theme){
    var choix = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-rocy-theme",choix);
    try{ localStorage.setItem("rocy_theme",choix); }catch(e){}
    var bouton = document.getElementById("rocyThemeToggle");
    if(bouton){
      bouton.textContent = choix === "dark" ? "☀️ Activer le mode clair" : "🌙 Activer le mode sombre";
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
          '<a href="index.html">ROCY<span class="inter">INTER</span></a>' +
          '<div class="hr">' +
          '<button type="button" class="langBtn" onclick="toggleLang(event)">' +
          '<span id="langLabel">Français</span> ⌄' +
          '</button></div>';
      }else{
        h.innerHTML =
          '<a href="index.html">ROCY<span class="inter">INTER</span></a>' +
          '<div class="hr">' +
          '<button type="button" class="notifBtn" onclick="rocyOuvrirNotifications()">🔔</button>' +
          '<button type="button" class="langBtn" onclick="toggleLang(event)">' +
          '<span id="langLabel">Français</span> ⌄' +
          '</button>' +
          '<button type="button" class="menuBtn" onclick="toggleMenu(event)">☰</button>' +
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
        b.innerHTML = '<span id="langLabel">Français</span> ⌄';
        hr.appendChild(b);
      }
    }else{
      var zone = h.querySelector(".hr");

      if(zone && !zone.querySelector(".notifBtn")){
        var n = document.createElement("button");
        n.type = "button";
        n.className = "notifBtn";
        n.setAttribute("onclick","rocyOuvrirMessages()");
        n.textContent = "🔔";
        zone.insertBefore(n,zone.firstChild);
      }

      if(zone && !zone.querySelector(".langBtn")){
        var lb = document.createElement("button");
        lb.type = "button";
        lb.className = "langBtn";
        lb.setAttribute("onclick","toggleLang(event)");
        lb.innerHTML = '<span id="langLabel">Français</span> ⌄';
        zone.appendChild(lb);
      }

      if(zone && !zone.querySelector(".menuBtn")){
        var mb = document.createElement("button");
        mb.type = "button";
        mb.className = "menuBtn";
        mb.setAttribute("onclick","toggleMenu(event)");
        mb.textContent = "☰";
        zone.appendChild(mb);
      }
    }

    // Menu des langues.
    if(!document.getElementById("langBox")){
      var langBox = document.createElement("div");
      langBox.id = "langBox";
      langBox.className = "popMenu";

      langBox.innerHTML =
        '<button onclick="changerLangue(\'fr\')">Français</button>' +
        '<button onclick="changerLangue(\'en\')">English</button>' +
        '<button onclick="changerLangue(\'es\')">Español</button>' +
        '<button onclick="changerLangue(\'pt\')">Português</button>' +
        '<button onclick="changerLangue(\'de\')">Deutsch</button>' +
        '<button onclick="changerLangue(\'ar\')">العربية</button>' +
        '<button onclick="changerLangue(\'yo\')">Yoruba</button>';

      document.body.appendChild(langBox);
    }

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

      menu.innerHTML =
        '<div class="menuHead"><b>ROCY <span class="inter">INTER</span></b></div>' +
        '<div class="menuBonjour" id="menuBonjour">Vérification de la session...</div>' +
        '<button type="button" class="menuLink" id="rocyThemeToggle" onclick="window.RocyBasculerTheme()" data-original="Activer le mode sombre">🌙 Activer le mode sombre</button>' +

        '<a href="index.html" data-original="Accueil" data-menu="accueil">Accueil</a>' +

        '<a href="messages.html" data-original="💬 Messages" data-menu="messages">💬 Messages</a>' +

        '<a href="notifications.html" data-original="🔔 Notifications" data-menu="notifications">🔔 Notifications</a>' +

        '<a href="publier.html" data-original="Publier un produit" data-menu="publier">Publier un produit</a>' +

        '<a href="vendeur.html" data-original="Tableau Vendeur" data-menu="vendeur">Tableau Vendeur</a>' +

        '<a href="acheteur.html" data-original="Tableau Acheteur" data-menu="acheteur">Tableau Acheteur</a>' +

        '<a href="admin.html" data-original="Tableau Admin" data-menu="admin">Tableau Admin</a>' +

        '<a href="collaborateurs.html" data-original="Espace collaborateur" data-menu="collaborateur">Espace collaborateur</a>' +

        '<a href="finances.html" data-original="Espace financier" data-menu="finances">Espace financier</a>' +

        '<a href="litiges.html" data-original="Espace litiges" data-menu="litiges">Espace litiges</a>' +

        '<a href="profil.html" data-original="Profil" data-menu="profil">Profil</a>' +

        '<a href="conditions.html" data-original="Conditions" data-menu="conditions">Conditions</a>' +

        '<a href="contact.html" data-original="Contact" data-menu="contact">Contact</a>' +

        '<a href="apropos.html" data-original="À Propos" data-menu="apropos">À Propos</a>' +

        '<button class="menuLink rouge" id="btnAuth" onclick="gererAuth()" data-original="Connecter">Connecter</button>' +

        '<button id="menuFermer" onclick="fermerMenu()" data-original="Fermer ✕">Fermer ✕</button>';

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

    // Pied de page.
    if(!document.querySelector("footer")){
      var f = document.createElement("footer");

      f.innerHTML =
        '<p>Email : <a href="mailto:rocyinter@gmail.com">rocyinter@gmail.com</a> ' +
        '&nbsp;|&nbsp; Tél : ' +
        '<a href="tel:+2290148270448">+229 01 48 27 04 48</a> / ' +
        '<a href="tel:+2290191478460">01 91 47 84 60</a> ' +
        '&nbsp;|&nbsp; Rocyinter@2026</p>';

      document.body.appendChild(f);
    }
  };

  // ========== 3. CONVERTISSEUR V4 - CONSERVE ==========

  window.RocyTaux = {
    XOF:1,
    EUR:0.0015,
    USD:0.0017,
    NGN:2.55,
    GHS:0.021,
    GBP:0.0013
  };

  window.RocySymboles = {
    XOF:" F CFA",
    EUR:" €",
    USD:" $",
    NGN:" ₦",
    GHS:" GH₵",
    GBP:" £"
  };

  window.RocyTauxDateTxt = "";

  try{
    var s = JSON.parse(localStorage.getItem("rocy_taux")||"null");

    if(s && s.rates){
      window.RocyTaux = s.rates;
      window.RocyTauxDateTxt = s.dateTxt||"";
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
    var t = window.RocyTaux[dev] || 1;
    var v = Number(fcfa||0) * t;
    var sym = window.RocySymboles[dev] || "";

    if(dev === "XOF"){
      return Math.round(v).toLocaleString("fr-FR") + sym;
    }

    return v.toLocaleString("fr-FR",{
      minimumFractionDigits:2,
      maximumFractionDigits:2
    }) + sym;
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
        info.textContent =
          "Taux du " + (window.RocyTauxDateTxt || "jour") + " • Base FCFA";
      }else{
        info.textContent =
          "Taux live du " + (window.RocyTauxDateTxt || "jour") +
          " • 1 FCFA = " + window.RocyTaux[dev] + " " + dev;
      }
    }

    var info2 = document.getElementById("tauxInfoProfil");

    if(info2){
      var dev2 = window.RocyDevise();

      if(dev2 === "XOF"){
        info2.textContent = "Devise : FCFA - pas de conversion";
      }else{
        info2.textContent =
          "Taux live : 1 FCFA = " + window.RocyTaux[dev2] +
          " " + dev2 + " - Affichage en " + dev2;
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
    try{
      var res = await fetch("https://open.er-api.com/v6/latest/XOF");
      var data = await res.json();

      if(data && data.rates){
        window.RocyTaux = {
          XOF:1,
          EUR:data.rates.EUR,
          USD:data.rates.USD,
          NGN:data.rates.NGN,
          GHS:data.rates.GHS,
          GBP:data.rates.GBP
        };

        window.rocy_taux = window.RocyTaux;
        window.taux = window.RocyTaux;

        var d = new Date();

        window.RocyTauxDateTxt =
          d.toLocaleDateString("fr-FR") + " à " +
          d.toLocaleTimeString("fr-FR",{
            hour:"2-digit",
            minute:"2-digit"
          });

        localStorage.setItem("rocy_taux",JSON.stringify({
          rates:window.RocyTaux,
          dateTxt:window.RocyTauxDateTxt,
          ts:Date.now()
        }));
      }
    }catch(e){}

    window.RocyConvertirPrixPage();
  };

  window.chargerTauxLive = window.RocyChargerTauxLive;
  window.chargerTaux = window.RocyChargerTauxLive;
  window.chargerTauxInstantT = window.RocyChargerTauxLive;

  window.majTexteCommission =
    window.majTexteCommission || function(){};

  // ========== 4. TRADUCTION AUTO PARTOUT ==========

  window.LANGUE_ACTUELLE =
    localStorage.getItem("rocy_lang") || "fr";

  window.LANGUE = window.LANGUE_ACTUELLE;

  window.NOMS_LANG = {
    fr:"Français",
    en:"English",
    es:"Español",
    pt:"Português",
    de:"Deutsch",
    ar:"العربية",
    yo:"Yoruba"
  };

  // Synchroniser la langue et le sens de lecture du document.
  function appliquerLangueDocument(langue){
    var code = window.NOMS_LANG && window.NOMS_LANG[langue] ? langue : "fr";
    document.documentElement.lang = code;
    document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
    document.documentElement.setAttribute("data-rocy-lang",code);
  }

  window.cacheTraduction = {};

  try{
    window.cacheTraduction =
      JSON.parse(localStorage.getItem("rocy_trad_cache")||"{}");
  }catch(e){
    window.cacheTraduction = {};
  }

  window.sauverCacheTrad = function(){
    try{
      localStorage.setItem(
        "rocy_trad_cache",
        JSON.stringify(window.cacheTraduction)
      );
    }catch(e){}
  };

  window.traduireAuto = async function(texte,langueCible){
    if(!texte || !texte.trim()) return texte;
    if(langueCible === "fr") return texte;

    var cle = langueCible + "||" + texte;

    if(window.cacheTraduction[cle]){
      return window.cacheTraduction[cle];
    }

    try{
      var url =
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl=fr&tl=" +
        langueCible + "&dt=t&q=" + encodeURIComponent(texte);

      var r = await fetch(url);
      var j = await r.json();
      var trad = "";

      if(j && j[0]){
        for(var i=0;i<j[0].length;i++){
          trad += j[0][i][0];
        }
      }

      if(!trad) trad = texte;

      trad = trad
        .replace(/Rocy Inter/gi,"ROCY INTER")
        .replace(/Rocyinter/gi,"ROCY INTER");

      window.cacheTraduction[cle] = trad;
      window.sauverCacheTrad();

      return trad;
    }catch(e){
      return texte;
    }
  };

  window.traduireTouteLaPage = function(){
    if(window.LANGUE_ACTUELLE === "fr"){
      document.querySelectorAll("[data-original]").forEach(function(el){
        el.textContent = el.getAttribute("data-original");
      });

      document.querySelectorAll("[data-ph-original]").forEach(function(el){
        el.placeholder = el.getAttribute("data-ph-original");
      });

      return;
    }

    var els = document.querySelectorAll("[data-original]");

    els.forEach(function(el,idx){
      setTimeout(function(){
        window.traduireAuto(
          el.getAttribute("data-original"),
          window.LANGUE_ACTUELLE
        ).then(function(t){
          if(el.isConnected) el.textContent = t;
        });
      },100 + idx*100);
    });

    document.querySelectorAll("[data-ph-original]").forEach(function(el,idx){
      setTimeout(function(){
        window.traduireAuto(
          el.getAttribute("data-ph-original"),
          window.LANGUE_ACTUELLE
        ).then(function(t){
          if(el.isConnected) el.placeholder = t;
        });
      },100 + idx*100);
    });
  };

  window.traduireProduitsAffiches = window.traduireTouteLaPage;

  window.changerLangue = function(v){
    if(!window.NOMS_LANG[v]) return;

    window.LANGUE_ACTUELLE = v;
    window.LANGUE = v;
    appliquerLangueDocument(v);

    localStorage.setItem("rocy_lang",v);

    var box = document.getElementById("langBox");
    if(box) box.style.display = "none";

    var ll = document.getElementById("langLabel");
    if(ll) ll.innerText = window.NOMS_LANG[v] || "Français";

    window.fermerMenu();
    window.traduireTouteLaPage();

    if(typeof window.RocyChargerTauxLive === "function"){
      window.RocyChargerTauxLive();
    }
  };

  // ========== 5. MENU / LANGUE / AUTH SUPABASE ==========

  window.toggleLang = function(e){
    if(e) e.stopPropagation();

    var b = document.getElementById("langBox");
    window.fermerMenu();

    if(b){
      b.style.display =
        (b.style.display === "block") ? "none" : "block";
    }
  };

  window.toggleMenu = function(e){
    if(estPageAuth()) return;
    if(e) e.stopPropagation();

    var m = document.getElementById("menuBox");
    var o = document.getElementById("menuOverlay");
    var l = document.getElementById("langBox");

    if(l) l.style.display = "none";
    if(!m) return;

    if(m.classList.contains("open")){
      window.fermerMenu();
    }else{
      m.classList.add("open");

      if(o) o.style.display = "block";

      window.majMenu();

      // Actualiser les accès au moment de l'ouverture
      // du menu, sans lancer une deuxième requête concurrente.
      window.RocyActualiserAcces();
    }
  };

  window.fermerMenu = function(){
    var m = document.getElementById("menuBox");
    var o = document.getElementById("menuOverlay");

    if(m) m.classList.remove("open");
    if(o) o.style.display = "none";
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

    var roleProfil = acces.role_profil || "visiteur";
    var principal = acces.est_admin_principal === true;

    var bj = document.getElementById("menuBonjour");

    if(bj){
      if(!connecte){
        bj.innerText = acces.charge
          ? "Bonjour, Visiteur"
          : "Vérification de la session...";
      }else if(acces.compte_bloque === true){
        bj.innerText = "Compte bloqué — accès limité";
      }else if(!actif){
        bj.innerText = "Compte collaborateur désactivé";
      }else{
        bj.innerText =
          "Bonjour, " + nomUtilisateurSupabase(acces.user) +
          " (" + roleProfil + ")";
      }
    }

    // Liens publics.
    afficherLienMenu("accueil",true);
    afficherLienMenu("conditions",true);
    afficherLienMenu("contact",true);
    afficherLienMenu("apropos",true);

    // Masquer tous les liens privés par défaut.
    afficherLienMenu("messages",false);
    afficherLienMenu("notifications",false);
    afficherLienMenu("publier",false);
    afficherLienMenu("vendeur",false);
    afficherLienMenu("acheteur",false);
    afficherLienMenu("admin",false);
    afficherLienMenu("collaborateur",false);
    afficherLienMenu("finances",false);
    afficherLienMenu("litiges",false);
    afficherLienMenu("profil",false);

    if(connecte){
      afficherLienMenu("profil",true);
      afficherLienMenu("notifications",true);
      if(roleProfil === "acheteur"){
        afficherLienMenu("acheteur",true);
        afficherLienMenu("messages",true);
      }
      if(roleProfil === "vendeur"){
        afficherLienMenu("vendeur",true);
        afficherLienMenu("messages",true);
        if(actif) afficherLienMenu("publier",true);
      }
      if(actif && principal){
        afficherLienMenu("messages",true);
        afficherLienMenu("publier",true);
        afficherLienMenu("vendeur",true);
        afficherLienMenu("acheteur",true);
        afficherLienMenu("admin",true);
        afficherLienMenu("collaborateur",true);
        afficherLienMenu("litiges",true);
        afficherLienMenu("profil",true);
      }
      if(actif && !principal && aAuMoinsUnePermission()){
        afficherLienMenu("collaborateur",true);
        if([
          "retraits.lire",
          "retraits.refuser",
          "retraits.declarer_paiement_manuel",
          "retraits.preuves.lire",
          "journal_financier.lire",
          "paiements.lire",
          "commissions.lire",
          "fonds.lire"
        ].some(possedePermission)){
          afficherLienMenu("finances",true);
        afficherLienMenu("litiges",true);
        }
        if(possedePermission("messages.lire") || possedePermission("messages.repondre")){
          afficherLienMenu("messages",true);
        }
        if(["litiges.lire","litiges.instruire","litiges.traiter"].some(possedePermission)){
          afficherLienMenu("litiges",true);
        }
      }
    }
    var b = document.getElementById("btnAuth");

    if(b){
      b.textContent = connecte ? "Déconnecter" : "Connecter";

      b.setAttribute(
        "data-original",
        connecte ? "Déconnecter" : "Connecter"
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
        // Le rôle acheteur/vendeur reste distinct du rôle
        // de collaborateur renvoyé par le RPC.
        var roleProfil = "utilisateur";

        etape = "profils";

        try{
          var profilResult = await client
            .from("profils")
            .select("role")
            .eq("id",user.id)
            .maybeSingle();

          if(profilResult.error){
            console.warn(
              "ROCYINTER : lecture du rôle du profil impossible.",
              profilResult.error
            );
          }else if(
            profilResult.data &&
            profilResult.data.role
          ){
            roleProfil = profilResult.data.role;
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
            "litiges.instruire":true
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
          actif:compteActif,
          compte_bloque:compteBloque,
          est_admin_principal:estPrincipal,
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
    if(!e.target.closest("#langBox") &&
       !e.target.closest(".langBtn")){
      var l = document.getElementById("langBox");
      if(l) l.style.display = "none";
    }
  });

  // ========== TRACES TECHNIQUES ROCYINTER ==========
  function installerTracesTechniques(){
    if(window.__rocyTraceHandlersInstalled) return;
    window.__rocyTraceHandlersInstalled = true;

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
          p_message: String(message || "Erreur technique").slice(0,1200),
          p_details: details && typeof details === "object" ? details : {},
          p_request_id: null
        });
        if(result && result.error) console.warn("Trace technique non enregistrée :",result.error.message);
      }catch(e){
        console.warn("Trace technique indisponible :",e && e.message ? e.message : e);
      }
    };

    window.addEventListener("error",function(event){
      if(!event || !event.message) return;
      window.RocyEnregistrerTrace("error","js_error",event.message,{
        fichier:String(event.filename || "").slice(0,300),
        ligne:Number(event.lineno || 0),
        colonne:Number(event.colno || 0)
      });
    });

    window.addEventListener("unhandledrejection",function(event){
      var reason = event && event.reason;
      var message = reason && reason.message ? reason.message : String(reason || "Promesse rejetée sans détail");
      window.RocyEnregistrerTrace("error","unhandled_rejection",message,{});
    });
  }

  installerTracesTechniques();

  // ========== 9. INITIALISATION ROBUSTE ==========

  function initialiserRocy(){
    if(!document.body) return;

    try{
      installerCSS();
      installerDesignSystem();
      appliquerLangueDocument(window.LANGUE_ACTUELLE);
      window.RocyInjecterEntetePied();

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
