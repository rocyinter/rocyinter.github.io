import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type { AccessSnapshot } from "../types/access";

export interface OwnProfile {
  id: string;
  nom_complet: string | null;
  nom: string | null;
  telephone: string | null;
  email: string | null;
  pays: string | null;
  ville: string | null;
  role: "acheteur" | "vendeur" | "admin";
  nom_entreprise: string | null;
  pays_entreprise: string | null;
  ville_entreprise: string | null;
  telephone_entreprise: string | null;
  email_entreprise: string | null;
  gerant_prenom: string | null;
  gerant_nom: string | null;
  adresse_entreprise: string | null;
  ifu_entreprise: string | null;
  rccm_entreprise: string | null;
  entreprise_statut_kyc: string | null;
  type_vendeur: "particulier" | "entreprise";
  statut: string | null;
  abonnement: string | null;
  statut_pro: string | null;
  fin_pro: string | null;
  kyc_statut: string | null;
  kyc_verifie: boolean | null;
  email_verifie: boolean | null;
  email_technique: boolean | null;
  tel_verifie: boolean | null;
  compte_bloque: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  access: AccessSnapshot | null;
  profile: OwnProfile | null;
  loading: boolean;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<AccessSnapshot | null>(null);
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshAccount = useCallback(async () => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    const currentSession = sessionData.session;
    setSession(currentSession);

    if (!currentSession?.user) {
      setAccess(null);
      setProfile(null);
      return;
    }

    const [accessResult, profileResult] = await Promise.all([
      supabase.rpc("rocy_mes_acces"),
      supabase
        .from("profils")
        .select("id,nom_complet,nom,telephone,email,pays,ville,role,nom_entreprise,pays_entreprise,ville_entreprise,telephone_entreprise,email_entreprise,gerant_prenom,gerant_nom,adresse_entreprise,ifu_entreprise,rccm_entreprise,entreprise_statut_kyc,type_vendeur,statut,abonnement,statut_pro,fin_pro,kyc_statut,kyc_verifie,email_verifie,email_technique,tel_verifie,compte_bloque")
        .eq("id", currentSession.user.id)
        .maybeSingle()
    ]);

    if (accessResult.error) throw accessResult.error;
    if (profileResult.error) throw profileResult.error;
    setAccess(accessResult.data as AccessSnapshot);
    setProfile(profileResult.data as OwnProfile | null);
  }, []);

  useEffect(() => {
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      Promise.resolve().then(async () => {
        if (!active) return;
        try {
          await refreshAccount();
        } catch {
          if (active) {
            setAccess(null);
            setProfile(null);
          }
        } finally {
          if (active) setLoading(false);
        }
      });
    });

    void refreshAccount()
      .catch(() => {
        if (active) {
          setAccess(null);
          setProfile(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [refreshAccount]);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    access,
    profile,
    loading,
    refreshAccount
  }), [session, access, profile, loading, refreshAccount]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth doit être utilisé dans AuthProvider.");
  return context;
}
