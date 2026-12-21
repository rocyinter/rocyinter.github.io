import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A",GOLD="#D6A928";
type Trace={id:number;niveau:string|null;type_evenement:string|null;source:string|null;message:string|null;details:Record<string,unknown>|null;request_id:string|null;date_action:string|null};
type AlertRow={id:string;type:string|null;message_masque:string|null;nombre_signal:number|null;statut:string|null;created_at:string|null;date:string|null;produit_id:string|null};
type Archive={id:string;produit_id:string|null;auteur_email:string|null;destinataire_email:string|null;contenu:string|null;media_type:string|null;duree:number|null;date_originale:string|null;date_suppression_tentative:string|null;supprime_par:string|null;created_at:string|null};
type History={id:string;acteur_id:string|null;collaborateur_id:string|null;action:string|null;resultat:string|null;details:Record<string,unknown>|null;created_at:string|null;source:string|null};
type Connection={log_id:number;user_id:string;nom:string|null;email:string|null;action:string|null;date_evenement:string|null;ip:string|null;details:string|null};
const copy:Record<string,{title:string;subtitle:string;back:string;refresh:string;loading:string;error:string;restricted:string;traces:string;connections:string;account:string;action:string;ip:string;alerts:string;archives:string;history:string;empty:string;technical:string;level:string;date:string;source:string;message:string;request:string;signals:string;status:string;product:string;sender:string;recipient:string;media:string;deletedBy:string;actor:string;collaborator:string;result:string;details:string}> = {
 fr:{title:"Centre d’administration",subtitle:"Outils réservés à l’administrateur principal.",back:"Retour",refresh:"Actualiser",loading:"Chargement…",error:"Certaines données ne sont pas disponibles actuellement.",restricted:"Accès réservé à l’administrateur principal.",traces:"Traces techniques",alerts:"Signalements",archives:"Archives des messages",history:"Historique administratif",empty:"Aucun élément à afficher.",technical:"Événement",level:"Niveau",date:"Date",source:"Source",message:"Message",request:"Référence",signals:"Signalements",status:"Statut",product:"Annonce",sender:"Expéditeur",recipient:"Destinataire",media:"Média",deletedBy:"Suppression tentée par",actor:"Administrateur",collaborator:"Collaborateur",result:"Résultat",details:"Détails",connections:"Connexions des utilisateurs",account:"Compte",action:"Événement",ip:"Adresse IP"},
 en:{title:"Administration center",subtitle:"Tools reserved for the principal administrator.",back:"Back",refresh:"Refresh",loading:"Loading…",error:"Some data is currently unavailable.",restricted:"Access reserved for the principal administrator.",traces:"Technical traces",alerts:"Reports",archives:"Message archives",history:"Administrative history",empty:"Nothing to display.",technical:"Event",level:"Level",date:"Date",source:"Source",message:"Message",request:"Reference",signals:"Reports",status:"Status",product:"Listing",sender:"Sender",recipient:"Recipient",media:"Media",deletedBy:"Deletion attempted by",actor:"Administrator",collaborator:"Collaborator",result:"Result",details:"Details",connections:"User sign-ins",account:"Account",action:"Event",ip:"IP address"},
 es:{title:"Centro de administración",subtitle:"Herramientas reservadas al administrador principal.",back:"Volver",refresh:"Actualizar",loading:"Cargando…",error:"Algunos datos no están disponibles.",restricted:"Acceso reservado al administrador principal.",traces:"Registros técnicos",alerts:"Denuncias",archives:"Archivos de mensajes",history:"Historial administrativo",empty:"No hay elementos.",technical:"Evento",level:"Nivel",date:"Fecha",source:"Origen",message:"Mensaje",request:"Referencia",signals:"Denuncias",status:"Estado",product:"Anuncio",sender:"Remitente",recipient:"Destinatario",media:"Medio",deletedBy:"Eliminación intentada por",actor:"Administrador",collaborator:"Colaborador",result:"Resultado",details:"Detalles",connections:"Conexiones de usuarios",account:"Cuenta",action:"Evento",ip:"Dirección IP"},
 pt:{title:"Centro de administração",subtitle:"Ferramentas reservadas ao administrador principal.",back:"Voltar",refresh:"Atualizar",loading:"A carregar…",error:"Alguns dados não estão disponíveis.",restricted:"Acesso reservado ao administrador principal.",traces:"Registos técnicos",alerts:"Denúncias",archives:"Arquivo de mensagens",history:"Histórico administrativo",empty:"Sem elementos para apresentar.",technical:"Evento",level:"Nível",date:"Data",source:"Origem",message:"Mensagem",request:"Referência",signals:"Denúncias",status:"Estado",product:"Anúncio",sender:"Remetente",recipient:"Destinatário",media:"Multimédia",deletedBy:"Eliminação tentada por",actor:"Administrador",collaborator:"Colaborador",result:"Resultado",details:"Detalhes",connections:"Ligações dos utilizadores",account:"Conta",action:"Evento",ip:"Endereço IP"},
 de:{title:"Administrationszentrum",subtitle:"Werkzeuge nur für den Hauptadministrator.",back:"Zurück",refresh:"Aktualisieren",loading:"Wird geladen…",error:"Einige Daten sind derzeit nicht verfügbar.",restricted:"Zugriff nur für den Hauptadministrator.",traces:"Technische Protokolle",alerts:"Meldungen",archives:"Nachrichtenarchiv",history:"Administrativer Verlauf",empty:"Keine Einträge vorhanden.",technical:"Ereignis",level:"Stufe",date:"Datum",source:"Quelle",message:"Nachricht",request:"Referenz",signals:"Meldungen",status:"Status",product:"Anzeige",sender:"Absender",recipient:"Empfänger",media:"Medium",deletedBy:"Löschversuch durch",actor:"Administrator",collaborator:"Mitarbeiter",result:"Ergebnis",details:"Details",connections:"Benutzeranmeldungen",account:"Konto",action:"Ereignis",ip:"IP-Adresse"},
 ar:{title:"مركز الإدارة",subtitle:"أدوات مخصصة للمسؤول الرئيسي.",back:"رجوع",refresh:"تحديث",loading:"جارٍ التحميل…",error:"بعض البيانات غير متاحة حالياً.",restricted:"الوصول مخصص للمسؤول الرئيسي.",traces:"السجلات التقنية",alerts:"البلاغات",archives:"أرشيف الرسائل",history:"السجل الإداري",empty:"لا توجد عناصر للعرض.",technical:"الحدث",level:"المستوى",date:"التاريخ",source:"المصدر",message:"الرسالة",request:"المرجع",signals:"البلاغات",status:"الحالة",product:"الإعلان",sender:"المرسل",recipient:"المستلم",media:"الوسائط",deletedBy:"محاولة الحذف بواسطة",actor:"المسؤول",collaborator:"المتعاون",result:"النتيجة",details:"التفاصيل",connections:"اتصالات المستخدمين",account:"الحساب",action:"الحدث",ip:"عنوان IP"},
 yo:{title:"Ile-iṣẹ ìṣàkóso",subtitle:"Àwọn irinṣẹ́ fún olùdarí àkọ́kọ́ nìkan.",back:"Padà",refresh:"Tún ṣe",loading:"Ó ń ṣí…",error:"Àwọn dátà kan kò sí lọ́wọ́lọ́wọ́.",restricted:"Olùdarí àkọ́kọ́ nìkan ló lè wọlé.",traces:"Àkọsílẹ̀ ìmọ̀ ẹ̀rọ",alerts:"Ìròyìn ìṣòro",archives:"Àkójọpọ̀ ìfiránṣẹ́",history:"Ìtàn ìṣàkóso",empty:"Kò sí ohun láti fi hàn.",technical:"Ìṣẹ̀lẹ̀",level:"Ìpele",date:"Ọjọ́",source:"Orísun",message:"Ìfiránṣẹ́",request:"Ìtọ́kasí",signals:"Ìròyìn",status:"Ipò",product:"Ìpolówó",sender:"Olùránṣẹ́",recipient:"Olùgbà",media:"Media",deletedBy:"Ẹni tó gbìyànjú láti pa rẹ́",actor:"Olùdarí",collaborator:"Alábàáṣiṣẹ́",result:"Àbájáde",details:"Àlàyé",connections:"Àwọn ìwọlé olùlò",account:"Àkọọ́lẹ̀",action:"Ìṣẹ̀lẹ̀",ip:"Àdírẹ́sì IP"}
};
function dateText(value:string|null,language:string){if(!value)return "—";const d=new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleString(language==="ar"?"ar":language==="yo"?"en-GB":language);}
export default function AdminCenterScreen(){
 const router=useRouter();const {language}=useTranslation();const {access,loading}=useAuth();
 const w=copy[language]||copy.fr;
 const [traces,setTraces]=useState<Trace[]>([]),[connections,setConnections]=useState<Connection[]>([]),[alerts,setAlerts]=useState<AlertRow[]>([]),[archives,setArchives]=useState<Archive[]>([]),[history,setHistory]=useState<History[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false),[loaded,setLoaded]=useState(false);
 const allowed=access?.est_admin_principal===true;
 const load=useCallback(async()=>{
  if(!allowed||busy)return;setBusy(true);setError(false);
  const jobs=await Promise.allSettled([
   supabase.rpc("rocy_admin_lister_traces_principal",{p_limite:100}),
   supabase.rpc("rocy_admin_lister_alertes_admin",{p_limite:100}),
   supabase.rpc("rocy_admin_lister_messages_archive",{p_limite:100}),
   supabase.rpc("rocy_lire_historique_administratif",{p_limite:200}),
   supabase.rpc("rocy_admin_lister_connexions")
  ]);
   jobs.forEach((job,i)=>{
   if(job.status!=="fulfilled"||job.value.error){setError(true);return;}
   const rows=Array.isArray(job.value.data)?job.value.data:[];
   if(i===0)setTraces(rows as Trace[]);
   else if(i===1)setAlerts(rows as AlertRow[]);
   else if(i===2)setArchives(rows as Archive[]);
   else if(i===3)setHistory(rows as History[]);
   else setConnections(rows as Connection[]);
  });
  setBusy(false);setLoaded(true);
 ,connections:"Àwọn ìwọlé olùlò",account:"Àkọọ́lẹ̀",action:"Ìṣẹ̀lẹ̀",ip:"Àdírẹ́sì IP"},[allowed,busy]);
 useEffect(()=>{if(!loading&&!allowed)router.replace("/compte");},[loading,allowed,router]);
 useEffect(()=>{if(allowed&&!loaded)void load();},[allowed,loaded,load]);
 if(loading||(!loaded&&busy))return <SafeAreaView style={s.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 if(!allowed)return <SafeAreaView style={s.safe}><Text style={s.note}>{w.restricted}</Text></SafeAreaView>;
 return <SafeAreaView style={s.safe}>
  <View style={s.header}><Pressable onPress={()=>router.back()}><Text style={s.back}>‹ {w.back}</Text></Pressable><Text style={s.brand}>ROCYINTER</Text><Pressable disabled={busy} onPress={()=>void load()}><Text style={s.back}>{w.refresh}</Text></Pressable></View>
  <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={busy} onRefresh={()=>void load()} tintColor={GOLD}/>}>
   <Text style={s.title}>{w.title}</Text><Text style={s.subtitle}>{w.subtitle}</Text>
   {error?<Text accessibilityRole="alert" style={s.error}>{w.error}</Text>:null}
   <Section title={w.traces} count={traces.length} empty={w.empty}>
    {traces.map(x=><View key={x.id} style={s.card}><Text style={s.cardTitle}>{(x.niveau||"info").toUpperCase()} · {x.type_evenement||w.technical}</Text><Meta label={w.date} value={dateText(x.date_action,language)}/><Meta label={w.source} value={x.source||"—"}/><Text style={s.body}>{x.message||"—"}</Text>{x.request_id?<Meta label={w.request} value={x.request_id}/>:null}{x.details&&Object.keys(x.details).length?<Text style={s.detail}>{JSON.stringify(x.details)}</Text>:null}</View>)}
   </Section>
   <Section title={w.connections} count={connections.length} empty={w.empty}>
    {connections.map(x=><View key={x.log_id} style={s.card}><Text style={s.cardTitle}>{x.nom||x.email||w.account}</Text><Meta label={w.account} value={x.email||x.user_id||"—"}/><Meta label={w.action} value={x.action==="connexion"?"Connexion":x.action==="deconnexion"?"Déconnexion":x.action||"—"}/><Meta label={w.date} value={dateText(x.date_evenement,language)}/><Meta label={w.ip} value={x.ip||"—"}/>{x.details?<Text style={s.body}>{x.details}</Text>:null}</View>)}
   </Section>
   <Section title={w.alerts} count={alerts.length} empty={w.empty}>
    {alerts.map(x=><View key={x.id} style={s.card}><Text style={s.cardTitle}>{x.type||w.alerts}</Text><Meta label={w.status} value={x.statut||"—"}/><Meta label={w.signals} value={String(x.nombre_signal??0)}/>{x.produit_id?<Meta label={w.product} value={x.produit_id}/>:null}<Text style={s.body}>{x.message_masque||"—"}</Text><Meta label={w.date} value={dateText(x.created_at||x.date,language)}/></View>)}
   </Section>
   <Section title={w.archives} count={archives.length} empty={w.empty}>
    {archives.map(x=><View key={x.id} style={s.card}><Text style={s.cardTitle}>{dateText(x.date_originale||x.date_suppression_tentative||x.created_at,language)}</Text><Meta label={w.sender} value={x.auteur_email||"—"}/><Meta label={w.recipient} value={x.destinataire_email||"—"}/>{x.produit_id?<Meta label={w.product} value={x.produit_id}/>:null}<Text style={s.body}>{x.contenu||"Contenu textuel absent"}</Text>{x.media_type?<Meta label={w.media} value={x.media_type+(x.duree? " · "+x.duree+" s":"")}/>:null}<Meta label={w.deletedBy} value={x.supprime_par||"—"}/></View>)}
   </Section>
   <Section title={w.history} count={history.length} empty={w.empty}>
    {history.map(x=><View key={x.id} style={s.card}><Text style={s.cardTitle}>{x.action||"—"}</Text><Meta label={w.date} value={dateText(x.created_at,language)}/><Meta label={w.actor} value={x.acteur_id||"—"}/><Meta label={w.collaborator} value={x.collaborateur_id||"—"}/><Meta label={w.source} value={x.source||"—"}/><Meta label={w.result} value={x.resultat||"—"}/>{x.details&&Object.keys(x.details).length?<Text style={s.detail}>{JSON.stringify(x.details)}</Text>:null}</View>)}
   </Section>
  </ScrollView>
 </SafeAreaView>;
}
function Section({title,count,empty,children}:{title:string;count:number;empty:string;children:ReactNode}){return <View style={s.section}><View style={s.sectionHead}><Text style={s.sectionTitle}>{title}</Text><Text style={s.count}>{count}</Text></View>{count?children:<Text style={s.note}>{empty}</Text>}</View>}
function Meta({label,value}:{label:string;value:string}){return <View style={s.meta}><Text style={s.metaLabel}>{label}</Text><Text selectable style={s.metaValue}>{value}</Text></View>}
const s=StyleSheet.create({safe:{flex:1,backgroundColor:"#F7F8FA"},header:{minHeight:58,paddingHorizontal:18,backgroundColor:"#FFF",borderBottomWidth:1,borderBottomColor:"#EEF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:12,fontWeight:"800"},brand:{color:GOLD,fontSize:17,fontWeight:"900",letterSpacing:1},content:{padding:18,paddingBottom:40},title:{color:NAVY,fontSize:24,fontWeight:"900",marginTop:8},subtitle:{color:"#687386",fontSize:13,marginTop:6,marginBottom:14},section:{marginTop:14},sectionHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:8},sectionTitle:{color:NAVY,fontSize:16,fontWeight:"900"},count:{color:NAVY,fontSize:12,fontWeight:"900",backgroundColor:"#F1E8C7",paddingHorizontal:9,paddingVertical:4,borderRadius:10},card:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#E9EDF2",borderRadius:13,padding:13,marginBottom:8},cardTitle:{color:NAVY,fontSize:13,fontWeight:"900",marginBottom:6},meta:{flexDirection:"row",justifyContent:"space-between",gap:12,paddingVertical:4},metaLabel:{color:"#687386",fontSize:11,flex:1},metaValue:{color:NAVY,fontSize:11,fontWeight:"700",flex:1,textAlign:"right"},body:{color:NAVY,fontSize:12,lineHeight:18,marginTop:8},detail:{color:"#687386",fontSize:10,lineHeight:15,marginTop:8},note:{color:"#687386",fontSize:12,paddingVertical:12},error:{color:"#B42318",fontSize:12,marginTop:10}});
