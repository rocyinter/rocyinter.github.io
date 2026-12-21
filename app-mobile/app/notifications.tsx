import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A",GOLD="#E6B800";
type NotificationItem={id:string;type:string;titre:string;message:string;reference_type:string|null;reference_id:string|null;lu_at:string|null;created_at:string};
type NotificationResult={notifications?:NotificationItem[];non_lues?:number};
function parse(value:unknown):unknown{if(typeof value==="string"){try{return JSON.parse(value);}catch{return null;}}return value;}
const locales:Record<string,string>={fr:"fr-FR",en:"en-US",es:"es-ES",pt:"pt-PT",de:"de-DE",ar:"ar",yo:"yo-NG"};

export default function NotificationsScreen(){
 const router=useRouter();const {user,loading:authLoading}=useAuth();const {t,language}=useTranslation();
 const [items,setItems]=useState<NotificationItem[]>([]);const [unread,setUnread]=useState(0);
 const [loading,setLoading]=useState(true);const [refreshing,setRefreshing]=useState(false);
 const [error,setError]=useState("");const [busyId,setBusyId]=useState<string|null>(null);const [message,setMessage]=useState("");
 const load=useCallback(async(refresh=false)=>{
  if(!user)return;
  if(refresh)setRefreshing(true);else setLoading(true);
  setError("");
  try{
   const {data,error:rpcError}=await supabase.rpc("rocy_lister_mes_notifications",{p_limite:50});
   if(rpcError)throw rpcError;
   const result=parse(data) as NotificationResult|null;
   setItems(Array.isArray(result?.notifications)?result.notifications:[]);
   setUnread(Math.max(0,Number(result?.non_lues)||0));
  }catch{setError(t("notificationsLoadError"));}
  finally{setLoading(false);setRefreshing(false);}
 },[user?.id,t]);
 useEffect(()=>{if(!authLoading&&!user)router.replace("/connexion");else if(user)void load();},[authLoading,user,router,load]);
 async function markRead(item:NotificationItem){
  if(!item.id||item.lu_at||busyId)return;
  setBusyId(item.id);setMessage("");
  try{
   const {error:rpcError}=await supabase.rpc("rocy_notification_marquer_lue",{p_notification_id:item.id});
   if(rpcError)throw rpcError;
   await load(true);
  }catch{setMessage(t("notificationMarkReadError"));}
  finally{setBusyId(null);}
 }
 const date=(value:string)=>value&&!Number.isNaN(Date.parse(value))?new Date(value).toLocaleString(locales[language]||"fr-FR",{dateStyle:"medium",timeStyle:"short"}):"";
 if(authLoading||!user||loading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><Pressable onPress={()=>void load(true)}><Text style={styles.refresh}>↻</Text></Pressable></View>
  <FlatList data={items} keyExtractor={item=>item.id} contentContainerStyle={styles.content} onRefresh={()=>void load(true)} refreshing={refreshing}
   ListHeaderComponent={<><Text style={styles.eyebrow}>{t("personalArea")}</Text><Text style={styles.title}>{t("notificationsTitle")}</Text><Text style={styles.subtitle}>{t("notificationsSubtitle")}</Text><View style={styles.summary}><Text style={styles.summaryText}>{t("notificationsUnreadCount")}: {unread}</Text><Text style={styles.summaryText}>{t("notificationsDisplayedCount")}: {items.length}</Text></View>{!!error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}{!!message?<Text accessibilityRole="alert" style={styles.message}>{message}</Text>:null}</>}
   ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyIcon}>♧</Text><Text style={styles.emptyTitle}>{error?t("notificationsLoadError"):t("notificationsEmptyTitle")}</Text><Text style={styles.emptyText}>{error?t("notificationsRetry"):t("notificationsEmptyText")}</Text><Pressable onPress={()=>void load()} style={styles.retry}><Text style={styles.retryText}>{t("retry")}</Text></Pressable></View>}
   renderItem={({item})=><View style={[styles.card,!item.lu_at&&styles.unread]}>
    <View style={styles.cardTop}><View style={[styles.dot,!item.lu_at&&styles.dotUnread]}/><View style={styles.body}><View style={styles.titleRow}><Text style={styles.itemTitle}>{item.titre||t("notificationFallbackTitle")}</Text>{!item.lu_at?<Text style={styles.unreadLabel}>{t("notificationUnread")}</Text>:null}</View><Text style={styles.itemMessage}>{item.message||""}</Text><Text style={styles.date}>{date(item.created_at)}</Text></View></View>
    {!item.lu_at?<Pressable disabled={busyId===item.id} onPress={()=>void markRead(item)} style={styles.mark}>{busyId===item.id?<ActivityIndicator color={NAVY}/>:<Text style={styles.markText}>{t("notificationMarkRead")}</Text>}</Pressable>:null}
   </View>}
  />
 </SafeAreaView>;
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},refresh:{color:NAVY,fontSize:22,fontWeight:"700"},
 content:{padding:18,paddingBottom:36,flexGrow:1},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"900",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:14},
 summary:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E6EAF0",borderRadius:12,padding:12,flexDirection:"row",justifyContent:"space-between",gap:8,marginBottom:12},summaryText:{color:NAVY,fontSize:12,fontWeight:"700"},
 card:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E6EAF0",borderRadius:15,padding:14,marginBottom:10},unread:{borderColor:"#E5CA6B",backgroundColor:"#FFFCF2"},cardTop:{flexDirection:"row",gap:11},dot:{width:9,height:9,borderRadius:5,backgroundColor:"#AAB2BF",marginTop:5},dotUnread:{backgroundColor:GOLD},body:{flex:1,minWidth:0},titleRow:{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:7},itemTitle:{color:NAVY,fontSize:14,fontWeight:"800",flexShrink:1},unreadLabel:{color:"#755600",backgroundColor:"#FFF0BD",fontSize:10,fontWeight:"800",paddingHorizontal:7,paddingVertical:3,borderRadius:10},itemMessage:{color:"#536273",fontSize:12,lineHeight:18,marginTop:6},date:{color:"#8993A2",fontSize:10,marginTop:8},mark:{alignSelf:"flex-start",minHeight:38,borderWidth:1,borderColor:"#E6C45A",borderRadius:10,justifyContent:"center",paddingHorizontal:12,marginTop:10},markText:{color:NAVY,fontSize:11,fontWeight:"800"},empty:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#E6EAF0",padding:24,alignItems:"center",marginTop:18},emptyIcon:{fontSize:24,color:GOLD},emptyTitle:{color:NAVY,fontSize:14,fontWeight:"800",marginTop:8},emptyText:{color:"#687386",fontSize:12,lineHeight:18,textAlign:"center",marginTop:6},retry:{marginTop:14,backgroundColor:NAVY,borderRadius:10,paddingHorizontal:16,paddingVertical:10},retryText:{color:"#FFFFFF",fontSize:12,fontWeight:"800"},error:{color:"#B42318",fontSize:12,marginBottom:8},message:{color:"#536273",fontSize:12,marginBottom:8}
});
