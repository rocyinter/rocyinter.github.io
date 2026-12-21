export type ProfileRole = "acheteur" | "vendeur";

export type CollaboratorRole =
  | "admin_secondaire"
  | "gestionnaire_annonces"
  | "gestionnaire_commandes"
  | "gestionnaire_financier"
  | "service_client";

/**
 * Snapshot returned by the existing access RPC.
 * It is used to adapt navigation only; the database remains authoritative
 * and every protected operation must be checked server-side.
 */
export interface AccessSnapshot {
  user_id: string;
  role_profil: ProfileRole | null;
  role: CollaboratorRole | null;
  actif: boolean;
  est_admin_principal: boolean;
  permissions: Record<string, boolean>;
}
