import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { supabase } from "../../src/lib/supabase";
import { useAuth } from "../../src/lib/auth";
import { useTranslation } from "../../src/i18n";
import { useCurrency } from "../../src/lib/currency";
import { CurrencySelector } from "../../src/components/CurrencySelector";

const NAVY="#17243A",GOLD="#E6B800",MAX_FILE_SIZE=10*1024*1024;
const ALLOWED=["image/jpeg","image/png","image/webp","application/pdf"];
type LocalFile={uri:string;mimeType:string;size?:number;name:string};
type Instruction={id:string;type_action:string;contenu:string;created_at:string;auteur_type:"acheteur"|"rocyinter";references_preuves:string[]};
type Settlement={remboursement_montant:number|string|null;remboursement_statut:"non_requis"|"a_effectuer"|"declare_execute";retour_requis:boolean;retour_statut:"non_requis"|"a_retourner"|"retour_recu";updated_at:string};
type CaseData={litige:{id:string;commande_id:string;motif:string;description:string;statut:string;decision:string|null;created_at:string;updated_at:string;resolved_at:string|null};commande:{id:string;nom_produit:string|null;qty:number|null;prix:number|string|null;montant_articles:number|string|null;statut:string|null};instructions:Instruction[];reglement?:Settlement|null};
function parse(value:unknown):unknown{if(typeof value==="string"){try{return JSON.parse(value);}catch{return null;}}return value;}
function inferMime(name:string){const ext=name.toLowerCase().split(".").pop();return ext==="jpg"||ext==="jpeg"?"image/jpeg":ext==="png"?"image/png":ext==="webp"?"image/webp":ext==="pdf"?"application/pdf":"";}
function safeName(name:string){return name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"preuve";}
export default function DisputeDetailScreen(){
 const router=useRouter();const {id}=useLocalSearchParams<{id:string}>();const {user,loading:authLoading}=useAuth();const {t,language}=useTranslation();const {formatAmount}=useCurrency();
 const [data,setData]=useState<CaseData|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [note,setNote]=useState("");const [file,setFile]=useState<LocalFile|null>(null);const [sending,setSending]=useState(false);const [message,setMessage]=useState("");const [opening,setOpening]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const {data:raw,error:rpcError}=await supabase.rpc("rocy_acheteur_lire_mon_litige",{p_litige_id:id});
   if(rpcError)throw rpcError;
   const parsed=parse(raw) as CaseData|null;
   if(!parsed?.litige?.id||parsed.litige.id!==id)throw new Error("case-not-found");
   const {data:settlementRaw,error:settlementError}=await supabase.rpc("rocy_acheteur_consulter_suivi_reglement_litige",{p_litige_id:id});
   const settlement=settlementError?null:parse(settlementRaw) as Settlement|null;
   setData({...parsed,reglement:settlement});
  }catch{setData(null);setError(t("litigationDetailError"));}
  finally{setLoading(false);}
 },[id,t]);
 useEffect(()=>{if(!authLoading&&!user)router.replace("/connexion");else if(user&&id)void load();},[authLoading,user,id,router,load]);
 async function pickImage(){
  setMessage("");
  try{const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:false,quality:1});
   if(result.canceled||!result.assets?.[0])return;
   const a=result.assets[0],name=a.fileName||"preuve.jpg",mime=a.mimeType||inferMime(name);
   if(!ALLOWED.filter(x=>x!=="application/pdf").includes(mime)){setMessage(t("litigationFileUnsupported"));return;}
   if(a.fileSize&&a.fileSize>MAX_FILE_SIZE){setMessage(t("litigationFileTooLarge"));return;}
   setFile({uri:a.uri,mimeType:mime,size:a.fileSize,name});
  }catch{setMessage(t("litigationFileError"));}
 }
 async function pickPdf(){
  setMessage("");
  try{const result=await DocumentPicker.getDocumentAsync({type:"application/pdf",copyToCacheDirectory:true,multiple:false});
   if(result.canceled||!result.assets?.[0])return;
   const a=result.assets[0];
   if((a.mimeType||"application/pdf")!=="application/pdf"){setMessage(t("litigationFileUnsupported"));return;}
   if(a.size&&a.size>MAX_FILE_SIZE){setMessage(t("litigationFileTooLarge"));return;}
   setFile({uri:a.uri,mimeType:"application/pdf",size:a.size,name:a.name});
  }catch{setMessage(t("litigationFileError"));}
 }
 async function submitEvidence(){
  if(!user||!data||!file)return;
  const description=note.trim();
  if(description.length<10||description.length>5000){setMessage(t("disputeDescriptionInvalid"));return;}
  if(!ALLOWED.includes(file.mimeType)){setMessage(t("litigationFileUnsupported"));return;}
  setSending(true);setMessage("");let path:string|null=null;
  try{
   const response=await fetch(file.uri);
   if(!response.ok)throw new Error("file-read");
   const bytes=await response.arrayBuffer();
   if(bytes.byteLength<1||bytes.byteLength>MAX_FILE_SIZE)throw new Error("file-size");
   const filename=safeName(file.name);
   const unique=Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,10);
   path=id+"/acheteur/"+user.id+"/"+unique+"_"+filename;
   const {error:uploadError}=await supabase.storage.from("preuves_litiges").upload(path,bytes,{contentType:file.mimeType,upsert:false});
   if(uploadError)throw uploadError;
   const {error:rpcError}=await supabase.rpc("rocy_acheteur_ajouter_preuve_litige",{p_litige_id:id,p_contenu:description,p_preuve_path:path});
   if(rpcError)throw rpcError;
   setFile(null);setNote("");setMessage(t("litigationEvidenceSuccess"));await load();
  }catch(error){
   if(path)await supabase.storage.from("preuves_litiges").remove([path]).catch(()=>undefined);
   const code=error instanceof Error?error.message:"";
   setMessage(code==="file-size"?t("litigationFileTooLarge"):code==="file-read"?t("litigationFileError"):t("litigationEvidenceError"));
  }finally{setSending(false);}
 }
 async function openEvidence(path:string){
  setOpening(path);setMessage("");
  try{
   const {data:signed,error:signedError}=await supabase.storage.from("preuves_litiges").createSignedUrl(path,60);
   if(signedError||!signed?.signedUrl)throw new Error("signed-url");
   const base=process.env.EXPO_PUBLIC_SUPABASE_URL;if(!base)throw new Error("base-url");
   const url=new URL(signed.signedUrl),expected=new URL(base);
   if(url.protocol!=="https:"||url.hostname!==expected.hostname)throw new Error("url-host");
   await Linking.openURL(url.toString());
  }catch{setMessage(t("litigationEvidenceError"));}
  finally{setOpening("");}
 }
 const status=(value:string)=>value==="ouvert"?t("litigationStatusOpen"):value==="en_examen"?t("litigationStatusReview"):value==="resolu"?t("litigationStatusResolved"):t("litigationStatusClosed");
 const date=(value:string)=>value&&!Number.isNaN(Date.parse(value))?new Date(value).toLocaleString(language==="en"?"en-US":language==="de"?"de-DE":"fr-FR"):"";
 const canSubmit=data?.litige.statut==="ouvert"||data?.litige.statut==="en_examen";
 if(authLoading||!user||loading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/litiges")}><Text style={styles.back}>‹ {t("litigationBack")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><View style={{flexDirection:"row",alignItems:"center",gap:6}}><CurrencySelector /><Pressable onPress={()=>void load()}><Text style={styles.refresh}>↻</Text></Pressable></View></View>
  <ScrollView contentContainerStyle={styles.content}>
   {error||!data?<View style={styles.card}><Text style={styles.title}>{error||t("litigationDetailError")}</Text></View>:<>
    <Text style={styles.eyebrow}>ROCYINTER</Text><Text style={styles.title}>{t("litigationTitle")}</Text>
    <View style={styles.card}>
     <View style={styles.statusRow}><Text style={styles.product}>{data.commande?.nom_produit||t("litigationOrder")}</Text><Text style={styles.status}>{status(data.litige.statut)}</Text></View>
     <Info label={t("litigationOrder")} value={data.litige.commande_id.slice(0,8).toUpperCase()}/>
     <Info label={t("litigationReason")} value={data.litige.motif}/>
     <Info label={t("quantity")} value={String(data.commande?.qty??1)}/>
     <Text style={styles.section}>{t("litigationDescription")}</Text><Text style={styles.body}>{data.litige.description}</Text>
     <Text style={styles.date}>{date(data.litige.created_at)}</Text>
    </View>
    {data.reglement?<View style={styles.card}>
     <Text style={styles.sectionHeading}>{t("litigationSettlementTitle")}</Text>
     {data.reglement.remboursement_montant!=null?<Info label={t("litigationRefundAmount")} value={formatAmount(Number(data.reglement.remboursement_montant),language==="en"?"en-US":language==="de"?"de-DE":"fr-FR")}/>:null}
     <Info label={t("litigationRefundStatus")} value={data.reglement.remboursement_statut==="a_effectuer"?t("litigationRefundPending"):data.reglement.remboursement_statut==="declare_execute"?t("litigationRefundDeclared"):t("litigationRefundNotRequired")}/>
     <Info label={t("litigationReturnStatus")} value={!data.reglement.retour_requis?t("litigationReturnNotRequired"):data.reglement.retour_statut==="retour_recu"?t("litigationReturnReceived"):t("litigationReturnPending")}/>
     <Text style={styles.hint}>{t("litigationSettlementReadOnly")}</Text>
     <Text style={styles.date}>{date(data.reglement.updated_at)}</Text>
    </View>:null}
    <Text style={styles.sectionHeading}>{t("litigationEvidenceTitle")}</Text>
    <View style={styles.card}>
     {data.instructions.length===0?<Text style={styles.muted}>{t("litigationNoMessages")}</Text>:data.instructions.map(item=><View key={item.id} style={styles.instruction}>
      <Text style={styles.instructionBy}>{item.auteur_type==="acheteur"?t("litigationReason"): "ROCYINTER"}</Text>
      <Text style={styles.body}>{item.contenu}</Text><Text style={styles.date}>{date(item.created_at)}</Text>
      {(item.references_preuves??[]).filter((x):x is string=>typeof x==="string").map(path=><Pressable key={path} disabled={opening===path} onPress={()=>void openEvidence(path)}><Text style={styles.link}>{opening===path?"…":t("litigationOpenEvidence")}</Text></Pressable>)}
     </View>)}
    </View>
    {canSubmit?<View style={styles.card}>
     <Text style={styles.section}>{t("litigationEvidenceIntro")}</Text>
     <TextInput value={note} onChangeText={setNote} maxLength={5000} multiline textAlignVertical="top" placeholder={t("litigationEvidenceNote")} style={styles.textarea}/>
     <View style={styles.pickers}><Pressable style={styles.secondary} onPress={()=>void pickImage()}><Text style={styles.secondaryText}>{t("litigationChooseImage")}</Text></Pressable><Pressable style={styles.secondary} onPress={()=>void pickPdf()}><Text style={styles.secondaryText}>{t("litigationChoosePdf")}</Text></Pressable></View>
     {!!file?<Text style={styles.fileName}>{t("litigationSelectedFile")}: {file.name}</Text>:null}
     <Text style={styles.hint}>{t("litigationFileUnsupported")} · {t("litigationFileTooLarge")}</Text>
     <Pressable disabled={sending||!file} onPress={()=>void submitEvidence()} style={[styles.button,(sending||!file)&&styles.disabled]}>{sending?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.buttonText}>{t("litigationEvidenceSubmit")}</Text>}</Pressable>
    </View>:<View style={styles.card}><Text style={styles.muted}>{t("litigationClosedInfo")}</Text></View>}
    {!!message?<Text accessibilityRole="alert" style={styles.message}>{message}</Text>:null}
   </>}
  </ScrollView>
 </SafeAreaView>;
}
function Info({label,value}:{label:string;value:string}){return <View style={styles.info}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:12,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},refresh:{color:NAVY,fontSize:22,fontWeight:"700"},
 content:{padding:20,paddingBottom:36},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:23,fontWeight:"900",marginTop:8,marginBottom:14},card:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#EEF0F3",padding:16,marginBottom:14},statusRow:{flexDirection:"row",alignItems:"flex-start",justifyContent:"space-between",gap:10},product:{color:NAVY,fontSize:15,fontWeight:"900",flex:1},status:{color:"#806500",fontSize:11,fontWeight:"900"},info:{paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#F0F2F5",flexDirection:"row",justifyContent:"space-between",gap:12},infoLabel:{color:"#687386",fontSize:11,flex:1},infoValue:{color:NAVY,fontSize:11,fontWeight:"700",flex:1,textAlign:"right"},section:{color:NAVY,fontSize:13,fontWeight:"900",marginTop:14},sectionHeading:{color:NAVY,fontSize:15,fontWeight:"900",marginBottom:10},body:{color:"#536273",fontSize:12,lineHeight:19,marginTop:7},date:{color:"#8993A2",fontSize:10,marginTop:6},muted:{color:"#687386",fontSize:12,lineHeight:18},instruction:{borderTopWidth:1,borderTopColor:"#EEF0F3",paddingTop:12,marginTop:10},instructionBy:{color:NAVY,fontSize:11,fontWeight:"900"},link:{color:"#123B5D",fontSize:11,fontWeight:"900",marginTop:8},textarea:{minHeight:110,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,padding:12,color:NAVY,fontSize:13,marginTop:12,backgroundColor:"#FFFFFF"},pickers:{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:12},secondary:{minHeight:40,borderWidth:1,borderColor:GOLD,borderRadius:10,alignItems:"center",justifyContent:"center",paddingHorizontal:12},secondaryText:{color:NAVY,fontSize:11,fontWeight:"800"},fileName:{color:NAVY,fontSize:11,marginTop:10},hint:{color:"#687386",fontSize:10,lineHeight:15,marginTop:8},button:{minHeight:46,borderRadius:11,backgroundColor:NAVY,alignItems:"center",justifyContent:"center",paddingHorizontal:12,marginTop:14},buttonText:{color:"#FFFFFF",fontSize:12,fontWeight:"800"},disabled:{opacity:0.45},message:{color:"#536273",fontSize:11,lineHeight:17,marginTop:10}
});
