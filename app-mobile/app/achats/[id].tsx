import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { ActivityIndicator, Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "../../src/lib/supabase";
import { useAuth } from "../../src/lib/auth";
import { useTranslation } from "../../src/i18n";
import { useCurrency } from "../../src/lib/currency";
import { CurrencySelector } from "../../src/components/CurrencySelector";
const NAVY="#17243A",GOLD="#E6B800";
type Order={id:string;nom_produit:string|null;nom_vendeur:string|null;qty:number|null;taille:string|null;prix:number|string|null;total:number|string|null;montant_total:number|string|null;statut:string|null;created_at:string|null;date_commande:string|null};
type Tracking={id:string;statut_suivi:string;preuve_livraison:string|null;note:string|null;created_at:string};
type Confirmation={id:string;commande_id:string;confirmation:string;note:string|null;created_at:string};
type BuyerDisputeSummary={id:string;commande_id:string};
function parseJson(value:unknown):unknown{if(typeof value==="string"){try{return JSON.parse(value);}catch{return null;}}return value;}

export default function OrderDetailScreen(){
 const router=useRouter();const {id}=useLocalSearchParams<{id:string}>();const {user,loading:authLoading}=useAuth();const {t,language}=useTranslation();const {formatAmount}=useCurrency();
 const [order,setOrder]=useState<Order|null>(null);const [tracking,setTracking]=useState<Tracking[]>([]);const [confirmation,setConfirmation]=useState<Confirmation|null>(null);const [existingLitigeId,setExistingLitigeId]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);const [refreshing,setRefreshing]=useState(false);const [confirming,setConfirming]=useState(false);const [withdrawing,setWithdrawing]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");const [disputeForm,setDisputeForm]=useState(false);const [disputeReason,setDisputeReason]=useState("");const [disputeDescription,setDisputeDescription]=useState("");const [disputeSending,setDisputeSending]=useState(false);const [disputeSubmitted,setDisputeSubmitted]=useState(false);
 const load=useCallback(async()=>{
  setError("");
  try{
   const {data:orders,error:ordersError}=await supabase.rpc("rocy_acheteur_mes_commandes");
   if(ordersError)throw ordersError;
   const found=((orders??[]) as Order[]).find(item=>item.id===id);
   if(!found)throw new Error("Order not found");
   setOrder(found);
   const [trackingResult,confirmationResult,disputesResult]=await Promise.all([
    supabase.rpc("rocy_livraison_consulter_suivi",{p_commande_id:id}),
    supabase.rpc("rocy_consulter_confirmation_reception",{p_commande_id:id}),
    supabase.rpc("rocy_acheteur_lister_mes_litiges")
   ]);
   if(trackingResult.error)throw trackingResult.error;
   if(confirmationResult.error)throw confirmationResult.error;
   const events=(trackingResult.data??[]) as Tracking[];
   setTracking(events);
   setConfirmation(((confirmationResult.data??[]) as Confirmation[])[0]??null);
   if(!disputesResult.error){
    const rows=parseJson(disputesResult.data);
    const ownCase=Array.isArray(rows)?(rows as BuyerDisputeSummary[]).find(item=>item.commande_id===id):null;
    setExistingLitigeId(ownCase?.id??null);
   }else setExistingLitigeId(null);
  }catch{setError(t("orderDetailError"));setOrder(null);setTracking([]);setConfirmation(null);}
  finally{setLoading(false);setRefreshing(false);}
 },[id,t]);
 useEffect(()=>{
  if(!authLoading&&!user)router.replace("/connexion");
  else if(user)void load();
 },[authLoading,user,router,load]);
 const appState=useRef(AppState.currentState);
 useEffect(()=>{
  const subscription=AppState.addEventListener("change",nextState=>{
   const wasBackground=appState.current==="background"||appState.current==="inactive";
   appState.current=nextState;
   if(wasBackground&&nextState==="active"&&user)void load();
  });
  return ()=>subscription.remove();
 },[load,user]);
 async function openDispute(){
  if(!id||!confirmation)return;
  const reason=disputeReason.trim(),description=disputeDescription.trim();
  if(!reason){setMessage(t("disputeReasonRequired"));return;}
  if(description.length<10||description.length>5000){setMessage(t("disputeDescriptionInvalid"));return;}
  setDisputeSending(true);setMessage("");
  const {data:litigeId,error:rpcError}=await supabase.rpc("rocy_ouvrir_litige",{p_commande_id:id,p_motif:reason,p_description:description});
  if(rpcError)setMessage(t("disputeError"));
  else{setDisputeSubmitted(true);setDisputeForm(false);setMessage(t("disputeOpened"));if(typeof litigeId==="string"&&litigeId)router.push(`/litiges/${litigeId}`);else router.push("/litiges");}
  setDisputeSending(false);
 }
 async function withdrawUnpaidOrder(){
  if(!id||!order||order.statut!=="en_attente_paiement")return;
  setWithdrawing(true);setMessage("");
  try{
   const {data,error:functionError}=await supabase.functions.invoke("rocy-acheteur-retirer-commande",{body:{commande_id:id}});
   if(functionError||data?.success!==true)throw functionError||new Error("Removal not confirmed");
   router.replace("/achats");
  }catch{
   setMessage(t("withdrawOrderError"));
   setWithdrawing(false);
  }
 }
 function confirmWithdrawOrder(){
  Alert.alert(t("withdrawOrderTitle"),t("withdrawOrderConfirm"),[
   {text:t("back"),style:"cancel"},
   {text:t("withdrawOrderAction"),style:"destructive",onPress:()=>void withdrawUnpaidOrder()}
  ]);
 }
 async function confirmReceipt(){
  if(!id)return;
  setConfirming(true);setMessage("");
  const {error:rpcError}=await supabase.rpc("rocy_acheteur_confirmer_reception",{p_commande_id:id,p_note:null});
  if(rpcError)setMessage(t("receiptConfirmError"));
  else{setMessage(t("receiptSaved"));await load();}
  setConfirming(false);
 }
 const stepLabels:Record<string,string>={pris_en_charge:t("trackingTaken"),en_transit:t("trackingTransit"),tentative_livraison:t("trackingAttempt"),livre_transporteur:t("trackingDelivered"),incident:t("trackingIncident")};
 const orderLabels:Record<string,string>={en_attente_paiement:t("orderStatusPending"),paiement_confirme:t("orderStatusPaid"),envoye:t("orderStatusShipped"),colis_recu:t("orderStatusReceived"),rembourse:t("orderStatusRefunded"),annule:t("orderStatusCancelled")};
 const latest=tracking[tracking.length-1]?.statut_suivi;
 const canConfirm=latest==="livre_transporteur"&&!confirmation;const confirmationTime=confirmation?new Date(confirmation.created_at).getTime():0;const canOpenDispute=!!confirmation&&Date.now()>=confirmationTime&&Date.now()-confirmationTime<=48*60*60*1000&&!disputeSubmitted&&!existingLitigeId;
 const amount=order?Number(order.montant_total??order.total):NaN;
 const formattedAmount=Number.isFinite(amount)?formatAmount(amount,language==="en"?"en-US":language==="de"?"de-DE":"fr-FR"):"—";
 if(authLoading||loading||!user)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/achats")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><View style={{flexDirection:"row",alignItems:"center",gap:6}}><CurrencySelector /><Pressable onPress={()=>void load()}><Text style={styles.refresh}>↻</Text></Pressable></View></View>
  <ScrollView contentContainerStyle={styles.content} >
   {error||!order?<View style={styles.card}><Text style={styles.title}>{error||t("orderDetailError")}</Text><Pressable onPress={()=>router.replace("/achats")} style={styles.button}><Text style={styles.buttonText}>{t("back")}</Text></Pressable></View>:<>
    <Text style={styles.eyebrow}>{t("personalArea")}</Text><Text style={styles.title}>{t("orderDetails")}</Text>
    <View style={styles.card}>
     <Text style={styles.product}>{order.nom_produit||t("article")}</Text>
     {!!order.nom_vendeur?<Text style={styles.muted}>{t("sellerLabel")} : {order.nom_vendeur}</Text>:null}
     <Info label={t("quantity")} value={String(order.qty??1)}/>
     {!!order.taille?<Info label={t("optionLabel")} value={order.taille}/>:null}
     <Info label={t("totalLabel")} value={formattedAmount}/>
     <Info label={t("statusLabel")} value={orderLabels[order.statut||""]||t("orderStatusProcessing")}/>
     {order.statut==="en_attente_paiement"?<Pressable disabled={withdrawing} onPress={confirmWithdrawOrder} style={[styles.withdrawButton,withdrawing&&styles.disabled]}>{withdrawing?<ActivityIndicator color="#B42318"/>:<Text style={styles.withdrawButtonText}>{t("withdrawOrderAction")}</Text>}</Pressable>:null}
    </View>
    <Text style={styles.sectionTitle}>{t("trackingTitle")}</Text>
    <View style={styles.card}>
     {tracking.length===0?<Text style={styles.muted}>{t("noTracking")}</Text>:tracking.map(event=><View key={event.id} style={styles.event}>
      <View style={styles.dot}/><View style={styles.eventBody}><Text style={styles.eventTitle}>{stepLabels[event.statut_suivi]||event.statut_suivi}</Text><Text style={styles.eventDate}>{new Date(event.created_at).toLocaleString(language==="en"?"en-US":language==="de"?"de-DE":"fr-FR")}</Text>{!!event.note?<Text style={styles.muted}>{event.note}</Text>:null}{!!event.preuve_livraison?<Text style={styles.proof}>{t("deliveryProofAvailable")}</Text>:null}</View>
     </View>)}
    </View>
    {existingLitigeId?<View style={styles.card}><Text style={styles.sectionTitle}>{t("disputeTitle")}</Text><Text style={styles.muted}>{t("disputeOpened")}</Text><Pressable onPress={()=>router.push("/litiges/"+existingLitigeId)} style={styles.outlineButton}><Text style={styles.outlineButtonText}>{t("myLitigationsButton")}</Text></Pressable></View>:null}
    <Text style={styles.sectionTitle}>{t("receiptTitle")}</Text>
    <View style={styles.card}>
     {confirmation?<><Text style={styles.success}>{t("receiptAlreadyConfirmed")}</Text><Text style={styles.eventDate}>{new Date(confirmation.created_at).toLocaleString(language==="en"?"en-US":language==="de"?"de-DE":"fr-FR")}</Text></>
     :<><Text style={styles.muted}>{t("receiptRule")}</Text>{canConfirm?<Pressable disabled={confirming} onPress={()=>void confirmReceipt()} style={[styles.button,confirming&&styles.disabled]}>{confirming?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.buttonText}>{t("confirmReceipt")}</Text>}</Pressable>:null}</>}
     {!!message?<Text style={styles.message}>{message}</Text>:null}
    </View>
    {canOpenDispute?<View style={styles.card}>
     <Text style={styles.sectionTitle}>{t("disputeTitle")}</Text><Text style={styles.muted}>{t("disputeRule")}</Text>
     {!disputeForm?<Pressable onPress={()=>{setDisputeForm(true);setMessage("");}} style={styles.outlineButton}><Text style={styles.outlineButtonText}>{t("disputeOpen")}</Text></Pressable>:<>
      <Text style={styles.inputLabel}>{t("disputeReason")}</Text><TextInput value={disputeReason} onChangeText={setDisputeReason} maxLength={160} style={styles.input} placeholder={t("disputeReason")}/>
      <Text style={styles.inputLabel}>{t("disputeDescription")}</Text><TextInput value={disputeDescription} onChangeText={setDisputeDescription} maxLength={5000} multiline textAlignVertical="top" style={[styles.input,styles.textarea]} placeholder={t("disputeDescription")}/>
      <Pressable disabled={disputeSending} onPress={()=>void openDispute()} style={[styles.button,disputeSending&&styles.disabled]}>{disputeSending?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.buttonText}>{t("disputeSubmit")}</Text>}</Pressable>
     </>}{!!message?<Text style={styles.message}>{message}</Text>:null}
    </View>:null}
    <Pressable onPress={()=>void load()} style={styles.secondary}><Text style={styles.secondaryText}>{t("refreshOrder")}</Text></Pressable>
   </>}
  </ScrollView>
 </SafeAreaView>;
}
function Info({label,value}:{label:string;value:string}){return <View style={styles.info}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},refresh:{color:NAVY,fontSize:22,fontWeight:"700"},
 content:{padding:20,paddingBottom:36},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:23,fontWeight:"900",marginTop:8,marginBottom:14},card:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#EEF0F3",padding:16,marginBottom:18},product:{color:NAVY,fontSize:16,fontWeight:"900",marginBottom:6},muted:{color:"#687386",fontSize:12,lineHeight:19},info:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#F0F2F5",flexDirection:"row",justifyContent:"space-between",gap:12},infoLabel:{color:"#687386",fontSize:12,flex:1},infoValue:{color:NAVY,fontSize:12,fontWeight:"700",flex:1,textAlign:"right"},sectionTitle:{color:NAVY,fontSize:15,fontWeight:"900",marginBottom:10},
 event:{flexDirection:"row",gap:12,paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#F0F2F5"},dot:{width:9,height:9,borderRadius:5,backgroundColor:GOLD,marginTop:4},eventBody:{flex:1},eventTitle:{color:NAVY,fontSize:13,fontWeight:"800"},eventDate:{color:"#8993A2",fontSize:10,marginTop:4},proof:{color:"#536273",fontSize:11,marginTop:5},withdrawButton:{minHeight:44,borderWidth:1,borderColor:"#F0C6C3",borderRadius:11,alignItems:"center",justifyContent:"center",marginTop:14,paddingHorizontal:12},withdrawButtonText:{color:"#B42318",fontSize:12,fontWeight:"800"},success:{color:"#16794A",fontSize:13,fontWeight:"800",marginBottom:5},message:{color:"#536273",fontSize:12,lineHeight:18,marginTop:12},
 inputLabel:{color:NAVY,fontSize:12,fontWeight:"700",marginTop:12,marginBottom:6},input:{minHeight:44,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,paddingHorizontal:12,color:NAVY,fontSize:13,backgroundColor:"#FFFFFF"},textarea:{minHeight:110,paddingTop:12},outlineButton:{minHeight:46,borderRadius:12,borderWidth:1,borderColor:GOLD,alignItems:"center",justifyContent:"center",marginTop:14,paddingHorizontal:12},outlineButtonText:{color:NAVY,fontSize:13,fontWeight:"800"},button:{minHeight:48,backgroundColor:NAVY,borderRadius:12,alignItems:"center",justifyContent:"center",marginTop:14,paddingHorizontal:12},buttonText:{color:"#FFFFFF",fontSize:13,fontWeight:"800"},disabled:{opacity:0.5},secondary:{minHeight:46,borderRadius:12,borderWidth:1,borderColor:"#DCE2E9",alignItems:"center",justifyContent:"center"},secondaryText:{color:NAVY,fontSize:12,fontWeight:"800"}
});
