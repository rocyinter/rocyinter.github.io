import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import { useCurrency } from "../src/lib/currency";
import { CurrencySelector } from "../src/components/CurrencySelector";

const NAVY="#17243A";
const GOLD="#E6B800";
type Purchase = {
  id:string; nom_produit:string|null; nom_vendeur:string|null; qty:number|null;
  taille:string|null; total:number|string|null; montant_total:number|string|null;
  statut:string|null; created_at:string|null; date_commande:string|null;
};
function statusLabel(status:string|null,t:(key:string)=>string) {
  const labels:Record<string,string>={en_attente_paiement:t("orderStatusPending"),paiement_confirme:t("orderStatusPaid"),envoye:t("orderStatusShipped"),colis_recu:t("orderStatusReceived"),rembourse:t("orderStatusRefunded"),annule:t("orderStatusCancelled")};
  return status ? labels[status] || t("orderStatusProcessing") : t("orderStatusProcessing");
}
export default function PurchasesScreen() {
  const router=useRouter();
  const {t,language}=useTranslation();
  const {formatAmount}=useCurrency();
  const {user,loading:authLoading}=useAuth();
  const [items,setItems]=useState<Purchase[]>([]);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState("");
  const load=useCallback(async(refresh=false)=>{
    if(refresh)setRefreshing(true);else setLoading(true);
    setError("");
    try {
      const {data,error:rpcError}=await supabase.rpc("rocy_acheteur_mes_commandes");
      if(rpcError)throw rpcError;
      setItems((data??[]) as Purchase[]);
    } catch { setError(t("loadError")); }
    finally { setLoading(false);setRefreshing(false); }
  },[t]);
  useEffect(()=>{
    if(!authLoading&&!user)router.replace("/connexion");
    else if(user)void load();
  },[authLoading,user,router,load]);
  if(authLoading||!user||loading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable>
        <Text style={styles.brand}>ROCYINTER</Text>
        <CurrencySelector />
        <Pressable onPress={()=>router.push("/langue")}><Text style={styles.lang}>{language.toUpperCase()}</Text></Pressable>
      </View>
      <FlatList data={items} keyExtractor={item=>item.id} contentContainerStyle={styles.content}
        onRefresh={()=>void load(true)} refreshing={refreshing}
        ListHeaderComponent={<><Text style={styles.eyebrow}>{t("personalArea")}</Text><Text style={styles.title}>{t("myPurchasesTitle")}</Text><Text style={styles.subtitle}>{t("myPurchasesSubtitle")}</Text><Pressable onPress={()=>router.push("/litiges")} style={styles.disputesButton}><Text style={styles.disputesButtonText}>{t("myLitigationsButton")}</Text></Pressable></>}
        ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>{error?t("purchasesUnavailable"):t("noPurchases")}</Text><Text style={styles.muted}>{error||t("purchasesEmptyHint")}</Text><Pressable onPress={()=>router.replace("/")} style={styles.button}><Text style={styles.buttonText}>{t("discoverItems")}</Text></Pressable></View>}
        renderItem={({item})=>{
          const amount=Number(item.montant_total??item.total);
          const date=item.date_commande||item.created_at;
          const formattedDate=date&&!Number.isNaN(Date.parse(date))?new Date(date).toLocaleDateString(language==="en"?"en-US":language==="de"?"de-DE":"fr-FR"):"";
          return <Pressable style={styles.card} onPress={()=>router.push(`/achats/${item.id}`)}>
            <Text style={styles.product}>{item.nom_produit||t("article")}</Text>
            {!!item.nom_vendeur&&<Text style={styles.seller}>{t("sellerLabel")} : {item.nom_vendeur}</Text>}
            <View style={styles.meta}><Text style={styles.metaText}>{t("quantity")} : {item.qty??1}</Text>{!!item.taille&&<Text style={styles.metaText}>{t("optionLabel")} : {item.taille}</Text>}</View>
            <View style={styles.bottom}><View><Text style={styles.amount}>{Number.isFinite(amount)?formatAmount(amount,language==="en"?"en-US":"fr-FR"):t("priceConfirm")}</Text>{!!formattedDate&&<Text style={styles.date}>{formattedDate}</Text>}</View><Text style={styles.status}>{statusLabel(item.statut,t)}</Text></View>
          </Pressable>;
        }}/>
    </SafeAreaView>
  );
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},lang:{color:NAVY,fontSize:11,fontWeight:"800"},
 content:{padding:20,paddingBottom:34,flexGrow:1},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"800",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:18},
 card:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#EEF0F3",padding:15,marginBottom:12},product:{color:NAVY,fontSize:15,fontWeight:"800"},seller:{color:"#687386",fontSize:12,marginTop:5},meta:{flexDirection:"row",gap:14,marginTop:12},metaText:{color:"#687386",fontSize:11},bottom:{borderTopWidth:1,borderTopColor:"#F0F2F5",marginTop:12,paddingTop:12,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},amount:{color:NAVY,fontSize:14,fontWeight:"900"},date:{color:"#8993A2",fontSize:10,marginTop:4},status:{color:"#536273",fontSize:11,fontWeight:"700",textAlign:"right",flexShrink:1},
 disputesButton:{alignSelf:"flex-start",paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:"#F7F0D8",marginBottom:14},disputesButtonText:{color:NAVY,fontSize:11,fontWeight:"800"},empty:{alignItems:"center",padding:24,marginTop:20,backgroundColor:"#FFFFFF",borderRadius:16},emptyTitle:{color:NAVY,fontSize:16,fontWeight:"800",textAlign:"center"},muted:{color:"#687386",fontSize:13,lineHeight:20,textAlign:"center",marginTop:8},button:{backgroundColor:NAVY,paddingHorizontal:18,paddingVertical:12,borderRadius:12,marginTop:18},buttonText:{color:"#FFFFFF",fontSize:12,fontWeight:"800"}
});
