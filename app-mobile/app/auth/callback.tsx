import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "../../src/lib/supabase";
import { useTranslation } from "../../src/i18n";
import { useAuth } from "../../src/lib/auth";

const NAVY="#17243A", GOLD="#E6B800";
export default function AuthCallbackScreen(){
  const router=useRouter();
  const params=useLocalSearchParams<{code?:string|string[];flow?:string|string[];error?:string|string[];error_description?:string|string[]}>();
  const {t}=useTranslation();
  const {refreshAccount}=useAuth();
  const processed=useRef<string|null>(null);
  const [status,setStatus]=useState<"loading"|"success"|"error">("loading");
  const [message,setMessage]=useState(t("callbackWorking"));
  const code=Array.isArray(params.code)?params.code[0]:params.code;
  const flow=Array.isArray(params.flow)?params.flow[0]:params.flow;
  const authError=Array.isArray(params.error_description)?params.error_description[0]:params.error_description;
  const errorCode=Array.isArray(params.error)?params.error[0]:params.error;
  useEffect(()=>{
    const callbackKey=code??errorCode??authError;
    if(!callbackKey||processed.current===callbackKey)return;
    processed.current=callbackKey;
    let active=true;
    async function finish(){
      try{
        if(errorCode||authError) throw new Error(authError||errorCode||"Invalid link");
        if(!code) throw new Error("Missing authorization code");
        const {error}=await supabase.auth.exchangeCodeForSession(code);
        if(error) throw error;
        if(flow==="confirmation"){
          const {error:syncError}=await supabase.rpc("rocy_synchroniser_email_profil");
          if(syncError) throw syncError;
        }
        await refreshAccount();
        if(!active)return;
        if(flow==="recovery") router.replace("/nouveau-mot-de-passe");
        else setStatus("success");
      }catch{
        if(active){setMessage(t("callbackError"));setStatus("error");}
      }
    }
    void finish();
    return ()=>{active=false;};
  },[code,flow,errorCode,authError,router]);
  return <SafeAreaView style={styles.safe}><View style={styles.body}>
    <Text style={styles.brand}>ROCYINTER</Text><Text style={styles.title}>{t("callbackTitle")}</Text>
    {status==="loading"? <><ActivityIndicator color={GOLD} size="large"/><Text style={styles.sub}>{t("callbackWorking")}</Text></>:null}
    {status==="success"?<><Text style={styles.sub}>{t("callbackSuccess")}</Text><Pressable style={styles.button} onPress={()=>router.replace("/")}><Text style={styles.buttonText}>{t("callbackContinue")}</Text></Pressable></>:null}
    {status==="error"?<><Text accessibilityRole="alert" style={styles.error}>{message}</Text><Pressable style={styles.button} onPress={()=>router.replace("/connexion")}><Text style={styles.buttonText}>{t("back")}</Text></Pressable></>:null}
  </View></SafeAreaView>;
}
const styles=StyleSheet.create({safe:{flex:1,backgroundColor:"#FFF"},body:{flex:1,justifyContent:"center",alignItems:"center",padding:28},brand:{color:GOLD,fontSize:20,fontWeight:"900",letterSpacing:1,marginBottom:28},title:{color:NAVY,fontSize:24,fontWeight:"800",marginBottom:18,textAlign:"center"},sub:{color:"#687386",fontSize:14,lineHeight:21,textAlign:"center",marginTop:18},error:{color:"#B42318",fontSize:13,lineHeight:20,textAlign:"center",marginTop:10},button:{minHeight:50,alignSelf:"stretch",backgroundColor:NAVY,borderRadius:13,alignItems:"center",justifyContent:"center",marginTop:24},buttonText:{color:"#FFF",fontSize:14,fontWeight:"800"}});
