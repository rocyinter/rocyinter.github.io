import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A", GOLD="#E6B800", MAX_FILE_SIZE=6*1024*1024;
const MIME_TYPES=["image/jpeg","image/png","image/webp","application/pdf"];
type LocalFile={uri:string;mimeType:string;size?:number;name:string};
type KycDossier={document_type:string;statut:string;date_soumission:string|null;date_decision:string|null;motif_decision:string|null};
type CompanyDocument={id:string;document_type:string;object_path:string;statut:string;motif_decision:string|null;soumis_le:string|null};

function inferMime(name:string){const ext=name.toLowerCase().split(".").pop();return ext==="jpg"||ext==="jpeg"?"image/jpeg":ext==="png"?"image/png":ext==="webp"?"image/webp":ext==="pdf"?"application/pdf":"";}
function safeName(name:string){return name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"document";}

export default function VerificationScreen(){
  const router=useRouter();
  const {t,language}=useTranslation();
  const {user,profile,loading:authLoading,refreshAccount}=useAuth();
  const [kyc,setKyc]=useState<KycDossier|null>(null);
  const [kycLoading,setKycLoading]=useState(true);
  const [kycError,setKycError]=useState("");
  const [kycMessage,setKycMessage]=useState("");
  const [documentType,setDocumentType]=useState("cni");
  const [documentNumber,setDocumentNumber]=useState("");
  const [kycFile,setKycFile]=useState<LocalFile|null>(null);
  const [kycBusy,setKycBusy]=useState(false);
  const [companyDocs,setCompanyDocs]=useState<CompanyDocument[]>([]);
  const [companyLoading,setCompanyLoading]=useState(false);
  const [companyError,setCompanyError]=useState("");
  const [companyMessage,setCompanyMessage]=useState("");
  const [companyType,setCompanyType]=useState("ifu");
  const [companyFile,setCompanyFile]=useState<LocalFile|null>(null);
  const [companyBusy,setCompanyBusy]=useState(false);
  const [openingId,setOpeningId]=useState<string|null>(null);

  const isCompanySeller=profile?.role==="vendeur"&&profile.type_vendeur==="entreprise";
  const kycStatus=kyc?.statut||(profile?.kyc_verifie===true?"verifie":profile?.kyc_statut||"non_verifie");
  const canSubmitKyc=kycStatus!=="verifie"&&(kycStatus!=="en_attente"||!kyc);

  const loadKyc=useCallback(async()=>{
    if(!user){setKycLoading(false);return;}
    setKycLoading(true);setKycError("");
    const {data,error}=await supabase.from("rocy_dossiers_kyc")
      .select("document_type,statut,date_soumission,date_decision,motif_decision")
      .eq("user_id",user.id).maybeSingle();
    if(error)setKycError(t("kycLoadError"));
    else setKyc(data as KycDossier|null);
    setKycLoading(false);
  },[user,t]);

  const loadCompanyDocs=useCallback(async()=>{
    if(!user||!isCompanySeller){setCompanyDocs([]);return;}
    setCompanyLoading(true);setCompanyError("");
    const {data,error}=await supabase.from("rocy_documents_entreprise")
      .select("id,document_type,object_path,statut,motif_decision,soumis_le")
      .eq("user_id",user.id).order("soumis_le",{ascending:false});
    if(error)setCompanyError(t("companyDocLoadError"));
    else setCompanyDocs((data??[]) as CompanyDocument[]);
    setCompanyLoading(false);
  },[user,isCompanySeller,t]);

  useEffect(()=>{
    if(!authLoading&&!user)router.replace("/connexion");
    else if(user){void loadKyc();if(isCompanySeller)void loadCompanyDocs();}
  },[authLoading,user,isCompanySeller,router,loadKyc,loadCompanyDocs]);

  async function pickKycImage(){
    setKycMessage("");
    try{
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:false,quality:1});
      if(result.canceled||!result.assets?.[0])return;
      const a=result.assets[0],name=a.fileName||"piece.jpg";
      const mime=a.mimeType||inferMime(name);
      if(!MIME_TYPES.filter(x=>x!=="application/pdf").includes(mime)){setKycMessage(t("fileUnsupported"));return;}
      if(a.fileSize&&a.fileSize>MAX_FILE_SIZE){setKycMessage(t("fileTooLarge"));return;}
      setKycFile({uri:a.uri,mimeType:mime,size:a.fileSize,name});
    }catch{setKycMessage(t("kycFileError"));}
  }

  async function pickKycPdf(){
    setKycMessage("");
    try{
      const result=await DocumentPicker.getDocumentAsync({type:"application/pdf",copyToCacheDirectory:true,multiple:false});
      if(result.canceled||!result.assets?.[0])return;
      const a=result.assets[0];
      if((a.mimeType||"application/pdf")!=="application/pdf"){setKycMessage(t("fileUnsupported"));return;}
      if(a.size&&a.size>MAX_FILE_SIZE){setKycMessage(t("fileTooLarge"));return;}
      setKycFile({uri:a.uri,mimeType:"application/pdf",size:a.size,name:a.name});
    }catch{setKycMessage(t("kycFileError"));}
  }

  async function pickCompanyImage(){
    setCompanyMessage("");
    try{
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:false,quality:1});
      if(result.canceled||!result.assets?.[0])return;
      const a=result.assets[0],name=a.fileName||"document.jpg",mime=a.mimeType||inferMime(name);
      if(!MIME_TYPES.filter(x=>x!=="application/pdf").includes(mime)){setCompanyMessage(t("fileUnsupported"));return;}
      if(a.fileSize&&a.fileSize>MAX_FILE_SIZE){setCompanyMessage(t("fileTooLarge"));return;}
      setCompanyFile({uri:a.uri,mimeType:mime,size:a.fileSize,name});
    }catch{setCompanyMessage(t("companyDocError"));}
  }

  async function pickCompanyPdf(){
    setCompanyMessage("");
    try{
      const result=await DocumentPicker.getDocumentAsync({type:"application/pdf",copyToCacheDirectory:true,multiple:false});
      if(result.canceled||!result.assets?.[0])return;
      const a=result.assets[0];
      if((a.mimeType||"application/pdf")!=="application/pdf"){setCompanyMessage(t("fileUnsupported"));return;}
      if(a.size&&a.size>MAX_FILE_SIZE){setCompanyMessage(t("fileTooLarge"));return;}
      setCompanyFile({uri:a.uri,mimeType:"application/pdf",size:a.size,name:a.name});
    }catch{setCompanyMessage(t("companyDocError"));}
  }

  async function readBytes(file:LocalFile){
    const response=await fetch(file.uri);
    if(!response.ok)throw new Error("file-read");
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength<1||bytes.byteLength>MAX_FILE_SIZE)throw new Error("file-size");
    return bytes;
  }

  async function submitKyc(){
    if(!user)return;
    const number=documentNumber.trim();
    if(number.length<3||number.length>100){setKycMessage(t("kycNumberError"));return;}
    if(!kycFile||!MIME_TYPES.includes(kycFile.mimeType)){setKycMessage(t("kycFileError"));return;}
    setKycBusy(true);setKycMessage("");
    let pendingPath:string|null=null;
    try{
      const bytes=await readBytes(kycFile);
      const {data:init,error:initError}=await supabase.functions.invoke("rocy-kyc-soumettre",{body:{
        action:"initier",document_type:documentType,document_mime:kycFile.mimeType,document_size:bytes.byteLength
      }});
      if(initError||!init?.path||!init?.token)throw new Error("kyc-init");
      pendingPath=init.path;
      const {error:uploadError}=await supabase.storage.from("rocy-kyc-documents")
        .uploadToSignedUrl(init.path,init.token,bytes,{contentType:kycFile.mimeType});
      if(uploadError)throw uploadError;
      const {data:submitted,error:submitError}=await supabase.functions.invoke("rocy-kyc-soumettre",{body:{
        action:"soumettre",document_type:documentType,object_path:init.path,document_number:number
      }});
      if(submitError||submitted?.ok!==true)throw new Error("kyc-submit");
      pendingPath=null;
      setDocumentNumber("");setKycFile(null);
      setKycMessage(t("kycSubmitSuccess"));
      await refreshAccount().catch(()=>undefined);
      await loadKyc();
    }catch(error){
      if(pendingPath){
        await supabase.functions.invoke("rocy-kyc-soumettre",{body:{action:"annuler",object_path:pendingPath}}).catch(()=>undefined);
      }
      const code=error instanceof Error?error.message:"";
      setKycMessage(code==="file-size"?t("fileTooLarge"):code==="file-read"?t("kycFileError"):t("kycSubmitError"));
    }finally{setKycBusy(false);}
  }

  async function submitCompanyDocument(){
    if(!user||!isCompanySeller||!companyFile)return;
    if(!MIME_TYPES.includes(companyFile.mimeType)){setCompanyMessage(t("fileUnsupported"));return;}
    setCompanyBusy(true);setCompanyMessage("");
    let path:string|null=null,registered=false;
    try{
      const bytes=await readBytes(companyFile);
      path=user.id+"/"+companyType+"/"+Date.now()+"-"+safeName(companyFile.name);
      const {error:uploadError}=await supabase.storage.from("rocy-documents-entreprise")
        .upload(path,bytes,{contentType:companyFile.mimeType,upsert:false});
      if(uploadError)throw uploadError;
      const {error:rpcError}=await supabase.rpc("rocy_entreprise_enregistrer_document",{
        p_document_type:companyType,p_object_path:path,p_mime_type:companyFile.mimeType,p_file_size:bytes.byteLength
      });
      if(rpcError)throw rpcError;
      registered=true;setCompanyFile(null);setCompanyMessage(t("companyDocSuccess"));
      await refreshAccount().catch(()=>undefined);
      await loadCompanyDocs();
    }catch(error){
      if(path&&!registered)await supabase.storage.from("rocy-documents-entreprise").remove([path]).catch(()=>undefined);
      const code=error instanceof Error?error.message:"";
      setCompanyMessage(code==="file-size"?t("fileTooLarge"):code==="file-read"?t("companyDocError"):t("companyDocError"));
    }finally{setCompanyBusy(false);}
  }

  async function openCompanyDocument(item:CompanyDocument){
    setOpeningId(item.id);setCompanyMessage("");
    try{
      const {data,error}=await supabase.storage.from("rocy-documents-entreprise").createSignedUrl(item.object_path,60);
      if(error||!data?.signedUrl)throw new Error("signed-url");
      const base=process.env.EXPO_PUBLIC_SUPABASE_URL;
      if(!base)throw new Error("url-base");
      const signed=new URL(data.signedUrl),expected=new URL(base);
      if(signed.protocol!=="https:"||signed.hostname!==expected.hostname)throw new Error("url-host");
      await Linking.openURL(signed.toString());
    }catch{setCompanyMessage(t("companyDocOpenError"));}
    finally{setOpeningId(null);}
  }

  const formattedDate=(value:string|null)=>value&&!Number.isNaN(Date.parse(value))
    ?new Date(value).toLocaleDateString(language==="en"?"en-US":language==="de"?"de-DE":"fr-FR"):"";
  const kycStatusText=kycStatus==="verifie"?t("kycStatusVerified"):kycStatus==="en_attente"?t("kycStatusPending"):kycStatus==="refuse"?t("kycStatusRejected"):t("kycStatusNone");
  const companyStatus=(value:string)=>value==="verifie"?t("companyDocVerified"):value==="refuse"?t("companyDocRejected"):value==="en_attente"?t("companyDocPending"):t("companyDocEmpty");
  const companyTypeLabel=(value:string)=>value==="ifu"?t("companyDocIfu"):value==="rccm"?t("companyDocRccm"):t("companyDocOther");
  const kycTypeLabel=(value:string)=>value==="cni"?t("kycTypeCni"):value==="passeport"?t("kycTypePassport"):t("kycTypePermit");

  if(authLoading||!user||kycLoading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;

  return <SafeAreaView style={styles.safe}>
    <View style={styles.header}>
      <Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable>
      <Text style={styles.brand}>ROCYINTER</Text>
      <Pressable onPress={()=>{void refreshAccount().catch(()=>undefined);void loadKyc();if(isCompanySeller)void loadCompanyDocs();}}><Text style={styles.refresh}>↻</Text></Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>ROCYINTER</Text>
      <Text style={styles.title}>{t("verificationTitle")}</Text>
      <Text style={styles.subtitle}>{t("verificationSubtitle")}</Text>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("kycTitle")}</Text>
        <Text style={styles.status}>{kycStatusText}</Text>
        {!!kyc?.document_type?<Text style={styles.detail}>{t("kycType")}: {kycTypeLabel(kyc.document_type)}</Text>:null}
        {!!kyc?.date_soumission?<Text style={styles.detail}>{formattedDate(kyc.date_soumission)}</Text>:null}
        {kycStatus==="refuse"&&!!kyc?.motif_decision?<Text style={styles.reason}>{t("kycReason")}: {kyc.motif_decision}</Text>:null}
        {kycError?<Text style={styles.error}>{kycError}</Text>:null}
        {canSubmitKyc?<View style={styles.form}>
          <Text style={styles.label}>{t("kycType")}</Text>
          <View style={styles.methods}>
            {[{value:"cni",label:t("kycTypeCni")},{value:"passeport",label:t("kycTypePassport")},{value:"permis",label:t("kycTypePermit")}].map(item=><Pressable key={item.value} onPress={()=>setDocumentType(item.value)} style={[styles.choice,documentType===item.value&&styles.choiceActive]}><Text style={[styles.choiceText,documentType===item.value&&styles.choiceTextActive]}>{item.label}</Text></Pressable>)}
          </View>
          <Text style={styles.label}>{t("kycNumber")}</Text>
          <TextInput value={documentNumber} onChangeText={setDocumentNumber} maxLength={100} autoCapitalize="characters" style={styles.input}/>
          <View style={styles.methods}>
            <Pressable style={styles.secondary} onPress={()=>void pickKycImage()}><Text style={styles.secondaryText}>{t("kycChooseImage")}</Text></Pressable>
            <Pressable style={styles.secondary} onPress={()=>void pickKycPdf()}><Text style={styles.secondaryText}>{t("kycChoosePdf")}</Text></Pressable>
          </View>
          {!!kycFile?<Text style={styles.fileName}>{t("kycSelectedFile")}: {kycFile.name}</Text>:null}
          <Text style={styles.hint}>{t("fileUnsupported")} · {t("fileTooLarge")}</Text>
          <Pressable disabled={kycBusy} style={[styles.primary,kycBusy&&styles.disabled]} onPress={()=>void submitKyc()}>{kycBusy?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>{t("kycSubmit")}</Text>}</Pressable>
        </View>:null}
        {!!kycMessage?<Text accessibilityRole="alert" style={styles.message}>{kycMessage}</Text>:null}
      </View>

      {isCompanySeller?<View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("companyDocsTitle")}</Text>
        <Text style={styles.hint}>{t("companyDocsSubtitle")}</Text>
        {!!profile?.ifu_entreprise?<Text style={styles.detail}>{t("companyDocIfu")}: {profile.ifu_entreprise}</Text>:null}
        {!!profile?.rccm_entreprise?<Text style={styles.detail}>{t("companyDocRccm")}: {profile.rccm_entreprise}</Text>:null}
        {!!profile?.entreprise_statut_kyc?<Text style={styles.status}>{companyStatus(profile.entreprise_statut_kyc)}</Text>:null}
        <Text style={styles.label}>{t("companyDocType")}</Text>
        <View style={styles.methods}>
          {[{value:"ifu",label:t("companyDocIfu")},{value:"rccm",label:t("companyDocRccm")},{value:"autre_legal",label:t("companyDocOther")}].map(item=><Pressable key={item.value} onPress={()=>setCompanyType(item.value)} style={[styles.choice,companyType===item.value&&styles.choiceActive]}><Text style={[styles.choiceText,companyType===item.value&&styles.choiceTextActive]}>{item.label}</Text></Pressable>)}
        </View>
        <View style={styles.methods}>
          <Pressable style={styles.secondary} onPress={()=>void pickCompanyImage()}><Text style={styles.secondaryText}>{t("kycChooseImage")}</Text></Pressable>
          <Pressable style={styles.secondary} onPress={()=>void pickCompanyPdf()}><Text style={styles.secondaryText}>{t("kycChoosePdf")}</Text></Pressable>
        </View>
        {!!companyFile?<Text style={styles.fileName}>{t("kycSelectedFile")}: {companyFile.name}</Text>:null}
        <Pressable disabled={companyBusy||!companyFile} style={[styles.primary,(companyBusy||!companyFile)&&styles.disabled]} onPress={()=>void submitCompanyDocument()}>{companyBusy?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>{t("companyDocSubmit")}</Text>}</Pressable>
        {companyLoading?<ActivityIndicator color={GOLD} style={{marginTop:12}}/>:companyDocs.length===0?<Text style={styles.detail}>{companyError||t("companyDocEmpty")}</Text>:companyDocs.map(item=><View key={item.id} style={styles.docRow}>
          <View style={{flex:1}}>
            <Text style={styles.docTitle}>{companyTypeLabel(item.document_type)} · {companyStatus(item.statut)}</Text>
            {!!item.soumis_le?<Text style={styles.date}>{formattedDate(item.soumis_le)}</Text>:null}
            {!!item.motif_decision?<Text style={styles.reason}>{item.motif_decision}</Text>:null}
          </View>
          <Pressable disabled={openingId===item.id} onPress={()=>void openCompanyDocument(item)}><Text style={styles.open}>{openingId===item.id?"…":t("companyDocOpen")}</Text></Pressable>
        </View>)}
        {!!companyError?<Text style={styles.error}>{companyError}</Text>:null}
        {!!companyMessage?<Text accessibilityRole="alert" style={styles.message}>{companyMessage}</Text>:null}
      </View>:null}
    </ScrollView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},
 header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},refresh:{color:NAVY,fontSize:22,fontWeight:"700"},
 content:{padding:20,paddingBottom:36},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"800",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:16},
 card:{backgroundColor:"#FFFFFF",borderRadius:15,borderWidth:1,borderColor:"#EEF0F3",padding:15,marginBottom:14},sectionTitle:{color:NAVY,fontSize:15,fontWeight:"900"},status:{color:NAVY,fontSize:12,fontWeight:"800",marginTop:10},detail:{color:"#687386",fontSize:11,lineHeight:17,marginTop:8},reason:{color:"#A33A32",fontSize:11,lineHeight:17,marginTop:8},form:{borderTopWidth:1,borderTopColor:"#EEF0F3",marginTop:14,paddingTop:12},
 label:{color:NAVY,fontSize:12,fontWeight:"700",marginTop:12,marginBottom:6},input:{minHeight:44,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,paddingHorizontal:12,color:NAVY,fontSize:13,backgroundColor:"#FFFFFF"},
 methods:{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:10},choice:{borderWidth:1,borderColor:"#DCE2E9",borderRadius:9,paddingHorizontal:10,paddingVertical:9,backgroundColor:"#FFFFFF"},choiceActive:{borderColor:GOLD,backgroundColor:"#FBF6E8"},choiceText:{color:"#536273",fontSize:11,fontWeight:"700"},choiceTextActive:{color:NAVY},
 secondary:{minHeight:40,borderWidth:1,borderColor:GOLD,borderRadius:10,alignItems:"center",justifyContent:"center",paddingHorizontal:12},secondaryText:{color:NAVY,fontSize:11,fontWeight:"800"},fileName:{color:NAVY,fontSize:11,marginTop:10},hint:{color:"#687386",fontSize:10,lineHeight:15,marginTop:8},
 primary:{minHeight:46,borderRadius:11,backgroundColor:NAVY,alignItems:"center",justifyContent:"center",paddingHorizontal:12,marginTop:14},primaryText:{color:"#FFFFFF",fontSize:12,fontWeight:"800"},disabled:{opacity:0.45},message:{color:"#536273",fontSize:11,lineHeight:17,marginTop:10},error:{color:"#B42318",fontSize:11,marginTop:8},
 docRow:{flexDirection:"row",alignItems:"center",gap:12,borderTopWidth:1,borderTopColor:"#EEF0F3",paddingVertical:12,marginTop:8},docTitle:{color:NAVY,fontSize:11,fontWeight:"800"},date:{color:"#8993A2",fontSize:10,marginTop:4},open:{color:"#123B5D",fontSize:11,fontWeight:"900"}
});
