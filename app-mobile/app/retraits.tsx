import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import { useCurrency } from "../src/lib/currency";
import { CurrencySelector } from "../src/components/CurrencySelector";

const NAVY="#17243A", GOLD="#E6B800";
const METHODS=[
  {value:"MTN Mobile Money",key:"mtnMethod"},
  {value:"Moov Money",key:"moovMethod"},
  {value:"Virement bancaire",key:"bankMethod"},
  {value:"Autre moyen convenu",key:"otherMethod"}
] as const;
type Withdrawal={
  id:string;montant:number|string;methode:string;numero:string;statut:string;created_at:string;
  confirmation_vendeur_statut:string|null;paiement_declare_at:string|null;
  reference_paiement_manuel:string|null;moyen_paiement_effectif:string|null;preuve_paiement_path:string|null;
};
const statusKeys:Record<string,string>={en_attente:"statusPending",paye:"statusPaid",refuse:"statusRejected",annule:"statusCancelled"};

export default function WithdrawalsScreen(){
  const router=useRouter();
  const {t,language}=useTranslation();
  const {formatAmount}=useCurrency();
  const {user,profile,access,loading:authLoading}=useAuth();
  const [items,setItems]=useState<Withdrawal[]>([]);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [amount,setAmount]=useState("");
  const [method,setMethod]=useState<string>(METHODS[0].value);
  const [destination,setDestination]=useState("");
  const [sending,setSending]=useState(false);
  const [busyId,setBusyId]=useState<string|null>(null);
  const [contestId,setContestId]=useState<string|null>(null);
  const [contestReason,setContestReason]=useState("");

  const load=useCallback(async(refresh=false)=>{
    if(!user){setLoading(false);return;}
    if(refresh)setRefreshing(true);else setLoading(true);
    setError("");
    try{
      const {data,error:queryError}=await supabase.from("retraits")
        .select("id,montant,methode,numero,statut,created_at,confirmation_vendeur_statut,paiement_declare_at,reference_paiement_manuel,moyen_paiement_effectif,preuve_paiement_path")
        .or(`vendeur_id.eq.${user.id},user_id.eq.${user.id}`)
        .order("created_at",{ascending:false});
      if(queryError)throw queryError;
      setItems((data??[]) as Withdrawal[]);
    }catch{setError(t("withdrawalLoadError"));}
    finally{setLoading(false);setRefreshing(false);}
  },[user,t]);

  useEffect(()=>{
    if(!authLoading&&!user)router.replace("/connexion");
    else if(user)void load();
  },[authLoading,user,router,load]);

  const profileReady=!!profile&&profile.role==="vendeur"&&profile.compte_bloque===false&&
    profile.kyc_verifie===true&&profile.kyc_statut==="verifie"&&
    profile.email_verifie===true&&profile.email_technique===false&&
    profile.tel_verifie===true&&access?.actif!==false;
  const requirements=[
    ...(profile?.compte_bloque===true?[t("withdrawalBlocked")]:[]),
    ...(!(profile?.kyc_verifie===true&&profile?.kyc_statut==="verifie")?[t("withdrawalKyc")]:[]),
    ...(!(profile?.email_verifie===true&&profile?.email_technique===false)?[t("withdrawalEmail")]:[]),
    ...(profile?.tel_verifie!==true?[t("withdrawalPhone")]:[])
  ];

  async function requestWithdrawal(){
    const value=Number(amount);
    if(!Number.isSafeInteger(value)||value<=0||!destination.trim()||destination.trim().length>200||!profileReady){
      setMessage(t("withdrawalRequestError"));return;
    }
    setSending(true);setMessage("");
    try{
      const {data,error:rpcError}=await supabase.rpc("rocy_demander_retrait",{
        p_montant:value,p_methode:method,p_numero:destination.trim()
      });
      if(rpcError)throw rpcError;
      if(!data||data.success!==true)throw new Error("withdrawal-not-confirmed");
      setAmount("");setDestination("");
      setMessage(t("withdrawalRequestSuccess"));
      await load(true);
    }catch{setMessage(t("withdrawalRequestError"));}
    finally{setSending(false);}
  }

  function confirmReceipt(item:Withdrawal){
    Alert.alert(t("payoutConfirmTitle"),t("payoutConfirmText"),[
      {text:t("cancel"),style:"cancel"},
      {text:t("confirm"),onPress:()=>void (async()=>{
        setBusyId(item.id);setMessage("");
        try{
          const {data,error:rpcError}=await supabase.rpc("rocy_vendeur_confirmer_retrait_recu",{p_retrait_id:item.id});
          if(rpcError||!data?.success)throw rpcError||new Error("confirmation-failed");
          setMessage(t("payoutConfirmed"));await load(true);
        }catch{setMessage(t("payoutConfirmError"));}
        finally{setBusyId(null);}
      })()}
    ]);
  }

  async function submitContest(item:Withdrawal){
    const reason=contestReason.trim();
    if(reason.length<10||reason.length>2000){setMessage(t("contestReasonInvalid"));return;}
    setBusyId(item.id);setMessage("");
    try{
      const {error:rpcError}=await supabase.rpc("rocy_vendeur_contester_retrait",{
        p_retrait_id:item.id,p_motif:reason
      });
      if(rpcError)throw rpcError;
      setContestId(null);setContestReason("");setMessage(t("payoutContested"));await load(true);
    }catch{setMessage(t("payoutContestError"));}
    finally{setBusyId(null);}
  }

  if(authLoading||!user||loading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;

  return <SafeAreaView style={styles.safe}>
    <View style={styles.header}>
      <Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable>
      <Text style={styles.brand}>ROCYINTER</Text>
      <CurrencySelector />
      <Pressable onPress={()=>void load(true)}><Text style={styles.refresh}>↻</Text></Pressable>
    </View>
    <FlatList data={items} keyExtractor={item=>item.id} contentContainerStyle={styles.content}
      onRefresh={()=>void load(true)} refreshing={refreshing}
      ListHeaderComponent={<>
        <Text style={styles.eyebrow}>{t("sellerArea")}</Text>
        <Text style={styles.title}>{t("withdrawalTitle")}</Text>
        <Text style={styles.subtitle}>{t("withdrawalSubtitle")}</Text>
        <View style={styles.form}>
          <Text style={styles.sectionTitle}>{t("withdrawalRequest")}</Text>
          <Text style={styles.hint}>{t("withdrawalPrerequisites")}</Text>
          {!profileReady&&requirements.length>0?<Text style={styles.requirements}>{requirements.join(" · ")}</Text>:null}
          <Text style={styles.label}>{t("withdrawalAmount")}</Text>
          <TextInput value={amount} onChangeText={v=>setAmount(v.replace(/[^0-9]/g,""))} keyboardType="number-pad" maxLength={15} style={styles.input} editable={!sending}/>
          <Text style={styles.label}>{t("withdrawalMethod")}</Text>
          <View style={styles.methods}>{METHODS.map(item=><Pressable key={item.value} onPress={()=>setMethod(item.value)} style={[styles.method,method===item.value&&styles.methodSelected]}><Text style={[styles.methodText,method===item.value&&styles.methodTextSelected]}>{t(item.key)}</Text></Pressable>)}</View>
          <Text style={styles.label}>{t("withdrawalDestination")}</Text>
          <TextInput value={destination} onChangeText={setDestination} maxLength={200} style={styles.input} editable={!sending}/>
          <Pressable disabled={sending||!profileReady||!Number.isSafeInteger(Number(amount))||Number(amount)<=0||!destination.trim()} style={[styles.primary,(sending||!profileReady||!Number.isSafeInteger(Number(amount))||Number(amount)<=0||!destination.trim())&&styles.disabled]} onPress={()=>void requestWithdrawal()}>
            {sending?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>{t("withdrawalRequest")}</Text>}
          </Pressable>
          <Text style={styles.notice}>{t("manualPayoutNotice")}</Text>
        </View>
        <Text style={styles.historyTitle}>{t("withdrawalHistory")}</Text>
      </>}
      ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyText}>{error||t("withdrawalEmpty")}</Text></View>}
      renderItem={({item})=>{
        const date=item.created_at&&!Number.isNaN(Date.parse(item.created_at))?new Date(item.created_at).toLocaleDateString(language==="en"?"en-US":language==="de"?"de-DE":"fr-FR"):"";
        const amountLabel=formatAmount(item.montant,language==="en"?"en-US":"fr-FR");
        const manualPaymentReady=item.statut==="en_attente"&&item.confirmation_vendeur_statut==="en_attente"&&!!item.paiement_declare_at&&!!item.reference_paiement_manuel&&!!item.preuve_paiement_path&&item.moyen_paiement_effectif!=="FedaPay";
        const canContest=item.statut==="en_attente"&&item.confirmation_vendeur_statut==="en_attente"&&!!item.paiement_declare_at;
        return <View style={styles.card}>
          <View style={styles.cardTop}><Text style={styles.cardAmount}>{amountLabel}</Text><Text style={styles.status}>{t(statusKeys[item.statut]||"statusOther")}</Text></View>
          <Text style={styles.detail}>{item.methode} · {item.numero}</Text>
          {!!date&&<Text style={styles.date}>{date}</Text>}
          {manualPaymentReady?<Pressable disabled={busyId===item.id} style={styles.outline} onPress={()=>confirmReceipt(item)}>{busyId===item.id?<ActivityIndicator color={NAVY}/>:<Text style={styles.outlineText}>{t("confirmPayout")}</Text>}</Pressable>:null}
          {canContest?<Pressable disabled={busyId===item.id} style={styles.contestButton} onPress={()=>{setContestId(contestId===item.id?null:item.id);setContestReason("");}}><Text style={styles.contestText}>{t("contestPayout")}</Text></Pressable>:null}
          {contestId===item.id&&canContest?<View style={styles.contestForm}>
            <TextInput value={contestReason} onChangeText={setContestReason} multiline maxLength={2000} style={styles.textarea} placeholder={t("contestReason")} textAlignVertical="top"/>
            <Pressable disabled={busyId===item.id} style={styles.primary} onPress={()=>void submitContest(item)}>{busyId===item.id?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>{t("contestSubmit")}</Text>}</Pressable>
          </View>:null}
        </View>;
      }}
    />
    {!!error&&items.length>0?<Text style={styles.error}>{error}</Text>:null}
    {!!message?<Text accessibilityRole="alert" style={styles.message}>{message}</Text>:null}
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:"#F7F8FA"},
  header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},refresh:{color:NAVY,fontSize:22,fontWeight:"700"},
  content:{padding:20,paddingBottom:36,flexGrow:1},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"800",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:16},
  form:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#E9D9A8",padding:15,marginBottom:20},sectionTitle:{color:NAVY,fontSize:15,fontWeight:"900"},hint:{color:"#687386",fontSize:11,lineHeight:17,marginTop:8},requirements:{color:"#A33A32",fontSize:11,lineHeight:17,marginTop:8},label:{color:NAVY,fontSize:12,fontWeight:"700",marginTop:13,marginBottom:6},
  input:{minHeight:44,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,paddingHorizontal:12,color:NAVY,fontSize:13,backgroundColor:"#FFFFFF"},methods:{flexDirection:"row",flexWrap:"wrap",gap:7},method:{borderWidth:1,borderColor:"#DCE2E9",borderRadius:9,paddingHorizontal:10,paddingVertical:9,backgroundColor:"#FFFFFF"},methodSelected:{borderColor:GOLD,backgroundColor:"#FBF6E8"},methodText:{color:"#536273",fontSize:11,fontWeight:"700"},methodTextSelected:{color:NAVY},
  primary:{minHeight:46,borderRadius:11,backgroundColor:NAVY,alignItems:"center",justifyContent:"center",paddingHorizontal:12,marginTop:14},primaryText:{color:"#FFFFFF",fontSize:12,fontWeight:"800"},disabled:{opacity:0.45},notice:{color:"#687386",fontSize:10,lineHeight:15,marginTop:12},
  historyTitle:{color:NAVY,fontSize:16,fontWeight:"900",marginBottom:10},card:{backgroundColor:"#FFFFFF",borderRadius:14,borderWidth:1,borderColor:"#EEF0F3",padding:14,marginBottom:10},cardTop:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:10},cardAmount:{color:NAVY,fontSize:15,fontWeight:"900"},status:{color:"#536273",fontSize:11,fontWeight:"800"},detail:{color:"#687386",fontSize:11,marginTop:8},date:{color:"#8993A2",fontSize:10,marginTop:5},
  outline:{minHeight:40,borderWidth:1,borderColor:GOLD,borderRadius:10,alignItems:"center",justifyContent:"center",marginTop:12,paddingHorizontal:10},outlineText:{color:NAVY,fontSize:11,fontWeight:"800"},contestButton:{alignItems:"center",padding:10,marginTop:4},contestText:{color:"#A33A32",fontSize:11,fontWeight:"800"},contestForm:{marginTop:8},textarea:{minHeight:90,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,padding:10,color:NAVY,fontSize:12,backgroundColor:"#FFFFFF"},
  empty:{backgroundColor:"#FFFFFF",borderRadius:14,padding:22,alignItems:"center",marginBottom:12},emptyText:{color:"#687386",fontSize:12,textAlign:"center"},error:{color:"#B42318",fontSize:11,textAlign:"center",padding:8},message:{color:"#536273",fontSize:11,textAlign:"center",padding:10}
});
