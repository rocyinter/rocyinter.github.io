import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import { useCurrency } from "../src/lib/currency";
import { CurrencySelector } from "../src/components/CurrencySelector";

const NAVY="#17243A",GOLD="#D6A928",BUCKET="preuves_retraits",SUPABASE_HOST="ahoxxzmdjxqvvpphxeow.supabase.co";
type Transaction={id:string;commande_id:string|null;acheteur_nom:string|null;vendeur_nom:string|null;montant_total:number;commission_montant:number;vendeur_recoit:number;statut_escrow:string;fedapay_transaction_id:string|null;date_paiement:string|null;created_at:string;total_transactions:number};
type Withdrawal={id:string;vendeur_id:string|null;user_id:string|null;montant:number;methode:string|null;pays:string|null;numero:string|null;statut:string;confirmation_vendeur_statut:string|null;reference_paiement_manuel:string|null;preuve_paiement_path:string|null;created_at:string;date_limite_confirmation:string|null;paiement_declare_at:string|null;paiement_verifie_prestataire:boolean|null;reference_prestataire:string|null;contestation_vendeur_note:string|null};
type Journal={id:string;action:string;montant:number|null;resultat:string|null;created_at:string};
const labels:Record<string,any>={
 fr:{confirmFeda:"Confirmer le retrait FedaPay vérifié",contestation:"Contestation du vendeur",decisionPaid:"Paiement confirmé",decisionNotPaid:"Paiement non effectué",resolve:"Résoudre la contestation",close:"Clôture administrative après 72 h",closeAction:"Clôturer le retrait",longReason:"Motif détaillé (20 à 2 000 caractères)",invalidLongReason:"Le motif doit contenir entre 20 et 2 000 caractères.",successResolve:"Contestation résolue.",successClose:"Clôture administrative enregistrée.",refresh:"Actualiser",successFeda:"Retrait confirmé après vérification FedaPay.",title:"Gestion financière",subtitle:"Transactions, retraits et journal des mouvements financiers.",back:"Retour",transactions:"Transactions",withdrawals:"Retraits",journal:"Journal financier",loading:"Chargement…",error:"Données financières indisponibles.",empty:"Aucun élément à afficher.",page:"Page",of:"sur",prev:"Précédente",next:"Suivante",total:"Total",commission:"Commissions sur cette page",paid:"Avec date de paiement",pending:"Sans date de paiement",notCash:"Ces totaux ne représentent pas la trésorerie disponible.",order:"Commande",buyer:"Acheteur",seller:"Vendeur",escrow:"Séquestre",date:"Date",method:"Moyen demandé",confirmation:"Confirmation vendeur",reference:"Référence manuelle",proof:"Preuve privée",viewProof:"Voir la preuve",declare:"Déclarer un paiement manuel",manualMethod:"Moyen de paiement effectif",bank:"Virement bancaire",mobile:"Mobile Money",other:"Autre",transferRef:"Référence du transfert",chooseFile:"Choisir la preuve (image/PDF, 10 Mo max.)",noFile:"Aucun fichier choisi",submit:"Téléverser et déclarer",refuse:"Refuser le retrait",reason:"Motif (10 à 2 000 caractères)",confirmRefuse:"Confirmer le refus",successDeclare:"Paiement déclaré. Le vendeur dispose de 72 heures pour confirmer ou contester.",successRefuse:"Retrait refusé ; la réservation est traitée par le serveur.",invalidFile:"Fichier non autorisé ou supérieur à 10 Mo.",missingRef:"La référence du transfert est obligatoire.",missingReason:"Le motif doit contenir entre 10 et 2 000 caractères.",confirmTitle:"Confirmer cette opération ?",confirmBody:"Le serveur vérifiera les droits, l’état du retrait et la réservation financière.",cancel:"Annuler",confirm:"Confirmer",readOnly:"Aucune permission financière n’est active.",noTransfer:"Aucun transfert automatique n’est déclenché.",dateLimit:"Date limite de réponse",status:"Statut",action:"Action",result:"Résultat"},
 en:{confirmFeda:"Confirm FedaPay-verified withdrawal",contestation:"Seller dispute",decisionPaid:"Payment confirmed",decisionNotPaid:"Payment not made",resolve:"Resolve dispute",close:"Administrative closure after 72 hours",closeAction:"Close withdrawal",longReason:"Detailed reason (20 to 2,000 characters)",invalidLongReason:"The reason must contain 20 to 2,000 characters.",successResolve:"Dispute resolved.",successClose:"Administrative closure recorded.",refresh:"Refresh",successFeda:"Withdrawal confirmed after FedaPay verification.",title:"Financial management",subtitle:"Transactions, withdrawals and financial movement journal.",back:"Back",transactions:"Transactions",withdrawals:"Withdrawals",journal:"Financial journal",loading:"Loading…",error:"Financial data is unavailable.",empty:"Nothing to display.",page:"Page",of:"of",prev:"Previous",next:"Next",total:"Total",commission:"Commissions on this page",paid:"With payment date",pending:"Without payment date",notCash:"These totals do not represent available cash.",order:"Order",buyer:"Buyer",seller:"Seller",escrow:"Escrow",date:"Date",method:"Requested method",confirmation:"Seller confirmation",reference:"Manual reference",proof:"Private proof",viewProof:"View proof",declare:"Declare a manual payment",manualMethod:"Effective payment method",bank:"Bank transfer",mobile:"Mobile Money",other:"Other",transferRef:"Transfer reference",chooseFile:"Choose proof (image/PDF, max 10 MB)",noFile:"No file selected",submit:"Upload and declare",refuse:"Reject withdrawal",reason:"Reason (10 to 2,000 characters)",confirmRefuse:"Confirm rejection",successDeclare:"Payment declared. The seller has 72 hours to confirm or dispute.",successRefuse:"Withdrawal rejected; the server handled the reservation.",invalidFile:"File type not allowed or file exceeds 10 MB.",missingRef:"Transfer reference is required.",missingReason:"The reason must contain 10 to 2,000 characters.",confirmTitle:"Confirm this operation?",confirmBody:"The server will verify permissions, withdrawal status and financial reservation.",cancel:"Cancel",confirm:"Confirm",readOnly:"No financial permission is active.",noTransfer:"No automatic transfer is initiated.",dateLimit:"Response deadline",status:"Status",action:"Action",result:"Result"},
 es:{confirmFeda:"Confirmar retiro verificado por FedaPay",contestation:"Disputa del vendedor",decisionPaid:"Pago confirmado",decisionNotPaid:"Pago no realizado",resolve:"Resolver disputa",close:"Cierre administrativo después de 72 horas",closeAction:"Cerrar retiro",longReason:"Motivo detallado (20 a 2.000 caracteres)",invalidLongReason:"El motivo debe tener entre 20 y 2.000 caracteres.",successResolve:"Disputa resuelta.",successClose:"Cierre administrativo registrado.",refresh:"Actualizar",successFeda:"Retiro confirmado tras la verificación de FedaPay.",title:"Gestión financiera",subtitle:"Transacciones, retiros y registro de movimientos financieros.",back:"Volver",transactions:"Transacciones",withdrawals:"Retiros",journal:"Diario financiero",loading:"Cargando…",error:"Los datos financieros no están disponibles.",empty:"No hay elementos para mostrar.",page:"Página",of:"de",prev:"Anterior",next:"Siguiente",total:"Total",commission:"Comisiones de esta página",paid:"Con fecha de pago",pending:"Sin fecha de pago",notCash:"Estos totales no representan efectivo disponible.",order:"Pedido",buyer:"Comprador",seller:"Vendedor",escrow:"Depósito en garantía",date:"Fecha",method:"Método solicitado",confirmation:"Confirmación del vendedor",reference:"Referencia manual",proof:"Prueba privada",viewProof:"Ver prueba",declare:"Declarar un pago manual",manualMethod:"Método de pago efectivo",bank:"Transferencia bancaria",mobile:"Mobile Money",other:"Otro",transferRef:"Referencia de transferencia",chooseFile:"Elegir prueba (imagen/PDF, máx. 10 MB)",noFile:"Ningún archivo seleccionado",submit:"Subir y declarar",refuse:"Rechazar retiro",reason:"Motivo (10 a 2.000 caracteres)",confirmRefuse:"Confirmar rechazo",successDeclare:"Pago declarado. El vendedor dispone de 72 horas para confirmar o impugnar.",successRefuse:"Retiro rechazado; el servidor gestionó la reserva.",invalidFile:"Tipo de archivo no permitido o tamaño superior a 10 MB.",missingRef:"La referencia de transferencia es obligatoria.",missingReason:"El motivo debe tener entre 10 y 2.000 caracteres.",confirmTitle:"¿Confirmar esta operación?",confirmBody:"El servidor verificará los permisos, el estado del retiro y la reserva financiera.",cancel:"Cancelar",confirm:"Confirmar",readOnly:"No hay permisos financieros activos.",noTransfer:"No se inicia ninguna transferencia automática.",dateLimit:"Fecha límite de respuesta",status:"Estado",action:"Acción",result:"Resultado"},
 pt:{confirmFeda:"Confirmar levantamento verificado pela FedaPay",contestation:"Contestação do vendedor",decisionPaid:"Pagamento confirmado",decisionNotPaid:"Pagamento não efetuado",resolve:"Resolver contestação",close:"Encerramento administrativo após 72 horas",closeAction:"Encerrar levantamento",longReason:"Motivo detalhado (20 a 2.000 caracteres)",invalidLongReason:"O motivo deve conter entre 20 e 2.000 caracteres.",successResolve:"Contestação resolvida.",successClose:"Encerramento administrativo registado.",refresh:"Atualizar",successFeda:"Levantamento confirmado após verificação FedaPay.",title:"Gestão financeira",subtitle:"Transações, levantamentos e registo de movimentos financeiros.",back:"Voltar",transactions:"Transações",withdrawals:"Levantamentos",journal:"Diário financeiro",loading:"A carregar…",error:"Os dados financeiros não estão disponíveis.",empty:"Não existem elementos para mostrar.",page:"Página",of:"de",prev:"Anterior",next:"Seguinte",total:"Total",commission:"Comissões nesta página",paid:"Com data de pagamento",pending:"Sem data de pagamento",notCash:"Estes totais não representam dinheiro disponível.",order:"Encomenda",buyer:"Comprador",seller:"Vendedor",escrow:"Depósito em garantia",date:"Data",method:"Método solicitado",confirmation:"Confirmação do vendedor",reference:"Referência manual",proof:"Comprovativo privado",viewProof:"Ver comprovativo",declare:"Declarar pagamento manual",manualMethod:"Método de pagamento efetivo",bank:"Transferência bancária",mobile:"Mobile Money",other:"Outro",transferRef:"Referência da transferência",chooseFile:"Escolher comprovativo (imagem/PDF, máx. 10 MB)",noFile:"Nenhum ficheiro selecionado",submit:"Carregar e declarar",refuse:"Recusar levantamento",reason:"Motivo (10 a 2.000 caracteres)",confirmRefuse:"Confirmar recusa",successDeclare:"Pagamento declarado. O vendedor tem 72 horas para confirmar ou contestar.",successRefuse:"Levantamento recusado; o servidor tratou da reserva.",invalidFile:"Tipo de ficheiro não permitido ou tamanho superior a 10 MB.",missingRef:"A referência da transferência é obrigatória.",missingReason:"O motivo deve conter entre 10 e 2.000 caracteres.",confirmTitle:"Confirmar esta operação?",confirmBody:"O servidor verificará as permissões, o estado do levantamento e a reserva financeira.",cancel:"Cancelar",confirm:"Confirmar",readOnly:"Não existem permissões financeiras ativas.",noTransfer:"Não é iniciada nenhuma transferência automática.",dateLimit:"Prazo de resposta",status:"Estado",action:"Ação",result:"Resultado"},
 de:{confirmFeda:"FedaPay-bestätigte Auszahlung bestätigen",contestation:"Beanstandung des Verkäufers",decisionPaid:"Zahlung bestätigt",decisionNotPaid:"Zahlung nicht erfolgt",resolve:"Beanstandung lösen",close:"Administrative Schließung nach 72 Stunden",closeAction:"Auszahlung schließen",longReason:"Ausführliche Begründung (20 bis 2.000 Zeichen)",invalidLongReason:"Die Begründung muss 20 bis 2.000 Zeichen enthalten.",successResolve:"Beanstandung gelöst.",successClose:"Administrative Schließung gespeichert.",refresh:"Aktualisieren",successFeda:"Auszahlung nach FedaPay-Prüfung bestätigt.",title:"Finanzverwaltung",subtitle:"Transaktionen, Auszahlungen und Finanzjournal.",back:"Zurück",transactions:"Transaktionen",withdrawals:"Auszahlungen",journal:"Finanzjournal",loading:"Wird geladen…",error:"Finanzdaten sind nicht verfügbar.",empty:"Keine Einträge vorhanden.",page:"Seite",of:"von",prev:"Zurück",next:"Weiter",total:"Gesamt",commission:"Provisionen auf dieser Seite",paid:"Mit Zahlungsdatum",pending:"Ohne Zahlungsdatum",notCash:"Diese Summen entsprechen nicht dem verfügbaren Kassenbestand.",order:"Bestellung",buyer:"Käufer",seller:"Verkäufer",escrow:"Treuhandkonto",date:"Datum",method:"Angeforderte Methode",confirmation:"Bestätigung des Verkäufers",reference:"Manuelle Referenz",proof:"Privater Nachweis",viewProof:"Nachweis ansehen",declare:"Manuelle Zahlung melden",manualMethod:"Tatsächliche Zahlungsmethode",bank:"Banküberweisung",mobile:"Mobile Money",other:"Sonstiges",transferRef:"Überweisungsreferenz",chooseFile:"Nachweis wählen (Bild/PDF, max. 10 MB)",noFile:"Keine Datei ausgewählt",submit:"Hochladen und melden",refuse:"Auszahlung ablehnen",reason:"Begründung (10 bis 2.000 Zeichen)",confirmRefuse:"Ablehnung bestätigen",successDeclare:"Zahlung gemeldet. Der Verkäufer hat 72 Stunden zur Bestätigung oder Beanstandung.",successRefuse:"Auszahlung abgelehnt; die Reservierung wurde serverseitig bearbeitet.",invalidFile:"Dateityp nicht erlaubt oder Datei größer als 10 MB.",missingRef:"Überweisungsreferenz erforderlich.",missingReason:"Die Begründung muss 10 bis 2.000 Zeichen enthalten.",confirmTitle:"Diesen Vorgang bestätigen?",confirmBody:"Der Server prüft Berechtigungen, Auszahlungsstatus und Finanzreservierung.",cancel:"Abbrechen",confirm:"Bestätigen",readOnly:"Keine aktive Finanzberechtigung.",noTransfer:"Es wird keine automatische Überweisung ausgelöst.",dateLimit:"Antwortfrist",status:"Status",action:"Aktion",result:"Ergebnis"},
 ar:{confirmFeda:"تأكيد السحب الذي تم التحقق منه عبر FedaPay",contestation:"اعتراض البائع",decisionPaid:"تم تأكيد الدفع",decisionNotPaid:"لم يتم الدفع",resolve:"حل الاعتراض",close:"إغلاق إداري بعد 72 ساعة",closeAction:"إغلاق السحب",longReason:"سبب مفصل (من 20 إلى 2000 حرف)",invalidLongReason:"يجب أن يتراوح السبب بين 20 و2000 حرف.",successResolve:"تم حل الاعتراض.",successClose:"تم تسجيل الإغلاق الإداري.",refresh:"تحديث",successFeda:"تم تأكيد السحب بعد التحقق من FedaPay.",title:"الإدارة المالية",subtitle:"المعاملات والسحوبات وسجل الحركات المالية.",back:"رجوع",transactions:"المعاملات",withdrawals:"السحوبات",journal:"السجل المالي",loading:"جارٍ التحميل…",error:"البيانات المالية غير متاحة.",empty:"لا توجد عناصر للعرض.",page:"صفحة",of:"من",prev:"السابق",next:"التالي",total:"الإجمالي",commission:"العمولات في هذه الصفحة",paid:"مع تاريخ الدفع",pending:"دون تاريخ الدفع",notCash:"هذه المجاميع لا تمثل النقد المتاح.",order:"الطلب",buyer:"المشتري",seller:"البائع",escrow:"الأموال المحجوزة",date:"التاريخ",method:"الطريقة المطلوبة",confirmation:"تأكيد البائع",reference:"المرجع اليدوي",proof:"إثبات خاص",viewProof:"عرض الإثبات",declare:"تسجيل دفعة يدوية",manualMethod:"طريقة الدفع الفعلية",bank:"تحويل مصرفي",mobile:"أموال الهاتف",other:"أخرى",transferRef:"مرجع التحويل",chooseFile:"اختر الإثبات (صورة/PDF، بحد أقصى 10 ميغابايت)",noFile:"لم يتم اختيار ملف",submit:"رفع وتسجيل",refuse:"رفض السحب",reason:"السبب (من 10 إلى 2000 حرف)",confirmRefuse:"تأكيد الرفض",successDeclare:"تم تسجيل الدفع. لدى البائع 72 ساعة للتأكيد أو الاعتراض.",successRefuse:"تم رفض السحب ومعالجة الحجز عبر الخادم.",invalidFile:"نوع الملف غير مسموح أو حجمه يتجاوز 10 ميغابايت.",missingRef:"مرجع التحويل مطلوب.",missingReason:"يجب أن يتراوح السبب بين 10 و2000 حرف.",confirmTitle:"هل تؤكد هذه العملية؟",confirmBody:"سيتحقق الخادم من الصلاحيات وحالة السحب والحجز المالي.",cancel:"إلغاء",confirm:"تأكيد",readOnly:"لا توجد صلاحية مالية نشطة.",noTransfer:"لن يتم بدء أي تحويل تلقائي.",dateLimit:"الموعد النهائي للرد",status:"الحالة",action:"الإجراء",result:"النتيجة"},
 yo:{confirmFeda:"Jẹ́rìí yíyọ owó tí FedaPay ṣàyẹ̀wò",contestation:"Àtakò olùtà",decisionPaid:"A jẹ́rìí ìsanwó",decisionNotPaid:"A kò san owó",resolve:"Yanjú àtakò",close:"Pípa mọ́ lẹ́yìn wákàtí 72",closeAction:"Pa yíyọ owó mọ́",longReason:"Ìdí pípé (lẹ́tà 20 sí 2,000)",invalidLongReason:"Ìdí gbọ́dọ̀ ní lẹ́tà 20 sí 2,000.",successResolve:"A ti yanjú àtakò.",successClose:"A ti forúkọ pípa mọ́ sílẹ̀.",refresh:"Tún ṣe",successFeda:"A ti jẹ́rìí yíyọ owó lẹ́yìn àyẹ̀wò FedaPay.",title:"Ìṣàkóso owó",subtitle:"Àwọn ìdúnàádúrà, yíyọ owó àti ìwé ìtàn ìṣípayá owó.",back:"Padà",transactions:"Àwọn ìdúnàádúrà",withdrawals:"Yíyọ owó",journal:"Ìwé ìtàn owó",loading:"A ń ṣí…",error:"A kò lè rí ìwífún owó.",empty:"Kò sí ohun láti fi hàn.",page:"Ojú ìwé",of:"nínú",prev:"Tẹ́lẹ̀",next:"Tókàn",total:"Àpapọ̀",commission:"Kọmíṣọ̀nù ojú ìwé yìí",paid:"Pẹ̀lú ọjọ́ ìsanwó",pending:"Láìsí ọjọ́ ìsanwó",notCash:"Àpapọ̀ wọ̀nyí kì í ṣe owó tó wà nílẹ̀.",order:"Àṣẹ",buyer:"Olùrà",seller:"Olùtà",escrow:"Owó tí a dì mọ́",date:"Ọjọ́",method:"Ọ̀nà tí a béèrè",confirmation:"Ìjẹ́rìí olùtà",reference:"Nọ́mbà ìtọ́kasí ọwọ́",proof:"Ẹ̀rí àdáni",viewProof:"Wo ẹ̀rí",declare:"Kéde ìsanwó ọwọ́",manualMethod:"Ọ̀nà ìsanwó gidi",bank:"Gbigbe owó banki",mobile:"Mobile Money",other:"Òmíràn",transferRef:"Nọ́mbà ìtọ́kasí ìgbé owó",chooseFile:"Yan ẹ̀rí (àwòrán/PDF, 10 MB tó pọ̀ jù)",noFile:"A kò yan fáìlì",submit:"Gbé sókè kí o sì kéde",refuse:"Kọ yíyọ owó sílẹ̀",reason:"Ìdí (àárín lẹ́tà 10 sí 2,000)",confirmRefuse:"Jẹ́rìí ìkọ̀sílẹ̀",successDeclare:"A ti kéde ìsanwó. Olùtà ní wákàtí 72 láti jẹ́rìí tàbí tako rẹ̀.",successRefuse:"A kọ yíyọ owó sílẹ̀; olupin ti ṣàkóso ìpamọ́ owó.",invalidFile:"Irú fáìlì kò bófin mu tàbí ó ju 10 MB lọ.",missingRef:"Nọ́mbà ìtọ́kasí ìgbé owó pọndandan.",missingReason:"Ìdí gbọ́dọ̀ ní lẹ́tà 10 sí 2,000.",confirmTitle:"Ṣé o fẹ́ jẹ́rìí iṣẹ́ yìí?",confirmBody:"Olupin yóò ṣàyẹ̀wò àṣẹ, ipò yíyọ owó àti ìpamọ́ owó.",cancel:"Fagilé",confirm:"Jẹ́rìí",readOnly:"Kò sí àṣẹ ìṣàkóso owó tó ṣiṣẹ́.",noTransfer:"A kò bẹ̀rẹ̀ ìgbé owó aládàáṣe.",dateLimit:"Àkókò ìdáhùn",status:"Ipò",action:"Ìṣe",result:"Àbájáde"}
};

function array(value:unknown):any[]{if(typeof value==="string"){try{value=JSON.parse(value);}catch{return [];}}return Array.isArray(value)?value:[];}
function money(v:unknown,lang:string,formatAmount?:(amount:number,locale?:string)=>string){const n=Number(v);if(!Number.isFinite(n))return "—";const locale=({fr:"fr-FR",en:"en-US",es:"es-ES",pt:"pt-PT",de:"de-DE",ar:"ar",yo:"yo-NG"} as Record<string,string>)[lang]||"fr-FR";return formatAmount?formatAmount(n,locale):new Intl.NumberFormat(locale,{maximumFractionDigits:0}).format(n)+" XOF";}
function date(v:string|null|undefined,lang:string){if(!v)return "—";const d=new Date(v);if(Number.isNaN(d.getTime()))return "—";const locale=({fr:"fr-FR",en:"en-US",es:"es-ES",pt:"pt-PT",de:"de-DE",ar:"ar",yo:"yo-NG"} as Record<string,string>)[lang]||"fr-FR";return d.toLocaleString(locale);}

export default function AdminFinanceScreen(){
 const {formatAmount}=useCurrency();
 const router=useRouter();
 const {user,access,loading:authLoading}=useAuth();
 const {language}=useTranslation();
 const c=labels[language]||labels.fr;
 const principal=access?.est_admin_principal===true;
 const canTransactions=principal||access?.permissions?.["paiements.lire"]===true||access?.permissions?.["commissions.lire"]===true;
 const canWithdrawals=principal||access?.permissions?.["retraits.lire"]===true;
 const canJournal=principal||access?.permissions?.["journal_financier.lire"]===true;
 const canProof=principal||access?.permissions?.["retraits.preuves.lire"]===true;
 const canDeclare=principal||access?.permissions?.["retraits.declarer_paiement_manuel"]===true;
 const canRefuse=principal||access?.permissions?.["retraits.refuser"]===true;
 const [tab,setTab]=useState<"transactions"|"withdrawals"|"journal">(canTransactions?"transactions":canWithdrawals?"withdrawals":"journal");
 const [transactions,setTransactions]=useState<Transaction[]>([]);
 const [transactionOffset,setTransactionOffset]=useState(0);
 const [transactionTotal,setTransactionTotal]=useState(0);
 const [withdrawals,setWithdrawals]=useState<Withdrawal[]>([]);
 const [journal,setJournal]=useState<Journal[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [manualId,setManualId]=useState<string|null>(null);
 const [method,setMethod]=useState("mobile_money");
 const [reference,setReference]=useState("");
 const [file,setFile]=useState<DocumentPicker.DocumentPickerAsset|null>(null);
 const [refuseId,setRefuseId]=useState<string|null>(null);
 const [reason,setReason]=useState("");
 const [resolutionId,setResolutionId]=useState<string|null>(null);
 const [resolutionDecision,setResolutionDecision]=useState("paiement_confirme");
 const [resolutionReason,setResolutionReason]=useState("");
 const [closeId,setCloseId]=useState<string|null>(null);
 const [closeReason,setCloseReason]=useState("");
 const [busy,setBusy]=useState(false);
 const tabs=useMemo(()=>[
  ...(canTransactions?[{id:"transactions" as const,label:c.transactions}]:[]),
  ...(canWithdrawals?[{id:"withdrawals" as const,label:c.withdrawals}]:[]),
  ...(canJournal?[{id:"journal" as const,label:c.journal}]:[])
 ],[canTransactions,canWithdrawals,canJournal,c]);

 const loadTransactions=useCallback(async()=>{
  const {data,error:rpcError}=await supabase.rpc("rocy_financier_lister_transactions_v2",{p_limite:50,p_offset:transactionOffset});
  if(rpcError)throw rpcError;
  const list=array(data) as Transaction[];setTransactions(list);setTransactionTotal(Number(list[0]?.total_transactions||0));
 },[transactionOffset]);
 const loadWithdrawals=useCallback(async()=>{
  const {data,error:rpcError}=await supabase.rpc("rocy_admin_lister_retraits_autorises");
  if(rpcError)throw rpcError;setWithdrawals(array(data) as Withdrawal[]);
 },[]);
 const loadJournal=useCallback(async()=>{
  const {data,error:rpcError}=await supabase.rpc("rocy_lire_journal_financier",{p_limite:100});
  if(rpcError)throw rpcError;setJournal(array(data) as Journal[]);
 },[]);
 const refresh=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   if(tab==="transactions"&&canTransactions)await loadTransactions();
   else if(tab==="withdrawals"&&canWithdrawals)await loadWithdrawals();
   else if(tab==="journal"&&canJournal)await loadJournal();
  }catch{setError(c.error);}
  finally{setLoading(false);}
 },[tab,canTransactions,canWithdrawals,canJournal,loadTransactions,loadWithdrawals,loadJournal,c.error]);
 useEffect(()=>{if(authLoading)return;if(!user){router.replace("/connexion");return;}void refresh();},[authLoading,user?.id,refresh,router]);
 useEffect(()=>{if(tabs.length&&!tabs.some(x=>x.id===tab))setTab(tabs[0].id);},[tabs,tab]);
 useEffect(()=>{setManualId(null);setFile(null);setReference("");setRefuseId(null);setReason("");setResolutionId(null);setResolutionReason("");setCloseId(null);setCloseReason("");},[tab]);

 async function openProof(path:string,withdrawal:Withdrawal){
  if(!canProof)return;
  const owner=withdrawal.vendeur_id||withdrawal.user_id;
  if(!owner||!path.startsWith(owner+"/"+withdrawal.id+"/")){setNotice(c.error);return;}
  try{
   const {data,error:storageError}=await supabase.storage.from(BUCKET).createSignedUrl(path,60);
   if(storageError||!data?.signedUrl)throw storageError||new Error("signed_url_missing");
   const url=new URL(data.signedUrl);
   if(url.hostname!==SUPABASE_HOST||url.protocol!=="https:")throw new Error("invalid_signed_url_host");
   await Linking.openURL(data.signedUrl);
  }catch{setNotice(c.error);}
 }
 async function pickFile(){
  try{
   const result=await DocumentPicker.getDocumentAsync({type:["image/jpeg","image/png","image/webp","application/pdf"],copyToCacheDirectory:true,multiple:false});
   if(result.canceled||!result.assets?.[0])return;
   const asset=result.assets[0];
   const allowed=["image/jpeg","image/png","image/webp","application/pdf"];
   if(!asset.mimeType||!allowed.includes(asset.mimeType)||!asset.size||asset.size>10*1024*1024){setNotice(c.invalidFile);return;}
   setFile(asset);setNotice("");
  }catch{setNotice(c.error);}
 }
 async function declareManual(withdrawal:Withdrawal){
  if(!canDeclare||!file||!reference.trim()||busy)return;
  const vendor=withdrawal.vendeur_id||withdrawal.user_id;
  if(!vendor){setNotice(c.error);return;}
  Alert.alert(c.confirmTitle,c.confirmBody,[{text:c.cancel,style:"cancel"},{text:c.confirm,onPress:()=>{void (async()=>{
   setBusy(true);setNotice("");
   let path="";
   try{
    const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120);
    path=vendor+"/"+withdrawal.id+"/"+Date.now()+"_"+safeName;
    const blob=await fetch(file.uri).then(r=>r.blob());
    const {error:uploadError}=await supabase.storage.from(BUCKET).upload(path,blob,{upsert:false,contentType:file.mimeType||undefined});
    if(uploadError)throw uploadError;
    const {error:rpcError}=await supabase.rpc("rocy_admin_declarer_paiement_manuel",{p_retrait_id:withdrawal.id,p_moyen:method,p_reference:reference.trim(),p_preuve_path:path});
    if(rpcError)throw rpcError;
    setNotice(c.successDeclare);setManualId(null);setReference("");setFile(null);
    await loadWithdrawals();if(canJournal)await loadJournal();
   }catch{
    if(path)await supabase.storage.from(BUCKET).remove([path]).catch(()=>undefined);
    setNotice(c.error);
   }finally{setBusy(false);}
  })();}}]);
 }
 async function refuseWithdrawal(id:string){
  if(!canRefuse||!reason.trim()||reason.trim().length<10||reason.trim().length>2000||busy){setNotice(c.missingReason);return;}
  Alert.alert(c.confirmTitle,c.confirmBody,[{text:c.cancel,style:"cancel"},{text:c.confirm,onPress:()=>{void (async()=>{
   setBusy(true);setNotice("");
   try{
    const {error:rpcError}=await supabase.rpc("rocy_financier_refuser_retrait",{p_id:id,p_motif:reason.trim()});
    if(rpcError)throw rpcError;
    setNotice(c.successRefuse);setRefuseId(null);setReason("");
    await loadWithdrawals();if(canJournal)await loadJournal();
   }catch{setNotice(c.error);}finally{setBusy(false);}
  })();}}]);
 }
 async function confirmFedaPay(withdrawal:Withdrawal){
  if(!principal||withdrawal.paiement_verifie_prestataire!==true||!withdrawal.reference_prestataire)return;
  Alert.alert(c.confirmTitle,c.confirmBody,[{text:c.cancel,style:"cancel"},{text:c.confirm,onPress:()=>{void (async()=>{
   setBusy(true);
   try{const {error:rpcError}=await supabase.rpc("rocy_admin_confirmer_retrait_paye",{p_id:withdrawal.id,p_reference:withdrawal.reference_prestataire});if(rpcError)throw rpcError;setNotice(c.successFeda);await loadWithdrawals();if(canJournal)await loadJournal();}
   catch{setNotice(c.error);}finally{setBusy(false);}
  })();}}]);
 }

 async function resolveContest(withdrawal:Withdrawal){
  if(!principal||resolutionReason.trim().length<20||resolutionReason.trim().length>2000){setNotice(c.invalidLongReason);return;}
  Alert.alert(c.confirmTitle,c.confirmBody,[{text:c.cancel,style:"cancel"},{text:c.confirm,onPress:()=>{void (async()=>{setBusy(true);setNotice("");try{const {error:rpcError}=await supabase.rpc("rocy_admin_resoudre_contestation_retrait",{p_retrait_id:withdrawal.id,p_decision:resolutionDecision,p_motif:resolutionReason.trim()});if(rpcError)throw rpcError;setNotice(c.successResolve);setResolutionId(null);setResolutionReason("");await loadWithdrawals();if(canJournal)await loadJournal();}catch{setNotice(c.error);}finally{setBusy(false);}})();}}]);
 }
 async function closeWithdrawal(withdrawal:Withdrawal){
  if(!principal||closeReason.trim().length<20||closeReason.trim().length>2000){setNotice(c.invalidLongReason);return;}
  Alert.alert(c.confirmTitle,c.confirmBody,[{text:c.cancel,style:"cancel"},{text:c.confirm,onPress:()=>{void (async()=>{setBusy(true);setNotice("");try{const {error:rpcError}=await supabase.rpc("rocy_admin_cloturer_retrait_sans_confirmation",{p_retrait_id:withdrawal.id,p_motif:closeReason.trim()});if(rpcError)throw rpcError;setNotice(c.successClose);setCloseId(null);setCloseReason("");await loadWithdrawals();if(canJournal)await loadJournal();}catch{setNotice(c.error);}finally{setBusy(false);}})();}}]);
 }
 if(authLoading||!user)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 if(!tabs.length)return <SafeAreaView style={styles.safe}><Text style={styles.error}>{c.readOnly}</Text></SafeAreaView>;
 const pageCommissions=transactions.reduce((sum,t)=>sum+Number(t.commission_montant||0),0);
 const paidCommissions=transactions.filter(t=>!!t.date_paiement).reduce((sum,t)=>sum+Number(t.commission_montant||0),0);
 const pendingCommissions=transactions.filter(t=>!t.date_paiement).reduce((sum,t)=>sum+Number(t.commission_montant||0),0);
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {c.back}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><CurrencySelector /></View>
  <ScrollView contentContainerStyle={styles.content}>
   <Text style={styles.eyebrow}>ROCYINTER</Text><Text style={styles.title}>{c.title}</Text><Text style={styles.subtitle}>{c.subtitle}</Text>
   <View style={styles.tabs}>{tabs.map(x=><Pressable key={x.id} onPress={()=>setTab(x.id)} style={[styles.tab,tab===x.id&&styles.tabActive]}><Text style={[styles.tabText,tab===x.id&&styles.tabTextActive]}>{x.label}</Text></Pressable>)}</View>
   {loading?<ActivityIndicator color={GOLD} style={{marginVertical:20}}/>:null}
   {!!error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
   {!!notice?<Text accessibilityRole="alert" style={styles.noticeText}>{notice}</Text>:null}
   {tab==="transactions"&&canTransactions?<View>
    <View style={styles.summary}><Text style={styles.summaryLabel}>{c.commission}</Text><Text style={styles.summaryValue}>{money(pageCommissions,language,formatAmount)}</Text><Text style={styles.small}>{c.paid}: {money(paidCommissions,language,formatAmount)}</Text><Text style={styles.small}>{c.pending}: {money(pendingCommissions,language,formatAmount)}</Text><Text style={styles.warning}>{c.notCash}</Text><Text style={styles.small}>{c.total}: {transactionTotal}</Text></View>
    {transactions.length===0?<Text style={styles.empty}>{c.empty}</Text>:transactions.map(t=><View key={t.id} style={styles.card}><Text style={styles.cardTitle}>{money(t.montant_total,language,formatAmount)}</Text><Text style={styles.meta}>{c.order}: {t.commande_id||"—"}</Text><Text style={styles.meta}>{c.buyer}: {t.acheteur_nom||"—"}</Text><Text style={styles.meta}>{c.seller}: {t.vendeur_nom||"—"}</Text><Text style={styles.meta}>{c.commission}: {money(t.commission_montant,language,formatAmount)} · {c.status}: {t.statut_escrow||"—"}</Text><Text style={styles.meta}>{c.escrow}: {t.statut_escrow||"—"}</Text><Text style={styles.meta}>{c.date}: {date(t.date_paiement||t.created_at,language)}</Text></View>)}
    <View style={styles.pagination}><Pressable disabled={transactionOffset<=0||loading} onPress={()=>setTransactionOffset(v=>Math.max(0,v-50))} style={styles.pageButton}><Text style={styles.pageText}>{c.prev}</Text></Pressable><Text style={styles.small}>{c.page} {Math.floor(transactionOffset/50)+1} {c.of} {Math.max(1,Math.ceil(transactionTotal/50))}</Text><Pressable disabled={transactionOffset+50>=transactionTotal||loading} onPress={()=>setTransactionOffset(v=>v+50)} style={styles.pageButton}><Text style={styles.pageText}>{c.next}</Text></Pressable></View>
   </View>:null}
   {tab==="withdrawals"&&canWithdrawals?<View>
    {withdrawals.length===0?<Text style={styles.empty}>{c.empty}</Text>:withdrawals.map(w=><View key={w.id} style={styles.card}>
     <Text style={styles.cardTitle}>{money(w.montant,language,formatAmount)} · {w.statut}</Text>
     <Text style={styles.meta}>{c.method}: {w.methode||"—"}</Text><Text style={styles.meta}>{c.confirmation}: {w.confirmation_vendeur_statut||"—"}</Text><Text style={styles.meta}>{c.reference}: {w.reference_paiement_manuel||"—"}</Text><Text style={styles.meta}>{c.date}: {date(w.created_at,language)}</Text>{w.date_limite_confirmation?<Text style={styles.meta}>{c.dateLimit}: {date(w.date_limite_confirmation,language)}</Text>:null}
     {canProof&&w.preuve_paiement_path?<Pressable style={styles.secondaryButton} onPress={()=>void openProof(w.preuve_paiement_path!,w)}><Text style={styles.secondaryText}>{c.viewProof}</Text></Pressable>:null}
     {canDeclare&&w.statut==="en_attente"&&!w.paiement_declare_at?<View style={styles.form}>
      <Pressable onPress={()=>{setManualId(manualId===w.id?null:w.id);setFile(null);setReference("");}}><Text style={styles.link}>{manualId===w.id?"−": "+"} {c.declare}</Text></Pressable>
      {manualId===w.id?<View>
       <Text style={styles.label}>{c.manualMethod}</Text><View style={styles.methods}>{[{id:"virement_bancaire",label:c.bank},{id:"mobile_money",label:c.mobile},{id:"autre",label:c.other}].map(m=><Pressable key={m.id} onPress={()=>setMethod(m.id)} style={[styles.method,method===m.id&&styles.methodOn]}><Text style={[styles.methodText,method===m.id&&styles.methodTextOn]}>{m.label}</Text></Pressable>)}</View>
       <TextInput value={reference} onChangeText={setReference} maxLength={200} placeholder={c.transferRef} style={styles.input}/>
       <Pressable onPress={()=>void pickFile()} style={styles.secondaryButton}><Text style={styles.secondaryText}>{file?file.name:c.chooseFile}</Text></Pressable>
       <Pressable disabled={busy||!file||!reference.trim()} onPress={()=>void declareManual(w)} style={[styles.actionButton,(busy||!file||!reference.trim())&&styles.disabled]}>{busy?<ActivityIndicator color={NAVY}/>:<Text style={styles.actionText}>{c.submit}</Text>}</Pressable>
      </View>:null}
     </View>:null}
     {canRefuse&&w.statut==="en_attente"&&!w.paiement_declare_at?<View style={styles.form}>
      <Pressable onPress={()=>{setRefuseId(refuseId===w.id?null:w.id);setReason("");}}><Text style={styles.dangerLink}>{c.refuse}</Text></Pressable>
      {refuseId===w.id?<View><TextInput value={reason} onChangeText={setReason} multiline maxLength={2000} placeholder={c.reason} style={[styles.input,styles.reasonInput]}/><Pressable disabled={busy||reason.trim().length<10} onPress={()=>void refuseWithdrawal(w.id)} style={[styles.dangerButton,(busy||reason.trim().length<10)&&styles.disabled]}><Text style={styles.dangerText}>{c.confirmRefuse}</Text></Pressable></View>:null}
     </View>:null}
     {principal&&w.statut==="en_attente"&&w.confirmation_vendeur_statut==="conteste"?<View style={styles.form}>
      <Text style={styles.label}>{c.contestation}: {w.contestation_vendeur_note||"—"}</Text>
      <View style={styles.methods}>
       <Pressable onPress={()=>{setResolutionId(w.id);setResolutionDecision("paiement_confirme");setResolutionReason("");}} style={[styles.method,resolutionId===w.id&&resolutionDecision==="paiement_confirme"&&styles.methodOn]}><Text style={styles.methodText}>{c.decisionPaid}</Text></Pressable>
       <Pressable onPress={()=>{setResolutionId(w.id);setResolutionDecision("paiement_non_effectue");setResolutionReason("");}} style={[styles.method,resolutionId===w.id&&resolutionDecision==="paiement_non_effectue"&&styles.methodOn]}><Text style={styles.methodText}>{c.decisionNotPaid}</Text></Pressable>
      </View>
      {resolutionId===w.id?<View><TextInput value={resolutionReason} onChangeText={setResolutionReason} multiline maxLength={2000} placeholder={c.longReason} style={[styles.input,styles.reasonInput]}/><Pressable disabled={busy||resolutionReason.trim().length<20} onPress={()=>void resolveContest(w)} style={[styles.actionButton,(busy||resolutionReason.trim().length<20)&&styles.disabled]}><Text style={styles.actionText}>{c.resolve}</Text></Pressable></View>:null}
     </View>:null}
     {principal&&w.statut==="en_attente"&&w.confirmation_vendeur_statut==="en_attente"&&w.paiement_declare_at?<View style={styles.form}>
      <Pressable onPress={()=>{setCloseId(closeId===w.id?null:w.id);setCloseReason("");}}><Text style={styles.link}>{c.close}</Text></Pressable>
      {closeId===w.id?<View><TextInput value={closeReason} onChangeText={setCloseReason} multiline maxLength={2000} placeholder={c.longReason} style={[styles.input,styles.reasonInput]}/><Pressable disabled={busy||closeReason.trim().length<20} onPress={()=>void closeWithdrawal(w)} style={[styles.actionButton,(busy||closeReason.trim().length<20)&&styles.disabled]}><Text style={styles.actionText}>{c.closeAction}</Text></Pressable></View>:null}
     </View>:null}
     {principal&&w.statut==="en_attente"&&w.paiement_verifie_prestataire===true&&w.reference_prestataire?<Pressable disabled={busy} style={styles.actionButton} onPress={()=>void confirmFedaPay(w)}><Text style={styles.actionText}>{c.confirmFeda}</Text></Pressable>:null}
     <Text style={styles.noTransfer}>{c.noTransfer}</Text>
    </View>)}
   </View>:null}
   {tab==="journal"&&canJournal?<View>{journal.length===0?<Text style={styles.empty}>{c.empty}</Text>:journal.map(j=><View key={j.id} style={styles.card}><Text style={styles.cardTitle}>{j.action||"—"}</Text><Text style={styles.meta}>{c.total}: {money(j.montant,language,formatAmount)}</Text><Text style={styles.meta}>{c.result}: {j.resultat||"—"}</Text><Text style={styles.meta}>{c.date}: {date(j.created_at,language)}</Text></View>)}</View>:null}
   <Pressable onPress={()=>void refresh()} style={styles.refresh}><Text style={styles.refreshText}>{c.refresh}</Text></Pressable>
  </ScrollView>
 </SafeAreaView>;
}

const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F5EF"},header:{height:60,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#E3E7EC",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},
 content:{padding:18,paddingBottom:36},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:24,fontWeight:"900",marginTop:7},subtitle:{color:"#687386",fontSize:12,lineHeight:18,marginTop:6,marginBottom:14},
 tabs:{flexDirection:"row",flexWrap:"wrap",gap:7,marginBottom:12},tab:{borderWidth:1,borderColor:"#D5DCE5",borderRadius:20,paddingHorizontal:12,paddingVertical:9,backgroundColor:"#FFFFFF"},tabActive:{backgroundColor:"#F8F0D9",borderColor:GOLD},tabText:{color:NAVY,fontSize:11,fontWeight:"700"},tabTextActive:{color:"#654D12"},
 summary:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:GOLD,borderRadius:14,padding:14,marginBottom:12},summaryLabel:{color:"#687386",fontSize:11,fontWeight:"700"},summaryValue:{color:NAVY,fontSize:22,fontWeight:"900",marginTop:4},small:{color:"#687386",fontSize:10,marginTop:5},warning:{color:"#805F13",fontSize:10,lineHeight:15,marginTop:7},
 card:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E3E7EC",borderRadius:14,padding:14,marginBottom:10},cardTitle:{color:NAVY,fontSize:15,fontWeight:"900",marginBottom:8},meta:{color:"#536273",fontSize:11,lineHeight:17,marginTop:3},pagination:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:8},pageButton:{paddingHorizontal:12,paddingVertical:9,borderRadius:9,backgroundColor:"#EEF1F5"},pageText:{color:NAVY,fontSize:11,fontWeight:"800"},
 secondaryButton:{borderWidth:1,borderColor:"#D5DCE5",borderRadius:10,padding:10,alignItems:"center",marginTop:8},secondaryText:{color:NAVY,fontSize:11,fontWeight:"700"},form:{marginTop:10,paddingTop:10,borderTopWidth:1,borderTopColor:"#EEF0F3"},link:{color:"#245B73",fontSize:12,fontWeight:"900"},dangerLink:{color:"#B42318",fontSize:12,fontWeight:"900"},label:{color:NAVY,fontSize:11,fontWeight:"800",marginTop:10,marginBottom:6},methods:{flexDirection:"row",flexWrap:"wrap",gap:7},method:{borderWidth:1,borderColor:"#D5DCE5",borderRadius:9,paddingHorizontal:10,paddingVertical:8},methodOn:{backgroundColor:"#F8F0D9",borderColor:GOLD},methodText:{color:NAVY,fontSize:10,fontWeight:"700"},methodTextOn:{color:"#654D12"},input:{minHeight:42,borderWidth:1,borderColor:"#D5DCE5",borderRadius:10,paddingHorizontal:11,paddingVertical:9,color:NAVY,fontSize:12,marginTop:9},reasonInput:{minHeight:70,textAlignVertical:"top"},actionButton:{minHeight:42,backgroundColor:GOLD,borderRadius:10,alignItems:"center",justifyContent:"center",padding:10,marginTop:9},actionText:{color:NAVY,fontSize:11,fontWeight:"900"},dangerButton:{minHeight:42,backgroundColor:"#FDECEC",borderRadius:10,alignItems:"center",justifyContent:"center",padding:10,marginTop:9},dangerText:{color:"#A02A2A",fontSize:11,fontWeight:"900"},disabled:{opacity:0.5},noTransfer:{color:"#687386",fontSize:10,lineHeight:15,marginTop:10},empty:{color:"#687386",fontSize:12,marginVertical:20},error:{color:"#B42318",fontSize:12,marginBottom:10},noticeText:{color:"#167A49",fontSize:11,lineHeight:17,marginBottom:10},refresh:{minHeight:44,alignItems:"center",justifyContent:"center",backgroundColor:NAVY,borderRadius:11,marginTop:14},refreshText:{color:"#FFFFFF",fontSize:12,fontWeight:"800"}
});
