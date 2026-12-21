import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import * as ImagePicker from "expo-image-picker";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";

const NAVY="#17243A",GOLD="#D6A928",BUCKET="messages",MAX_MEDIA_SIZE=15*1024*1024,MAX_AUDIO_SECONDS=90;
type MessageRow={id:string;produit_id:number;produit_nom:string|null;produit_photo:string|null;contenu:string|null;type:string|null;created_at:string;auteur_id:string|null;auteur_email:string|null;auteur_nom:string|null;vendeur_id:string;destinataire_id:string;destinataire_email:string|null;destinataire_nom:string|null;media_url:string|null;media_type:string|null;audio_url:string|null;duree:number|null;lu:boolean|null};
type Thread={key:string;produit_id:number;produit_nom:string;produit_photo:string|null;autre_id:string;autre_email:string|null;autre_nom:string;vendeur_id:string;messages:MessageRow[]};
type PendingMedia={uri:string;mimeType:string;kind:"photo"|"video"|"audio";duration:number};
const copy:Record<string,{title:string;subtitle:string;back:string;refresh:string;loading:string;empty:string;send:string;placeholder:string;blocked:string;emailRequired:string;guardError:string;invalid:string;sent:string;sendError:string;newMessage:string;openMedia:string;mediaUnavailable:string;photo:string;video:string;audio:string;removeMedia:string;audioReady:string;stopRecording:string;micDenied:string;fileTooLarge:string;unsupportedMedia:string;me:string;noMessages:string;product:string;notAllowed:string}>={
 fr:{title:"Messagerie",subtitle:"Vos échanges avec les acheteurs et les vendeurs.",back:"Retour",refresh:"Actualiser",loading:"Chargement des discussions…",empty:"Aucune discussion pour le moment.",send:"Envoyer",placeholder:"Écrivez votre message…",blocked:"L’envoi est momentanément indisponible.",emailRequired:"Un e-mail vérifié est nécessaire pour envoyer un message depuis cet espace.",guardError:"La protection des messages n’est pas encore active. L’envoi reste désactivé.",invalid:"Les coordonnées personnelles et liens externes ne sont pas autorisés.",sent:"Message envoyé.",sendError:"Le message n’a pas pu être envoyé. Réessayez.",newMessage:"Nouvelle discussion",openMedia:"Ouvrir le média",mediaUnavailable:"Média indisponible.",photo:"Photo",video:"Vidéo",audio:"Message audio",removeMedia:"Retirer",audioReady:"Audio prêt. Appuie sur Envoyer.",stopRecording:"Arrêter",micDenied:"Autorise le microphone pour enregistrer un message vocal.",fileTooLarge:"Fichier trop volumineux. Maximum 15 Mo.",unsupportedMedia:"Format de fichier non accepté.",me:"Vous",noMessages:"Aucun message dans cette discussion.",product:"Annonce",notAllowed:"Cette discussion n’est pas disponible."},
 en:{title:"Messages",subtitle:"Your conversations with buyers and sellers.",back:"Back",refresh:"Refresh",loading:"Loading conversations…",empty:"No conversations yet.",send:"Send",placeholder:"Write your message…",blocked:"Sending is temporarily unavailable.",emailRequired:"An email address is required to send a message here.",guardError:"Message protection is not active yet. Sending remains disabled.",invalid:"Personal contact details and external links are not allowed.",sent:"Message sent.",sendError:"Your message could not be sent. Try again.",newMessage:"New conversation",openMedia:"Open media",mediaUnavailable:"Media unavailable.",photo:"Photo",video:"Video",audio:"Voice message",removeMedia:"Remove",audioReady:"Audio ready. Tap Send.",stopRecording:"Stop",micDenied:"Allow microphone access to record a voice message.",fileTooLarge:"File too large. Maximum 15 MB.",unsupportedMedia:"Unsupported file format.",me:"You",noMessages:"No messages in this conversation.",product:"Listing",notAllowed:"This conversation is unavailable."},
 es:{title:"Mensajes",subtitle:"Tus conversaciones con compradores y vendedores.",back:"Volver",refresh:"Actualizar",loading:"Cargando conversaciones…",empty:"Todavía no hay conversaciones.",send:"Enviar",placeholder:"Escribe tu mensaje…",blocked:"El envío no está disponible temporalmente.",emailRequired:"Se necesita un correo electrónico para enviar mensajes aquí.",guardError:"La protección de mensajes aún no está activa. El envío permanece desactivado.",invalid:"No se permiten datos de contacto personales ni enlaces externos.",sent:"Mensaje enviado.",sendError:"No se pudo enviar el mensaje. Inténtalo de nuevo.",newMessage:"Nueva conversación",openMedia:"Abrir archivo",mediaUnavailable:"Archivo no disponible.",photo:"Foto",video:"Vídeo",audio:"Mensaje de voz",removeMedia:"Quitar",audioReady:"Audio listo. Pulsa Enviar.",stopRecording:"Detener",micDenied:"Permite el micrófono para grabar un mensaje de voz.",fileTooLarge:"Archivo demasiado grande. Máximo 15 MB.",unsupportedMedia:"Formato de archivo no admitido.",me:"Tú",noMessages:"No hay mensajes en esta conversación.",product:"Anuncio",notAllowed:"Esta conversación no está disponible."},
 pt:{title:"Mensagens",subtitle:"As suas conversas com compradores e vendedores.",back:"Voltar",refresh:"Atualizar",loading:"A carregar conversas…",empty:"Ainda não existem conversas.",send:"Enviar",placeholder:"Escreva a sua mensagem…",blocked:"O envio está temporariamente indisponível.",emailRequired:"É necessário um e-mail para enviar mensagens aqui.",guardError:"A proteção das mensagens ainda não está ativa. O envio permanece desativado.",invalid:"Não são permitidos dados de contacto pessoais nem ligações externas.",sent:"Mensagem enviada.",sendError:"Não foi possível enviar a mensagem. Tente novamente.",newMessage:"Nova conversa",openMedia:"Abrir ficheiro",mediaUnavailable:"Ficheiro indisponível.",photo:"Fotografia",video:"Vídeo",audio:"Mensagem de voz",removeMedia:"Remover",audioReady:"Áudio pronto. Toque em Enviar.",stopRecording:"Parar",micDenied:"Permita o microfone para gravar uma mensagem de voz.",fileTooLarge:"Ficheiro demasiado grande. Máximo 15 MB.",unsupportedMedia:"Formato de ficheiro não aceite.",me:"Você",noMessages:"Não existem mensagens nesta conversa.",product:"Anúncio",notAllowed:"Esta conversa não está disponível."},
 de:{title:"Nachrichten",subtitle:"Ihre Gespräche mit Käufern und Verkäufern.",back:"Zurück",refresh:"Aktualisieren",loading:"Gespräche werden geladen…",empty:"Noch keine Gespräche.",send:"Senden",placeholder:"Nachricht schreiben…",blocked:"Das Senden ist vorübergehend nicht verfügbar.",emailRequired:"Zum Senden ist eine E-Mail-Adresse erforderlich.",guardError:"Der Nachrichtenschutz ist noch nicht aktiv. Das Senden bleibt deaktiviert.",invalid:"Persönliche Kontaktdaten und externe Links sind nicht erlaubt.",sent:"Nachricht gesendet.",sendError:"Die Nachricht konnte nicht gesendet werden. Bitte erneut versuchen.",newMessage:"Neues Gespräch",openMedia:"Medium öffnen",mediaUnavailable:"Medium nicht verfügbar.",photo:"Foto",video:"Video",audio:"Sprachnachricht",removeMedia:"Entfernen",audioReady:"Audio bereit. Auf Senden tippen.",stopRecording:"Stoppen",micDenied:"Mikrofonzugriff für eine Sprachnachricht erlauben.",fileTooLarge:"Datei zu groß. Maximal 15 MB.",unsupportedMedia:"Nicht unterstütztes Dateiformat.",me:"Sie",noMessages:"Keine Nachrichten in diesem Gespräch.",product:"Anzeige",notAllowed:"Dieses Gespräch ist nicht verfügbar."},
 ar:{title:"الرسائل",subtitle:"محادثاتك مع المشترين والبائعين.",back:"رجوع",refresh:"تحديث",loading:"جارٍ تحميل المحادثات…",empty:"لا توجد محادثات بعد.",send:"إرسال",placeholder:"اكتب رسالتك…",blocked:"الإرسال غير متاح مؤقتاً.",emailRequired:"يلزم وجود بريد إلكتروني لإرسال الرسائل هنا.",guardError:"حماية الرسائل غير مفعّلة بعد. سيظل الإرسال معطلاً.",invalid:"لا يُسمح ببيانات الاتصال الشخصية أو الروابط الخارجية.",sent:"تم إرسال الرسالة.",sendError:"تعذر إرسال الرسالة. حاول مرة أخرى.",newMessage:"محادثة جديدة",openMedia:"فتح الوسائط",mediaUnavailable:"الوسائط غير متاحة.",photo:"صورة",video:"فيديو",audio:"رسالة صوتية",removeMedia:"إزالة",audioReady:"الصوت جاهز. اضغط إرسال.",stopRecording:"إيقاف",micDenied:"اسمح بالوصول إلى الميكروفون لتسجيل رسالة صوتية.",fileTooLarge:"الملف كبير جداً. الحد الأقصى 15 ميغابايت.",unsupportedMedia:"تنسيق الملف غير مدعوم.",me:"أنت",noMessages:"لا توجد رسائل في هذه المحادثة.",product:"الإعلان",notAllowed:"هذه المحادثة غير متاحة."},
 yo:{title:"Ìfiránṣẹ́",subtitle:"Ìjíròrò rẹ pẹ̀lú àwọn olùrà àti olùtà.",back:"Padà",refresh:"Tún ṣe",loading:"Ó ń ṣí àwọn ìjíròrò…",empty:"Kò tíì sí ìjíròrò.",send:"Fi ránṣẹ́",placeholder:"Kọ ìfiránṣẹ́ rẹ…",blocked:"Kò ṣeé fi ránṣẹ́ fún ìgbà díẹ̀.",emailRequired:"A nílò í-meèlì kí o tó lè fi ìfiránṣẹ́ ránṣẹ́.",guardError:"A kò tíì tan ààbò ìfiránṣẹ́. Ìfiránṣẹ́ ṣì wà ní pípà.",invalid:"A kò gba ìwífún ìbánisọ̀rọ̀ tàbí ìjápọ̀ òde.",sent:"A ti fi ìfiránṣẹ́ ránṣẹ́.",sendError:"A kò lè fi ìfiránṣẹ́ ránṣẹ́. Gbìyànjú lẹ́ẹ̀kan sí i.",newMessage:"Ìjíròrò tuntun",openMedia:"Ṣí fáìlì",mediaUnavailable:"Fáìlì kò sí.",photo:"Àwòrán",video:"Fídíò",audio:"Ìfiránṣẹ́ ohùn",removeMedia:"Yọ kúrò",audioReady:"Ohùn ti ṣetán. Tẹ Fi ránṣẹ́.",stopRecording:"Dá dúró",micDenied:"Jọ̀wọ́ gba àṣẹ microphone láti gba ohùn sílẹ̀.",fileTooLarge:"Fáìlì tóbi jù. Ààlà jẹ́ 15 MB.",unsupportedMedia:"A kò gba irú fáìlì yìí.",me:"Ìwọ",noMessages:"Kò sí ìfiránṣẹ́ nínú ìjíròrò yìí.",product:"Ìpolówó",notAllowed:"Ìjíròrò yìí kò sí."}
};
function extensionFromMime(type:string){const t=String(type||"").split(";")[0].toLowerCase();const map:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov","audio/webm":"webm","audio/ogg":"ogg","audio/mp4":"m4a","audio/mpeg":"mp3","audio/wav":"wav"};return map[t]||null;}
function durationText(ms:number){const total=Math.max(0,Math.floor(ms/1000));return String(Math.floor(total/60)).padStart(2,"0")+":"+String(total%60).padStart(2,"0");}
function dateText(value:string,language:string){const d=new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleString(language==="ar"?"ar":language==="yo"?"en-GB":language);}
function blockedText(value:string){const text=value.toLowerCase();const hasUrl=["http://","https://","www.","t.me/","bit.ly/","tinyurl.com/"].some(x=>text.includes(x));return /[0-9]{8,}/.test(value)||/(^|[^0-9])[0-9]{2}([\s.-]?[0-9]{2}){3}([^0-9]|$)/.test(value)||hasUrl||text.includes("@")||["whatsapp","facebook","wa.me","+229","+234","telegram","snapchat","instagram.com"].some(x=>text.includes(x));}
function groupMessages(rows:MessageRow[],uid:string):Thread[]{
 const groups=new Map<string,Thread>();
 for(const m of rows){
  const vendor=String(m.vendeur_id||"");if(!vendor)continue;
  let otherId="",otherEmail:string|null=null,otherName="";
  if(uid===vendor){
   if(String(m.auteur_id||"")!==uid){otherId=String(m.auteur_id||"");otherEmail=m.auteur_email;otherName=m.auteur_nom||"";}
   else{otherId=String(m.destinataire_id||"");otherEmail=m.destinataire_email;otherName=m.destinataire_nom||"";}
  }else{
   otherId=vendor;
   if(String(m.auteur_id||"")===vendor){otherEmail=m.auteur_email;otherName=m.auteur_nom||"";}
   else{otherEmail=m.destinataire_email;otherName=m.destinataire_nom||"";}
  }
  if(!otherId||otherId===uid)continue;
  const key=String(m.produit_id)+"|"+otherId;
  let group=groups.get(key);
  if(!group){group={key,produit_id:m.produit_id,produit_nom:m.produit_nom||"ROCYINTER",produit_photo:m.produit_photo,autre_id:otherId,autre_email:otherEmail,autre_nom:otherName||otherEmail||"ROCYINTER",vendeur_id:vendor,messages:[]};groups.set(key,group);}
  if(otherEmail)group.autre_email=otherEmail;if(otherName)group.autre_nom=otherName;if(m.produit_nom)group.produit_nom=m.produit_nom;if(m.produit_photo)group.produit_photo=m.produit_photo;
  group.messages.push(m);
 }
 return [...groups.values()].map(g=>({...g,messages:g.messages.sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime())})).sort((a,b)=>new Date(b.messages.at(-1)?.created_at||0).getTime()-new Date(a.messages.at(-1)?.created_at||0).getTime());
}
export default function MessagesScreen(){
 const router=useRouter();const params=useLocalSearchParams<{produit_id?:string;vendeur_id?:string;produit_nom?:string;produit_photo?:string;vendeur_nom?:string}>();const {user,profile,loading:authLoading}=useAuth();const {language}=useTranslation();const w=copy[language]||copy.fr;
 const audioRecorder=useAudioRecorder(RecordingPresets.HIGH_QUALITY);
 const recorderState=useAudioRecorderState(audioRecorder,250);
 const audioStopTriggered=useRef(false);
 const [threads,setThreads]=useState<Thread[]>([]),[selectedKey,setSelectedKey]=useState(""),[draft,setDraft]=useState<Thread|null>(null),[text,setText]=useState(""),[sending,setSending]=useState(false),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[canSend,setCanSend]=useState(false),[status,setStatus]=useState(""),[mediaLinks,setMediaLinks]=useState<Record<string,string>>({}),[pendingMedia,setPendingMedia]=useState<PendingMedia|null>(null);
 const load=useCallback(async()=>{
  if(!user){setLoading(false);return;}
  setRefreshing(true);setStatus("");
  try{
   const guard=await supabase.rpc("rocy_messagerie_protection_active");
   setCanSend(!guard.error&&guard.data===true);
   const uid=user.id;
   const {data,error}=await supabase.from("messages").select("id,produit_id,produit_nom,produit_photo,contenu,type,created_at,auteur_id,auteur_email,auteur_nom,vendeur_id,destinataire_id,destinataire_email,destinataire_nom,media_url,media_type,audio_url,duree,lu").or("auteur_id.eq."+uid+",destinataire_id.eq."+uid+",vendeur_id.eq."+uid).order("created_at",{ascending:true}).order("id",{ascending:true}).limit(1000);
   if(error)throw error;
   const grouped=groupMessages((data||[]) as MessageRow[],uid);setThreads(grouped);
   const links:Record<string,string>={};
   for(const row of (data||[]) as MessageRow[]){
    for(const path of [row.media_url,row.audio_url]){
     if(path&&!links[row.id]){const {data:signed}=await supabase.storage.from(BUCKET).createSignedUrl(path,600);if(signed?.signedUrl)links[row.id]=signed.signedUrl;}
    }
   }
   setMediaLinks(links);
  }catch{setStatus(w.sendError);setThreads([]);}
  finally{setLoading(false);setRefreshing(false);}
 },[user,w.sendError]);
 useEffect(()=>{if(!authLoading&&!user)router.replace("/connexion");else if(user)void load();},[authLoading,user,router,load]);
 useEffect(()=>{
  const pid=Number(params.produit_id),vendor=String(params.vendeur_id||"");
  if(!Number.isSafeInteger(pid)||pid<=0||!/^[0-9a-f-]{36}$/i.test(vendor)||!user||vendor===user.id){setDraft(null);return;}
  const key=pid+"|"+vendor;
  const found=threads.find(x=>x.key===key);
  setDraft(found||{key,produit_id:pid,produit_nom:params.produit_nom||"ROCYINTER",produit_photo:params.produit_photo||null,autre_id:vendor,autre_email:null,autre_nom:params.vendeur_nom||w.product,vendeur_id:vendor,messages:[]});
  setSelectedKey(key);
 },[params.produit_id,params.vendeur_id,params.produit_nom,params.produit_photo,params.vendeur_nom,threads,user,w.product]);
 const selected=threads.find(x=>x.key===selectedKey)||(draft?.key===selectedKey?draft:null);
 useEffect(()=>{setPendingMedia(null);setText("");},[selectedKey]);
 async function pickMedia(kind:"photo"|"video"){
  if(!selected||!canSend||sending||recorderState.isRecording)return;
  try{
   const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
   if(!permission.granted){setStatus(w.mediaUnavailable);return;}
   const result=await ImagePicker.launchImageLibraryAsync({
    mediaTypes:kind==="photo"?["images"]:["videos"],
    allowsMultipleSelection:false,
    quality:0.9
   });
   if(result.canceled||!result.assets?.[0])return;
   const asset=result.assets[0];
   const mime=asset.mimeType||(kind==="photo"?"image/jpeg":"video/mp4");
   const allowed=kind==="photo"?["image/jpeg","image/png","image/webp","image/gif"]:["video/mp4","video/webm","video/quicktime"];
   if(!allowed.includes(mime)){setStatus(w.unsupportedMedia);return;}
   if((asset.fileSize||0)>MAX_MEDIA_SIZE){setStatus(w.fileTooLarge);return;}
   setPendingMedia({uri:asset.uri,mimeType:mime,kind,duration:0});
   setStatus("");
  }catch{setStatus(w.mediaUnavailable);}
 }
 async function startAudio(){
  if(!selected||!canSend||sending||recorderState.isRecording)return;
  try{
   const permission=await AudioModule.requestRecordingPermissionsAsync();
   if(!permission.granted){setStatus(w.micDenied);return;}
   await setAudioModeAsync({playsInSilentMode:true,allowsRecording:true});
   await audioRecorder.prepareToRecordAsync();
   audioRecorder.record();
   audioStopTriggered.current=false;
   setStatus("");
  }catch{setStatus(w.micDenied);}
 }
 const stopAudio=useCallback(async()=>{
  if(!recorderState.isRecording)return;
  const duration=Math.min(MAX_AUDIO_SECONDS,Math.round(recorderState.durationMillis/1000));
  try{
   await audioRecorder.stop();
   await setAudioModeAsync({playsInSilentMode:true,allowsRecording:false});
   const uri=audioRecorder.uri;
   if(!uri||duration<1){setStatus(w.mediaUnavailable);return;}
   setPendingMedia({uri,mimeType:"audio/mp4",kind:"audio",duration});
   setStatus(w.audioReady);
  }catch{setStatus(w.mediaUnavailable);}
 },[audioRecorder,recorderState.isRecording,recorderState.durationMillis,w.audioReady,w.mediaUnavailable]);
 useEffect(()=>{
  if(!recorderState.isRecording){audioStopTriggered.current=false;return;}
  if(recorderState.durationMillis>=MAX_AUDIO_SECONDS*1000&&!audioStopTriggered.current){
   audioStopTriggered.current=true;
   void stopAudio();
  }
 },[recorderState.isRecording,recorderState.durationMillis,stopAudio]);
 async function uploadMedia(file:PendingMedia,thread:Thread,uid:string){
  const extension=extensionFromMime(file.mimeType);
  if(!extension)throw new Error("unsupported-media");
  const response=await fetch(file.uri);
  if(!response.ok)throw new Error("file-read");
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength<1)throw new Error("empty-media");
  if(bytes.byteLength>MAX_MEDIA_SIZE)throw new Error("media-size");
  const path=thread.produit_id+"/"+uid+"/"+Date.now()+"-"+Math.random().toString(36).slice(2,10)+"."+extension;
  const {error}=await supabase.storage.from(BUCKET).upload(path,bytes,{contentType:file.mimeType,upsert:false});
  if(error)throw error;
  return path;
 }
 async function send(){
  const content=text.trim();
  if(!selected||(!content&&!pendingMedia)||sending||recorderState.isRecording)return;
  if(!user?.email){setStatus(w.emailRequired);return;}
  if(content&&blockedText(content)){setStatus(w.invalid);return;}
  setSending(true);setStatus("");
  let uploadedPath:string|null=null;
  try{
   const guard=await supabase.rpc("rocy_messagerie_protection_active");
   if(guard.error||guard.data!==true){setCanSend(false);setStatus(w.guardError);return;}
   if(pendingMedia)uploadedPath=await uploadMedia(pendingMedia,selected,user.id);
   const payload={
    produit_id:selected.produit_id,produit_nom:selected.produit_nom,produit_photo:selected.produit_photo,
    contenu:content,
    media_url:pendingMedia&&pendingMedia.kind!=="audio"?uploadedPath:null,
    audio_url:pendingMedia?.kind==="audio"?uploadedPath:null,
    media_type:pendingMedia?.kind||null,type:"logistique",
    auteur_id:user.id,auteur_email:user.email,
    auteur_nom:profile?.nom_complet||profile?.nom||user.email,
    vendeur_id:selected.vendeur_id,destinataire_id:selected.autre_id,
    destinataire_email:selected.autre_email,destinataire_nom:selected.autre_nom,
    lu:false,duree:pendingMedia?.kind==="audio"?pendingMedia.duration:0
   };
   const {error}=await supabase.from("messages").insert([payload]);
   if(error)throw error;
   setText("");setPendingMedia(null);
   await load();setStatus(w.sent);
  }catch(error){
   if(uploadedPath)await supabase.storage.from(BUCKET).remove([uploadedPath]);
   setStatus(w.sendError);
  }finally{setSending(false);}
 }
 if(authLoading||loading||!user)return <SafeAreaView style={s.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={s.safe}>
  <View style={s.header}><Pressable disabled={recorderState.isRecording} onPress={()=>selected?setSelectedKey(""):router.back()}><Text style={s.back}>‹ {w.back}</Text></Pressable><Text style={s.brand}>ROCYINTER</Text><Pressable disabled={refreshing||recorderState.isRecording} onPress={()=>void load()}><Text style={s.back}>{w.refresh}</Text></Pressable></View>
  {!selected?<ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>void load()} tintColor={GOLD}/>}><Text style={s.title}>{w.title}</Text><Text style={s.subtitle}>{w.subtitle}</Text>{status?<Text style={s.notice}>{status}</Text>:null}{threads.length?threads.map(thread=><Pressable key={thread.key} style={s.thread} onPress={()=>setSelectedKey(thread.key)}><View style={s.threadBody}><Text style={s.threadName}>{thread.autre_nom}</Text><Text style={s.threadProduct}>{w.product} · {thread.produit_nom}</Text><Text style={s.preview} numberOfLines={2}>{preview(thread.messages.at(-1),w)}</Text><Text style={s.date}>{thread.messages.length?dateText(thread.messages.at(-1)!.created_at,language):"—"}</Text></View>{thread.produit_photo?<Image source={{uri:thread.produit_photo}} style={s.thumb}/>:null}</Pressable>):<Text style={s.empty}>{w.empty}</Text>}</ScrollView>
  :<View style={s.chat}><View style={s.chatTitle}><Text style={s.threadName}>{selected.autre_nom}</Text><Text style={s.threadProduct}>{w.product} · {selected.produit_nom}</Text></View><ScrollView style={s.messages} contentContainerStyle={s.messageContent}>{selected.messages.length?selected.messages.map(m=><View key={m.id} style={[s.bubble,String(m.auteur_id)===user.id?s.mine:s.theirs]}><Text style={s.author}>{String(m.auteur_id)===user.id?w.me:(m.auteur_nom||m.auteur_email||selected.autre_nom)}</Text>{m.contenu?<Text style={s.messageText}>{m.contenu}</Text>:null}{m.media_url&&m.media_type==="photo"&&mediaLinks[m.id]?<Pressable onPress={()=>void Linking.openURL(mediaLinks[m.id])}><Image source={{uri:mediaLinks[m.id]}} style={s.inlineMedia}/></Pressable>:m.media_url||m.audio_url?<Pressable disabled={!mediaLinks[m.id]} onPress={()=>mediaLinks[m.id]&&void Linking.openURL(mediaLinks[m.id])} style={s.mediaLink}>{m.audio_url?w.audio:m.media_type==="video"?w.video:w.photo} · {mediaLinks[m.id]?w.openMedia:w.mediaUnavailable}</Pressable>:null}<Text style={s.date}>{dateText(m.created_at,language)}</Text></View>):<Text style={s.empty}>{w.noMessages}</Text>}</ScrollView><View style={s.composer}>
  <TextInput accessibilityLabel={w.placeholder} value={text} onChangeText={setText} placeholder={w.placeholder} maxLength={3000} multiline style={s.input}/>
  {pendingMedia?<View style={s.pendingMedia}>{pendingMedia.kind==="photo"?<Image source={{uri:pendingMedia.uri}} style={s.previewImage}/>:null}<View style={s.pendingBody}><Text style={s.pendingLabel}>{pendingMedia.kind==="photo"?w.photo:pendingMedia.kind==="video"?w.video:w.audio}{pendingMedia.kind==="audio"?" · "+durationText(pendingMedia.duration*1000):""}</Text></View><Pressable disabled={sending} onPress={()=>setPendingMedia(null)}><Text style={s.removeMedia}>{w.removeMedia}</Text></Pressable></View>:null}
  <View style={s.composerActions}>
   <Pressable disabled={!canSend||sending||recorderState.isRecording} onPress={()=>void pickMedia("photo")} style={[s.mediaButton,(!canSend||sending||recorderState.isRecording)&&s.disabled]}><Text style={s.mediaButtonText}>{w.photo}</Text></Pressable>
   <Pressable disabled={!canSend||sending||recorderState.isRecording} onPress={()=>void pickMedia("video")} style={[s.mediaButton,(!canSend||sending||recorderState.isRecording)&&s.disabled]}><Text style={s.mediaButtonText}>{w.video}</Text></Pressable>
   <Pressable disabled={!canSend||sending} onPress={()=>recorderState.isRecording?void stopAudio():void startAudio()} style={[s.mediaButton,recorderState.isRecording&&s.recordingButton,(!canSend||sending)&&s.disabled]}><Text style={[s.mediaButtonText,recorderState.isRecording&&s.recordingText]}>{recorderState.isRecording?w.stopRecording:w.audio}</Text></Pressable>
   {recorderState.isRecording?<Text style={s.recordingTimer}>{durationText(recorderState.durationMillis)}</Text>:null}
   <Pressable disabled={!canSend||sending||(!text.trim()&&!pendingMedia)||recorderState.isRecording} onPress={()=>void send()} style={[s.send,(!canSend||sending||(!text.trim()&&!pendingMedia)||recorderState.isRecording)&&s.disabled]}>{sending?<ActivityIndicator color="#FFF"/>:<Text style={s.sendText}>{w.send}</Text>}</Pressable>
  </View>
 </View>{!canSend?<Text style={s.guard}>{w.guardError}</Text>:!user.email?<Text style={s.guard}>{w.emailRequired}</Text>:null}{status?<Text accessibilityRole="alert" style={s.notice}>{status}</Text>:null}</View>}
 </SafeAreaView>;
}
function preview(m:MessageRow|undefined,w:typeof copy.fr){if(!m)return "";if(m.audio_url)return w.audio;if(m.media_url)return m.media_type==="video"?w.video:w.photo;return m.contenu||"";}
const s=StyleSheet.create({safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:60,paddingHorizontal:18,backgroundColor:"#FFF",borderBottomWidth:1,borderBottomColor:"#EEF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:12,fontWeight:"800"},brand:{color:GOLD,fontSize:17,fontWeight:"900",letterSpacing:1},content:{padding:18,paddingBottom:35},title:{color:NAVY,fontSize:24,fontWeight:"900",marginTop:8},subtitle:{color:"#687386",fontSize:13,marginTop:6,marginBottom:16},thread:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#E9EDF2",borderRadius:13,padding:13,marginBottom:9,flexDirection:"row",gap:12,alignItems:"center"},threadBody:{flex:1},threadName:{color:NAVY,fontSize:14,fontWeight:"900"},threadProduct:{color:"#9A7B00",fontSize:11,fontWeight:"700",marginTop:4},preview:{color:"#536273",fontSize:12,marginTop:7},date:{color:"#8993A2",fontSize:10,marginTop:6},thumb:{width:54,height:54,borderRadius:9,backgroundColor:"#EEF0F3"},empty:{color:"#687386",fontSize:13,textAlign:"center",paddingVertical:30},chat:{flex:1},chatTitle:{padding:15,backgroundColor:"#FFF",borderBottomWidth:1,borderBottomColor:"#EEF0F3"},messages:{flex:1},messageContent:{padding:14,gap:9},bubble:{maxWidth:"88%",padding:12,borderRadius:13,borderWidth:1,borderColor:"#E9EDF2"},mine:{alignSelf:"flex-end",backgroundColor:"#F7F0D8"},theirs:{alignSelf:"flex-start",backgroundColor:"#FFF"},author:{color:NAVY,fontSize:10,fontWeight:"900",marginBottom:5},messageText:{color:NAVY,fontSize:13,lineHeight:19},mediaLink:{color:"#234D70",fontSize:12,fontWeight:"800",paddingVertical:8},inlineMedia:{width:210,height:160,borderRadius:10,backgroundColor:"#EEF0F3",marginTop:4},composer:{padding:12,backgroundColor:"#FFF",borderTopWidth:1,borderTopColor:"#E9EDF2",flexDirection:"column",gap:8},input:{width:"100%",minHeight:44,maxHeight:110,borderWidth:1,borderColor:"#DCE2E9",borderRadius:11,paddingHorizontal:12,paddingVertical:10,color:NAVY,fontSize:13},pendingMedia:{flexDirection:"row",alignItems:"center",gap:8,padding:8,borderRadius:10,backgroundColor:"#F7F8FA"},previewImage:{width:42,height:42,borderRadius:7},pendingBody:{flex:1},pendingLabel:{color:NAVY,fontSize:11,fontWeight:"800"},removeMedia:{color:"#8A4A37",fontSize:11,fontWeight:"800"},composerActions:{flexDirection:"row",alignItems:"center",gap:6,flexWrap:"wrap"},mediaButton:{minHeight:38,minWidth:58,paddingHorizontal:8,backgroundColor:"#F7F8FA",borderWidth:1,borderColor:"#DCE2E9",borderRadius:9,alignItems:"center",justifyContent:"center"},mediaButtonText:{color:NAVY,fontSize:10,fontWeight:"800"},recordingButton:{backgroundColor:"#FCE8E8",borderColor:"#E8B4B4"},recordingText:{color:"#9B2C2C"},recordingTimer:{color:"#9B2C2C",fontSize:10,fontWeight:"800"},send:{minHeight:38,minWidth:68,paddingHorizontal:12,backgroundColor:NAVY,borderRadius:9,alignItems:"center",justifyContent:"center"},sendText:{color:"#FFF",fontSize:12,fontWeight:"900"},disabled:{opacity:.45},guard:{paddingHorizontal:14,paddingBottom:8,color:"#8A5B00",fontSize:11,lineHeight:16},notice:{paddingHorizontal:14,paddingVertical:8,color:"#536273",fontSize:12},});
