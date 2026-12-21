import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A", GOLD="#E6B800";
export default function NewPasswordScreen(){
  const router=useRouter();
  const {t}=useTranslation();
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  async function save(){
    setError("");setSuccess("");
    if(password.length<8||password!==confirm){setError(t("newPasswordMismatch"));return;}
    setBusy(true);
    try{
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
      if(sessionError)throw sessionError;
      if(!sessionData.session)throw new Error("Recovery session missing");
      const {error:updateError}=await supabase.auth.updateUser({password});
      if(updateError)throw updateError;
      setSuccess(t("newPasswordSaved"));
      await supabase.auth.signOut();
    }catch{setError(t("callbackError"));}
    finally{setBusy(false);}
  }
  return <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={styles.flex} behavior={Platform.OS==="ios"?"padding":undefined}>
    <View style={styles.top}><Pressable onPress={()=>router.replace("/connexion")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><View style={{width:44}}/></View>
    <View style={styles.body}><Text style={styles.title}>{t("newPasswordTitle")}</Text>
      <TextInput value={password} onChangeText={setPassword} placeholder={t("password")} secureTextEntry textContentType="newPassword" style={styles.input} editable={!busy}/>
      <TextInput value={confirm} onChangeText={setConfirm} placeholder={t("newPasswordConfirm")} secureTextEntry textContentType="newPassword" style={styles.input} editable={!busy}/>
      {success?<Text style={styles.success}>{success}</Text>:null}{error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
      <Pressable disabled={busy} onPress={()=>void save()} style={styles.button}>{busy?<ActivityIndicator color="#FFF"/>:<Text style={styles.buttonText}>{t("newPasswordSave")}</Text>}</Pressable>
      {success?<Pressable onPress={()=>router.replace("/connexion")}><Text style={styles.link}>{t("signInAction")}</Text></Pressable>:null}
    </View></KeyboardAvoidingView></SafeAreaView>;
}
const styles=StyleSheet.create({safe:{flex:1,backgroundColor:"#FFF"},flex:{flex:1},top:{minHeight:60,paddingHorizontal:20,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:"#EEF0F3"},back:{color:NAVY,fontSize:14,fontWeight:"600"},brand:{color:GOLD,fontSize:19,fontWeight:"900"},body:{flex:1,justifyContent:"center",paddingHorizontal:24,paddingBottom:36},title:{color:NAVY,fontSize:24,fontWeight:"800",marginBottom:24},input:{minHeight:50,borderRadius:13,borderWidth:1,borderColor:"#E3E7ED",paddingHorizontal:14,color:NAVY,fontSize:14,marginBottom:14},button:{minHeight:52,backgroundColor:NAVY,borderRadius:14,alignItems:"center",justifyContent:"center",marginTop:10},buttonText:{color:"#FFF",fontSize:14,fontWeight:"800"},success:{color:"#16734A",fontSize:12,lineHeight:18,marginTop:8},error:{color:"#B42318",fontSize:12,lineHeight:18,marginTop:8},link:{color:"#123B5D",fontSize:13,fontWeight:"700",textAlign:"center",padding:18}});
