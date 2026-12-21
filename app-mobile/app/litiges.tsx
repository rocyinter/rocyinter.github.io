import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import { useCurrency } from "../src/lib/currency";
import { CurrencySelector } from "../src/components/CurrencySelector";

const NAVY="#17243A",GOLD="#E6B800";
type Dispute={id:string;commande_id:string;motif:string;description:string;statut:string;created_at:string;nom_produit:string|null;qty:number|null;montant_articles:number|string|null};
function parse(value:unknown):unknown{if(typeof value==="string"){try{return JSON.parse(value);}catch{return null;}}return value;}
export default function DisputesScreen(){
 const router=useRouter();const {t,language}=useTranslation();const {formatAmount}=useCurrency();const {user,loading:authLoading}=useAuth();
 const [items,setItems]=useState<Dispute[]>([]);const [loading,setLoading]=useState(true);const [refreshing,setRefreshing]=useState(false);const [error,setError]=useState("");
 const load=useCallback(async(refresh=false)=>{
  if(refresh)setRefreshing(true);else setLoading(true);setError("");
  try{
   const {data,error:rpcError}=await supabase.rpc("rocy_acheteur_lister_mes_litiges");
   if(rpcError)throw rpcError;
   const rows=parse(data);
   setItems(Array.isArray(rows)?rows as Dispute[]:[]);
  }catch{setError(t("litigationLoadError"));setItems([]);}
  finally{setLoading(false);setRefreshing(false);}
 },[t]);
 useEffect(()=>{if(!authLoading&&!user)router.replace("/connexion");else if(user)void load();},[authLoading,user,router,load]);
 const status=(value:string)=>value==="ouvert"?t("litigationStatusOpen"):value==="en_examen"?t("litigationStatusReview"):value==="resolu"?t("litigationStatusResolved"):t("litigationStatusClosed");
 const date=(value:string)=>value&&!Number.isNaN(Date.parse(value))?new Date(value).toLocaleDateString(language==="en"?"en-US":language==="de"?"de-DE":"fr-FR"):"";
 if(authLoading||!user||loading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><View style={{flexDirection:"row",alignItems:"center",gap:6}}><CurrencySelector /><Pressable onPress={()=>router.push("/langue")}><Text style={styles.lang}>{language.toUpperCase()}</Text></Pressable></View></View>
  <FlatList data={items} keyExtractor={item=>item.id} contentContainerStyle={styles.content} onRefresh={()=>void load(true)} refreshing={refreshing}
   ListHeaderComponent={<><Text style={styles.eyebrow}>ESPACE PERSONNEL</Text><Text style={styles.title}>{t("litigationTitle")}</Text><Text style={styles.subtitle}>{t("litigationListSubtitle")}</Text></>}
   ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>{error||t("litigationEmpty")}</Text><Pressable onPress={()=>router.replace("/achats")} style={styles.button}><Text style={styles.buttonText}>{t("viewPurchases")}</Text></Pressable></View>}
   renderItem={({item})=><Pressable style={styles.card} onPress={()=>router.push(`/litiges/${item.id}`)}>
    <View style={styles.top}><Text style={styles.product}>{item.nom_produit||t("litigationOrder")}</Text><Text style={styles.status}>{status(item.statut)}</Text></View>
    <Text style={styles.reason}>{t("litigationReason")} : {item.motif}</Text>
    <Text style={styles.meta}>{t("quantity")} : {item.qty??1}{date(item.created_at)?" · "+date(item.created_at):""}</Text>
    <View style={styles.bottom}><Text style={styles.amount}>{item.montant_articles!=null?formatAmount(Number(item.montant_articles),language==="en"?"en-US":"fr-FR"):" "}</Text><Text style={styles.open}>›</Text></View>
   </Pressable>}/>
 </SafeAreaView>;
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},lang:{color:NAVY,fontSize:11,fontWeight:"800"},
 content:{padding:20,paddingBottom:36,flexGrow:1},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"800",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:18},
 card:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#EEF0F3",padding:15,marginBottom:12},top:{flexDirection:"row",alignItems:"flex-start",justifyContent:"space-between",gap:10},product:{color:NAVY,fontSize:14,fontWeight:"800",flex:1},status:{color:"#806500",fontSize:10,fontWeight:"800",textAlign:"right"},reason:{color:"#536273",fontSize:12,marginTop:10},meta:{color:"#8993A2",fontSize:10,marginTop:9},bottom:{borderTopWidth:1,borderTopColor:"#F0F2F5",marginTop:12,paddingTop:10,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},amount:{color:NAVY,fontSize:12,fontWeight:"800"},open:{color:NAVY,fontSize:20,fontWeight:"900"},
 empty:{alignItems:"center",padding:24,marginTop:20,backgroundColor:"#FFFFFF",borderRadius:16},emptyTitle:{color:NAVY,fontSize:15,fontWeight:"800",textAlign:"center"},button:{backgroundColor:NAVY,paddingHorizontal:18,paddingVertical:12,borderRadius:12,marginTop:18},buttonText:{color:"#FFFFFF",fontSize:12,fontWeight:"800"}
});
