import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import { useCurrency } from "../src/lib/currency";
import { CurrencySelector } from "../src/components/CurrencySelector";

const NAVY="#17243A", GOLD="#E6B800", MAX_PROOF_BYTES=5*1024*1024;
type Sale={
 id:string;nom_produit:string|null;nom_acheteur:string|null;ville_acheteur:string|null;
 qty:number|null;taille:string|null;montant_total:number|string|null;total:number|string|null;
 statut:string|null;created_at:string|null;date_commande:string|null;
 transporteur:string|null;transporteur_autre:string|null;numero_colis:string|null;
 telephone_livreur:string|null;note_envoi:string|null;date_envoi:string|null;
};
const statusKey:Record<string,string>={paiement_confirme:"paidStatus",envoye:"shippedStatus",en_attente_paiement:"pendingPaymentStatus"};

export default function SellerOrdersScreen(){
 const router=useRouter();const {t,language}=useTranslation();const {formatAmount}=useCurrency();const {user,loading:authLoading}=useAuth();
 const [items,setItems]=useState<Sale[]>([]);const [loading,setLoading]=useState(true);const [refreshing,setRefreshing]=useState(false);
 const [error,setError]=useState("");const [message,setMessage]=useState("");const [activeId,setActiveId]=useState<string|null>(null);
 const [carrier,setCarrier]=useState("");const [otherCarrier,setOtherCarrier]=useState("");const [trackingNumber,setTrackingNumber]=useState("");
 const [deliveryPhone,setDeliveryPhone]=useState("");const [shipmentNote,setShipmentNote]=useState("");
 const [proof,setProof]=useState<ImagePicker.ImagePickerAsset|null>(null);const [sending,setSending]=useState(false);const [picking,setPicking]=useState(false);
 const load=useCallback(async(refresh=false)=>{
  if(refresh)setRefreshing(true);else setLoading(true);setError("");
  try{const {data,error:rpcError}=await supabase.rpc("rocy_vendeur_mes_commandes");if(rpcError)throw rpcError;setItems((data??[]) as Sale[]);}
  catch{setError(t("sellerLoadError"));}finally{setLoading(false);setRefreshing(false);}
 },[t]);
 useEffect(()=>{if(!authLoading&&!user)router.replace("/connexion");else if(user)void load();},[authLoading,user,router,load]);
 function openForm(id:string){setActiveId(id);setCarrier("");setOtherCarrier("");setTrackingNumber("");setDeliveryPhone("");setShipmentNote("");setProof(null);setMessage("");}
 async function chooseProof(){
  setPicking(true);setMessage("");
  try{
   const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,quality:0.85});
   if(!result.canceled&&result.assets?.[0]){
    const asset=result.assets[0];
    if(asset.fileSize&&asset.fileSize>MAX_PROOF_BYTES){setMessage(t("proofTooLarge"));}
    else if(asset.mimeType&&!["image/jpeg","image/png","image/webp"].includes(asset.mimeType)){setMessage(t("proofUnsupported"));}
    else setProof(asset);
   }
  }catch{setMessage(t("pickProofError"));}
  finally{setPicking(false);}
 }
 async function declareShipment(order:Sale){
  if(!user||!activeId)return;
  const carrierValue=carrier.trim(),number=trackingNumber.trim();
  if(carrierValue.length<2||number.length<2){setMessage(t("requiredShipping"));return;}
  if(carrierValue.toLowerCase()==="autre"&&!otherCarrier.trim()){setMessage(t("otherCarrierRequired"));return;}
  if(shipmentNote.length>500){setMessage(t("shipmentError"));return;}
  setSending(true);setMessage("");let uploadedPath:string|null=null;
  try{
   if(proof){
    const mime=proof.mimeType||"image/jpeg";
    if(!["image/jpeg","image/png","image/webp"].includes(mime))throw new Error("proof-format");
    const response=await fetch(proof.uri);if(!response.ok)throw new Error("proof-read");
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength>MAX_PROOF_BYTES)throw new Error("proof-size");
    const extension=mime==="image/png"?"png":mime==="image/webp"?"webp":"jpg";
    uploadedPath=`${user.id}/${order.id}/preuve-${Date.now()}.${extension}`;
    const {error:uploadError}=await supabase.storage.from("preuves_expedition").upload(uploadedPath,bytes,{contentType:mime,upsert:false});
    if(uploadError)throw uploadError;
   }
   const {error:rpcError}=await supabase.rpc("rocy_vendeur_declarer_expedition",{
    p_commande_id:order.id,p_transporteur:carrierValue,p_numero_colis:number,
    p_transporteur_autre:carrierValue.toLowerCase()==="autre"?otherCarrier.trim():null,
    p_telephone_livreur:deliveryPhone.trim()||null,p_preuve_envoi:uploadedPath,
    p_note:shipmentNote.trim()||null
   });
   if(rpcError)throw rpcError;
   setMessage(t("shipmentSaved"));setActiveId(null);setProof(null);await load(true);
  }catch(err){
   if(uploadedPath)await supabase.storage.from("preuves_expedition").remove([uploadedPath]).catch(()=>undefined);
   const messageCode=err instanceof Error?err.message:"";
   setMessage(messageCode==="proof-size"?t("proofTooLarge"):messageCode==="proof-format"?t("proofUnsupported"):t("shipmentError"));
  }finally{setSending(false);}
 }
 if(authLoading||!user||loading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><CurrencySelector /><Pressable onPress={()=>void load(true)}><Text style={styles.refresh}>↻</Text></Pressable></View>
  <FlatList data={items} keyExtractor={item=>item.id} contentContainerStyle={styles.content} onRefresh={()=>void load(true)} refreshing={refreshing}
   ListHeaderComponent={<><Text style={styles.eyebrow}>{t("sellerArea")}</Text><Text style={styles.title}>{t("sellerOrdersTitle")}</Text><Text style={styles.subtitle}>{t("sellerOrdersSubtitle")}</Text></>}
   ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>{error||t("sellerEmpty")}</Text></View>}
   renderItem={({item})=>{
    const amount=Number(item.montant_total??item.total);const status=item.statut||"";
    const date=item.date_commande||item.created_at;
    const formattedDate=date&&!Number.isNaN(Date.parse(date))?new Date(date).toLocaleDateString(language==="en"?"en-US":language==="de"?"de-DE":"fr-FR"):"";
    const canShip=status==="paiement_confirme";
    const isOpen=activeId===item.id;
    return <View style={styles.card}>
     <Text style={styles.product}>{item.nom_produit||t("article")}</Text>
     <Text style={styles.detail}>{t("buyer")} : {item.nom_acheteur||"—"}</Text>
     {!!item.ville_acheteur&&<Text style={styles.detail}>{t("buyerCity")} : {item.ville_acheteur}</Text>}
     <View style={styles.meta}><Text style={styles.detail}>{t("quantity")}: {item.qty??1}</Text>{!!item.taille&&<Text style={styles.detail}>{item.taille}</Text>}</View>
     <View style={styles.bottom}><View><Text style={styles.amount}>{Number.isFinite(amount)?formatAmount(amount,language==="en"?"en-US":"fr-FR"):"—"}</Text>{!!formattedDate&&<Text style={styles.date}>{formattedDate}</Text>}</View><Text style={styles.status}>{t(statusKey[status]||"otherStatus")}</Text></View>
     {status==="envoye"?<View style={styles.shipped}><Text style={styles.shippedText}>{item.transporteur==="autre"?(item.transporteur_autre||""):item.transporteur||""}{item.numero_colis?" · "+item.numero_colis:""}</Text></View>:null}
     {canShip&&!isOpen?<Pressable style={styles.button} onPress={()=>openForm(item.id)}><Text style={styles.buttonText}>{t("submitShipment")}</Text></Pressable>:null}
     {canShip&&isOpen?<View style={styles.form}>
      <Text style={styles.label}>{t("carrier")}</Text><TextInput value={carrier} onChangeText={setCarrier} autoCapitalize="words" style={styles.input} placeholder={t("carrierExample")}/>
      {carrier.trim().toLowerCase()==="autre"?<><Text style={styles.label}>{t("otherCarrier")}</Text><TextInput value={otherCarrier} onChangeText={setOtherCarrier} style={styles.input} placeholder={t("otherCarrier")}/></>:null}
      <Text style={styles.label}>{t("trackingNumber")}</Text><TextInput value={trackingNumber} onChangeText={setTrackingNumber} style={styles.input} autoCapitalize="characters" placeholder={t("trackingNumber")}/>
      <Text style={styles.label}>{t("deliveryPhone")}</Text><TextInput value={deliveryPhone} onChangeText={setDeliveryPhone} style={styles.input} keyboardType="phone-pad" placeholder={t("deliveryPhone")}/>
      <Text style={styles.label}>{t("shipmentNote")}</Text><TextInput value={shipmentNote} onChangeText={setShipmentNote} style={styles.input} maxLength={500} placeholder={t("shipmentNote")}/>
      <Text style={styles.label}>{t("proofImage")}</Text>
      {proof?<View style={styles.proofRow}><Image source={{uri:proof.uri}} style={styles.preview}/><Pressable onPress={()=>setProof(null)}><Text style={styles.remove}>{t("removeProof")}</Text></Pressable></View>:null}
      <Pressable style={styles.outline} onPress={()=>void chooseProof()} disabled={picking}><Text style={styles.outlineText}>{picking?"…":t("chooseProof")}</Text></Pressable>
      <Text style={styles.hint}>JPEG, PNG ou WebP · 5 Mo maximum</Text>
      <Pressable style={[styles.button,(sending||picking)&&styles.disabled]} disabled={sending||picking} onPress={()=>void declareShipment(item)}>{sending?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.buttonText}>{t("submitShipment")}</Text>}</Pressable>
      <Pressable style={styles.cancel} onPress={()=>setActiveId(null)}><Text style={styles.cancelText}>{t("back")}</Text></Pressable>
     </View>:null}
    </View>;
   }}/>
  {!!error&&items.length>0?<Text style={styles.error}>{error}</Text>:null}
  {!!message?<Text style={styles.message}>{message}</Text>:null}
 </SafeAreaView>;
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},refresh:{color:NAVY,fontSize:22,fontWeight:"700"},
 content:{padding:20,paddingBottom:34,flexGrow:1},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"800",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:18},
 card:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#EEF0F3",padding:15,marginBottom:12},product:{color:NAVY,fontSize:15,fontWeight:"800"},detail:{color:"#687386",fontSize:12,marginTop:7},meta:{flexDirection:"row",gap:14,marginTop:4},bottom:{borderTopWidth:1,borderTopColor:"#F0F2F5",marginTop:12,paddingTop:12,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},amount:{color:NAVY,fontSize:14,fontWeight:"900"},date:{color:"#8993A2",fontSize:10,marginTop:4},status:{color:"#536273",fontSize:11,fontWeight:"700",textAlign:"right",flexShrink:1},
 button:{minHeight:46,backgroundColor:NAVY,borderRadius:12,alignItems:"center",justifyContent:"center",marginTop:14,paddingHorizontal:12},buttonText:{color:"#FFFFFF",fontSize:12,fontWeight:"800"},form:{borderTopWidth:1,borderTopColor:"#EEF0F3",marginTop:14,paddingTop:12},label:{color:NAVY,fontSize:12,fontWeight:"700",marginTop:10,marginBottom:6},input:{minHeight:44,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,paddingHorizontal:12,color:NAVY,fontSize:13,backgroundColor:"#FFFFFF"},outline:{minHeight:42,borderRadius:11,borderWidth:1,borderColor:GOLD,alignItems:"center",justifyContent:"center",marginTop:10},outlineText:{color:NAVY,fontSize:12,fontWeight:"800"},hint:{color:"#8993A2",fontSize:10,marginTop:6},proofRow:{flexDirection:"row",alignItems:"center",gap:12,marginTop:8},preview:{width:64,height:64,borderRadius:10},remove:{color:"#A33A32",fontSize:11,fontWeight:"700"},cancel:{alignItems:"center",padding:12,marginTop:4},cancelText:{color:"#687386",fontSize:12,fontWeight:"700"},shipped:{marginTop:12,padding:10,backgroundColor:"#F5F7FA",borderRadius:10},shippedText:{color:"#536273",fontSize:11},empty:{alignItems:"center",padding:24,marginTop:20,backgroundColor:"#FFFFFF",borderRadius:16},emptyTitle:{color:NAVY,fontSize:14,fontWeight:"700",textAlign:"center"},error:{color:"#B42318",fontSize:12,textAlign:"center",padding:10},message:{color:"#536273",fontSize:12,textAlign:"center",padding:10},disabled:{opacity:0.5}
});
