import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ExpoLinking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { supabase, supabasePublic } from "../../src/lib/supabase";
import { useTranslation } from "../../src/i18n";
import { useAuth } from "../../src/lib/auth";
import { useCurrency } from "../../src/lib/currency";
import { CurrencySelector } from "../../src/components/CurrencySelector";
const NAVY="#17243A";
const GOLD="#E6B800";
type ProductDetail = {
  id:number;vendeur_id:string|null;nom:string;description:string|null;prix:number|string;
  categorie:string|null;ville:string|null;photo:string|null;photos:string[]|null;
  nom_vendeur:string|null;nom_entreprise:string|null;type_vendeur:"particulier"|"entreprise"|null;
  boost_debut:string|null;boost_fin:string|null;fin_pro_vendeur:string|null;created_at:string|null;
};
export default function ProductDetailScreen(){
 const router=useRouter();const params=useLocalSearchParams<{id:string}>();const {t,language}=useTranslation();const {user}=useAuth();const {formatAmount}=useCurrency();
 const [product,setProduct]=useState<ProductDetail|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState(false);
 const [quantity,setQuantity]=useState("1");const [option,setOption]=useState("");const [ordering,setOrdering]=useState(false);const [orderMessage,setOrderMessage]=useState("");const [orderId,setOrderId]=useState<string|null>(null);
 useEffect(()=>{
  let active=true;
  async function load(){
   const id=Number(params.id);if(!Number.isSafeInteger(id)||id<=0){setError(true);setLoading(false);return;}
   const {data,error:queryError}=await supabasePublic.from("rocy_catalogue_public").select("id,nom,prix,description,categorie,ville,photo,photos,nom_vendeur,nom_entreprise,type_vendeur,created_at,boost_debut,boost_fin,fin_pro_vendeur").eq("id",id).maybeSingle();
   if(!active)return;
   if(queryError||!data){setError(true);setLoading(false);return;}
   let vendeurId:string|null=null;
   if(user){
    const {data:vendeurData,error:vendeurError}=await supabase.rpc("rocy_lire_vendeur_produit",{p_produit_id:id});
    if(!active)return;
    if(!vendeurError) vendeurId=typeof vendeurData==="string"?vendeurData:null;
   }
   setProduct({...data,vendeur_id:vendeurId} as ProductDetail);setLoading(false);
  }
  void load();return()=>{active=false;};
 },[params.id,user?.id]);
 const images=useMemo(()=>{
  if(!product)return [];
  const candidates=[product.photo,...(product.photos??[])];
  return Array.from(new Set(candidates.filter((value):value is string=>typeof value==="string"&&value.trim().length>0)));
 },[product]);
 const amount=product?Number(product.prix):NaN;
 const qty=Number(quantity);
 const validQuantity=Number.isInteger(qty)&&qty>=1&&qty<=1000;
 const total=amount*qty;
 const locale=language==="de"?"de-DE":language==="en"?"en-US":language==="es"?"es-ES":language==="pt"?"pt-PT":language==="ar"?"ar":"fr-FR";
 const price=Number.isFinite(amount)&&amount>0?formatAmount(amount,locale):t("priceConfirm");
 const totalLabel=Number.isSafeInteger(total)&&total>0?formatAmount(total,locale):t("priceConfirm");

 async function createOrderAndPay(){
  if(!product)return;
  if(!user){router.push("/connexion");return;}
  if(!validQuantity){setOrderMessage(t("invalidQuantity"));return;}
  setOrdering(true);setOrderMessage("");setOrderId(null);
  let createdOrderId:string|null=null;
  try{
   const {data,error:orderError}=await supabase.rpc("rocy_acheteur_creer_commande",{
    p_produit_id:product.id,p_taille:option.trim()||null,p_qty:qty
   });
   if(orderError)throw orderError;
   if(typeof data!=="string"||!data)throw new Error("Order identifier missing");
   createdOrderId=data;setOrderId(data);
   const {data:payment,error:paymentError}=await supabase.functions.invoke("rocy-creer-paiement",{body:{commande_id:data}});
   if(paymentError||!payment?.success||typeof payment.checkout_url!=="string"){
    setOrderMessage(t("paymentUnavailable"));return;
   }
   let checkout:URL;
   try{checkout=new URL(payment.checkout_url);}catch{setOrderMessage(t("paymentUnavailable"));return;}
   if(checkout.protocol!=="https:"||checkout.hostname.toLowerCase()!=="process.fedapay.com"){
    setOrderMessage(t("paymentUnavailable"));return;
   }
   const returnUrl=ExpoLinking.createURL("paiement-retour");
   await WebBrowser.openAuthSessionAsync(checkout.toString(),returnUrl);
   router.push({pathname:"/achats/[id]",params:{id:data}});
  }catch{
   setOrderMessage(createdOrderId?t("paymentUnavailable"):t("orderFailed"));
  }finally{setOrdering(false);}
 }

 return (
  <SafeAreaView style={styles.safe}>
   <View style={styles.header}><Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><View style={{flexDirection:"row",alignItems:"center",gap:6}}><CurrencySelector /><Pressable onPress={()=>router.push("/langue")}><Text style={styles.lang}>{language.toUpperCase()}</Text></Pressable></View></View>
   {loading?<View style={styles.center}><ActivityIndicator size="large" color={GOLD}/><Text style={styles.muted}>{t("loading")}</Text></View>
   :error||!product?<View style={styles.center}><Text style={styles.title}>{t("unavailable")}</Text><Text style={styles.muted}>{t("loadError")}</Text><Pressable onPress={()=>router.back()} style={styles.action}><Text style={styles.actionText}>{t("back")}</Text></Pressable></View>
   :<ScrollView contentContainerStyle={styles.content}>
    {images.length?<ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={styles.gallery}>{images.map((uri,index)=><Image key={uri+index} source={{uri}} style={styles.heroImage} resizeMode="cover"/>)}</ScrollView>:<View style={[styles.heroImage,styles.fallback]}><Text style={styles.fallbackText}>ROCYINTER</Text></View>}
    <View style={styles.details}>
     {!!product.categorie?<Text style={styles.category}>{product.categorie}</Text>:null}
     <Text style={styles.title}>{product.nom}</Text><Text style={styles.price}>{price}</Text>
     {!!product.ville?<Text style={styles.location}>{product.ville}</Text>:null}
     <View style={styles.separator}/>
     <Text style={styles.sectionTitle}>{language==="fr"?"Description":language==="en"?"Description":language==="es"?"Descripción":language==="pt"?"Descrição":language==="de"?"Beschreibung":language==="ar"?"الوصف":"Àpèjúwe"}</Text>
     <Text style={[styles.description,language==="ar"&&styles.rtl]}>{product.description?.trim()||"—"}</Text>
     {!!product.nom_vendeur?<><View style={styles.separator}/><Text style={styles.sectionTitle}>{language==="fr"?"Vendeur":language==="en"?"Seller":language==="es"?"Vendedor":language==="pt"?"Vendedor":language==="de"?"Verkäufer":language==="ar"?"البائع":"Olùtajà"}</Text><Text style={styles.seller}>{product.type_vendeur==="entreprise"&&product.nom_entreprise?product.nom_entreprise:(product.nom_vendeur||t("seller"))}</Text></>:null}
     {(!user||(product.vendeur_id&&user.id!==product.vendeur_id))?<Pressable style={styles.contactButton} onPress={()=>user&&product.vendeur_id?router.push({pathname:"/messages",params:{produit_id:String(product.id),vendeur_id:product.vendeur_id,produit_nom:product.nom,produit_photo:images[0]||"",vendeur_nom:product.type_vendeur==="entreprise"&&product.nom_entreprise?product.nom_entreprise:(product.nom_vendeur||"")}}):router.push("/connexion")}><Text style={styles.contactButtonText}>{({fr:"Contacter le vendeur",en:"Contact seller",es:"Contactar al vendedor",pt:"Contactar o vendedor",de:"Verkäufer kontaktieren",ar:"مراسلة البائع",yo:"Kan sí olùtà"} as Record<string,string>)[language]}</Text></Pressable>:null}
     <View style={styles.orderPanel}>
      <Text style={styles.orderTitle}>{t("orderTitle")}</Text>
      {!user?<><Text style={styles.orderHint}>{t("signInToOrder")}</Text><Pressable onPress={()=>router.push("/connexion")} style={styles.orderButton}><Text style={styles.orderButtonText}>{t("login")}</Text></Pressable></>:<>
       <Text style={styles.fieldLabel}>{t("quantity")}</Text>
       <TextInput value={quantity} onChangeText={value=>{setQuantity(value.replace(/[^0-9]/g,""));setOrderMessage("");}} keyboardType="number-pad" maxLength={4} style={styles.input} editable={!ordering}/><Text style={styles.quantityHint}>{t("quantityLimit")}</Text>
       <Text style={styles.fieldLabel}>{t("optionOptional")}</Text>
       <TextInput value={option} onChangeText={setOption} style={styles.input} editable={!ordering} maxLength={100}/>
       <View style={styles.totalRow}><Text style={styles.totalLabel}>{t("orderTotal")}</Text><Text style={styles.totalValue}>{validQuantity?totalLabel:t("priceConfirm")}</Text></View>
       <Pressable disabled={ordering||!validQuantity} onPress={()=>void createOrderAndPay()} style={[styles.orderButton,(ordering||!validQuantity)&&styles.disabled]}>
        {ordering?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.orderButtonText}>{t("orderPay")}</Text>}
       </Pressable>
      </>}
      {!!orderMessage?<Text accessibilityRole="alert" style={styles.orderMessage}>{orderMessage}</Text>:null}
      {!!orderId?<Pressable onPress={()=>router.push("/achats")} style={styles.purchasesLink}><Text style={styles.purchasesLinkText}>{t("viewPurchases")}</Text></Pressable>:null}
     </View>
    </View>
   </ScrollView>}
  </SafeAreaView>
 );
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},lang:{color:NAVY,fontSize:11,fontWeight:"800",borderWidth:1,borderColor:"#E5E9EF",borderRadius:9,paddingHorizontal:9,paddingVertical:7},
 content:{paddingBottom:32},gallery:{width:"100%"},heroImage:{width:360,height:320,backgroundColor:"#EEF0F3"},fallback:{alignItems:"center",justifyContent:"center"},fallbackText:{color:"#A2AAB5",fontSize:16,fontWeight:"900",letterSpacing:2},
 details:{backgroundColor:"#FFFFFF",padding:20,borderTopLeftRadius:22,borderTopRightRadius:22,marginTop:-10},category:{color:"#9A7B00",fontSize:11,fontWeight:"800",textTransform:"uppercase",letterSpacing:1},title:{color:NAVY,fontSize:23,fontWeight:"800",lineHeight:30,marginTop:7},price:{color:NAVY,fontSize:20,fontWeight:"900",marginTop:12},location:{color:"#687386",fontSize:13,marginTop:7},
 separator:{height:1,backgroundColor:"#EEF0F3",marginVertical:20},sectionTitle:{color:NAVY,fontSize:14,fontWeight:"800"},description:{color:"#536273",fontSize:14,lineHeight:23,marginTop:9},rtl:{textAlign:"right",writingDirection:"rtl"},seller:{color:"#536273",fontSize:14,marginTop:8},
 contactButton:{minHeight:46,borderWidth:1,borderColor:GOLD,borderRadius:12,alignItems:"center",justifyContent:"center",marginTop:16,paddingHorizontal:12},contactButtonText:{color:NAVY,fontSize:13,fontWeight:"800"},orderPanel:{marginTop:24,padding:16,backgroundColor:"#F7F8FA",borderRadius:16,borderWidth:1,borderColor:"#E8ECF1"},orderTitle:{color:NAVY,fontSize:16,fontWeight:"900",marginBottom:12},orderHint:{color:"#687386",fontSize:13,lineHeight:19},fieldLabel:{color:NAVY,fontSize:12,fontWeight:"700",marginTop:12,marginBottom:7},quantityHint:{color:"#687386",fontSize:10,marginTop:5},input:{minHeight:46,backgroundColor:"#FFFFFF",borderRadius:11,borderWidth:1,borderColor:"#E0E5EB",paddingHorizontal:12,color:NAVY,fontSize:14},
 totalRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10,marginTop:18,paddingVertical:12,borderTopWidth:1,borderTopColor:"#E4E8EE"},totalLabel:{color:"#687386",fontSize:12},totalValue:{color:NAVY,fontSize:16,fontWeight:"900"},
 orderButton:{minHeight:50,backgroundColor:NAVY,borderRadius:12,alignItems:"center",justifyContent:"center",marginTop:12,paddingHorizontal:12},orderButtonText:{color:"#FFFFFF",fontSize:13,fontWeight:"800",textAlign:"center"},disabled:{opacity:0.45},orderMessage:{color:"#536273",fontSize:12,lineHeight:18,marginTop:12},purchasesLink:{paddingVertical:12,alignItems:"center"},purchasesLinkText:{color:"#123B5D",fontSize:12,fontWeight:"800"},
 center:{flex:1,alignItems:"center",justifyContent:"center",padding:26},muted:{color:"#687386",fontSize:13,lineHeight:20,textAlign:"center",marginTop:9},action:{marginTop:18,paddingHorizontal:20,paddingVertical:11,backgroundColor:NAVY,borderRadius:12},actionText:{color:"#FFFFFF",fontSize:13,fontWeight:"700"}
});
