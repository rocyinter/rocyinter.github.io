// ===== ROCYINTER - COMMUN.JS V8 =====
// Couche de compatibilité commune.
// Le code central (Supabase, accès, journalisation, traces, menu, langues)
// appartient exclusivement à rocy_devise.js.
// Ce fichier est chargé après rocy_devise.js et ne réinstalle aucun écouteur,
// ne crée aucun client Supabase et n'écrit directement dans aucune table.

(function(){
  "use strict";

  if(window.__ROCY_COMMUN_V8_CHARGE) return;
  window.__ROCY_COMMUN_V8_CHARGE = true;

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
    version:"8",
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
})();
