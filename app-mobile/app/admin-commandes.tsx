import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import { useCurrency } from "../src/lib/currency";
import { CurrencySelector } from "../src/components/CurrencySelector";

const NAVY="#17243A", GOLD="#D6A928";
type Order={id:string;nom_produit?:string|null;nom_acheteur?:string|null;nom_vendeur?:string|null;montant_total?:number|null;total?:number|null;statut?:string|null;transporteur?:string|null;numero_colis?:string|null;created_at?:string|null;date_commande?:string|null};
type Tracking={id:string;statut_suivi:string;preuve_livraison:string|null;note:string|null;created_at:string|null};
const stages=["pris_en_charge","en_transit","tentative_livraison","livre_transporteur","incident"] as const;
const transitions:Record<string,string[]>={pris_en_charge:["en_transit","incident"],en_transit:["tentative_livraison","livre_transporteur","incident"],tentative_livraison:["en_transit","livre_transporteur","incident"],incident:["en_transit","tentative_livraison"],livre_transporteur:[]};
function nextStages(last:string|null):string[]{return last?transitions[last]||[]:["pris_en_charge"];}

const words:Record<string,any>={
 fr:{title:"Administration des commandes",subtitle:"Consultez les commandes autorisées et gérez le suivi logistique selon vos permissions.",back:"Retour",loading:"Chargement des commandes…",error:"Impossible de charger les commandes.",empty:"Aucune commande à afficher.",orders:"Commandes",product:"Produit",buyer:"Acheteur",seller:"Vendeur",total:"Total",status:"Statut",date:"Date",tracking:"Suivi de livraison",open:"Consulter le suivi",noTracking:"Aucune étape de suivi enregistrée.",history:"Historique du transport",stage:"Étape suivante",proof:"Preuve HTTPS (obligatoire si livré)",note:"Note (facultative)",save:"Enregistrer l’étape",saved:"Étape de livraison enregistrée.",noMoney:"Le suivi ne confirme pas la réception de l’acheteur et ne débloque aucun fonds.",proofRequired:"Une preuve HTTPS est obligatoire pour déclarer le colis livré par le transporteur.",proofInvalid:"Le lien de preuve doit commencer par https://.",confirmTitle:"Enregistrer cette étape ?",confirmBody:"Le serveur vérifiera l’ordre des étapes, le paiement et les droits. Aucun fonds ne sera débloqué.",cancel:"Annuler",confirm:"Confirmer",access:"Cet espace nécessite la permission de lecture des commandes.",stages:{pris_en_charge:"Pris en charge",en_transit:"En transit",tentative_livraison:"Tentative de livraison",livre_transporteur:"Livré par le transporteur",incident:"Incident"}},
 en:{title:"Order administration",subtitle:"View authorized orders and manage delivery tracking according to your permissions.",back:"Back",loading:"Loading orders…",error:"Unable to load orders.",empty:"No orders to display.",orders:"Orders",product:"Product",buyer:"Buyer",seller:"Seller",total:"Total",status:"Status",date:"Date",tracking:"Delivery tracking",open:"View tracking",noTracking:"No tracking steps recorded.",history:"Carrier history",stage:"Next step",proof:"HTTPS proof (required when delivered)",note:"Note (optional)",save:"Save step",saved:"Delivery step recorded.",noMoney:"Tracking does not confirm buyer receipt and does not release any funds.",proofRequired:"HTTPS proof is required to mark the parcel as delivered by the carrier.",proofInvalid:"The proof link must start with https://.",confirmTitle:"Save this step?",confirmBody:"The server will check the step order, payment and permissions. No funds will be released.",cancel:"Cancel",confirm:"Confirm",access:"This area requires permission to read orders.",stages:{pris_en_charge:"Collected",en_transit:"In transit",tentative_livraison:"Delivery attempt",livre_transporteur:"Delivered by carrier",incident:"Incident"}},
 es:{title:"Administración de pedidos",subtitle:"Consulta los pedidos autorizados y gestiona el seguimiento según tus permisos.",back:"Volver",loading:"Cargando pedidos…",error:"No se pudieron cargar los pedidos.",empty:"No hay pedidos para mostrar.",orders:"Pedidos",product:"Producto",buyer:"Comprador",seller:"Vendedor",total:"Total",status:"Estado",date:"Fecha",tracking:"Seguimiento de entrega",open:"Ver seguimiento",noTracking:"No hay etapas de seguimiento registradas.",history:"Historial del transportista",stage:"Siguiente etapa",proof:"Prueba HTTPS (obligatoria al entregar)",note:"Nota (opcional)",save:"Guardar etapa",saved:"Etapa de entrega registrada.",noMoney:"El seguimiento no confirma la recepción del comprador ni libera fondos.",proofRequired:"Se requiere una prueba HTTPS para marcar el paquete como entregado por el transportista.",proofInvalid:"El enlace de prueba debe comenzar por https://.",confirmTitle:"¿Guardar esta etapa?",confirmBody:"El servidor comprobará el orden de las etapas, el pago y los permisos. No se liberarán fondos.",cancel:"Cancelar",confirm:"Confirmar",access:"Este espacio requiere permiso para consultar pedidos.",stages:{pris_en_charge:"Recogido",en_transit:"En tránsito",tentative_livraison:"Intento de entrega",livre_transporteur:"Entregado por el transportista",incident:"Incidencia"}},
 pt:{title:"Administração de encomendas",subtitle:"Consulte as encomendas autorizadas e gira o acompanhamento da entrega conforme as suas permissões.",back:"Voltar",loading:"A carregar encomendas…",error:"Não foi possível carregar as encomendas.",empty:"Não existem encomendas para mostrar.",orders:"Encomendas",product:"Produto",buyer:"Comprador",seller:"Vendedor",total:"Total",status:"Estado",date:"Data",tracking:"Acompanhamento da entrega",open:"Ver acompanhamento",noTracking:"Ainda não existem etapas de acompanhamento.",history:"Histórico do transporte",stage:"Próxima etapa",proof:"Prova HTTPS (obrigatória na entrega)",note:"Nota (opcional)",save:"Registar etapa",saved:"Etapa de entrega registada.",noMoney:"O acompanhamento não confirma a receção do comprador nem liberta fundos.",proofRequired:"É obrigatória uma prova HTTPS para marcar a encomenda como entregue pelo transportador.",proofInvalid:"O link da prova deve começar por https://.",confirmTitle:"Registar esta etapa?",confirmBody:"O servidor verificará a ordem das etapas, o pagamento e as permissões. Nenhum fundo será libertado.",cancel:"Cancelar",confirm:"Confirmar",access:"Este espaço requer permissão para consultar encomendas.",stages:{pris_en_charge:"Recolhida",en_transit:"Em trânsito",tentative_livraison:"Tentativa de entrega",livre_transporteur:"Entregue pelo transportador",incident:"Incidente"}},
 de:{title:"Bestellverwaltung",subtitle:"Autorisierte Bestellungen ansehen und den Lieferstatus gemäß deinen Berechtigungen verwalten.",back:"Zurück",loading:"Bestellungen werden geladen…",error:"Bestellungen konnten nicht geladen werden.",empty:"Keine Bestellungen vorhanden.",orders:"Bestellungen",product:"Produkt",buyer:"Käufer",seller:"Verkäufer",total:"Gesamt",status:"Status",date:"Datum",tracking:"Lieferverfolgung",open:"Verfolgung ansehen",noTracking:"Noch keine Sendeschritte erfasst.",history:"Transportverlauf",stage:"Nächster Schritt",proof:"HTTPS-Nachweis (bei Zustellung erforderlich)",note:"Notiz (optional)",save:"Schritt speichern",saved:"Lieferstatus gespeichert.",noMoney:"Die Verfolgung bestätigt nicht den Erhalt durch den Käufer und gibt keine Gelder frei.",proofRequired:"Ein HTTPS-Nachweis ist erforderlich, um die Zustellung durch den Transporteur zu bestätigen.",proofInvalid:"Der Nachweislink muss mit https:// beginnen.",confirmTitle:"Diesen Schritt speichern?",confirmBody:"Der Server prüft die Reihenfolge der Schritte, die Zahlung und die Berechtigungen. Es werden keine Gelder freigegeben.",cancel:"Abbrechen",confirm:"Bestätigen",access:"Dieser Bereich erfordert die Berechtigung zum Lesen von Bestellungen.",stages:{pris_en_charge:"Übernommen",en_transit:"Unterwegs",tentative_livraison:"Zustellversuch",livre_transporteur:"Vom Transporteur zugestellt",incident:"Vorfall"}},
 ar:{title:"إدارة الطلبات",subtitle:"عرض الطلبات المصرح بها وإدارة تتبع التسليم وفقاً لصلاحياتك.",back:"رجوع",loading:"جارٍ تحميل الطلبات…",error:"تعذر تحميل الطلبات.",empty:"لا توجد طلبات للعرض.",orders:"الطلبات",product:"المنتج",buyer:"المشتري",seller:"البائع",total:"الإجمالي",status:"الحالة",date:"التاريخ",tracking:"تتبع التسليم",open:"عرض التتبع",noTracking:"لم تُسجل مراحل تتبع بعد.",history:"سجل النقل",stage:"المرحلة التالية",proof:"إثبات HTTPS (مطلوب عند التسليم)",note:"ملاحظة (اختيارية)",save:"حفظ المرحلة",saved:"تم تسجيل مرحلة التسليم.",noMoney:"لا يؤكد التتبع استلام المشتري ولا يحرر أي أموال.",proofRequired:"يلزم إثبات HTTPS لتأكيد تسليم الناقل للطرد.",proofInvalid:"يجب أن يبدأ رابط الإثبات بـ https://.",confirmTitle:"هل تريد حفظ هذه المرحلة؟",confirmBody:"سيتحقق الخادم من ترتيب المراحل والدفع والصلاحيات. لن يتم تحرير أي أموال.",cancel:"إلغاء",confirm:"تأكيد",access:"يتطلب هذا القسم صلاحية قراءة الطلبات.",stages:{pris_en_charge:"تم الاستلام",en_transit:"قيد النقل",tentative_livraison:"محاولة التسليم",livre_transporteur:"سُلّم بواسطة الناقل",incident:"حادث"}},
 yo:{title:"Ìṣàkóso àwọn àṣẹ",subtitle:"Wo àwọn àṣẹ tí a fún ọ láṣẹ kí o sì ṣàkóso ìtẹ̀lé ìfijiṣẹ́ gẹ́gẹ́ bí àṣẹ rẹ.",back:"Padà",loading:"A ń ṣí àwọn àṣẹ…",error:"A kò lè ṣí àwọn àṣẹ.",empty:"Kò sí àṣẹ láti fi hàn.",orders:"Àwọn àṣẹ",product:"Ọjà",buyer:"Olùrà",seller:"Olùtà",total:"Àpapọ̀",status:"Ipò",date:"Ọjọ́",tracking:"Ìtẹ̀lé ìfijiṣẹ́",open:"Wo ìtẹ̀lé",noTracking:"A kò tíì forúkọ ìpele ìtẹ̀lé sílẹ̀.",history:"Ìtàn ìrìn ẹrù",stage:"Ìpele tó kàn",proof:"Ẹ̀rí HTTPS (ó pọndandan nígbà ìfijiṣẹ́)",note:"Àkọsílẹ̀ (kò pọndandan)",save:"Fi ìpele pamọ́",saved:"A ti forúkọ ìpele ìfijiṣẹ́ sílẹ̀.",noMoney:"Ìtẹ̀lé kò jẹ́rìí ìgbàgbọ́ olùrà, kò sì tú owó sílẹ̀.",proofRequired:"Ẹ̀rí HTTPS pọndandan láti fi hàn pé olùgbé ẹrù ti fi ẹrù dé.",proofInvalid:"Ọ̀nà ẹ̀rí gbọ́dọ̀ bẹ̀rẹ̀ pẹ̀lú https://.",confirmTitle:"Ṣé o fẹ́ fi ìpele yìí pamọ́?",confirmBody:"Olùpèsè yóò ṣàyẹ̀wò ìtòlẹ́sẹẹsẹ ìpele, ìsanwó àti àṣẹ. Kò sí owó tí a ó tú sílẹ̀.",cancel:"Fagilé",confirm:"Jẹ́rìí",access:"Apá yìí nílò àṣẹ láti ka àwọn àṣẹ.",stages:{pris_en_charge:"A ti gbà á",en_transit:"Ó ń lọ",tentative_livraison:"Ìgbìyànjú ìfijiṣẹ́",livre_transporteur:"Olùgbé ẹrù ti fi í dé",incident:"Ìṣòro"}}
};

function rows(value:unknown):any[]{if(typeof value==="string"){try{value=JSON.parse(value);}catch{return [];}}return Array.isArray(value)?value:[];}
function money(value:unknown,language:string){const n=Number(value);if(!Number.isFinite(n))return "—";try{return new Intl.NumberFormat(({fr:"fr-FR",en:"en-US",es:"es-ES",pt:"pt-PT",de:"de-DE",ar:"ar",yo:"yo-NG"} as Record<string,string>)[language]||"fr-FR",{maximumFractionDigits:0}).format(n)+" XOF";}catch{return n+" XOF";}}
function date(value:string|null|undefined,language:string){if(!value)return "—";const d=new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleString(({fr:"fr-FR",en:"en-US",es:"es-ES",pt:"pt-PT",de:"de-DE",ar:"ar",yo:"yo-NG"} as Record<string,string>)[language]||"fr-FR");}

export default function AdminOrdersScreen(){
 const {formatAmount}=useCurrency();
 const money=(value:unknown)=>{const n=Number(value);return Number.isFinite(n)?formatAmount(n):"—";};
 const router=useRouter();
 const {user,access,loading:authLoading}=useAuth();
 const {language}=useTranslation();
 const c=words[language]||words.fr;
 const principal=access?.est_admin_principal===true;
 const canReadOrders=principal||access?.permissions?.["commandes.lire"]===true;
 const canReadDelivery=principal||access?.permissions?.["livraisons.lire"]===true;
 const canEditDelivery=principal||access?.permissions?.["livraisons.modifier"]===true;
 const [orders,setOrders]=useState<Order[]>([]);
 const [selected,setSelected]=useState<Order|null>(null);
 const [tracking,setTracking]=useState<Tracking[]>([]);
 const [loading,setLoading]=useState(true);
 const [detailLoading,setDetailLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [stage,setStage]=useState("");
 const [proof,setProof]=useState("");
 const [note,setNote]=useState("");
 const [message,setMessage]=useState("");

 const loadOrders=useCallback(async()=>{
  if(!user||!canReadOrders)return;
  setLoading(true);setError("");
  try{
   const {data,error:rpcError}=await supabase.rpc("rocy_admin_lister_commandes_autorisees");
   if(rpcError)throw rpcError;
   setOrders(rows(data) as Order[]);
  }catch{setError(c.error);}
  finally{setLoading(false);}
 },[user?.id,canReadOrders,c.error]);

 async function openTracking(order:Order){
  if(!canReadDelivery)return;
  setSelected(order);setTracking([]);setMessage("");setProof("");setNote("");setStage("");
  setDetailLoading(true);
  try{
   const {data,error:rpcError}=await supabase.rpc("rocy_livraison_consulter_suivi",{p_commande_id:order.id});
   if(rpcError)throw rpcError;
   const list=rows(data) as Tracking[];setTracking(list);
   const last=list.length?list[list.length-1].statut_suivi:null;
   setStage(nextStages(last)[0]||"");
  }catch{setMessage(c.error);}
  finally{setDetailLoading(false);}
 }

 useEffect(()=>{
  if(authLoading)return;
  if(!user){router.replace("/connexion");return;}
  if(!canReadOrders){setLoading(false);setError(c.access);return;}
  void loadOrders();
 },[authLoading,user?.id,canReadOrders,router,loadOrders,c.access]);

 const availableStages=useMemo(()=>{
  const last=tracking.length?tracking[tracking.length-1].statut_suivi:null;
  return nextStages(last);
 },[tracking]);

 async function saveStage(){
  if(!selected||!stage||!canEditDelivery||saving)return;
  const cleanProof=proof.trim(),cleanNote=note.trim();
  if(stage==="livre_transporteur"&&!cleanProof){setMessage(c.proofRequired);return;}
  if(cleanProof&&!/^https:\/\//i.test(cleanProof)){setMessage(c.proofInvalid);return;}
  Alert.alert(c.confirmTitle,c.confirmBody,[
   {text:c.cancel,style:"cancel"},
   {text:c.confirm,onPress:()=>{void (async()=>{
    setSaving(true);setMessage("");
    try{
     const {error:rpcError}=await supabase.rpc("rocy_livraison_ajouter_suivi",{p_commande_id:selected.id,p_statut_suivi:stage,p_preuve_livraison:cleanProof||null,p_note:cleanNote||null});
     if(rpcError)throw rpcError;
     setMessage(c.saved);
     await openTracking(selected);
     await loadOrders();
    }catch{setMessage(c.error);}
    finally{setSaving(false);}
   })();}}
  ]);
 }

 if(authLoading||!user)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {c.back}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><CurrencySelector /></View>
  <ScrollView contentContainerStyle={styles.content}>
   <Text style={styles.eyebrow}>{c.orders.toUpperCase()}</Text><Text style={styles.title}>{c.title}</Text><Text style={styles.subtitle}>{c.subtitle}</Text>
   {!!error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
   {loading?<ActivityIndicator color={GOLD} style={{marginTop:20}}/>:orders.length===0?<View style={styles.empty}><Text style={styles.emptyText}>{c.empty}</Text></View>:orders.map(order=><View key={order.id} style={styles.card}>
    <Text style={styles.cardTitle}>{order.nom_produit||c.product+" #"+order.id}</Text>
    <View style={styles.meta}><Text style={styles.metaLabel}>{c.buyer}</Text><Text style={styles.metaValue}>{order.nom_acheteur||"—"}</Text></View>
    <View style={styles.meta}><Text style={styles.metaLabel}>{c.seller}</Text><Text style={styles.metaValue}>{order.nom_vendeur||"—"}</Text></View>
    <View style={styles.meta}><Text style={styles.metaLabel}>{c.total}</Text><Text style={styles.metaValue}>{money(order.montant_total??order.total)}</Text></View>
    <View style={styles.meta}><Text style={styles.metaLabel}>{c.status}</Text><Text style={styles.metaValue}>{order.statut||"—"}</Text></View>
    <Text style={styles.date}>{date(order.created_at||order.date_commande,language)}</Text>
    {canReadDelivery?<Pressable style={styles.detailButton} onPress={()=>void openTracking(order)}><Text style={styles.detailButtonText}>{c.open}</Text></Pressable>:null}
   </View>)}
   {selected&&canReadDelivery?<View style={styles.detailCard}>
    <View style={styles.detailHead}><Text style={styles.detailTitle}>{c.tracking}</Text><Pressable onPress={()=>setSelected(null)}><Text style={styles.close}>×</Text></Pressable></View>
    <Text style={styles.detailSubtitle}>{selected.nom_produit||selected.id}</Text>
    {detailLoading?<ActivityIndicator color={GOLD}/>:tracking.length===0?<Text style={styles.emptyText}>{c.noTracking}</Text>:tracking.map((item,index)=><View key={item.id} style={styles.trackRow}>
      <View style={styles.trackMarker}><Text style={styles.trackNumber}>{index+1}</Text></View>
      <View style={styles.trackBody}><Text style={styles.trackTitle}>{c.stages[item.statut_suivi]||item.statut_suivi}</Text>{!!item.note?<Text style={styles.trackNote}>{item.note}</Text>:null}{!!item.preuve_livraison?<Text style={styles.trackProof}>{item.preuve_livraison}</Text>:null}<Text style={styles.date}>{date(item.created_at,language)}</Text></View>
    </View>)}
    {canEditDelivery&&availableStages.length>0&&!detailLoading?<View style={styles.form}>
      <Text style={styles.formTitle}>{c.stage}</Text>
      <View style={styles.chips}>{availableStages.map(s=><Pressable key={s} onPress={()=>setStage(s)} style={[styles.chip,stage===s&&styles.chipActive]}><Text style={[styles.chipText,stage===s&&styles.chipTextActive]}>{c.stages[s]||s}</Text></Pressable>)}</View>
      <Text style={styles.label}>{c.proof}</Text><TextInput value={proof} onChangeText={setProof} autoCapitalize="none" keyboardType="url" placeholder="https://" style={styles.input}/>
      <Text style={styles.label}>{c.note}</Text><TextInput value={note} onChangeText={setNote} multiline maxLength={2000} style={[styles.input,styles.noteInput]}/>
      <Pressable disabled={saving||!stage} onPress={()=>void saveStage()} style={[styles.saveButton,(saving||!stage)&&styles.disabled]}>{saving?<ActivityIndicator color={NAVY}/>:<Text style={styles.saveText}>{c.save}</Text>}</Pressable>
    </View>:null}
    <View style={styles.notice}><Text style={styles.noticeText}>{c.noMoney}</Text></View>
    {!!message?<Text accessibilityRole="alert" style={styles.message}>{message}</Text>:null}
   </View>:null}
  </ScrollView>
 </SafeAreaView>;
}

const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F5EF"},header:{height:60,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#E3E7EC",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},
 content:{padding:18,paddingBottom:36},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:24,fontWeight:"900",marginTop:7},subtitle:{color:"#687386",fontSize:12,lineHeight:18,marginTop:6,marginBottom:14},
 card:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E3E7EC",borderRadius:14,padding:14,marginBottom:10},cardTitle:{color:NAVY,fontSize:15,fontWeight:"900",marginBottom:9},meta:{flexDirection:"row",justifyContent:"space-between",gap:12,paddingVertical:5,borderBottomWidth:1,borderBottomColor:"#F0F2F5"},metaLabel:{color:"#687386",fontSize:11,flex:1},metaValue:{color:NAVY,fontSize:11,fontWeight:"700",flex:1,textAlign:"right"},date:{color:"#8993A2",fontSize:10,marginTop:8},
 detailButton:{minHeight:40,backgroundColor:"#F8F0D9",borderRadius:10,alignItems:"center",justifyContent:"center",marginTop:12},detailButtonText:{color:NAVY,fontSize:12,fontWeight:"800"},
 detailCard:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:GOLD,borderRadius:15,padding:15,marginTop:8},detailHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},detailTitle:{color:NAVY,fontSize:16,fontWeight:"900"},close:{color:NAVY,fontSize:26,paddingHorizontal:8},detailSubtitle:{color:"#687386",fontSize:11,marginTop:5,marginBottom:10},
 trackRow:{flexDirection:"row",gap:10,paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#EEF0F3"},trackMarker:{width:24,height:24,borderRadius:12,backgroundColor:"#F8F0D9",alignItems:"center",justifyContent:"center"},trackNumber:{color:"#654D12",fontSize:10,fontWeight:"900"},trackBody:{flex:1},trackTitle:{color:NAVY,fontSize:12,fontWeight:"800"},trackNote:{color:"#536273",fontSize:11,lineHeight:17,marginTop:3},trackProof:{color:"#347C83",fontSize:10,marginTop:4},form:{marginTop:14,paddingTop:14,borderTopWidth:1,borderTopColor:"#E3E7EC"},formTitle:{color:NAVY,fontSize:14,fontWeight:"900"},chips:{flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:10},chip:{borderWidth:1,borderColor:"#D5DCE5",borderRadius:20,paddingHorizontal:10,paddingVertical:8},chipActive:{backgroundColor:"#F8F0D9",borderColor:GOLD},chipText:{color:NAVY,fontSize:10,fontWeight:"700"},chipTextActive:{color:"#654D12"},label:{color:NAVY,fontSize:11,fontWeight:"800",marginTop:12,marginBottom:6},input:{minHeight:42,borderWidth:1,borderColor:"#D5DCE5",borderRadius:10,paddingHorizontal:11,paddingVertical:9,color:NAVY,fontSize:12},noteInput:{minHeight:72,textAlignVertical:"top"},saveButton:{minHeight:44,backgroundColor:GOLD,borderRadius:10,alignItems:"center",justifyContent:"center",marginTop:12},saveText:{color:NAVY,fontSize:12,fontWeight:"900"},disabled:{opacity:0.5},notice:{backgroundColor:"#F8F0D9",borderWidth:1,borderColor:"#E8D7A5",borderRadius:10,padding:10,marginTop:12},noticeText:{color:"#654D12",fontSize:11,lineHeight:17},empty:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E3E7EC",borderRadius:13,padding:18,alignItems:"center"},emptyText:{color:"#687386",fontSize:12,lineHeight:18},error:{color:"#B42318",fontSize:12,marginBottom:10},message:{color:"#536273",fontSize:11,lineHeight:17,marginTop:10}
});
