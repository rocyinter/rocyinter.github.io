import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Image, Linking, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import { useCurrency } from "../src/lib/currency";
import { CurrencySelector } from "../src/components/CurrencySelector";
const NAVY="#17243A",GOLD="#E6B800";
type Product={id:number;nom:string|null;titre:string|null;prix:number|string|null;motif_refus?:string|null;prix_produit:number|string|null;categorie:string|null;ville:string|null;livraison:string|null;description:string|null;photo:string|null;photo_url:string|null;photos:string[]|null;statut:string|null;created_at:string|null;boost_fin:string|null;boost_debut:string|null};
type QuotaResult={en_ligne?:number;en_pause_quota?:number;limite?:number};
function categoryLabel(value:string,t:(key:string)=>string){const map:Record<string,string>={"Téléphones":"categoryPhones","Ordinateurs":"categoryComputers","Vêtements":"categoryClothing","Chaussures":"categoryShoes","Motos / Voitures":"categoryVehicles","Maison":"categoryHome","Autre":"categoryOther"};return map[value]?t(map[value]):value;}
export default function SellerProductsScreen(){
 const router=useRouter();const {t,language}=useTranslation();const {formatAmount}=useCurrency();const {user,profile,loading:authLoading}=useAuth();
 const [items,setItems]=useState<Product[]>([]);const [loading,setLoading]=useState(true);const [refreshing,setRefreshing]=useState(false);
 const [error,setError]=useState("");const [message,setMessage]=useState("");const [isPro,setIsPro]=useState<boolean|null>(null);
 const [selectedIds,setSelectedIds]=useState<number[]>([]);const [savingQuota,setSavingQuota]=useState(false);const [freeBoostAvailable,setFreeBoostAvailable]=useState<boolean|null>(null);const [proMonths,setProMonths]=useState("1");const [checkoutBusy,setCheckoutBusy]=useState(false);const [boostingId,setBoostingId]=useState<number|null>(null);const [resubmittingId,setResubmittingId]=useState<number|null>(null);
 const load=useCallback(async(refresh=false)=>{
  if(!user)return;if(refresh)setRefreshing(true);else setLoading(true);setError("");
  try{
   const [statusResult,productsResult]=await Promise.all([
    supabase.rpc("rocy_mon_statut_pro"),
    supabase.from("produits").select("id,nom,titre,prix,prix_produit,categorie,ville,livraison,description,photo,photo_url,photos,statut,created_at,boost_debut,boost_fin,motif_refus").or("vendeur_id.eq."+user.id+",user_id.eq."+user.id).order("created_at",{ascending:false})
   ]);
   if(productsResult.error)throw productsResult.error;
   setItems((productsResult.data??[]) as Product[]);
   setIsPro(statusResult.error?null:!!(statusResult.data as {is_pro?:boolean}|null)?.is_pro);
   if(!statusResult.error&&(statusResult.data as {is_pro?:boolean}|null)?.is_pro){const freeResult=await supabase.rpc("rocy_mon_boost_pro_mensuel_statut");setFreeBoostAvailable(freeResult.error?null:!(freeResult.data as {utilise?:boolean}|null)?.utilise);}else setFreeBoostAvailable(false);
   const products=(productsResult.data??[]) as Product[];
   setSelectedIds(products.filter(p=>p.statut==="en_ligne").map(p=>p.id));
  }catch{setError(t("sellerLoadError"));}finally{setLoading(false);setRefreshing(false);}
 },[user?.id,t]);
 useEffect(()=>{
  if(!authLoading&&!user)router.replace("/connexion");
  else if(user&&profile?.role&&profile.role!=="vendeur")router.replace("/compte");
  else if(user&&profile?.role==="vendeur")void load();
 },[authLoading,user,profile?.role,router,load]);
 function toggleQuota(id:number){
  setSelectedIds(current=>{
   if(current.includes(id))return current.filter(x=>x!==id);
   if(current.length>=5){setMessage(t("quotaLimit"));return current;}
   setMessage("");return [...current,id];
  });
 }
 async function saveQuota(){
  if(selectedIds.length>5){setMessage(t("quotaLimit"));return;}
  setSavingQuota(true);setMessage("");
  const {data,error:rpcError}=await supabase.rpc("rocy_vendeur_choisir_produits_gratuits",{p_produit_ids:selectedIds});
  if(rpcError)setMessage(t("quotaError"));
  else{const result=(data??{}) as QuotaResult;setMessage(t("quotaSaved")+" "+Number(result.en_ligne??selectedIds.length)+" / 5");await load(true);}
  setSavingQuota(false);
 }
 async function resubmit(id:number){if(resubmittingId!==null)return;setResubmittingId(id);setMessage("");try{const {data,error:rpcError}=await supabase.rpc("rocy_vendeur_resoumettre_annonce",{p_id:id});if(rpcError){const serverMessage=rpcError.message.toLowerCase();setMessage(serverMessage.includes("corrigez au moins un champ")?t("listingResubmitNeedsEdit"):serverMessage.includes("limite gratuite atteinte")?t("listingResubmitQuotaError"):t("listingResubmitError"));return;}if(!(data as {success?:boolean}|null)?.success){setMessage(t("listingResubmitError"));return;}setMessage(t("listingResubmitSuccess"));await load(true);}catch{setMessage(t("listingResubmitError"));}finally{setResubmittingId(null);}}
 function confirmDelete(product:Product){
  Alert.alert(t("deleteProduct"),t("confirmDeleteProduct"),[
   {text:t("back"),style:"cancel"},
   {text:t("deleteProduct"),style:"destructive",onPress:()=>void deleteProduct(product)}
  ]);
 }
 async function deleteProduct(product:Product){
  if(!user)return;
  const {data,error:deleteError}=await supabase.from("produits").delete().eq("id",product.id).eq("vendeur_id",user.id).select("id").maybeSingle();
  if(deleteError||!data){setMessage(t("productDeleteError"));return;}
  setMessage(t("productDeleted"));await load(true);
 }
 async function openCheckout(type:"boost"|"pro",productId?:number,months?:number){
  if(checkoutBusy)return;setCheckoutBusy(true);setMessage("");
  try{
   const body:Record<string,string|number>={type_avantage:type};
   if(type==="boost"&&productId)body.produit_id=productId;
   if(type==="pro"&&months)body.duree_mois=months;
   const {data,error:paymentError}=await supabase.functions.invoke("rocy-creer-paiement-avantage",{body});
   if(paymentError||!data?.success||!data?.checkout_url)throw new Error("payment");
   const url=new URL(data.checkout_url);
   if(url.protocol!=="https:"||url.hostname.toLowerCase()!=="process.fedapay.com")throw new Error("url");
   await Linking.openURL(url.toString());setMessage(t("boostCheckoutOpened"));
  }catch{setMessage(t("checkoutError"));}
  finally{setCheckoutBusy(false);}
 }
 async function useFreeBoost(productId:number){
  if(boostingId!==null)return;setBoostingId(productId);setMessage("");
  const {error:rpcError}=await supabase.rpc("rocy_utiliser_boost_pro_mensuel",{p_produit_id:productId});
  if(rpcError)setMessage(t("checkoutError"));
  else{setMessage(t("freeBoostSuccess"));setFreeBoostAvailable(false);await load(true);}
  setBoostingId(null);
 }
 async function subscribePro(){
  const months=Number(proMonths);
  if(!Number.isInteger(months)||months<1||months>120){setMessage(t("proMonthsInvalid"));return;}
  await openCheckout("pro",undefined,months);
 }
 const eligible=items.filter(p=>p.statut==="en_ligne"||p.statut==="en_pause_quota");
 const online=eligible.filter(p=>p.statut==="en_ligne").length;
 const paused=eligible.filter(p=>p.statut==="en_pause_quota").length;
 const showQuota=profile?.role==="vendeur"&&isPro===false&&(eligible.length>5||paused>0);
 if(authLoading||!user||loading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><CurrencySelector /><Pressable onPress={()=>void load(true)}><Text style={styles.refresh}>↻</Text></Pressable></View>
  <FlatList data={items} keyExtractor={item=>String(item.id)} contentContainerStyle={styles.content} onRefresh={()=>void load(true)} refreshing={refreshing}
   ListHeaderComponent={<><Text style={styles.eyebrow}>{t("sellerArea")}</Text><Text style={styles.title}>{t("sellerProductsTitle")}</Text><Text style={styles.subtitle}>{t("sellerProductsSubtitle")}</Text>
    <Pressable style={styles.primary} onPress={()=>router.push("/publier")}><Text style={styles.primaryText}>＋ {t("publishProduct")}</Text></Pressable>
    {isPro===false?<View style={styles.proBox}><Text style={styles.proTitle}>{t("proPlanTitle")}</Text><Text style={styles.proText}>{t("proPlanText")}</Text><Text style={styles.proLabel}>{t("proMonthsLabel")}</Text><TextInput value={proMonths} onChangeText={setProMonths} keyboardType="number-pad" style={styles.proInput}/><Pressable disabled={checkoutBusy} style={[styles.proButton,checkoutBusy&&styles.disabled]} onPress={()=>void subscribePro()}>{checkoutBusy?<ActivityIndicator color={NAVY}/>:<Text style={styles.proButtonText}>{t("proCheckout")}</Text>}</Pressable></View>:null}
    {isPro===true?<View style={styles.proBox}><Text style={styles.proTitle}>{t("proPlanTitle")} · PRO</Text><Text style={styles.proText}>{freeBoostAvailable===true?t("freeBoostAvailable"):freeBoostAvailable===false?t("freeBoostUsed"):t("checkoutError")}</Text></View>:null}
    {showQuota?<View style={styles.quota}>
     <Text style={styles.quotaTitle}>{t("freeQuotaTitle")}</Text><Text style={styles.quotaText}>{t("freeQuotaRule")}</Text>
     <Text style={styles.quotaCount}>{online} / 5</Text>
     {eligible.map(p=><Pressable key={p.id} style={styles.quotaItem} onPress={()=>toggleQuota(p.id)}>
      <View style={[styles.check,selectedIds.includes(p.id)&&styles.checked]}>{selectedIds.includes(p.id)?<Text style={styles.checkMark}>✓</Text>:null}</View>
      <View style={{flex:1}}><Text style={styles.quotaName}>{p.nom||p.titre||t("article")} · {formatAmount(p.prix??p.prix_produit??0)}</Text><Text style={styles.quotaState}>{p.statut==="en_ligne"?t("onlineStatus"):t("pausedStatus")}</Text></View>
     </Pressable>)}
     <Pressable style={[styles.primary,savingQuota&&styles.disabled]} disabled={savingQuota} onPress={()=>void saveQuota()}>{savingQuota?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>{t("quotaSave")}</Text>}</Pressable>
    </View>:null}
   </>}
   ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyText}>{error||t("sellerProductsEmpty")}</Text></View>}
   renderItem={({item})=>{
    const image=item.photo||item.photo_url||(Array.isArray(item.photos)?item.photos[0]:null);
    const amount=Number(item.prix??item.prix_produit);
    const status=item.statut==="en_ligne"?t("onlineStatus"):item.statut==="en_pause_quota"?t("pausedStatus"):t("otherStatus");
    return <View style={styles.card}>
     <View style={styles.productRow}>
      {image?<Image source={{uri:image}} style={styles.photo}/>:<View style={styles.photoPlaceholder}><Text style={styles.photoPlaceholderText}>ROCY</Text></View>}
      <View style={{flex:1}}><Text style={styles.productName}>{item.nom||item.titre||t("article")}</Text><Text style={styles.price}>{Number.isFinite(amount)?formatAmount(amount,language==="en"?"en-US":"fr-FR"):"—"}</Text><Text style={styles.status}>{status}</Text></View>
     </View>
     {!!item.ville&&<Text style={styles.detail}>{item.ville}{item.categorie?" · "+categoryLabel(item.categorie,t):""}</Text>}
     {item.statut==="refusee"?<><Text style={styles.refusalReason}>{t("listingRejectionReason")}: {item.motif_refus||t("listingRejectionNoReason")}</Text><Pressable disabled={resubmittingId===item.id} style={[styles.resubmit,resubmittingId===item.id&&{opacity:0.55}]} onPress={()=>Alert.alert(t("listingResubmitTitle"),t("listingResubmitConfirm"),[{text:t("back"),style:"cancel"},{text:t("listingResubmitAction"),onPress:()=>void resubmit(item.id)}])}>{resubmittingId===item.id?<ActivityIndicator color={NAVY}/>:<Text style={styles.resubmitText}>{t("listingResubmitAction")}</Text>}</Pressable></>:null}
     <View style={styles.actions}>
      <Pressable style={styles.edit} onPress={()=>router.push({pathname:"/publier",params:{id:String(item.id)}})}><Text style={styles.editText}>{t("editProduct")}</Text></Pressable>
      <Pressable style={styles.delete} onPress={()=>confirmDelete(item)}><Text style={styles.deleteText}>{t("deleteProduct")}</Text></Pressable>
     </View>
     {item.statut==="en_ligne"?<View style={styles.boostActions}>
      {item.boost_fin&&new Date(item.boost_fin).getTime()>Date.now()&&(!item.boost_debut||new Date(item.boost_debut).getTime()<=Date.now())?<Text style={styles.boostActive}>{t("boostActive")}</Text>:<Pressable disabled={checkoutBusy} style={styles.boostButton} onPress={()=>void openCheckout("boost",item.id)}><Text style={styles.boostButtonText}>{t("boostProduct")}</Text></Pressable>}
      {isPro===true&&freeBoostAvailable===true?<Pressable disabled={boostingId!==null} style={styles.freeBoostButton} onPress={()=>void useFreeBoost(item.id)}>{boostingId===item.id?<ActivityIndicator color={NAVY}/>:<Text style={styles.freeBoostText}>{t("useFreeBoost")}</Text>}</Pressable>:null}
     </View>:null}
    </View>;
   }}/>
  {!!error&&items.length>0?<Text style={styles.error}>{error}</Text>:null}
  {!!message?<Text style={styles.message}>{message}</Text>:null}
 </SafeAreaView>;
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},refresh:{color:NAVY,fontSize:22,fontWeight:"700"},
 content:{padding:20,paddingBottom:36,flexGrow:1},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"800",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:16},
 primary:{minHeight:48,borderRadius:12,backgroundColor:NAVY,alignItems:"center",justifyContent:"center",paddingHorizontal:14,marginBottom:14},primaryText:{color:"#FFFFFF",fontSize:13,fontWeight:"800"},card:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#EEF0F3",padding:14,marginBottom:12},productRow:{flexDirection:"row",alignItems:"center",gap:12},photo:{width:78,height:78,borderRadius:12,backgroundColor:"#F0F2F5"},photoPlaceholder:{width:78,height:78,borderRadius:12,backgroundColor:"#F0F2F5",alignItems:"center",justifyContent:"center"},photoPlaceholderText:{color:"#9A7B00",fontWeight:"900"},productName:{color:NAVY,fontSize:14,fontWeight:"800"},price:{color:NAVY,fontSize:13,fontWeight:"900",marginTop:4},status:{color:"#687386",fontSize:11,marginTop:4},detail:{color:"#687386",fontSize:11,marginTop:10},actions:{flexDirection:"row",gap:10,marginTop:13},edit:{flex:1,minHeight:40,borderRadius:10,backgroundColor:"#F8F0D9",alignItems:"center",justifyContent:"center"},editText:{color:NAVY,fontSize:12,fontWeight:"800"},delete:{minHeight:40,paddingHorizontal:14,borderRadius:10,borderWidth:1,borderColor:"#E5C6C4",alignItems:"center",justifyContent:"center"},deleteText:{color:"#A33A32",fontSize:12,fontWeight:"800"},
 proBox:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E9D9A8",borderRadius:14,padding:14,marginBottom:16},proTitle:{color:NAVY,fontSize:14,fontWeight:"900"},proText:{color:"#665414",fontSize:12,lineHeight:18,marginTop:6},proLabel:{color:NAVY,fontSize:11,fontWeight:"700",marginTop:10},proInput:{minHeight:40,borderWidth:1,borderColor:"#DCE2E9",borderRadius:9,paddingHorizontal:10,marginTop:6,color:NAVY,backgroundColor:"#FFFFFF"},proButton:{minHeight:42,borderRadius:10,backgroundColor:"#F8F0D9",alignItems:"center",justifyContent:"center",marginTop:10},proButtonText:{color:NAVY,fontSize:12,fontWeight:"900"},boostActions:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:8,marginTop:10},boostButton:{minHeight:38,paddingHorizontal:11,borderRadius:9,backgroundColor:"#F8F0D9",alignItems:"center",justifyContent:"center"},boostButtonText:{color:NAVY,fontSize:11,fontWeight:"800"},freeBoostButton:{minHeight:38,paddingHorizontal:11,borderRadius:9,borderWidth:1,borderColor:GOLD,alignItems:"center",justifyContent:"center"},freeBoostText:{color:NAVY,fontSize:11,fontWeight:"800"},boostActive:{color:"#16794A",fontSize:11,fontWeight:"900"},quota:{backgroundColor:"#FBF6E8",borderWidth:1,borderColor:"#E9D9A8",borderRadius:14,padding:14,marginBottom:16},quotaTitle:{color:NAVY,fontSize:14,fontWeight:"900"},quotaText:{color:"#665414",fontSize:12,lineHeight:18,marginTop:6},quotaCount:{color:NAVY,fontSize:13,fontWeight:"900",marginTop:10},quotaItem:{flexDirection:"row",alignItems:"center",gap:10,backgroundColor:"#FFFFFF",borderRadius:10,padding:10,marginTop:8},check:{width:22,height:22,borderRadius:6,borderWidth:1,borderColor:"#B9C3CF",alignItems:"center",justifyContent:"center"},checked:{backgroundColor:NAVY,borderColor:NAVY},checkMark:{color:"#FFFFFF",fontWeight:"900"},quotaName:{color:NAVY,fontSize:11,fontWeight:"700"},quotaState:{color:"#687386",fontSize:10,marginTop:3},disabled:{opacity:0.5},
 refusalReason:{color:"#A33A32",fontSize:12,lineHeight:18,marginTop:12},resubmit:{minHeight:40,borderRadius:10,backgroundColor:"#F8F0D9",alignItems:"center",justifyContent:"center",marginTop:10},resubmitText:{color:NAVY,fontSize:12,fontWeight:"800"},
 empty:{backgroundColor:"#FFFFFF",borderRadius:15,padding:24,alignItems:"center",marginTop:18},emptyText:{color:NAVY,fontSize:13,textAlign:"center"},error:{color:"#B42318",fontSize:12,textAlign:"center",padding:10},message:{color:"#536273",fontSize:12,textAlign:"center",padding:10}
});
