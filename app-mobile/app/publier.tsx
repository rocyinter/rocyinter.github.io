import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
const NAVY="#17243A",GOLD="#E6B800",MAX_PHOTO_BYTES=5_000_000;
type ExistingProduct={id:number;nom:string|null;titre:string|null;prix:number|string|null;categorie:string|null;ville:string|null;livraison:string|null;description:string|null;photo:string|null;photo_url:string|null;photos:string[]|null;vendeur_id:string|null};
const categories=[{value:"Téléphones",key:"categoryPhones"},{value:"Ordinateurs",key:"categoryComputers"},{value:"Vêtements",key:"categoryClothing"},{value:"Chaussures",key:"categoryShoes"},{value:"Motos / Voitures",key:"categoryVehicles"},{value:"Maison",key:"categoryHome"},{value:"Autre",key:"categoryOther"}] as const;
const deliveryOptions=[{value:"DHL - Mondiale",key:"deliveryDhl"},{value:"Bus / STM - Bénin",key:"deliveryBus"},{value:"À discuter avec le vendeur",key:"deliveryDiscuss"},{value:"Remise en main propre",key:"deliveryHand"}] as const;
export default function PublishProductScreen(){
 const router=useRouter();const {id}=useLocalSearchParams<{id?:string}>();const {user,profile,loading:authLoading}=useAuth();const {t}=useTranslation();
 const editId=useMemo(()=>id&&/^\d+$/.test(id)?Number(id):null,[id]);
 const [loadingProduct,setLoadingProduct]=useState(!!id);const [productError,setProductError]=useState("");
 const [name,setName]=useState("");const [price,setPrice]=useState("");const [category,setCategory]=useState("Autre");const [city,setCity]=useState("");const [delivery,setDelivery]=useState("À discuter avec le vendeur");const [description,setDescription]=useState("");
 const [existingPhotos,setExistingPhotos]=useState<string[]>([]);const [newPhotos,setNewPhotos]=useState<ImagePicker.ImagePickerAsset[]>([]);
 const [saving,setSaving]=useState(false);const [message,setMessage]=useState("");
 const emailAllowed=!!user?.email&&user.email.includes("@")&&!user.email.toLowerCase().endsWith("@rocyinter.bj");
 useEffect(()=>{
  if(authLoading)return;
  if(!user){router.replace("/connexion");return;}
  if(profile?.role&&profile.role!=="vendeur"){router.replace("/compte");return;}
  if(id&&!editId){setProductError(t("productSaveError"));setLoadingProduct(false);return;}
  if(editId){
   let active=true;
   (async()=>{
    const {data,error}=await supabase.from("produits").select("id,nom,titre,prix,categorie,ville,livraison,description,photo,photo_url,photos,vendeur_id").eq("id",editId).eq("vendeur_id",user.id).maybeSingle();
    if(!active)return;
    if(error||!data){setProductError(t("productSaveError"));setLoadingProduct(false);return;}
    const p=data as ExistingProduct;setName(p.nom||p.titre||"");setPrice(String(p.prix??""));setCategory(p.categorie||"Autre");setCity(p.ville||"");setDelivery(p.livraison||"À discuter avec le vendeur");setDescription(p.description||"");
    const urls=Array.isArray(p.photos)?p.photos.filter((x):x is string=>typeof x==="string"&&!!x.trim()):[];
    setExistingPhotos(urls.length?urls:(p.photo||p.photo_url?[p.photo||p.photo_url||""]:[]));setLoadingProduct(false);
   })();
   return()=>{active=false;};
  }else setLoadingProduct(false);
 },[authLoading,user,profile?.role,id,editId,router,t]);
 async function choosePhotos(){
  setMessage("");const remaining=3-existingPhotos.length-newPhotos.length;
  if(remaining<=0){setMessage(t("photoLimit"));return;}
  try{
   const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsMultipleSelection:true,selectionLimit:remaining,quality:0.85});
   if(result.canceled)return;
   const accepted:ImagePicker.ImagePickerAsset[]=[];
   for(const asset of result.assets){
    if(asset.fileSize&&asset.fileSize>MAX_PHOTO_BYTES){setMessage(t("productPhotoTooLarge"));continue;}
    if(asset.mimeType&&!["image/jpeg","image/png","image/webp"].includes(asset.mimeType)){setMessage(t("productPhotoUnsupported"));continue;}
    accepted.push(asset);
   }
   setNewPhotos(current=>[...current,...accepted].slice(0,remaining));
  }catch{setMessage(t("productPhotoUnsupported"));}
 }
 async function saveProduct(){
  if(!user||saving)return;
  const cleanName=name.trim(),cleanCity=city.trim(),amount=Number(price);
  if(!cleanName||!cleanCity){setMessage(t("productRequired"));return;}
  if(!Number.isSafeInteger(amount)||amount<=0){setMessage(t("productPriceInvalid"));return;}
  if(existingPhotos.length+newPhotos.length>3){setMessage(t("photoLimit"));return;}
  setSaving(true);setMessage("");const uploadedPaths:string[]=[];
  try{
   const finalPhotos=[...existingPhotos];
   for(let i=0;i<newPhotos.length;i++){
    const asset=newPhotos[i];const mime=asset.mimeType||"image/jpeg";
    if(!["image/jpeg","image/png","image/webp"].includes(mime))throw new Error("photo-format");
    const response=await fetch(asset.uri);if(!response.ok)throw new Error("photo-read");
    const bytes=await response.arrayBuffer();if(bytes.byteLength>MAX_PHOTO_BYTES)throw new Error("photo-size");
    const ext=mime==="image/png"?"png":mime==="image/webp"?"webp":"jpg";
    const path=user.id+"/"+Date.now()+"-"+i+"-"+Math.random().toString(36).slice(2,8)+"."+ext;
    const {error:uploadError}=await supabase.storage.from("photos-produits").upload(path,bytes,{cacheControl:"31536000",upsert:false,contentType:mime});
    if(uploadError)throw uploadError;uploadedPaths.push(path);
    const publicUrl=supabase.storage.from("photos-produits").getPublicUrl(path).data.publicUrl;
    if(!publicUrl)throw new Error("photo-url");finalPhotos.push(publicUrl);
   }
   const payload={p_nom:cleanName,p_prix:amount,p_categorie:category.trim()||"Autre",p_ville:cleanCity,p_livraison:delivery.trim()||"À discuter avec le vendeur",p_description:description.trim(),p_photo:finalPhotos[0]||null,p_photos:finalPhotos};
   const result=editId
    ?await supabase.rpc("rocy_modifier_produit_avec_photos",{p_id:editId,...payload})
    :await supabase.rpc("rocy_publier_produit_avec_photos",payload);
   if(result.error)throw result.error;
   if(editId){
    const marker="/storage/v1/object/public/photos-produits/";
    const removedPaths=existingPhotos.filter(url=>!finalPhotos.includes(url)).map(url=>{
     const index=url.indexOf(marker);if(index<0)return null;
     try{const path=decodeURIComponent(url.slice(index+marker.length));return path.startsWith(user.id+"/")?path:null;}catch{return null;}
    }).filter((path):path is string=>!!path);
    if(removedPaths.length)await supabase.storage.from("photos-produits").remove(removedPaths).catch(()=>undefined);
   }
   router.replace("/mes-produits");
  }catch(err){
   if(uploadedPaths.length)await supabase.storage.from("photos-produits").remove(uploadedPaths).catch(()=>undefined);
   const code=err instanceof Error?err.message:"";
   setMessage(code==="photo-size"?t("productPhotoTooLarge"):code==="photo-format"?t("productPhotoUnsupported"):t("productSaveError"));
  }finally{setSaving(false);}
 }
 if(authLoading||loadingProduct||!user)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/mes-produits")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><Text style={styles.lang}> </Text></View>
  <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
   <Text style={styles.eyebrow}>{t("sellerArea")}</Text><Text style={styles.title}>{editId?t("editProduct"):t("publishProduct")}</Text>
   {productError?<Text style={styles.error}>{productError}</Text>:null}
   {!emailAllowed?<View style={styles.warning}><Text style={styles.warningText}>{t("sellerEmailRequired")}</Text></View>:null}
   <Text style={styles.label}>{t("productName")} *</Text><TextInput value={name} onChangeText={setName} style={styles.input} placeholder={t("productName")} maxLength={180}/>
   <Text style={styles.label}>{t("productPrice")} *</Text><TextInput value={price} onChangeText={setPrice} style={styles.input} keyboardType="number-pad" placeholder={t("priceExample")}/>
   <Text style={styles.label}>{t("productCategory")}</Text><View style={styles.chips}>{categories.map(item=><Pressable key={item.value} onPress={()=>setCategory(item.value)} style={[styles.chip,category===item.value&&styles.chipSelected]}><Text style={[styles.chipText,category===item.value&&styles.chipTextSelected]}>{t(item.key)}</Text></Pressable>)}</View>
   <Text style={styles.label}>{t("productCity")} *</Text><TextInput value={city} onChangeText={setCity} style={styles.input} placeholder={t("cityExample")} maxLength={180}/>
   <Text style={styles.label}>{t("productDelivery")}</Text><View style={styles.chips}>{deliveryOptions.map(item=><Pressable key={item.value} onPress={()=>setDelivery(item.value)} style={[styles.chip,delivery===item.value&&styles.chipSelected]}><Text style={[styles.chipText,delivery===item.value&&styles.chipTextSelected]}>{t(item.key)}</Text></Pressable>)}</View>
   <Text style={styles.label}>{t("productDescription")}</Text><TextInput value={description} onChangeText={setDescription} style={[styles.input,styles.textarea]} multiline textAlignVertical="top" maxLength={5000} placeholder={t("productDescription")}/>
   <Text style={styles.label}>{t("productPhotos")}</Text><Text style={styles.hint}>{t("photoLimit")}</Text>
   <View style={styles.photos}>{existingPhotos.map((url,index)=><View key={"old-"+index} style={styles.photoWrap}><Image source={{uri:url}} style={styles.photo}/><Pressable style={styles.remove} onPress={()=>setExistingPhotos(current=>current.filter((_,i)=>i!==index))}><Text style={styles.removeText}>×</Text></Pressable></View>)}{newPhotos.map((asset,index)=><View key={"new-"+index} style={styles.photoWrap}><Image source={{uri:asset.uri}} style={styles.photo}/><Pressable style={styles.remove} onPress={()=>setNewPhotos(current=>current.filter((_,i)=>i!==index))}><Text style={styles.removeText}>×</Text></Pressable></View>)}</View>
   {existingPhotos.length+newPhotos.length<3?<Pressable style={styles.outline} onPress={()=>void choosePhotos()}><Text style={styles.outlineText}>＋ {t("addPhotos")}</Text></Pressable>:null}
   <Pressable disabled={saving||!emailAllowed||!!productError} style={[styles.submit,(saving||!emailAllowed||!!productError)&&styles.disabled]} onPress={()=>void saveProduct()}>{saving?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.submitText}>{t("saveProduct")}</Text>}</Pressable>
   {!!message?<Text style={styles.message}>{message}</Text>:null}
  </ScrollView>
 </SafeAreaView>;
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},lang:{width:30},
 content:{padding:20,paddingBottom:42},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:24,fontWeight:"900",marginTop:8,marginBottom:16},label:{color:NAVY,fontSize:12,fontWeight:"800",marginTop:14,marginBottom:7},input:{minHeight:46,borderWidth:1,borderColor:"#DCE2E9",borderRadius:11,paddingHorizontal:12,color:NAVY,fontSize:13,backgroundColor:"#FFFFFF"},textarea:{minHeight:112,paddingTop:12},
 chips:{flexDirection:"row",flexWrap:"wrap",gap:8},chip:{borderWidth:1,borderColor:"#DCE2E9",backgroundColor:"#FFFFFF",borderRadius:20,paddingHorizontal:12,paddingVertical:9},chipSelected:{backgroundColor:"#F8F0D9",borderColor:GOLD},chipText:{color:"#536273",fontSize:11,fontWeight:"700"},chipTextSelected:{color:NAVY},
 hint:{color:"#687386",fontSize:11,lineHeight:17},photos:{flexDirection:"row",flexWrap:"wrap",gap:9,marginTop:10},photoWrap:{width:88,height:88,position:"relative"},photo:{width:88,height:88,borderRadius:11,backgroundColor:"#EEF0F3"},remove:{position:"absolute",top:-6,right:-6,width:24,height:24,borderRadius:12,backgroundColor:NAVY,alignItems:"center",justifyContent:"center"},removeText:{color:"#FFFFFF",fontSize:18,lineHeight:20,fontWeight:"800"},outline:{minHeight:44,borderWidth:1,borderColor:GOLD,borderRadius:11,alignItems:"center",justifyContent:"center",marginTop:12},outlineText:{color:NAVY,fontSize:12,fontWeight:"800"},submit:{minHeight:50,backgroundColor:NAVY,borderRadius:12,alignItems:"center",justifyContent:"center",marginTop:20},submitText:{color:"#FFFFFF",fontSize:13,fontWeight:"900"},disabled:{opacity:0.45},message:{color:"#536273",fontSize:12,lineHeight:18,marginTop:12},error:{color:"#B42318",fontSize:12,lineHeight:18,marginBottom:12},warning:{backgroundColor:"#FBF6E8",borderWidth:1,borderColor:"#E9D9A8",borderRadius:12,padding:12,marginBottom:10},warningText:{color:"#665414",fontSize:12,lineHeight:18}
});
