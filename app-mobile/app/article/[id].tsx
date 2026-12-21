import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "../../src/lib/supabase";
import { useTranslation } from "../../src/i18n";

const NAVY="#17243A";
const GOLD="#E6B800";

type ProductDetail = {
  id:number; nom:string; titre:string|null; description:string|null;
  prix:number|string; prix_produit:number|string|null; categorie:string|null; ville:string|null;
  photo_url:string|null; photo:string|null; image_url:string|null;
  photos:string[]|null; images:string[]|null; image_urls:string[]|null;
  nom_vendeur:string|null; created_at:string|null;
};

export default function ProductDetailScreen() {
  const router=useRouter();
  const params=useLocalSearchParams<{id:string}>();
  const {t,language}=useTranslation();
  const [product,setProduct]=useState<ProductDetail|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);

  useEffect(()=>{
    let active=true;
    async function load() {
      const id=Number(params.id);
      if(!Number.isSafeInteger(id)||id<=0){setError(true);setLoading(false);return;}
      const {data,error:queryError}=await supabase
        .from("produits")
        .select("id,nom,titre,description,prix,prix_produit,categorie,ville,photo_url,photo,image_url,photos,images,image_urls,nom_vendeur,created_at")
        .eq("id",id)
        .eq("statut","en_ligne")
        .maybeSingle();
      if(!active)return;
      if(queryError||!data){setError(true);}
      else setProduct(data as ProductDetail);
      setLoading(false);
    }
    void load();
    return ()=>{active=false;};
  },[params.id]);

  const images=useMemo(()=>{
    if(!product)return [];
    const candidates=[product.image_url,product.photo_url,product.photo,...(product.photos??[]),...(product.images??[]),...(product.image_urls??[])];
    return Array.from(new Set(candidates.filter((value):value is string=>typeof value==="string"&&value.trim().length>0)));
  },[product]);

  const amount=product?Number(product.prix_produit??product.prix):NaN;
  const price=Number.isFinite(amount)?`${new Intl.NumberFormat(language==="de"?"de-DE":language==="en"?"en-US":"fr-FR").format(amount)} FCFA`:t("priceConfirm");

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ {t("back")}</Text></Pressable>
        <Text style={styles.brand}>ROCYINTER</Text>
        <Pressable onPress={()=>router.push("/langue")}><Text style={styles.lang}>{language.toUpperCase()}</Text></Pressable>
      </View>
      {loading?(
        <View style={styles.center}><ActivityIndicator size="large" color={GOLD}/><Text style={styles.muted}>{t("loading")}</Text></View>
      ):error||!product?(
        <View style={styles.center}><Text style={styles.title}>{t("unavailable")}</Text><Text style={styles.muted}>{t("loadError")}</Text><Pressable onPress={()=>router.back()} style={styles.action}><Text style={styles.actionText}>{t("back")}</Text></Pressable></View>
      ):(
        <ScrollView contentContainerStyle={styles.content}>
          {images.length?(
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={styles.gallery}>
              {images.map((uri,index)=><Image key={uri+index} source={{uri}} style={styles.heroImage} resizeMode="cover"/>)}
            </ScrollView>
          ):<View style={[styles.heroImage,styles.fallback]}><Text style={styles.fallbackText}>ROCYINTER</Text></View>}
          <View style={styles.details}>
            {!!product.categorie?<Text style={styles.category}>{product.categorie}</Text>:null}
            <Text style={styles.title}>{product.titre?.trim()||product.nom}</Text>
            <Text style={styles.price}>{price}</Text>
            {!!product.ville?<Text style={styles.location}>{product.ville}</Text>:null}
            <View style={styles.separator}/>
            <Text style={styles.sectionTitle}>{language==="fr"?"Description":language==="en"?"Description":language==="es"?"Descripción":language==="pt"?"Descrição":language==="de"?"Beschreibung":language==="ar"?"الوصف":"Àpèjúwe"}</Text>
            <Text style={[styles.description,language==="ar"&&styles.rtl]}>{product.description?.trim()||"—"}</Text>
            {!!product.nom_vendeur?<><View style={styles.separator}/><Text style={styles.sectionTitle}>{language==="fr"?"Vendeur":language==="en"?"Seller":language==="es"?"Vendedor":language==="pt"?"Vendedor":language==="de"?"Verkäufer":language==="ar"?"البائع":"Olùtajà"}</Text><Text style={styles.seller}>{product.nom_vendeur}</Text></>:null}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:"#F7F8FA"},
  header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},lang:{color:NAVY,fontSize:11,fontWeight:"800",borderWidth:1,borderColor:"#E5E9EF",borderRadius:9,paddingHorizontal:9,paddingVertical:7},
  content:{paddingBottom:32},gallery:{width:"100%"},heroImage:{width:360,height:320,backgroundColor:"#EEF0F3"},fallback:{alignItems:"center",justifyContent:"center"},fallbackText:{color:"#A2AAB5",fontSize:16,fontWeight:"900",letterSpacing:2},
  details:{backgroundColor:"#FFFFFF",padding:20,borderTopLeftRadius:22,borderTopRightRadius:22,marginTop:-10},category:{color:"#9A7B00",fontSize:11,fontWeight:"800",textTransform:"uppercase",letterSpacing:1},title:{color:NAVY,fontSize:23,fontWeight:"800",lineHeight:30,marginTop:7},price:{color:NAVY,fontSize:20,fontWeight:"900",marginTop:12},location:{color:"#687386",fontSize:13,marginTop:7},
  separator:{height:1,backgroundColor:"#EEF0F3",marginVertical:20},sectionTitle:{color:NAVY,fontSize:14,fontWeight:"800"},description:{color:"#536273",fontSize:14,lineHeight:23,marginTop:9},rtl:{textAlign:"right",writingDirection:"rtl"},seller:{color:"#536273",fontSize:14,marginTop:8},
  center:{flex:1,alignItems:"center",justifyContent:"center",padding:26},muted:{color:"#687386",fontSize:13,lineHeight:20,textAlign:"center",marginTop:9},action:{marginTop:18,paddingHorizontal:20,paddingVertical:11,backgroundColor:NAVY,borderRadius:12},actionText:{color:"#FFFFFF",fontSize:13,fontWeight:"700"}
});
