import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { supabase } from "../src/lib/supabase";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A", GOLD="#E6B800";
export default function ForgotPasswordScreen() {
  const router=useRouter();
  const {t}=useTranslation();
  const [email,setEmail]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  async function sendLink(){
    const value=email.trim().toLowerCase();
    setError(""); setMessage("");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)){setError(t("recoveryEmailRequired"));return;}
    setBusy(true);
    try{
      const redirectTo=Linking.createURL("auth/callback",{queryParams:{flow:"recovery"}});
      const {error:requestError}=await supabase.auth.resetPasswordForEmail(value,{redirectTo});
      if(requestError) throw requestError;
      setMessage(t("recoverySent"));
    }catch{setError(t("genericAuthError"));}
    finally{setBusy(false);}
  }
  return <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={styles.flex} behavior={Platform.OS==="ios"?"padding":undefined}>
    <View style={styles.top}><Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><View style={{width:44}}/></View>
    <View style={styles.body}><Text style={styles.title}>{t("recoveryTitle")}</Text><Text style={styles.sub}>{t("recoverySubtitle")}</Text>
      <Text style={styles.label}>{t("recoveryEmail")}</Text><TextInput value={email} onChangeText={setEmail} style={styles.input} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" editable={!busy}/>
      {message?<Text accessibilityRole="alert" style={styles.success}>{message}</Text>:null}{error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
      <Pressable disabled={busy} onPress={()=>void sendLink()} style={styles.submit}>{busy?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.submitText}>{t("recoverySend")}</Text>}</Pressable>
    </View></KeyboardAvoidingView></SafeAreaView>;
}
const styles=StyleSheet.create({safe:{flex:1,backgroundColor:"#FFF"},flex:{flex:1},top:{minHeight:60,paddingHorizontal:20,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:"#EEF0F3"},back:{color:NAVY,fontSize:14,fontWeight:"600"},brand:{color:GOLD,fontSize:19,fontWeight:"900"},body:{flex:1,justifyContent:"center",paddingHorizontal:24,paddingBottom:36},title:{color:NAVY,fontSize:25,fontWeight:"800"},sub:{color:"#687386",fontSize:14,lineHeight:21,marginTop:9,marginBottom:26},label:{color:NAVY,fontSize:13,fontWeight:"700",marginBottom:8},input:{minHeight:50,borderRadius:13,borderWidth:1,borderColor:"#E3E7ED",paddingHorizontal:14,color:NAVY,fontSize:14},submit:{minHeight:52,backgroundColor:NAVY,borderRadius:14,alignItems:"center",justifyContent:"center",marginTop:22},submitText:{color:"#FFF",fontSize:14,fontWeight:"800"},success:{color:"#16734A",fontSize:12,lineHeight:18,marginTop:14},error:{color:"#B42318",fontSize:12,lineHeight:18,marginTop:14}});
