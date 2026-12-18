CREATE OR REPLACE FUNCTION public.rocy_mes_acces()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
  v_role text;
  v_role_profil text;
  v_permissions jsonb := '{}'::jsonb;
  v_actif boolean := true;
  v_est_admin_principal boolean := false;
  v_compte_bloque boolean := true;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('connecte', false, 'permissions', '{}'::jsonb);
  END IF;

  v_est_admin_principal :=
    v_user_id = '70220846-67a5-4f26-ac18-59adf380d9a0'::uuid;

  SELECT p.role, COALESCE(p.compte_bloque, true)
  INTO v_role_profil, v_compte_bloque
  FROM public.profils p
  WHERE p.id = v_user_id;

  IF v_est_admin_principal THEN
    v_role := 'admin_principal';
    v_actif := true;
    v_permissions := jsonb_build_object(
      'produits.lire', true, 'produits.valider', true,
      'produits.refuser', true, 'produits.signaler', true,
      'commandes.lire', true, 'commandes.modifier', true,
      'livraisons.lire', true, 'livraisons.modifier', true,
      'paiements.lire', true, 'commissions.lire', true,
      'fonds.lire', true, 'retraits.lire', true,
      'retraits.modifier', true, 'retraits.refuser', true,
      'retraits.declarer_paiement_manuel', true,
      'retraits.preuves.lire', true, 'remboursements.traiter', true,
      'journal_financier.lire', true, 'messages.lire', true,
      'messages.repondre', true, 'reclamations.lire', true,
      'reclamations.traiter', true, 'litiges.lire', true,
      'litiges.traiter', true, 'litiges.instruire', true,
      'avantages.lire', true, 'avantages.attribuer', true,
      'paiements.verifier', true
    );
  ELSE
    SELECT c.role, c.permissions, c.actif
    INTO v_role, v_permissions, v_actif
    FROM public.rocy_collaborateurs c
    WHERE c.user_id = v_user_id;

    IF NOT FOUND THEN
      v_role := v_role_profil;
      v_permissions := '{}'::jsonb;
      v_actif := true;
    ELSIF NOT COALESCE(v_actif, false) THEN
      -- Collaborateur désactivé : restituer le rôle de profil
      -- sans supprimer son affectation ni ses permissions enregistrées.
      v_role := v_role_profil;
      v_permissions := '{}'::jsonb;
      v_actif := true;
    ELSE
      v_permissions := COALESCE(v_permissions, '{}'::jsonb);
    END IF;
  END IF;

  -- Un blocage global du compte reste prioritaire.
  IF v_compte_bloque AND NOT v_est_admin_principal THEN
    v_role := COALESCE(v_role_profil, 'utilisateur');
    v_actif := false;
    v_permissions := '{}'::jsonb;
  END IF;

  RETURN jsonb_build_object(
    'connecte', true,
    'user_id', v_user_id,
    'role', v_role,
    'actif', COALESCE(v_actif, false),
    'est_admin_principal', v_est_admin_principal,
    'compte_bloque', CASE WHEN v_est_admin_principal THEN false ELSE COALESCE(v_compte_bloque, true) END,
    'permissions', COALESCE(v_permissions, '{}'::jsonb)
  );
END;
$function$;