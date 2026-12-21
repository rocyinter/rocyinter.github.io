import { supabasePublic } from "../../lib/supabase";

export type CatalogProduct = {
  id: number;
  nom: string | null;
  description: string | null;
  prix: number | string | null;
  categorie: string | null;
  ville: string | null;
  photo: string | null;
  photos: string[] | null;
  nom_vendeur: string | null;
  nom_entreprise: string | null;
  type_vendeur: "particulier" | "entreprise" | null;
  boost_debut: string | null;
  boost_fin: string | null;
  fin_pro_vendeur: string | null;
  priorite_catalogue: number | null;
  created_at: string | null;
};

export async function loadPublicCatalog(): Promise<CatalogProduct[]> {
  const { data, error } = await supabasePublic
    .from("rocy_catalogue_public")
    .select(
      "id,nom,prix,description,ville,photo,photos,categorie,nom_vendeur,nom_entreprise,type_vendeur,created_at,boost_fin,boost_debut,fin_pro_vendeur,priorite_catalogue"
    )
    .order("priorite_catalogue", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(40);

  if (error) {
    throw new Error("Le catalogue est momentanément indisponible.");
  }

  return (data ?? []) as CatalogProduct[];
}
