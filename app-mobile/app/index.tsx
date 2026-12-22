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
import { useTranslation } from "../src/i18n";
import { useAuth } from "../src/lib/auth";
import { useCurrency } from "../src/lib/currency";
import { CurrencySelector } from "../src/components/CurrencySelector";

const GOLD = "#E6B800";
const NAVY = "#17243A";

function productTitle(item: CatalogProduct, fallback: string) {
  return item.nom?.trim() || fallback;
}

function productPrice(item: CatalogProduct, fallback: string, formatAmount: (value: number | string | null | undefined, locale?: string) => string) {
  const value = item.prix;
  if (value === null || value === undefined) return fallback;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return fallback;
  return formatAmount(amount, "fr-FR");
}

function productImage(item: CatalogProduct) {
  return item.photo || item.photos?.[0] || null;
}

export default function HomeScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const { formatAmount } = useCurrency();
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
      setError(t("loadError"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase(language);
    if (!term) return products;
    return products.filter((item) =>
      [productTitle(item, t("article")), item.categorie ?? "", item.ville ?? "", item.description ?? ""]
        .join(" ").toLocaleLowerCase(language).includes(term)
    );
  }, [products, search, language, t]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>ROCYINTER</Text>
          <Text style={styles.tagline}>{t("tagline")}</Text>
        </View>
        <View style={styles.headerActions}>
          <CurrencySelector />
          <Pressable style={styles.languageButton} onPress={() => router.push("/langue")}>
            <Text style={styles.languageButtonText}>{language.toUpperCase()}</Text>
          </Pressable>
          <Pressable style={styles.loginButton} onPress={() => router.push(user ? "/compte" : "/connexion")}>
            <Text style={styles.loginButtonText}>{authLoading ? "…" : user ? t("myAccount") : t("login")}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.intro}>
        <Text style={styles.eyebrow}>{t("marketplace")}</Text>
        <Text style={styles.heading}>{t("discover")}</Text>
        <Text style={styles.subheading}>{t("intro")}</Text>
        <TextInput value={search} onChangeText={setSearch} placeholder={t("search")}
          placeholderTextColor="#8993A2" style={styles.search} returnKeyType="search"
          accessibilityLabel={t("searchAccessibility")} />
      </View>

      {loading ? (
        <View style={styles.centerState}><ActivityIndicator size="large" color={GOLD} /><Text style={styles.stateText}>{t("loading")}</Text></View>
      ) : error ? (
        <View style={styles.centerState}>
          <Text style={styles.stateTitle}>{t("unavailable")}</Text><Text style={styles.stateText}>{error}</Text>
          <Pressable style={styles.retryButton} onPress={() => void load()}><Text style={styles.retryText}>{t("retry")}</Text></Pressable>
        </View>
      ) : (
        <FlatList data={filteredProducts} keyExtractor={(item) => String(item.id)} numColumns={2}
          contentContainerStyle={styles.listContent} columnWrapperStyle={styles.column}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={GOLD} />}
          ListHeaderComponent={<Text style={styles.results}>{search.trim() ? `${filteredProducts.length} ${t("results")}` : t("recent")}</Text>}
          ListEmptyComponent={<View style={styles.emptyState}><Text style={styles.stateTitle}>{t("empty")}</Text><Text style={styles.stateText}>{search.trim() ? t("tryOther") : t("noProducts")}</Text></View>}
          renderItem={({ item }) => {
            const image = productImage(item);
            const pro = !!item.fin_pro_vendeur && new Date(item.fin_pro_vendeur).getTime() > Date.now();
            const boostStart = item.boost_debut ? new Date(item.boost_debut).getTime() : 0;
            const boostEnd = item.boost_fin ? new Date(item.boost_fin).getTime() : 0;
            const boosted = Number.isFinite(boostEnd) && boostEnd > Date.now() && (!boostStart || boostStart <= Date.now());
            const seller = (item.type_vendeur === "entreprise" && item.nom_entreprise?.trim()) || item.nom_vendeur?.trim() || "Nom du vendeur non renseigné";
            return (
              <Pressable style={styles.card} onPress={() => router.push({ pathname: "/article/[id]", params: { id: String(item.id) } })}>
                {image ? <Image source={{ uri: image }} style={styles.productImage} resizeMode="cover" /> :
                  <View style={[styles.productImage, styles.imageFallback]}><Text style={styles.fallbackText}>ROCYINTER</Text></View>}
                <View style={styles.cardBody}>
                  {(pro || boosted) ? <View style={styles.badges}>{pro ? <Text style={styles.badgePro}>PRO</Text> : null}{boosted ? <Text style={styles.badgeBoost}>{t("featured")}</Text> : null}</View> : null}
                  <Text style={styles.productName} numberOfLines={2}>{productTitle(item, t("article"))}</Text>
                  {!!item.categorie && <Text style={styles.category} numberOfLines={1}>{item.categorie}</Text>}
                  <Text style={styles.price}>{productPrice(item, t("priceConfirm"), formatAmount)}</Text>
                  {!!item.ville && <Text style={styles.location} numberOfLines={1}>{item.ville}</Text>}
                  {!!seller && <Text style={styles.seller} numberOfLines={1}>{seller}</Text>}
                </View>
              </Pressable>
            );
          }} />
      )}
      <View style={styles.footerLinks}>
        <Pressable onPress={() => router.push("/conditions")}><Text style={styles.footerLink}>{t("conditionsLink")}</Text></Pressable>
        <Pressable onPress={() => router.push("/contact")}><Text style={styles.footerLink}>{t("contactLink")}</Text></Pressable>
        <Pressable onPress={() => router.push("/a-propos")}><Text style={styles.footerLink}>{({fr:"À propos",en:"About",es:"Acerca de",pt:"Sobre",de:"Über uns",ar:"من نحن",yo:"Nípa wa"} as Record<string,string>)[language]}</Text></Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea:{flex:1,backgroundColor:"#F7F8FA"},
  header:{minHeight:72,paddingHorizontal:20,paddingVertical:12,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  brand:{color:GOLD,fontSize:24,fontWeight:"900",letterSpacing:1.1},tagline:{color:"#687386",fontSize:11,marginTop:2},
  headerActions:{flexDirection:"row",alignItems:"center",gap:8},languageButton:{borderWidth:1,borderColor:"#E5E9EF",paddingHorizontal:10,paddingVertical:9,borderRadius:11},languageButtonText:{color:NAVY,fontWeight:"800",fontSize:11},
  loginButton:{backgroundColor:NAVY,paddingHorizontal:14,paddingVertical:10,borderRadius:12},loginButtonText:{color:"#FFFFFF",fontWeight:"700",fontSize:12},
  intro:{paddingHorizontal:20,paddingTop:22,paddingBottom:16},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},heading:{color:NAVY,fontSize:23,fontWeight:"800",marginTop:7},subheading:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6},
  search:{height:48,borderRadius:14,backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E5E9EF",paddingHorizontal:14,marginTop:16,color:NAVY,fontSize:14},
  listContent:{paddingHorizontal:16,paddingBottom:28,flexGrow:1},results:{color:NAVY,fontSize:14,fontWeight:"700",marginBottom:12},column:{gap:12,marginBottom:12},
  card:{flex:1,backgroundColor:"#FFFFFF",borderRadius:16,overflow:"hidden",borderWidth:1,borderColor:"#EEF0F3"},productImage:{width:"100%",aspectRatio:1.15,backgroundColor:"#F0F2F5"},imageFallback:{alignItems:"center",justifyContent:"center"},fallbackText:{color:"#A2AAB5",fontWeight:"800",letterSpacing:1},
  cardBody:{padding:11},badges:{flexDirection:"row",gap:6,marginBottom:2},badgePro:{backgroundColor:"#F8F0D9",color:"#594300",fontSize:10,fontWeight:"900",paddingHorizontal:7,paddingVertical:4,borderRadius:20,overflow:"hidden"},badgeBoost:{backgroundColor:"#E8F0F4",color:"#123B5D",fontSize:10,fontWeight:"900",paddingHorizontal:7,paddingVertical:4,borderRadius:20,overflow:"hidden"},seller:{color:"#718096",fontSize:10,marginTop:1},productName:{color:NAVY,fontSize:13,fontWeight:"700",minHeight:34},category:{color:"#7A8493",fontSize:11,marginTop:5},price:{color:NAVY,fontSize:13,fontWeight:"800",marginTop:8},location:{color:"#8993A2",fontSize:11,marginTop:5},
  centerState:{flex:1,alignItems:"center",justifyContent:"center",padding:28},stateTitle:{color:NAVY,fontSize:16,fontWeight:"800",textAlign:"center"},stateText:{color:"#687386",fontSize:13,textAlign:"center",lineHeight:20,marginTop:8},
  retryButton:{marginTop:16,backgroundColor:NAVY,paddingHorizontal:20,paddingVertical:11,borderRadius:12},retryText:{color:"#FFFFFF",fontWeight:"700",fontSize:13},emptyState:{padding:28,alignItems:"center"},
  footerLinks:{paddingHorizontal:18,paddingVertical:14,borderTopWidth:1,borderTopColor:"#E5E9EF",backgroundColor:"#FFFFFF",flexDirection:"row",justifyContent:"center",gap:24},footerLink:{color:"#123B5D",fontSize:12,fontWeight:"700"}
});
