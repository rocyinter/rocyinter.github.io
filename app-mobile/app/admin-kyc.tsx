import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A",GOLD="#D6A928",HOST="ahoxxzmdjxqvvpphxeow.supabase.co";
type Dossier={id:string;document_type:string;statut:string;date_soumission:string|null;motif_decision:string|null;profil?:{nom_complet?:string|null;nom?:string|null;email?:string|null;telephone?:string|null;ville?:string|null}};
const copy:Record<string,any>={
 fr:{title:"Gestion des dossiers KYC",subtitle:"Examinez les documents d’identité et prenez une décision selon vos habilitations.",back:"Retour",loading:"Chargement des dossiers…",empty:"Aucun dossier KYC enregistré.",error:"Le service KYC est temporairement indisponible.",open:"Consulter le document privé",approve:"Valider l’identité",refuse:"Refuser le dossier",reason:"Motif précis du refus (5 à 1 000 caractères)",confirm:"Confirmer",cancel:"Annuler",approveConfirm:"Confirmer la validation de cette identité ?",refuseSaved:"Dossier refusé. Le membre pourra déposer un nouveau document.",approveSaved:"Identité validée.",status:"Statut",submitted:"Dépôt",document:"Pièce",previousReason:"Motif précédent",decrypt:"Consulter le numéro de pièce",legal:"Référence légale officielle",justification:"Justification détaillée (10 caractères minimum)",showNumber:"Afficher le numéro",hideNumber:"Masquer le numéro",number:"Numéro de pièce",principalOnly:"Cette consultation est réservée à l’administrateur principal.",missingReason:"Le motif doit contenir entre 5 et 1 000 caractères.",missingLegal:"La référence légale et la justification sont obligatoires.",refresh:"Actualiser",pending:"En attente",verified:"Vérifié",rejected:"Refusé"},
 en:{title:"KYC case management",subtitle:"Review identity documents and make decisions according to your permissions.",back:"Back",loading:"Loading KYC cases…",empty:"No KYC cases found.",error:"The KYC service is temporarily unavailable.",open:"View private document",approve:"Approve identity",refuse:"Reject case",reason:"Specific rejection reason (5 to 1,000 characters)",confirm:"Confirm",cancel:"Cancel",approveConfirm:"Confirm approval of this identity?",refuseSaved:"Case rejected. The member may submit a new document.",approveSaved:"Identity approved.",status:"Status",submitted:"Submitted",document:"Document",previousReason:"Previous reason",decrypt:"View document number",legal:"Official legal reference",justification:"Detailed justification (at least 10 characters)",showNumber:"Reveal number",hideNumber:"Hide number",number:"Document number",principalOnly:"This action is reserved for the principal administrator.",missingReason:"The reason must contain 5 to 1,000 characters.",missingLegal:"Legal reference and justification are required.",refresh:"Refresh",pending:"Pending",verified:"Verified",rejected:"Rejected"},
 es:{title:"Gestión de expedientes KYC",subtitle:"Revisa los documentos de identidad y decide según tus permisos.",back:"Volver",loading:"Cargando expedientes KYC…",empty:"No hay expedientes KYC.",error:"El servicio KYC no está disponible temporalmente.",open:"Consultar documento privado",approve:"Validar identidad",refuse:"Rechazar expediente",reason:"Motivo preciso del rechazo (5 a 1.000 caracteres)",confirm:"Confirmar",cancel:"Cancelar",approveConfirm:"¿Confirmar la validación de esta identidad?",refuseSaved:"Expediente rechazado. El usuario podrá enviar otro documento.",approveSaved:"Identidad validada.",status:"Estado",submitted:"Enviado",document:"Documento",previousReason:"Motivo anterior",decrypt:"Consultar número del documento",legal:"Referencia legal oficial",justification:"Justificación detallada (mínimo 10 caracteres)",showNumber:"Mostrar número",hideNumber:"Ocultar número",number:"Número del documento",principalOnly:"Esta consulta está reservada al administrador principal.",missingReason:"El motivo debe tener entre 5 y 1.000 caracteres.",missingLegal:"La referencia legal y la justificación son obligatorias.",refresh:"Actualizar",pending:"Pendiente",verified:"Verificado",rejected:"Rechazado"},
 pt:{title:"Gestão de processos KYC",subtitle:"Analise documentos de identidade e decida de acordo com as suas permissões.",back:"Voltar",loading:"A carregar processos KYC…",empty:"Não existem processos KYC.",error:"O serviço KYC está temporariamente indisponível.",open:"Consultar documento privado",approve:"Validar identidade",refuse:"Recusar processo",reason:"Motivo preciso da recusa (5 a 1.000 caracteres)",confirm:"Confirmar",cancel:"Cancelar",approveConfirm:"Confirmar a validação desta identidade?",refuseSaved:"Processo recusado. O membro poderá enviar outro documento.",approveSaved:"Identidade validada.",status:"Estado",submitted:"Envio",document:"Documento",previousReason:"Motivo anterior",decrypt:"Consultar número do documento",legal:"Referência legal oficial",justification:"Justificação detalhada (mínimo de 10 caracteres)",showNumber:"Mostrar número",hideNumber:"Ocultar número",number:"Número do documento",principalOnly:"Esta consulta é reservada ao administrador principal.",missingReason:"O motivo deve conter entre 5 e 1.000 caracteres.",missingLegal:"A referência legal e a justificação são obrigatórias.",refresh:"Atualizar",pending:"Pendente",verified:"Verificado",rejected:"Recusado"},
 de:{title:"KYC-Fallverwaltung",subtitle:"Identitätsdokumente prüfen und Entscheidungen gemäß deinen Berechtigungen treffen.",back:"Zurück",loading:"KYC-Fälle werden geladen…",empty:"Keine KYC-Fälle vorhanden.",error:"Der KYC-Dienst ist vorübergehend nicht verfügbar.",open:"Privates Dokument ansehen",approve:"Identität bestätigen",refuse:"Fall ablehnen",reason:"Genaue Ablehnungsbegründung (5 bis 1.000 Zeichen)",confirm:"Bestätigen",cancel:"Abbrechen",approveConfirm:"Diese Identität wirklich bestätigen?",refuseSaved:"Fall abgelehnt. Das Mitglied kann ein neues Dokument einreichen.",approveSaved:"Identität bestätigt.",status:"Status",submitted:"Eingereicht",document:"Dokument",previousReason:"Vorherige Begründung",decrypt:"Dokumentnummer ansehen",legal:"Offizielle Rechtsgrundlage",justification:"Detaillierte Begründung (mindestens 10 Zeichen)",showNumber:"Nummer anzeigen",hideNumber:"Nummer ausblenden",number:"Dokumentnummer",principalOnly:"Diese Einsicht ist dem Hauptadministrator vorbehalten.",missingReason:"Die Begründung muss 5 bis 1.000 Zeichen enthalten.",missingLegal:"Rechtsgrundlage und Begründung sind erforderlich.",refresh:"Aktualisieren",pending:"Ausstehend",verified:"Verifiziert",rejected:"Abgelehnt"},
 ar:{title:"إدارة ملفات التحقق من الهوية",subtitle:"راجع مستندات الهوية واتخذ القرار وفقاً لصلاحياتك.",back:"رجوع",loading:"جارٍ تحميل ملفات التحقق…",empty:"لا توجد ملفات تحقق.",error:"خدمة التحقق غير متاحة مؤقتاً.",open:"عرض المستند الخاص",approve:"اعتماد الهوية",refuse:"رفض الملف",reason:"سبب الرفض المحدد (من 5 إلى 1000 حرف)",confirm:"تأكيد",cancel:"إلغاء",approveConfirm:"هل تؤكد اعتماد هذه الهوية؟",refuseSaved:"تم رفض الملف. يمكن للعضو إرسال مستند جديد.",approveSaved:"تم اعتماد الهوية.",status:"الحالة",submitted:"تاريخ الإرسال",document:"المستند",previousReason:"السبب السابق",decrypt:"عرض رقم المستند",legal:"المرجع القانوني الرسمي",justification:"تبرير مفصل (10 أحرف على الأقل)",showNumber:"إظهار الرقم",hideNumber:"إخفاء الرقم",number:"رقم المستند",principalOnly:"هذا الإجراء مخصص للمسؤول الرئيسي فقط.",missingReason:"يجب أن يتراوح السبب بين 5 و1000 حرف.",missingLegal:"المرجع القانوني والتبرير مطلوبان.",refresh:"تحديث",pending:"قيد الانتظار",verified:"تم التحقق",rejected:"مرفوض"},
 yo:{title:"Ìṣàkóso àwọn fáìlì KYC",subtitle:"Ṣàyẹ̀wò ìwé ìdánimọ̀ kí o sì ṣe ìpinnu gẹ́gẹ́ bí àṣẹ rẹ.",back:"Padà",loading:"A ń ṣí àwọn fáìlì KYC…",empty:"Kò sí fáìlì KYC.",error:"Iṣẹ́ KYC kò sí fún ìgbà díẹ̀.",open:"Wo ìwé àdáni",approve:"Fọwọ́sí ìdánimọ̀",refuse:"Kọ fáìlì sílẹ̀",reason:"Ìdí pàtó fún ìkọ̀sílẹ̀ (lẹ́tà 5 sí 1,000)",confirm:"Jẹ́rìí",cancel:"Fagilé",approveConfirm:"Ṣé o fẹ́ fọwọ́sí ìdánimọ̀ yìí?",refuseSaved:"A kọ fáìlì sílẹ̀. Ẹni náà lè fi ìwé tuntun ránṣẹ́.",approveSaved:"A fọwọ́sí ìdánimọ̀.",status:"Ipò",submitted:"Ọjọ́ fífi ránṣẹ́",document:"Ìwé",previousReason:"Ìdí tẹ́lẹ̀",decrypt:"Wo nọ́mbà ìwé",legal:"Ìtọ́kasí òfin àṣẹ",justification:"Àlàyé ìdí (lẹ́tà 10 ó kéré tán)",showNumber:"Fi nọ́mbà hàn",hideNumber:"Fi nọ́mbà pamọ́",number:"Nọ́mbà ìwé",principalOnly:"Alákóso pàtàkì nìkan ló lè ṣe èyí.",missingReason:"Ìdí gbọ́dọ̀ ní lẹ́tà 5 sí 1,000.",missingLegal:"Ìtọ́kasí òfin àti àlàyé ìdí pọndandan.",refresh:"Tún ṣe",pending:"Ń dúró",verified:"A fọwọ́sí",rejected:"A kọ̀"},
};
function date(v:string|null|undefined,lang:string){if(!v)return "—";const d=new Date(v);if(Number.isNaN(d.getTime()))return "—";const locale=({fr:"fr-FR",en:"en-US",es:"es-ES",pt:"pt-PT",de:"de-DE",ar:"ar",yo:"yo-NG"} as Record<string,string>)[lang]||"fr-FR";return d.toLocaleString(locale);}
function statusLabel(s:string,c:any){return s==="en_attente"?c.pending:s==="verifie"?c.verified:s==="refuse"?c.rejected:s;}

export default function AdminKycScreen(){
 const router=useRouter();const {user,access,loading:authLoading}=useAuth();const {language}=useTranslation();const c=copy[language]||copy.fr;
 const principal=access?.est_admin_principal===true;const canManage=principal||access?.permissions?.["kyc.gerer"]===true;
 const [dossiers,setDossiers]=useState<Dossier[]>([]);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [refuseId,setRefuseId]=useState<string|null>(null);const [reason,setReason]=useState("");
 const [decryptId,setDecryptId]=useState<string|null>(null);const [legal,setLegal]=useState("");const [justification,setJustification]=useState("");const [revealed,setRevealed]=useState<Record<string,string>>({});

 const call=useCallback(async(body:Record<string,unknown>)=>{
  const {data,error:invokeError}=await supabase.functions.invoke("rocy-kyc-admin",{body});
  if(invokeError||data?.error)throw new Error("kyc_service_error");
  return data;
 },[]);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{const data=await call({action:"liste"});setDossiers(Array.isArray(data?.dossiers)?data.dossiers:[]);}
  catch{setError(c.error);}
  finally{setLoading(false);}
 },[call,c.error]);
 useEffect(()=>{if(authLoading)return;if(!user){router.replace("/connexion");return;}if(!canManage){setLoading(false);setError(c.error);return;}void load();},[authLoading,user?.id,canManage,router,load,c.error]);

 async function openDocument(id:string){
  setBusy(true);setNotice("");
  try{const data=await call({action:"ouvrir",dossier_id:id});if(!data?.signed_url)throw new Error("missing_url");const url=new URL(data.signed_url);if(url.protocol!=="https:"||url.hostname!==HOST)throw new Error("invalid_url");await Linking.openURL(data.signed_url);}
  catch{setNotice(c.error);}finally{setBusy(false);}
 }
 async function approve(id:string){
  Alert.alert(c.confirm,c.approveConfirm,[{text:c.cancel,style:"cancel"},{text:c.confirm,onPress:()=>{void (async()=>{setBusy(true);setNotice("");try{await call({action:"decider",dossier_id:id,decision:"verifie",motif:null});setNotice(c.approveSaved);await load();}catch{setNotice(c.error);}finally{setBusy(false);}})();}}]);
 }
 async function refuse(id:string){
  if(reason.trim().length<5||reason.trim().length>1000){setNotice(c.missingReason);return;}
  setBusy(true);setNotice("");
  try{await call({action:"decider",dossier_id:id,decision:"refuse",motif:reason.trim()});setNotice(c.refuseSaved);setRefuseId(null);setReason("");await load();}
  catch{setNotice(c.error);}finally{setBusy(false);}
 }
 async function decrypt(id:string){
  if(!principal){setNotice(c.principalOnly);return;}
  if(legal.trim().length<1||justification.trim().length<10){setNotice(c.missingLegal);return;}
  setBusy(true);setNotice("");
  try{const data=await call({action:"dechiffrer_numero",dossier_id:id,legal_reference:legal.trim(),justification:justification.trim()});if(!data?.numero_piece)throw new Error("number_missing");setRevealed(prev=>({...prev,[id]:String(data.numero_piece)}));setDecryptId(null);setLegal("");setJustification("");}
  catch{setNotice(c.error);}finally{setBusy(false);}
 }

 if(authLoading||!user)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 if(!canManage)return <SafeAreaView style={styles.safe}><Text style={styles.error}>{c.error}</Text></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {c.back}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><View style={{width:48}}/></View>
  <ScrollView contentContainerStyle={styles.content}>
   <Text style={styles.eyebrow}>ROCYINTER · KYC</Text><Text style={styles.title}>{c.title}</Text><Text style={styles.subtitle}>{c.subtitle}</Text>
   <Pressable style={styles.refresh} onPress={()=>void load()}><Text style={styles.refreshText}>{c.refresh}</Text></Pressable>
   {loading?<ActivityIndicator color={GOLD} style={{margin:18}}/>:dossiers.length===0?<Text style={styles.empty}>{c.empty}</Text>:dossiers.map(d=>{
    const p=d.profil||{};
    return <View key={d.id} style={styles.card}>
     <View style={styles.top}><View style={{flex:1}}><Text style={styles.name}>{p.nom_complet||p.nom||"Utilisateur"}</Text><Text style={styles.meta}>{p.email||"—"} · {p.telephone||"—"}</Text><Text style={styles.meta}>{p.ville||"—"}</Text></View><Text style={[styles.status,d.statut==="verifie"?styles.ok:d.statut==="refuse"?styles.bad:styles.pending]}>{statusLabel(d.statut,c)}</Text></View>
     <Text style={styles.meta}>{c.document}: {({cni:"Carte nationale d’identité",passeport:"Passeport",permis:"Permis de conduire"} as Record<string,string>)[d.document_type]||d.document_type}</Text>
     <Text style={styles.meta}>{c.submitted}: {date(d.date_soumission,language)}</Text>
     {d.motif_decision?<Text style={styles.reason}>{c.previousReason}: {d.motif_decision}</Text>:null}
     <Pressable disabled={busy} style={styles.secondary} onPress={()=>void openDocument(d.id)}><Text style={styles.secondaryText}>{c.open}</Text></Pressable>
     {d.statut==="en_attente"?<View style={styles.actions}>
      <Pressable disabled={busy} style={styles.approve} onPress={()=>void approve(d.id)}><Text style={styles.approveText}>{c.approve}</Text></Pressable>
      <Pressable disabled={busy} style={styles.refuse} onPress={()=>{setRefuseId(refuseId===d.id?null:d.id);setReason("");}}><Text style={styles.refuseText}>{c.refuse}</Text></Pressable>
     </View>:null}
     {refuseId===d.id?<View style={styles.form}><TextInput value={reason} onChangeText={setReason} multiline maxLength={1000} placeholder={c.reason} style={[styles.input,styles.multiline]}/><Pressable disabled={busy||reason.trim().length<5} style={styles.refuse} onPress={()=>void refuse(d.id)}><Text style={styles.refuseText}>{c.confirm}</Text></Pressable></View>:null}
     {principal?<View style={styles.form}>
      {revealed[d.id]?<><Text style={styles.revealed}>{c.number}: {revealed[d.id]}</Text><Pressable onPress={()=>setRevealed(prev=>{const n={...prev};delete n[d.id];return n;})}><Text style={styles.link}>{c.hideNumber}</Text></Pressable></>:<Pressable onPress={()=>{setDecryptId(decryptId===d.id?null:d.id);setLegal("");setJustification("");}}><Text style={styles.link}>{c.decrypt}</Text></Pressable>}
      {decryptId===d.id?<View><TextInput value={legal} onChangeText={setLegal} maxLength={1000} placeholder={c.legal} style={styles.input}/><TextInput value={justification} onChangeText={setJustification} multiline maxLength={2000} placeholder={c.justification} style={[styles.input,styles.multiline]}/><Pressable disabled={busy||legal.trim().length===0||justification.trim().length<10} style={styles.action} onPress={()=>void decrypt(d.id)}><Text style={styles.actionText}>{c.showNumber}</Text></Pressable></View>:null}
     </View>:null}
    </View>;
   })}
   {!!error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
   {!!notice?<Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>:null}
  </ScrollView>
 </SafeAreaView>;
}

const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F5EF"},header:{height:60,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#E3E7EC",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},
 content:{padding:18,paddingBottom:36},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:23,fontWeight:"900",marginTop:7},subtitle:{color:"#687386",fontSize:12,lineHeight:18,marginTop:6},refresh:{alignSelf:"flex-start",backgroundColor:NAVY,borderRadius:10,paddingHorizontal:14,paddingVertical:9,marginTop:12,marginBottom:12},refreshText:{color:"#FFFFFF",fontSize:11,fontWeight:"800"},
 card:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E3E7EC",borderRadius:14,padding:14,marginBottom:10},top:{flexDirection:"row",alignItems:"flex-start",gap:8,marginBottom:8},name:{color:NAVY,fontSize:14,fontWeight:"900"},meta:{color:"#687386",fontSize:11,lineHeight:17,marginTop:3},status:{fontSize:10,fontWeight:"900",paddingHorizontal:9,paddingVertical:6,borderRadius:20,overflow:"hidden"},ok:{color:"#167A49",backgroundColor:"#E7F5EC"},bad:{color:"#A02A2A",backgroundColor:"#FDECEC"},pending:{color:"#805F13",backgroundColor:"#F8F0D9"},reason:{color:"#805F13",fontSize:11,lineHeight:17,marginTop:8},
 secondary:{minHeight:40,borderWidth:1,borderColor:"#D5DCE5",borderRadius:10,alignItems:"center",justifyContent:"center",marginTop:10},secondaryText:{color:NAVY,fontSize:11,fontWeight:"800"},actions:{flexDirection:"row",gap:8,marginTop:9},approve:{flex:1,minHeight:40,backgroundColor:GOLD,borderRadius:10,alignItems:"center",justifyContent:"center",padding:8},approveText:{color:NAVY,fontSize:11,fontWeight:"900"},refuse:{flex:1,minHeight:40,backgroundColor:"#FDECEC",borderRadius:10,alignItems:"center",justifyContent:"center",padding:8},refuseText:{color:"#A02A2A",fontSize:11,fontWeight:"900"},
 form:{marginTop:10,paddingTop:10,borderTopWidth:1,borderTopColor:"#EEF0F3"},input:{minHeight:42,borderWidth:1,borderColor:"#D5DCE5",borderRadius:10,paddingHorizontal:11,paddingVertical:9,color:NAVY,fontSize:12,marginTop:8},multiline:{minHeight:72,textAlignVertical:"top"},action:{minHeight:42,backgroundColor:GOLD,borderRadius:10,alignItems:"center",justifyContent:"center",marginTop:9},actionText:{color:NAVY,fontSize:11,fontWeight:"900"},link:{color:"#245B73",fontSize:11,fontWeight:"900",marginTop:9},revealed:{color:"#A02A2A",fontSize:12,fontWeight:"900",marginTop:8},empty:{color:"#687386",fontSize:12,marginVertical:20},error:{color:"#B42318",fontSize:12,marginVertical:10},notice:{color:"#167A49",fontSize:11,lineHeight:17,marginTop:10}
});
