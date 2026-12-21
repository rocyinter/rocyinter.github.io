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
  const roleLabel=profile?.role==="vendeur"?t("profileSeller"):profile?.role==="admin"?t("profileAdmin"):t("profileBuyer");
  const displayName=profile?.nom_complet||profile?.nom||user.email||user.phone||t("myAccount");
  const accessRole=access?.role;
  const collaboratorLabels:Record<string,string>={admin_principal:t("collaboratorPrincipalAdmin"),admin_secondaire:t("collaboratorSecondaryAdmin"),gestionnaire_annonces:t("collaboratorListingManager"),gestionnaire_commandes:t("collaboratorOrderManager"),gestionnaire_financier:t("collaboratorFinanceManager"),service_client:t("collaboratorCustomerService")};
  const showAdditionalRole=!!accessRole&&accessRole!==profile?.role&&accessRole!=="utilisateur";
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={()=>router.replace("/")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable>
        <Text style={styles.brand}>ROCYINTER</Text>
        <Pressable onPress={()=>router.push("/langue")}><Text style={styles.lang}>{language.toUpperCase()}</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>{t("personalArea")}</Text><Text style={styles.title}>{displayName}</Text><Text style={styles.subtitle}>{user.email||user.phone||" "}</Text>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("myAccount")}</Text>
          <Info label={t("profileTypeLabel")} value={roleLabel}/>
          {showAdditionalRole?<Info label={t("additionalRoleLabel")} value={collaboratorLabels[String(accessRole)]||t("additionalResponsibility")}/>:null}
          {profile?.role==="vendeur"?<Info label={t("sellerTypeLabel")} value={profile.type_vendeur==="entreprise"?t("sellerTypeCompany"):t("sellerTypeIndividual")}/>:null}
          {profile?.nom_entreprise?<Info label={t("companyLabel")} value={profile.nom_entreprise}/>:null}
          <Info label={t("phoneLabel")} value={profile?.telephone||user.phone||t("notProvided")}/>
          <Info label={t("emailLabel")} value={profile?.email||user.email||t("notProvided")}/>
          <Info label={t("countryLabel")} value={profile?.pays||t("notProvided")}/>
          <Info label={t("cityLabel")} value={profile?.ville||t("notProvided")}/>
        </View>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/profil")}><Text style={styles.ordersButtonText}>{t("editProfileTitle")}</Text></Pressable>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t("accountStateTitle")}</Text>
          <Info label={t("accountLabel")} value={profile?.compte_bloque?t("accessRestricted"):t("activeStatus")}/>
          <Info label={t("accessLabel")} value={access?.actif===false?t("accessRestricted"):t("availableStatus")}/>
          {profile?.role==="vendeur"?<Info label={t("subscriptionLabel")} value={profile?.statut_pro||profile?.abonnement||profile?.statut||t("freePlan")}/>:null}
        </View>
        {access?.est_admin_principal===true?<Pressable style={styles.ordersButton} onPress={()=>router.push("/collaborateurs")}><Text style={styles.ordersButtonText}>{t("collaboratorsTitle")}</Text></Pressable>:null}
        {access?.est_admin_principal===true?<Pressable style={styles.ordersButton} onPress={()=>router.push("/centre-admin")}><Text style={styles.ordersButtonText}>{({fr:"Centre d’administration",en:"Administration center",es:"Centro de administración",pt:"Centro de administração",de:"Administrationszentrum",ar:"مركز الإدارة",yo:"Ile-iṣẹ ìṣàkóso"} as Record<string,string>)[language]}</Text></Pressable>:null}
        {access?.est_admin_principal===true?<Pressable style={styles.ordersButton} onPress={()=>router.push("/admin-pro")}><Text style={styles.ordersButtonText}>{({fr:"Gestion des abonnements PRO",en:"PRO subscription management",es:"Gestión de suscripciones PRO",pt:"Gestão de subscrições PRO",de:"PRO-Abonnementverwaltung",ar:"إدارة اشتراكات PRO",yo:"Ìṣàkóso ètò PRO"} as Record<string,string>)[language]}</Text></Pressable>:null}
        {(access?.est_admin_principal===true||(access?.connecte===true&&access?.actif===true&&access?.role==="service_client"))?<Pressable style={styles.ordersButton} onPress={()=>router.push("/admin-comptes")}><Text style={styles.ordersButtonText}>{({fr:"Comptes inscrits",en:"Registered accounts",es:"Cuentas registradas",pt:"Contas registadas",de:"Registrierte Konten",ar:"الحسابات المسجلة",yo:"Àwọn àkọọ́lẹ̀ tó forúkọ sílẹ̀"} as Record<string,string>)[language]}</Text></Pressable>:null}
        {(access?.est_admin_principal===true||access?.permissions?.["paiements.lire"]===true||access?.permissions?.["commissions.lire"]===true||access?.permissions?.["retraits.lire"]===true||access?.permissions?.["journal_financier.lire"]===true)?<Pressable style={styles.ordersButton} onPress={()=>router.push("/admin-finances")}><Text style={styles.ordersButtonText}>{({fr:"Gestion financière",en:"Financial management",es:"Gestión financiera",pt:"Gestão financeira",de:"Finanzverwaltung",ar:"الإدارة المالية",yo:"Ìṣàkóso owó"} as Record<string,string>)[language]}</Text></Pressable>:null}
        {(access?.est_admin_principal===true||access?.permissions?.["kyc.gerer"]===true)?<Pressable style={styles.ordersButton} onPress={()=>router.push("/admin-kyc")}><Text style={styles.ordersButtonText}>{({fr:"Gestion KYC",en:"KYC management",es:"Gestión KYC",pt:"Gestão KYC",de:"KYC-Verwaltung",ar:"إدارة التحقق",yo:"Ìṣàkóso KYC"} as Record<string,string>)[language]}</Text></Pressable>:null}
        {(access?.est_admin_principal===true||access?.permissions?.["telephones.verifier"]===true)?<Pressable style={styles.ordersButton} onPress={()=>router.push("/admin-telephones")}><Text style={styles.ordersButtonText}>{({fr:"Vérification des téléphones",en:"Phone verification",es:"Verificación telefónica",pt:"Verificação telefónica",de:"Telefonverifizierung",ar:"التحقق من الهاتف",yo:"Ìjẹ́rìí fóònù"} as Record<string,string>)[language]}</Text></Pressable>:null}
        {(access?.est_admin_principal===true||!!(access?.actif!==false&&access?.role&&["admin_secondaire","gestionnaire_annonces","gestionnaire_commandes","gestionnaire_financier","service_client"].includes(access.role)))?<Pressable style={styles.ordersButton} onPress={()=>router.push("/gestion-annonces")}><Text style={styles.ordersButtonText}>{t("listingManagementTitle")}</Text></Pressable>:null}
        {(access?.est_admin_principal===true||access?.permissions?.["litiges.lire"]===true||access?.permissions?.["litiges.instruire"]===true||access?.permissions?.["litiges.traiter"]===true)?<Pressable style={styles.ordersButton} onPress={()=>router.push("/admin-litiges")}><Text style={styles.ordersButtonText}>{({fr:"Gestion des litiges",en:"Dispute management",es:"Gestión de litigios",pt:"Gestão de litígios",de:"Streitfallverwaltung",ar:"إدارة النزاعات",yo:"Ìṣàkóso àríyànjiyàn"} as Record<string,string>)[language]}</Text></Pressable>:null}
        {(access?.est_admin_principal===true||access?.permissions?.["commandes.lire"]===true)?<Pressable style={styles.ordersButton} onPress={()=>router.push("/admin-commandes")}><Text style={styles.ordersButtonText}>{({fr:"Administration des commandes",en:"Order administration",es:"Administración de pedidos",pt:"Administração de encomendas",de:"Bestellverwaltung",ar:"إدارة الطلبات",yo:"Ìṣàkóso àwọn àṣẹ"} as Record<string,string>)[language]}</Text></Pressable>:null}
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/messages")}><Text style={styles.ordersButtonText}>{({fr:"Messagerie",en:"Messages",es:"Mensajes",pt:"Mensagens",de:"Nachrichten",ar:"الرسائل",yo:"Ìfiránṣẹ́"} as Record<string,string>)[language]}</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/notifications")}><Text style={styles.ordersButtonText}>{t("notificationsTitle")}</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/conditions")}><Text style={styles.ordersButtonText}>{t("conditionsLink")}</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/contact")}><Text style={styles.ordersButtonText}>{t("contactLink")}</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/a-propos")}><Text style={styles.ordersButtonText}>{({fr:"À propos de ROCYINTER",en:"About ROCYINTER",es:"Acerca de ROCYINTER",pt:"Sobre a ROCYINTER",de:"Über ROCYINTER",ar:"من نحن",yo:"Nípa ROCYINTER"} as Record<string,string>)[language]}</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/achats")}><Text style={styles.ordersButtonText}>{t("myPurchasesButton")}</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/litiges")}><Text style={styles.ordersButtonText}>{t("myLitigationsButton")}</Text></Pressable>
        <Pressable style={styles.ordersButton} onPress={()=>router.push("/verification")}><Text style={styles.ordersButtonText}>{t("verificationTitle")}</Text></Pressable>
        {profile?.role==="vendeur"?<Pressable style={styles.ordersButton} onPress={()=>router.push("/ventes")}><Text style={styles.ordersButtonText}>{t("sellerOrdersTitle")}</Text></Pressable>:null}
        {profile?.role==="vendeur"?<Pressable style={styles.ordersButton} onPress={()=>router.push("/mes-produits")}><Text style={styles.ordersButtonText}>{t("sellerProductsTitle")}</Text></Pressable>:null}
        {profile?.role==="vendeur"?<Pressable style={styles.ordersButton} onPress={()=>router.push("/retraits")}><Text style={styles.ordersButtonText}>{t("withdrawalTitle")}</Text></Pressable>:null}
        {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
        <Pressable style={styles.secondary} onPress={()=>void refreshAccount().catch(()=>setError(t("genericAuthError")))}><Text style={styles.secondaryText}>{t("refreshAccount")}</Text></Pressable>
        <Pressable disabled={signingOut} style={styles.signOut} onPress={()=>void signOut()}>{signingOut?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.signOutText}>{t("signOut")}</Text>}</Pressable>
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
