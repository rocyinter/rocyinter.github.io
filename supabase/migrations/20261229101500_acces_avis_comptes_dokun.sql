-- Alignement des accès aux évaluations, comptes et récompenses Dɔ̀kùn.
CREATE OR REPLACE FUNCTION public.rocy_configuration_permissions_collaborateur()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
select jsonb_build_object(
 'permissions_autorisees',jsonb_build_array(
  'produits.lire','produits.valider','produits.refuser','produits.signaler','avis.lire',
  'commandes.lire','commandes.modifier','livraisons.lire','livraisons.modifier',
  'paiements.lire','commissions.lire','fonds.lire','retraits.lire','retraits.modifier',
  'retraits.refuser','retraits.declarer_paiement_manuel','retraits.preuves.lire',
  'remboursements.traiter','journal_financier.lire','messages.lire','messages.repondre',
  'reclamations.lire','reclamations.traiter','litiges.lire','litiges.traiter','litiges.instruire',
  'avantages.lire','avantages.attribuer','paiements.verifier','kyc.gerer','telephones.verifier',
  'gestion_publicites','dokun.recompenses'
 ),
 'permissions_par_role',jsonb_build_object(
  'gestionnaire_annonces',jsonb_build_object(
   'produits.lire',true,'produits.valider',true,'produits.refuser',true,'produits.signaler',true,
   'dokun.recompenses',true
  ),
  'gestionnaire_commandes',jsonb_build_object(
   'commandes.lire',true,'commandes.modifier',true,'livraisons.lire',true,'livraisons.modifier',true
  ),
  'gestionnaire_financier',jsonb_build_object(
   'paiements.lire',true,'commissions.lire',true,'fonds.lire',true,'retraits.lire',true,
   'retraits.modifier',true,'retraits.refuser',true,'retraits.declarer_paiement_manuel',true,
   'retraits.preuves.lire',true,'journal_financier.lire',true,'remboursements.traiter',true,
   'litiges.lire',true,'litiges.traiter',true,'avantages.lire',true,'avantages.attribuer',true,
   'paiements.verifier',true,'kyc.gerer',true,'telephones.verifier',true,
   'avis.lire',true,'dokun.recompenses',true
  ),
  'service_client',jsonb_build_object(
   'messages.lire',true,'messages.repondre',true,'reclamations.lire',true,'reclamations.traiter',true,
   'litiges.lire',true,'litiges.instruire',true,'avantages.lire',true,
   'kyc.gerer',true,'telephones.verifier',true,'avis.lire',true,'dokun.recompenses',true
  ),
  'gestionnaire_dokun',jsonb_build_object('dokun.recompenses',true)
 )
);
$function$;
