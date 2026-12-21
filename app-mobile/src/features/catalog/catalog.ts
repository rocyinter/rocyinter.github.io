import { supabase } from "../../lib/supabase";

export type CatalogProduct = {
  id: number;
  titre: string | null;
  nom: string | null;
  description: string | null;
  prix: number | string | null;
  prix_produit: number | string | null;
  categorie: string | null;
  ville: string | null;
  image_url: string | null;
  photo_url: string | null;
  photos: string[] | null;
  created_at: string | null;
};

export async function loadPublicCatalog(): Promise<CatalogProduct[]> {
  const { data, error } = await supabase
    .from("produits")
    .select(
      "id,titre,nom,description,prix,prix_produit,categorie,ville,image_url,photo_url,photos,created_at"
    )
    .eq("statut", "en_ligne")
    .order("created_at", { ascending: false })
    .limit(40);

  if (error) {
    throw new Error("Le catalogue est momentanément indisponible.");
  }

  return (data ?? []) as CatalogProduct[];
}
