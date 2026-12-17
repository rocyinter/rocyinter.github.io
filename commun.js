// ===== ROCYINTER - COMMUN.JS V8 =====
// Collecteur central des erreurs techniques.
// Le client Supabase, les accès, le menu et les traductions restent gérés
// exclusivement par rocy_devise.js.
// Aucune écriture directe dans les tables : uniquement le RPC sécurisé.

(function(){
  "use strict";

  if(window.__ROCY_COMMUN_V8_CHARGE) return;
  window.__ROCY_COMMUN_V8_CHARGE = true;

  var derniereTrace = 0;
  var delaiMinimalTrace = 3000;

  function clientRocy(){
    var client = window.RocySupabase || window.supabaseClient;
    if(!client || !client.auth || typeof client.rpc !== "function") return null;
    return client;
  }

  function sourceSecurisee(source){
    try{
      if(!source) return window.location.pathname || "/";
      var url = new URL(source, window.location.origin);
      return (url.origin === window.location.origin ? url.pathname : url.origin)
        .slice(0,200);
    }catch(e){
      return (window.location.pathname || "/").slice(0,200);
    }
  }

  function identifiantRequete(){
    try{
      if(window.crypto && typeof window.crypto.randomUUID === "function"){
        return window.crypto.randomUUID();
      }
    }catch(e){}
    return "rocy-" + Date.now() + "-" + Math.random().toString(36).slice(2,10);
  }

  async function enregistrerTrace(niveau,type,message,source,details){
    var maintenant = Date.now();
    if(maintenant - derniereTrace < delaiMinimalTrace) return;
    derniereTrace = maintenant;

    try{
      var client = clientRocy();
      if(!client) return;

      var session = await client.auth.getSession();
      if(!session || session.error || !session.data || !session.data.session) return;

      var resultat = await client.rpc("rocy_enregistrer_trace",{
        p_niveau:niveau,
        p_type_evenement:type,
        p_source:sourceSecurisee(source),
        p_message:String(message || "Erreur technique").slice(0,1200),
        p_details:details && typeof details === "object" ? details : {},
        p_request_id:identifiantRequete()
      });

      if(resultat && resultat.error){
        console.warn("Trace technique ROCYINTER non enregistrée :",resultat.error.message);
      }
    }catch(e){
      // Ne jamais interrompre le fonctionnement de la page pour une trace.
      console.warn("Collecteur ROCYINTER indisponible :",e && e.message ? e.message : e);
    }
  }

  window.addEventListener("error",function(e){
    var cible = e && e.target && e.target !== window ? e.target : null;
    var message = e && e.message ? e.message : "Erreur de chargement d'une ressource";
    var source = e && e.filename ? e.filename : (cible && (cible.src || cible.href));
    enregistrerTrace("error","js_error",message,source,{
      ligne:Number(e && e.lineno) || null,
      colonne:Number(e && e.colno) || null,
      ressource:!!cible
    });
  },true);

  window.addEventListener("unhandledrejection",function(e){
    var raison = e && e.reason;
    var message = raison && typeof raison.message === "string"
      ? raison.message
      : "Promesse rejetée sans gestionnaire";
    enregistrerTrace("error","unhandled_rejection",message,window.location.pathname,{
      origine:"unhandledrejection"
    });
  });

  window.RocyCommun = {
    version:"8",
    enregistrerTrace:enregistrerTrace
  };
})();
