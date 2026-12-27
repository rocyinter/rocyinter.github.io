// "acheteur" reste toléré temporairement pour les anciens jetons/profils ; il ne constitue plus un type de compte distinct.
export type ProfileRole = "vendeur" | "admin" | "acheteur";

export type CollaboratorRole =
  | "admin_secondaire"
  | "gestionnaire_annonces"
  | "gestionnaire_commandes"
  | "gestionnaire_financier"
  | "service_client";

export type EffectiveRole =
  | ProfileRole
  | CollaboratorRole
  | "admin_principal"
  | "utilisateur"
  | null;

/**
 * Exact client-side shape returned by public.rocy_mes_acces().
 * This snapshot only adapts the interface; Supabase RLS and RPCs
 * remain authoritative for every protected read or write.
 */
export interface AccessSnapshot {
  connecte: boolean;
  user_id?: string;
  role?: EffectiveRole;
  actif?: boolean;
  est_admin_principal?: boolean;
  compte_bloque?: boolean;
  permissions: Record<string, boolean>;
}
