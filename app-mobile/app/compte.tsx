import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
const NAVY = "#17243A";
const GOLD = "#E6B800";
export default function AccountScreen() {
  const router=useRouter();
  const {t,language}=useTranslation();
  const {user,access,profile,loading,refreshAccount}=useAuth();
  const [signingOut,setSigningOut]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{if(!loading&&!user)router.replace("/connexion");},[loading,user,router]);
  async function signOut(){
    setSigningOut(true);setError("");
    const {error:signOutError}=await supabase.auth.signOut();
    if(signOutError){setError(t("genericAuthError"));setSigningOut(false);return;}
    await refreshAccount().catch(()=>undefined);router.replace("/");
  }
  if(loading||!user)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
  const roleLabel=profile?.role==="vendeur"?t("sell"):profile?.role==="admin"?"Administration":t("buy");
  const displayName=profile?.nom_complet||profile?.nom||user.email||user.phone||"Compte ROCYINTER";
  const accessRole=access?.role;
  const collaboratorLabels:Record<string,string>={admin_principal:"Administration principale",admin_secondaire:"Administration secondaire",gestionnaire_annonces:"Gestion des annonces",gestionnaire_commandes:"Gestion des commandes",gestionnaire_financier:"Gestion financière",service_client:"Service client"};
  const showAdditionalRole=!!accessRole&&accessRole!==profile?.role&&accessRole!=="utilisateur";
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={()=>router.replace("/")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable>
        <Text style={styles.brand}>ROCYINTER</Text>
        <Pressable onPress={()=>router.push("/langue")}><Text style={styles.lang}>{language.toUpperCase()}</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>ESPACE PERSONNEL</Text><Text style={styles.title}>{displayName}</Text><Text style={styles.subtitle}>{user.email||user.phone||" "}</Text>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Mon compte</Text>
          <Info label="Type de profil" value={roleLabel}/>
          {showAdditionalRole?<Info label="Fonction complémentaire" value={collaboratorLabels[String(accessRole)]||"Responsabilité complémentaire"}/>:null}
          {profile?.role==="vendeur"?<Info label="Type de vendeur" value={profile.type_vendeur==="entreprise"?"Entreprise":"Particulier"}/>:null}
          {profile?.nom_entreprise?<Info label="Entreprise" value={profile.nom_entreprise}/>:null}
          <Info label="Téléphone" value={profile?.telephone||user.phone||"Non renseigné"}/>
          <Info label="E-mail" value={profile?.email||user.email||"Non renseigné"}/>
          <Info label="Pays" value={profile?.pays||"Non renseigné"}/>
          <Info label="Ville" value={profile?.ville||"Non renseignée"}/>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>État du compte</Text>
          <Info label="Compte" value={profile?.compte_bloque?"Accès restreint":"Actif"}/>
          <Info label="Accès" value={access?.actif===false?"Accès restreint":"Disponible"}/>
          {profile?.role==="vendeur"?<Info label="Abonnement" value={profile?.statut_pro||profile?.abonnement||profile?.statut||"Gratuit"}/>:null}
        </View>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/achats")}><Text style={styles.ordersButtonText}>Consulter mes achats</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/litiges")}><Text style={styles.ordersButtonText}>{t("myLitigationsButton")}</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/verification")}><Text style={styles.ordersButtonText}>{t("verificationTitle")}</Text></Pressable>
        {profile?.role==="vendeur"?<Pressable style={styles.ordersButton} onPress={()=>router.push("/ventes")}><Text style={styles.ordersButtonText}>{t("sellerOrdersTitle")}</Text></Pressable>:null}
        {profile?.role==="vendeur"?<Pressable style={styles.ordersButton} onPress={()=>router.push("/mes-produits")}><Text style={styles.ordersButtonText}>{t("sellerProductsTitle")}</Text></Pressable>:null}
        {profile?.role==="vendeur"?<Pressable style={styles.ordersButton} onPress={()=>router.push("/retraits")}><Text style={styles.ordersButtonText}>{t("withdrawalTitle")}</Text></Pressable>:null}
        {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
        <Pressable style={styles.secondary} onPress={()=>void refreshAccount().catch(()=>setError(t("genericAuthError")))}><Text style={styles.secondaryText}>Actualiser mes informations</Text></Pressable>
        <Pressable disabled={signingOut} style={styles.signOut} onPress={()=>void signOut()}>{signingOut?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.signOutText}>Se déconnecter</Text>}</Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
function Info({label,value}:{label:string;value:string}){
  return <View style={styles.info}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{minHeight:62,paddingHorizontal:20,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EEF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:19,fontWeight:"900",letterSpacing:1},lang:{color:NAVY,fontSize:11,fontWeight:"800"},
 content:{padding:22,paddingBottom:40},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"800",marginTop:8},subtitle:{color:"#687386",fontSize:13,marginTop:5,marginBottom:20},
 card:{backgroundColor:"#FFFFFF",borderRadius:16,padding:16,borderWidth:1,borderColor:"#EEF0F3",marginBottom:14},cardTitle:{color:NAVY,fontSize:15,fontWeight:"800",marginBottom:8},
 info:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#F0F2F5",flexDirection:"row",justifyContent:"space-between",gap:14},infoLabel:{color:"#687386",fontSize:12,flex:1},infoValue:{color:NAVY,fontSize:12,fontWeight:"700",flex:1,textAlign:"right"},
 ordersButton:{minHeight:48,borderRadius:13,backgroundColor:"#F7F0D8",alignItems:"center",justifyContent:"center",marginTop:2,marginBottom:8},ordersButtonText:{color:NAVY,fontSize:13,fontWeight:"800"},
 secondary:{minHeight:48,borderRadius:13,borderWidth:1,borderColor:"#DCE2E9",alignItems:"center",justifyContent:"center",marginTop:8},secondaryText:{color:NAVY,fontSize:13,fontWeight:"700"},
 signOut:{minHeight:50,backgroundColor:NAVY,borderRadius:13,alignItems:"center",justifyContent:"center",marginTop:12},signOutText:{color:"#FFFFFF",fontSize:13,fontWeight:"800"},error:{color:"#B42318",fontSize:12,marginTop:12}
});
