-- ROCYINTER : un compte Particulier ou Entreprise peut acheter et vendre.
-- Les identifiants acheteur_id / vendeur_id restent les rôles d'une commande,
-- pas des rôles exclusifs du compte. Les contrôles de propriété, KYC, PRO,
-- quotas, modération et blocage restent applicables.

UPDATE public.profils
SET role = 'vendeur'
WHERE role = 'acheteur';

ALTER TABLE public.profils
  ALTER COLUMN role SET DEFAULT 'vendeur';

ALTER TABLE public.profils
  DROP CONSTRAINT IF EXISTS profils_acheteur_particulier_check;

ALTER TABLE public.profils
  DROP CONSTRAINT IF EXISTS profils_role_check;

ALTER TABLE public.profils
  ADD CONSTRAINT profils_role_check
  CHECK (role = ANY (ARRAY['vendeur'::text, 'admin'::text]));

DO $migration$
DECLARE
  v_def text;
  v_new text;
BEGIN
  -- À l'insertion, tout compte ordinaire reçoit le rôle technique commun vendeur.
  v_def := pg_get_functiondef('public.rocy_securiser_creation_profil()'::regprocedure);
  v_new := replace(v_def, 'new.role:=coalesce(new.role,''acheteur'');', 'new.role:=''vendeur'';');
  v_new := replace(v_new, 'if new.role not in (''acheteur'',''vendeur'') then raise exception ''Le rôle initial doit être acheteur ou vendeur.''; end if;', '');
  v_new := replace(v_new, ' or (new.role=''acheteur'' and new.type_vendeur<>''particulier'')', '');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture du déclencheur de profil non appliquée.'; END IF;
  EXECUTE v_new;

  -- Les vues de stories identifient un utilisateur, jamais un acheteur/vendeur exclusif.
  v_def := pg_get_functiondef('public.rocy_story_mes_vues(uuid)'::regprocedure);
  v_new := replace(v_def,
    'CASE WHEN lower(COALESCE(p.role,''''))=''vendeur'' OR lower(COALESCE(p.type_compte,''''))=''vendeur'' THEN ''vendeur'' ELSE ''acheteur'' END,',
    '''utilisateur''::text,');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture des vues stories non appliquée.'; END IF;
  EXECUTE v_new;

  -- La publication de stories dépend du PRO et des permissions admin, pas d'un rôle vendeur.
  v_def := pg_get_functiondef('public.rocy_story_peut_publier()'::regprocedure);
  v_new := replace(v_def, 'RETURN a->>''role''=''vendeur'' AND public.rocy_pro_est_actif(auth.uid());',
                         'RETURN public.rocy_pro_est_actif(auth.uid());');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture de la permission stories non appliquée.'; END IF;
  EXECUTE v_new;

  -- Quota gratuit : le profil et la propriété des produits font foi, pas le rôle.
  v_def := pg_get_functiondef('public.rocy_vendeur_choisir_produits_gratuits(bigint[])'::regprocedure);
  v_new := replace(v_def, 'IF NOT FOUND OR v_role <> ''vendeur'' THEN', 'IF NOT FOUND THEN');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture du quota produits non appliquée.'; END IF;
  EXECUTE v_new;

  -- Nouvelle soumission : le profil doit exister et l'annonce appartenir à l'utilisateur.
  v_def := pg_get_functiondef('public.rocy_vendeur_resoumettre_annonce(bigint)'::regprocedure);
  v_new := replace(v_def, 'IF NOT FOUND OR COALESCE(v_role,'''') NOT IN (''vendeur'',''admin'') THEN', 'IF NOT FOUND THEN');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture de la resoumission annonce non appliquée.'; END IF;
  EXECUTE v_new;

  -- Publication : tout profil non bloqué peut vendre, les quotas et PRO restent inchangés.
  v_def := pg_get_functiondef('public.rocy_publier_produit(text,bigint,text,text,text,text,text)'::regprocedure);
  v_new := replace(v_def, '  IF v_role NOT IN (''vendeur'',''admin'') THEN RAISE EXCEPTION ''Accès réservé aux vendeurs.''; END IF;' || chr(10), '');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture publication produit non appliquée.'; END IF;
  EXECUTE v_new;

  -- Modification : l'accès est vérifié par le profil et surtout la propriété du produit.
  v_def := pg_get_functiondef('public.rocy_modifier_produit(bigint,text,bigint,text,text,text,text,text)'::regprocedure);
  v_new := replace(v_def,
    '    IF v_role NOT IN (''vendeur'', ''admin'') THEN' || chr(10) ||
    '        RAISE EXCEPTION ''Accès réservé aux vendeurs.'';' || chr(10) ||
    '    END IF;',
    '    IF v_role IS NULL THEN' || chr(10) ||
    '        RAISE EXCEPTION ''Profil introuvable.'';' || chr(10) ||
    '    END IF;');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture modification produit non appliquée.'; END IF;
  EXECUTE v_new;

  -- Les informations commerciales proviennent du type de compte, pas du rôle historique.
  v_def := pg_get_functiondef('public.rocy_sync_identite_commerciale_produit()'::regprocedure);
  v_new := replace(v_def,
    'select case when p.role=''vendeur'' and p.type_vendeur=''entreprise'' then p.nom_entreprise else null end,' || chr(10) ||
    '           case when p.role=''vendeur'' then coalesce(p.type_vendeur,''particulier'') else ''particulier'' end',
    'select case when p.type_vendeur=''entreprise'' then p.nom_entreprise else null end,' || chr(10) ||
    '           coalesce(p.type_vendeur,''particulier'')');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture identité commerciale produit non appliquée.'; END IF;
  EXECUTE v_new;

  v_def := pg_get_functiondef('public.rocy_sync_identite_commerciale_profil()'::regprocedure);
  v_new := replace(v_def, 'if new.role=''vendeur'' then', 'if new.type_vendeur in (''particulier'',''entreprise'') then');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture synchronisation profil non appliquée.'; END IF;
  EXECUTE v_new;

  -- Les documents légaux sont réservés au type Entreprise, non à un rôle vendeur.
  v_def := pg_get_functiondef('public.rocy_entreprise_enregistrer_document(text,text,text,bigint)'::regprocedure);
  v_new := replace(v_def, 'where id=v_uid and role=''vendeur'' and type_vendeur=''entreprise'';',
                         'where id=v_uid and type_vendeur=''entreprise'';');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture dépôt documents entreprise non appliquée.'; END IF;
  EXECUTE v_new;

  -- Les retraits sont permis au compte commun uniquement après vérification KYC/type et solde.
  v_def := pg_get_functiondef('public.rocy_demander_retrait(numeric,text,text)'::regprocedure);
  v_new := replace(v_def,
    '    IF v_profil.role IS NULL OR v_profil.role NOT IN (''acheteur'', ''vendeur'') THEN' || chr(10) ||
    '        RAISE EXCEPTION ''Ce compte ne peut pas demander de retrait.'';' || chr(10) ||
    '    END IF;' || chr(10) || chr(10), '');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture retrait compte commun non appliquée.'; END IF;
  EXECUTE v_new;

  v_def := pg_get_functiondef('public.rocy_demander_verification_telephone()'::regprocedure);
  v_new := replace(v_def, '    AND role IN (''vendeur'', ''acheteur'')' || chr(10), '');
  v_new := replace(v_new, 'Cette demande est réservée aux comptes acheteurs et vendeurs.', 'Profil utilisateur introuvable.');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture vérification téléphone non appliquée.'; END IF;
  EXECUTE v_new;

  -- Boutique publique : l'existence et l'état du compte priment sur le rôle technique.
  v_def := pg_get_functiondef('public.rocy_boutique_publique(uuid)'::regprocedure);
  v_new := replace(v_def, '    AND pr.role = ''vendeur''' || chr(10), '');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture boutique publique non appliquée.'; END IF;
  EXECUTE v_new;

  -- Les outils administratifs PRO s'appliquent à tout profil ordinaire.
  v_def := pg_get_functiondef('public.rocy_admin_changer_abonnement(uuid,text)'::regprocedure);
  v_new := replace(v_def, '    AND role = ''vendeur''' || chr(10), '    AND role <> ''admin''' || chr(10));
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture gestion PRO non appliquée.'; END IF;
  EXECUTE v_new;

  -- Le filtre du répertoire admin porte désormais sur le type Particulier/Entreprise.
  v_def := pg_get_functiondef('public.rocy_admin_comptes_inscrits(integer,integer,text,text,text,text,text)'::regprocedure);
  v_new := replace(v_def,
    '      and (nullif(p_role,'''') is null or p_role=''tous'' or role=p_role)',
    '      and (nullif(p_role,'''') is null or p_role=''tous''' ||
    ' or (p_role=''admin'' and role=''admin'')' ||
    ' or (p_role=''particulier'' and role=''vendeur'' and type_vendeur=''particulier'')' ||
    ' or (p_role=''entreprise'' and role=''vendeur'' and type_vendeur=''entreprise'')' ||
    ' or (p_role=''vendeur'' and role=''vendeur''))');
  IF v_new = v_def THEN RAISE EXCEPTION 'Réécriture filtre répertoire admin non appliquée.'; END IF;
  EXECUTE v_new;
END;
$migration$;
