
import { createClient } from "jsr:@supabase/supabase-js@2";

// =====================================================
// CONFIGURATION ROCYINTER
// =====================================================

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get(
  "SUPABASE_SERVICE_ROLE_KEY"
)!;

const ADMIN_PRINCIPAL_ID =
  "70220846-67a5-4f26-ac18-59adf380d9a0";

// =====================================================
// CORS
// =====================================================

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

// =====================================================
// RÔLES OFFICIELS DES COLLABORATEURS
// =====================================================

const ROLES_AUTORISES = [
  "admin_secondaire",
  "gestionnaire_annonces",
  "gestionnaire_commandes",
  "gestionnaire_financier",
  "service_client",
];

// =====================================================
// Permissions et profils de rôles chargés depuis Supabase.
// =====================================================

// =====================================================
// RÉPONSES JSON
// =====================================================

function jsonResponse(
  status: number,
  body: Record<string, unknown>
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders,
  });
}

// =====================================================
// FONCTION PRINCIPALE
// =====================================================

Deno.serve(async (req: Request) => {
  let userIdCree: string | null = null;
  let profilCree = false;
  let collaborateurCree = false;
  let historiqueCree = false;

  try {
    // -------------------------------------------------
    // 1. GESTION CORS
    // -------------------------------------------------

    if (req.method === "OPTIONS") {
      return new Response("ok", {
        headers: corsHeaders,
      });
    }

    if (req.method !== "POST") {
      return jsonResponse(405, {
        success: false,
        message: "Méthode non autorisée.",
      });
    }

    // -------------------------------------------------
    // 2. VÉRIFICATION DES VARIABLES SERVEUR
    // -------------------------------------------------

    if (
      !SUPABASE_URL ||
      !SUPABASE_ANON_KEY ||
      !SUPABASE_SERVICE_ROLE_KEY
    ) {
      throw new Error(
        "Configuration Supabase serveur incomplète."
      );
    }

    // -------------------------------------------------
    // 3. VÉRIFICATION DE LA SESSION
    // -------------------------------------------------

    const authorization =
      req.headers.get("Authorization");

    if (!authorization) {
      return jsonResponse(401, {
        success: false,
        message: "Authentification nécessaire.",
      });
    }

    const bearerMatch = authorization.match(/^Bearer\\s+(\\S+)$/i);
    const token = bearerMatch ? bearerMatch[1] : "";

    if (!token) {
      return jsonResponse(401, {
        success: false,
        message: "Jeton d'authentification invalide.",
      });
    }

    const supabaseAuth = createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: { headers: { Authorization: authorization } },
      }
    );

    const {
      data: authData,
      error: authError,
    } = await supabaseAuth.auth.getUser(token);

    if (authError || !authData.user) {
      return jsonResponse(401, {
        success: false,
        message: "Session invalide ou expirée.",
      });
    }

    // -------------------------------------------------
    // 4. AUTORISATION ADMIN OU GESTIONNAIRE FINANCIER
    // -------------------------------------------------

    const administrateurId = authData.user.id;
    const { data: peutGerer, error: permissionError } =
      await supabaseAuth.rpc("rocy_a_permission", {
        p_permission: "collaborateurs.gerer",
      });

    const estPrincipal = administrateurId === ADMIN_PRINCIPAL_ID;
    if (permissionError || (!estPrincipal && peutGerer !== true)) {
      return jsonResponse(403, {
        success: false,
        message: "Accès refusé : permission de gestion des collaborateurs requise.",
      });
    }

    // -------------------------------------------------
    // 5. CLIENT SUPABASE ADMINISTRATEUR
    // -------------------------------------------------

    const supabaseAdmin = createClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // -------------------------------------------------
    // 6. LECTURE DES DONNÉES
    // -------------------------------------------------

    let body: Record<string, unknown>;

    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, {
        success: false,
        message: "Le contenu JSON envoyé est invalide.",
      });
    }

    const nom_complet =
      typeof body.nom_complet === "string"
        ? body.nom_complet.trim()
        : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const role =
      typeof body.role === "string"
        ? body.role.trim().toLowerCase()
        : "";

    const permissionsRecues = body.permissions;

    if (!estPrincipal && role === "admin_secondaire") {
      return jsonResponse(403, {
        success: false,
        message: "Seul l’administrateur principal peut inviter un administrateur secondaire.",
      });
    }

    // -------------------------------------------------
    // 7. VALIDATION DES INFORMATIONS
    // -------------------------------------------------

    if (!nom_complet || nom_complet.length < 2) {
      return jsonResponse(400, {
        success: false,
        message:
          "Veuillez renseigner un nom complet valide.",
      });
    }

    if (nom_complet.length > 150) {
      return jsonResponse(400, {
        success: false,
        message: "Le nom complet est trop long.",
      });
    }

    const emailRegex =
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(email) || email.length > 254) {
      return jsonResponse(400, {
        success: false,
        message: "Adresse e-mail invalide.",
      });
    }

    if (!ROLES_AUTORISES.includes(role)) {
      return jsonResponse(400, {
        success: false,
        message: "Rôle collaborateur non autorisé.",
      });
    }

    // -------------------------------------------------
    // 8. DÉTERMINATION DES PERMISSIONS
    // -------------------------------------------------

    const {
      data: configurationPermissions,
      error: configurationPermissionsErreur,
    } = await supabaseAdmin.rpc("rocy_configuration_permissions_collaborateur");

    if (configurationPermissionsErreur) {
      throw new Error(
        "Impossible de charger la configuration officielle des permissions : " +
        configurationPermissionsErreur.message
      );
    }

    const permissionsAutorisees = configurationPermissions?.permissions_autorisees;
    const permissionsParRole = configurationPermissions?.permissions_par_role;

    if (!Array.isArray(permissionsAutorisees) || !permissionsParRole) {
      throw new Error("Configuration officielle des permissions invalide.");
    }

    let permissions: Record<string, boolean> = {};

    if (role === "admin_secondaire") {
      if (
        !permissionsRecues ||
        typeof permissionsRecues !== "object" ||
        Array.isArray(permissionsRecues)
      ) {
        return jsonResponse(400, {
          success: false,
          message: "Les permissions de l'administrateur secondaire sont invalides.",
        });
      }

      const permissionsObjet = permissionsRecues as Record<string, unknown>;

      for (const [cle, valeur] of Object.entries(permissionsObjet)) {
        if (!permissionsAutorisees.includes(cle)) {
          return jsonResponse(400, {
            success: false,
            message: `Permission non autorisée : ${cle}`,
          });
        }

        if (typeof valeur !== "boolean") {
          return jsonResponse(400, {
            success: false,
            message: `La permission ${cle} doit être true ou false.`,
          });
        }

        permissions[cle] = valeur;
      }
    } else {
      const permissionsRole = permissionsParRole[role];

      if (
        !permissionsRole ||
        typeof permissionsRole !== "object" ||
        Array.isArray(permissionsRole) ||
        Object.keys(permissionsRole).length === 0
      ) {
        return jsonResponse(400, {
          success: false,
          message: "Aucune configuration de permissions trouvée pour ce rôle.",
        });
      }

      permissions = { ...permissionsRole };
    }

    // -------------------------------------------------
    // 9. VÉRIFICATION DES COMPTES EXISTANTS
    // -------------------------------------------------

    const {
      data: profilExistant,
      error: rechercheErreur,
    } = await supabaseAdmin
      .from("profils")
      .select("id,email")
      .ilike("email", email)
      .maybeSingle();

    if (rechercheErreur) {
      throw new Error(
        "Impossible de vérifier les comptes existants : " +
        rechercheErreur.message
      );
    }

    if (profilExistant) {
      return jsonResponse(409, {
        success: false,
        message:
          "Ce compte existe déjà sur ROCYINTER. Utilisez la recherche des comptes existants pour lui attribuer un rôle de collaborateur.",
      });
    }

    // -------------------------------------------------
    // 10. INVITATION SUPABASE AUTH
    // -------------------------------------------------

    const {
      data: invitationData,
      error: invitationErreur,
    } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      email,
      {
        data: {
          nom_complet,
          nom: nom_complet,
        },
      }
    );

    if (invitationErreur || !invitationData.user) {
      throw new Error(
        invitationErreur?.message ||
        "Impossible de créer l'invitation du collaborateur."
      );
    }

    userIdCree = invitationData.user.id;

    // -------------------------------------------------
    // 11. CRÉATION DU PROFIL ROCYINTER
    // Le rôle acheteur du profil reste indépendant
    // du rôle professionnel du collaborateur.
    // -------------------------------------------------

    const {
      error: profilErreur,
    } = await supabaseAdmin
      .from("profils")
      .upsert({
        id: userIdCree,
        nom_complet,
        nom: nom_complet,
        email,
        role: "acheteur",
      }, { onConflict: "id" });

    if (profilErreur) {
      throw new Error(
        "Erreur lors de la création du profil : " +
        profilErreur.message
      );
    }

    profilCree = true;

    // -------------------------------------------------
    // 12. ENREGISTREMENT DU COLLABORATEUR
    // -------------------------------------------------

    const {
      error: collaborateurErreur,
    } = await supabaseAdmin
      .from("rocy_collaborateurs")
      .insert({
        user_id: userIdCree,
        role,
        permissions,
        actif: true,
        created_by: administrateurId,
      });

    if (collaborateurErreur) {
      throw new Error(
        "Erreur lors de l'enregistrement du collaborateur : " +
        collaborateurErreur.message
      );
    }

    collaborateurCree = true;

    // -------------------------------------------------
    // 13. HISTORIQUE ADMINISTRATIF (hors journal financier)
    // -------------------------------------------------

    const { error: historiqueErreur } = await supabaseAdmin
      .from("rocy_historique_administratif")
      .insert({
        acteur_id: administrateurId,
        collaborateur_id: userIdCree,
        action: "collaborateur_cree",
        resultat: "invitation_collaborateur_enregistree",
        details: {
          collaborateur_id: userIdCree,
          ancien_role: null,
          nouveau_role: role,
          anciennes_permissions: {},
          nouvelles_permissions: permissions,
          ancien_actif: null,
          nouvel_actif: true,
          collaborateur_existant: false,
          nom_complet,
          email,
        },
        source: "edge_invitation",
      });

    if (historiqueErreur) {
      throw new Error(
        "Collaborateur créé mais historique administratif non enregistré : " +
        historiqueErreur.message
      );
    }

    historiqueCree = true;

    // -------------------------------------------------
    // 14. RÉPONSE DE SUCCÈS
    // -------------------------------------------------

    return jsonResponse(200, {
      success: true,
      message: "Invitation envoyée et collaborateur créé.",
      collaborateur: {
        user_id: userIdCree,
        nom_complet,
        email,
        role,
        permissions,
        actif: true,
      },
    });
  } catch (error) {
    // -------------------------------------------------
    // 15. NETTOYAGE EN CAS D'ÉCHEC
    // -------------------------------------------------

    const messageErreur =
      error instanceof Error
        ? error.message
        : "Une erreur inattendue est survenue.";

    console.error(
      "Erreur rocy-inviter-collaborateur :",
      messageErreur
    );

    if (
      userIdCree &&
      SUPABASE_URL &&
      SUPABASE_SERVICE_ROLE_KEY
    ) {
      const supabaseAdmin = createClient(
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY,
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        }
      );

      if (historiqueCree) {
        const { error } = await supabaseAdmin
          .from("rocy_historique_administratif")
          .delete()
          .eq("collaborateur_id", userIdCree)
          .eq("source", "edge_invitation");

        if (error) {
          console.error("Erreur nettoyage historique administratif :", error.message);
        }
      }

      if (collaborateurCree) {
        const { error } = await supabaseAdmin
          .from("rocy_collaborateurs")
          .delete()
          .eq("user_id", userIdCree);

        if (error) {
          console.error(
            "Erreur nettoyage collaborateur :",
            error.message
          );
        }
      }

      if (profilCree) {
        const { error } = await supabaseAdmin
          .from("profils")
          .delete()
          .eq("id", userIdCree);

        if (error) {
          console.error(
            "Erreur nettoyage profil :",
            error.message
          );
        }
      }

      const { error: suppressionErreur } =
        await supabaseAdmin.auth.admin.deleteUser(
          userIdCree
        );

      if (suppressionErreur) {
        console.error(
          "Erreur nettoyage compte Auth :",
          suppressionErreur.message
        );
      }
    }

    return jsonResponse(500, {
      success: false,
      message: messageErreur,
    });
  }
});
