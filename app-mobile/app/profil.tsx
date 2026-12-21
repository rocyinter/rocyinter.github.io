import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as Linking from "expo-linking";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A", GOLD="#D6A928";
const MAX_PHOTO=2*1024*1024;
function normalizePhone(value:string){const cleaned=value.replace(/[\s().-]/g,"");return cleaned.startsWith("00")?"+"+cleaned.slice(2):cleaned;}
function validInternationalPhone(value:string){return /^\+[1-9]\d{7,14}$/.test(value);}
export default function ProfileScreen(){
  const router=useRouter();
  const {t}=useTranslation();
  const {user,profile,loading,refreshAccount}=useAuth();
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [phone,setPhone]=useState("");
  const [city,setCity]=useState("");
  const [photo,setPhoto]=useState<string|null>(null);
  const [saving,setSaving]=useState(false);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [verificationBusy,setVerificationBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");

  useEffect(()=>{
    if(!loading&&!user)router.replace("/connexion");
  },[loading,user,router]);

  useEffect(()=>{
    if(!profile)return;
    setName(profile.nom||profile.nom_complet||"");
    setEmail(profile.email_technique?"":(user?.new_email||user?.email||profile.email||""));
    setPhone(profile.telephone||user?.phone||"");
    setCity(profile.ville||"");
  },[profile,user?.email,user?.phone]);
  useEffect(()=>{
    if(!user)return;
    let active=true;
    void supabase.from("profils").select("photo_profil").eq("id",user.id).maybeSingle().then(({data})=>{
      if(active)setPhoto((data as {photo_profil?:string|null}|null)?.photo_profil||null);
    });
    return ()=>{active=false;};
  },[user?.id]);

  async function choosePhoto(){
    if(photoBusy||!user)return;
    setPhotoBusy(true);setMessage("");setError("");
    try{
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted){Alert.alert(t("profilePhoto"),t("pickProofError"));return;}
      const result=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:["images"],allowsEditing:true,aspect:[1,1],quality:0.85,base64:true
      });
      if(result.canceled)return;
      const asset=result.assets[0];
      if(!asset?.base64)throw new Error("photo");
      if((asset.fileSize??Math.ceil(asset.base64.length*0.75))>MAX_PHOTO)throw new Error("size");
      const mime=asset.mimeType||"image/jpeg";
      if(!["image/jpeg","image/png","image/webp"].includes(mime))throw new Error("mime");
      const dataUri=`data:${mime};base64,${asset.base64}`;
      const {error:saveError}=await supabase.from("profils").update({photo_profil:dataUri}).eq("id",user.id);
      if(saveError)throw saveError;
      setPhoto(dataUri);await refreshAccount();setMessage(t("profilePhotoUpdated"));
    }catch(e){
      setError(t("profilePhotoError"));
    }finally{setPhotoBusy(false);}
  }

  async function saveProfile(){
    if(!user||saving)return;
    setSaving(true);setError("");setMessage("");
    try{
      const cleanName=name.trim(),cleanCity=city.trim(),cleanEmail=email.trim().toLowerCase();
      const cleanPhone=normalizePhone(phone.trim());
      if(!cleanName){setError(t("profileNameRequired"));return;}
      if(!cleanCity){setError(t("profileCityRequired"));return;}
      if(cleanEmail&&(!cleanEmail.includes("@")||cleanEmail.endsWith("@rocyinter.bj"))){setError(t("profileEmailInvalid"));return;}

      const oldPhone=profile?.telephone||user.phone||"";
      const samePhone=normalizePhone(oldPhone)===cleanPhone;
      const nextPhone=samePhone?oldPhone:cleanPhone;
      if(!samePhone&&!validInternationalPhone(cleanPhone)){setError(t("profilePhoneInvalid"));return;}

      let emailPending=false;
      const currentEmail=(user.new_email||user.email||"").toLowerCase();
      if(cleanEmail&&cleanEmail!==currentEmail){
        const redirectTo=Linking.createURL("auth/callback",{queryParams:{flow:"confirmation"}});
        const {error:emailError}=await supabase.auth.updateUser({email:cleanEmail},{emailRedirectTo:redirectTo});
        if(emailError)throw emailError;
        emailPending=true;
      }

      const {error:profileError}=await supabase.from("profils")
        .update({nom:cleanName,telephone:nextPhone,ville:cleanCity})
        .eq("id",user.id);
      if(profileError)throw profileError;

      await refreshAccount();
      setMessage(emailPending?t("profileEmailChangePending"):t("profileSaved"));
      if(!samePhone)setMessage((emailPending?t("profileEmailChangePending")+" ":"")+t("profilePhoneChangeNotice"));
    }catch(e){
      setError(t("profileSaveError"));
    }finally{setSaving(false);}
  }

  async function resendEmailVerification(){
    if(!user)return;
    setError("");setMessage("");
    try{
      const target=(user.new_email||user.email||"").trim().toLowerCase();
      if(!target||target.endsWith("@rocyinter.bj"))throw new Error("email");
      const type=user.new_email?"email_change":"signup";
      const redirectTo=Linking.createURL("auth/callback",{queryParams:{flow:"confirmation"}});
      const {error:resendError}=await supabase.auth.resend({type,email:target,options:{emailRedirectTo:redirectTo}});
      if(resendError)throw resendError;
      setMessage(t("emailVerificationSent"));
    }catch(e){setError(t("emailVerificationError"));}
  }

  async function requestPhoneVerification(){
    if(verificationBusy)return;
    setVerificationBusy(true);setError("");setMessage("");
    try{
      const {data,error:rpcError}=await supabase.rpc("rocy_demander_verification_telephone");
      if(rpcError||!(data as {success?:boolean}|null)?.success)throw rpcError||new Error("verification");
      await refreshAccount();
      setMessage(t("phoneVerificationRequested"));
    }catch(e){setError(t("phoneVerificationError"));}
    finally{setVerificationBusy(false);}
  }

  if(loading||!user||!profile)return <SafeAreaView style={s.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
  const isSeller=profile.role==="vendeur";
  const isCompany=isSeller&&profile.type_vendeur==="entreprise";
  const companyStatusLabel=profile.entreprise_statut_kyc==="verifie"?t("companyDocVerified"):profile.entreprise_statut_kyc==="refuse"?t("companyDocRejected"):profile.entreprise_statut_kyc==="en_attente"?t("companyDocPending"):t("companyNotSubmitted");
  return <SafeAreaView style={s.safe}>
    <View style={s.header}>
      <Pressable onPress={()=>router.replace("/compte")}><Text style={s.back}>‹ {t("back")}</Text></Pressable>
      <Text style={s.brand}>ROCYINTER</Text>
      <View style={{width:44}}/>
    </View>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.eyebrow}>{t("personalArea")}</Text>
      <Text style={s.title}>{t("editProfileTitle")}</Text>
      <Text style={s.subtitle}>{t("editProfileSubtitle")}</Text>

      <View style={s.photoCard}>
        {photo?<Image source={{uri:photo}} style={s.avatar}/>:<View style={s.avatarEmpty}><Text style={s.avatarText}>ROCY</Text></View>}
        <View style={{flex:1}}>
          <Text style={s.photoTitle}>{t("profilePhoto")}</Text>
          <Text style={s.hint}>JPG, PNG ou WebP · 2 Mo maximum</Text>
          <Pressable disabled={photoBusy} style={s.photoButton} onPress={()=>void choosePhoto()}>
            {photoBusy?<ActivityIndicator color={NAVY}/>:<Text style={s.photoButtonText}>{t("profilePhoto")}</Text>}
          </Pressable>
        </View>
      </View>

      <View style={s.card}>
        <Field label={t("profileName")} value={name} onChangeText={setName}/>
        <Field label={t("profileEmail")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"/>
        <Text style={s.hint}>{t("emailVerificationLabel")}: {profile.email_verifie?t("verifiedLabel"):t("notVerifiedLabel")}</Text>
        {user.new_email||(!profile.email_verifie&&!!user.email&&!user.email.toLowerCase().endsWith("@rocyinter.bj"))?<Pressable style={s.secondary} onPress={()=>void resendEmailVerification()}><Text style={s.secondaryText}>{t("resendEmailVerification")}</Text></Pressable>:null}
        <Field label={t("profilePhone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad"/>
        <Text style={s.hint}>{t("profilePhoneFormatHint")}</Text>
        <Text style={s.hint}>{t("phoneVerificationLabel")}: {profile.tel_verifie?t("verifiedLabel"):t("notVerifiedLabel")}</Text>
        <Field label={t("profileCity")} value={city} onChangeText={setCity}/>
        <Pressable disabled={saving} style={[s.primary,saving&&s.disabled]} onPress={()=>void saveProfile()}>
          {saving?<ActivityIndicator color="#FFFFFF"/>:<Text style={s.primaryText}>{t("saveProfile")}</Text>}
        </Pressable>
        {!profile.tel_verifie&&(profile.role==="vendeur"||profile.role==="acheteur")?<Pressable disabled={verificationBusy} style={s.secondary} onPress={()=>void requestPhoneVerification()}>
          {verificationBusy?<ActivityIndicator color={NAVY}/>:<Text style={s.secondaryText}>{t("requestPhoneVerification")}</Text>}
        </Pressable>:null}
        {!!message?<Text accessibilityRole="status" style={s.message}>{message}</Text>:null}
        {!!error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
      </View>

      {isCompany?<View style={s.card}>
        <Text style={s.cardTitle}>{t("companyProfileTitle")}</Text>
        <Info label={t("companyLabel")} value={profile.nom_entreprise||"—"}/>
        <Info label={t("companyCountry")} value={profile.pays_entreprise||"—"}/>
        <Info label={t("companyCity")} value={profile.ville_entreprise||"—"}/>
        <Info label={t("companyPhone")} value={profile.telephone_entreprise||"—"}/>
        <Info label={t("companyEmail")} value={profile.email_entreprise||"—"}/>
        <Info label={t("companyRepresentative")} value={[profile.gerant_prenom,profile.gerant_nom].filter(Boolean).join(" ")||"—"}/>
        <Info label={t("companyAddress")} value={profile.adresse_entreprise||"—"}/>
        <Info label="IFU" value={profile.ifu_entreprise||"—"}/>
        <Info label="RCCM" value={profile.rccm_entreprise||"—"}/>
        <Info label={t("companyKycStatus")} value={companyStatusLabel}/>
        <Text style={s.hint}>{t("companyDocsSubtitle")}</Text>
        <Pressable style={s.secondary} onPress={()=>router.push("/verification")}><Text style={s.secondaryText}>{t("companyDocsTitle")}</Text></Pressable>
      </View>:null}
    </ScrollView>
  </SafeAreaView>;
}
function Field({label,value,onChangeText,keyboardType="default",autoCapitalize="sentences"}:{label:string;value:string;onChangeText:(v:string)=>void;keyboardType?:"default"|"email-address"|"phone-pad";autoCapitalize?:"none"|"sentences"}){
  return <View style={s.field}>
    <Text style={s.label}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={false} style={s.input}/>
  </View>;
}
function Info({label,value}:{label:string;value:string}){
  return <View style={s.info}><Text style={s.infoLabel}>{label}</Text><Text style={s.infoValue}>{value}</Text></View>;
}
const s=StyleSheet.create({
  safe:{flex:1,backgroundColor:"#F7F8FA"},
  header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},
  content:{padding:20,paddingBottom:42},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},
  title:{color:NAVY,fontSize:25,fontWeight:"800",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:16},
  photoCard:{flexDirection:"row",alignItems:"center",gap:14,backgroundColor:"#FFFFFF",borderRadius:15,padding:14,borderWidth:1,borderColor:"#EEF0F3",marginBottom:14},
  avatar:{width:76,height:76,borderRadius:38,backgroundColor:"#EEF1F5"},avatarEmpty:{width:76,height:76,borderRadius:38,backgroundColor:"#F3F0E5",alignItems:"center",justifyContent:"center"},avatarText:{color:"#9A7B00",fontWeight:"900"},
  photoTitle:{color:NAVY,fontSize:13,fontWeight:"800"},hint:{color:"#687386",fontSize:11,lineHeight:16,marginTop:5},
  photoButton:{minHeight:36,alignSelf:"flex-start",paddingHorizontal:12,borderRadius:9,backgroundColor:"#F8F0D9",alignItems:"center",justifyContent:"center",marginTop:8},photoButtonText:{color:NAVY,fontSize:11,fontWeight:"800"},
  card:{backgroundColor:"#FFFFFF",borderRadius:15,padding:15,borderWidth:1,borderColor:"#EEF0F3",marginBottom:14},
  field:{marginBottom:13},label:{color:NAVY,fontSize:12,fontWeight:"700",marginBottom:6},input:{minHeight:46,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,paddingHorizontal:12,color:NAVY,backgroundColor:"#FFFFFF",fontSize:14},
  primary:{minHeight:48,borderRadius:11,backgroundColor:NAVY,alignItems:"center",justifyContent:"center",marginTop:12},primaryText:{color:"#FFFFFF",fontSize:13,fontWeight:"800"},
  secondary:{minHeight:44,borderRadius:11,borderWidth:1,borderColor:"#DCE2E9",alignItems:"center",justifyContent:"center",marginTop:10},secondaryText:{color:NAVY,fontSize:12,fontWeight:"800"},
  disabled:{opacity:0.55},message:{color:"#17633B",fontSize:12,lineHeight:18,marginTop:12},error:{color:"#B42318",fontSize:12,lineHeight:18,marginTop:12},
  cardTitle:{color:NAVY,fontSize:14,fontWeight:"900",marginBottom:8},info:{paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#F0F2F5",flexDirection:"row",justifyContent:"space-between",gap:12},infoLabel:{color:"#687386",fontSize:11,flex:1},infoValue:{color:NAVY,fontSize:12,fontWeight:"700",flex:1,textAlign:"right"}
});
