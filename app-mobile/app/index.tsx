import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { CatalogProduct, loadPublicCatalog } from "../src/features/catalog/catalog";
import { useRouter } from "expo-router";

const GOLD = "#E6B800";
const NAVY = "#17243A";

function productTitle(item: CatalogProduct) {
  return item.titre?.trim() || item.nom?.trim() || "Article ROCYINTER";
}

function productPrice(item: CatalogProduct) {
  const value = item.prix ?? item.prix_produit;
  if (value === null || value === undefined) return "Prix à confirmer";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Prix à confirmer";
  return `${new Intl.NumberFormat("fr-FR").format(amount)} FCFA`;
}

function productImage(item: CatalogProduct) {
  return item.image_url || item.photo_url || item.photos?.[0] || null;
}

export default function HomeScreen() {
  const router = useRouter();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setProducts(await loadPublicCatalog());
    } catch {
      setError("Impossible de charger les articles pour le moment. Réessayez.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("fr");
    if (!term) return products;
    return products.filter((item) =>
      [productTitle(item), item.categorie ?? "", item.ville ?? "", item.description ?? ""]
        .join(" ")
        .toLocaleLowerCase("fr")
        .includes(term)
    );
  }, [products, search]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>ROCYINTER</Text>
          <Text style={styles.tagline}>Le commerce, sans frontières.</Text>
        </View>
        <Pressable style={styles.loginButton} onPress={() => router.push("/connexion")}>
          <Text style={styles.loginButtonText}>Connexion</Text>
        </Pressable>
      </View>

      <View style={styles.intro}>
        <Text style={styles.eyebrow}>MARKETPLACE INTERNATIONALE</Text>
        <Text style={styles.heading}>Découvrez les articles</Text>
        <Text style={styles.subheading}>
          Des vendeurs et des produits réunis sur une même marketplace.
        </Text>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Rechercher un article, une catégorie..."
          placeholderTextColor="#8993A2"
          style={styles.search}
          returnKeyType="search"
          accessibilityLabel="Rechercher dans le catalogue"
        />
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={GOLD} />
          <Text style={styles.stateText}>Chargement du catalogue…</Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <Text style={styles.stateTitle}>Catalogue indisponible</Text>
          <Text style={styles.stateText}>{error}</Text>
          <Pressable style={styles.retryButton} onPress={() => void load()}>
            <Text style={styles.retryText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filteredProducts}
          keyExtractor={(item) => String(item.id)}
          numColumns={2}
          contentContainerStyle={styles.listContent}
          columnWrapperStyle={styles.column}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load(true)}
              tintColor={GOLD}
            />
          }
          ListHeaderComponent={
            <Text style={styles.results}>
              {search.trim()
                ? `${filteredProducts.length} résultat(s)`
                : "Articles récemment publiés"}
            </Text>
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.stateTitle}>Aucun article à afficher</Text>
              <Text style={styles.stateText}>
                {search.trim()
                  ? "Essayez un autre mot-clé."
                  : "Les nouveaux articles apparaîtront ici dès leur publication."}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const image = productImage(item);
            return (
              <View style={styles.card}>
                {image ? (
                  <Image source={{ uri: image }} style={styles.productImage} resizeMode="cover" />
                ) : (
                  <View style={[styles.productImage, styles.imageFallback]}>
                    <Text style={styles.fallbackText}>ROCYINTER</Text>
                  </View>
                )}
                <View style={styles.cardBody}>
                  <Text style={styles.productName} numberOfLines={2}>
                    {productTitle(item)}
                  </Text>
                  {!!item.categorie && (
                    <Text style={styles.category} numberOfLines={1}>{item.categorie}</Text>
                  )}
                  <Text style={styles.price}>{productPrice(item)}</Text>
                  {!!item.ville && (
                    <Text style={styles.location} numberOfLines={1}>{item.ville}</Text>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7F8FA" },
  header: {
    minHeight: 72,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#EDF0F3",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  brand: { color: GOLD, fontSize: 24, fontWeight: "900", letterSpacing: 1.1 },
  tagline: { color: "#687386", fontSize: 11, marginTop: 2 },
  loginButton: { backgroundColor: NAVY, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  loginButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 12 },
  intro: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 16 },
  eyebrow: { color: "#9A7B00", fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  heading: { color: NAVY, fontSize: 23, fontWeight: "800", marginTop: 7 },
  subheading: { color: "#687386", fontSize: 13, lineHeight: 19, marginTop: 6 },
  search: {
    height: 48, borderRadius: 14, backgroundColor: "#FFFFFF",
    borderWidth: 1, borderColor: "#E5E9EF", paddingHorizontal: 14,
    marginTop: 16, color: NAVY, fontSize: 14
  },
  listContent: { paddingHorizontal: 16, paddingBottom: 28, flexGrow: 1 },
  results: { color: NAVY, fontSize: 14, fontWeight: "700", marginBottom: 12 },
  column: { gap: 12, marginBottom: 12 },
  card: {
    flex: 1, backgroundColor: "#FFFFFF", borderRadius: 16, overflow: "hidden",
    borderWidth: 1, borderColor: "#EEF0F3"
  },
  productImage: { width: "100%", aspectRatio: 1.15, backgroundColor: "#F0F2F5" },
  imageFallback: { alignItems: "center", justifyContent: "center" },
  fallbackText: { color: "#A2AAB5", fontWeight: "800", letterSpacing: 1 },
  cardBody: { padding: 11 },
  productName: { color: NAVY, fontSize: 13, fontWeight: "700", minHeight: 34 },
  category: { color: "#7A8493", fontSize: 11, marginTop: 5 },
  price: { color: NAVY, fontSize: 13, fontWeight: "800", marginTop: 8 },
  location: { color: "#8993A2", fontSize: 11, marginTop: 5 },
  centerState: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  stateTitle: { color: NAVY, fontSize: 16, fontWeight: "800", textAlign: "center" },
  stateText: { color: "#687386", fontSize: 13, textAlign: "center", lineHeight: 20, marginTop: 8 },
  retryButton: { marginTop: 16, backgroundColor: NAVY, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 12 },
  retryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  emptyState: { padding: 28, alignItems: "center" }
});
