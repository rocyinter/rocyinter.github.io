import { useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { supabase } from "../src/lib/supabase";
import { useTranslation } from "../src/i18n";

const NAVY = "#17243A";
const GOLD = "#E6B800";

export default function SignUpScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const [role, setRole] = useState<"acheteur" | "vendeur">("vendeur");
  const [sellerType, setSellerType] = useState<"particulier" | "entreprise">("particulier");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("Bénin");
  const [city, setCity] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [company, setCompany] = useState({ nom_entreprise:"", pays_entreprise:"", ville_entreprise:"", telephone_entreprise:"", email_entreprise:"", ifu_entreprise:"", rccm_entreprise:"", gerant_prenom:"", gerant_nom:"", adresse_entreprise:"" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const setCompanyField = (key: keyof typeof company, value: string) => setCompany(old => ({ ...old, [key]: value }));
  const updateField = (label: string, value: string, key: keyof typeof company) => (
    <><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={v => setCompanyField(key,v)} style={styles.input} placeholder={label} /></>
  );

  async function register() {
    setError("");
    const isBusiness = role === "vendeur" && sellerType === "entreprise";
    const accountName = isBusiness ? (company.gerant_prenom + " " + company.gerant_nom).trim() : name.trim();
    let normalizedPhone = phone.trim().startsWith("+") ? "+" + phone.trim().replace(/\D/g,"") : "+229" + phone.trim().replace(/\D/g,"");
    if (normalizedPhone.startsWith("+229")) {
      let national = normalizedPhone.slice(4);
      if (national.length === 8) national = "01" + national;
      else if (national.length === 9 && national.startsWith("1")) national = "0" + national;
      normalizedPhone = "+229" + national;
    }
    if (!accountName || !city.trim() || !country.trim() || normalizedPhone.replace(/\D/g,"").length < 8 || normalizedPhone.replace(/\D/g,"").length > 15) {
      setError("Vérifiez votre nom, votre téléphone, votre pays et votre ville.");
      return;
    }
    if (normalizedPhone.startsWith("+229") && !/^\+22901\d{8}$/.test(normalizedPhone)) {
      setError("Le numéro béninois doit comporter 10 chiffres, par exemple 0191478460.");
      return;
    }
    if (password.length < 8 || password !== confirm) {
      setError(password.length < 8 ? "Le mot de passe doit contenir au moins 8 caractères." : "Les deux mots de passe ne correspondent pas.");
      return;
    }
    if (!accepted) { setError("Vous devez accepter les Conditions générales d’utilisation."); return; }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Adresse e-mail invalide."); return; }
    if (isBusiness && Object.values(company).some(v => !v.trim())) { setError("Tous les champs de l’entreprise sont obligatoires."); return; }
    if (isBusiness && (!/^\+[0-9]{8,15}$/.test(company.telephone_entreprise) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(company.email_entreprise))) { setError("Vérifiez le téléphone et l’e-mail de l’entreprise."); return; }

    setBusy(true);
    try {
      const metadata = { nom_complet:accountName, nom:accountName, telephone:normalizedPhone, role, pays:country.trim(), ville:city.trim(), conditions_acceptees:true, type_vendeur:isBusiness ? "entreprise" : "particulier", ...(isBusiness ? company : {}) };
      if (email.trim()) {
        const emailRedirectTo = Linking.createURL("auth/callback", { queryParams: { flow: "confirmation" } });
        const { data, error: authError } = await supabase.auth.signUp({ email:email.trim().toLowerCase(), password, options:{ data:metadata, emailRedirectTo } });
        if (authError) throw authError;
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error("Compte existant");
      } else {
        const { data, error: fnError } = await supabase.functions.invoke("rocy-inscrire-telephone", { body:{ telephone:normalizedPhone, password, nom:accountName, role, pays:country.trim(), ville:city.trim(), conditions_acceptees:true, type_vendeur:isBusiness ? "entreprise" : "particulier", ...(isBusiness ? company : {}) } });
        if (fnError || data?.success !== true || !data?.user_id) throw new Error("Inscription impossible");
      }
      Alert.alert("Compte créé", email.trim() ? "Si une confirmation est demandée, ouvrez le lien reçu sur cet appareil pour terminer l’activation de votre compte." : "Vous pouvez maintenant vous connecter avec votre téléphone et votre mot de passe.", [{ text:"Continuer", onPress:() => router.replace("/connexion") }]);
    } catch {
      setError(t("genericAuthError"));
    } finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.top}><Pressable onPress={() => router.back()}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><Pressable onPress={() => router.push("/langue")} style={styles.languageButton}><Text style={styles.languageButtonText}>{language.toUpperCase()}</Text></Pressable></View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={styles.eyebrow}>BIENVENUE</Text><Text style={styles.title}>{t("createTitle")}</Text><Text style={styles.sub}>{t("createSubtitle")}</Text>
          <Text style={styles.label}>{t("iWant")}</Text><View style={styles.row}>
            <Choice title={t("sell")} active={role === "vendeur"} onPress={() => setRole("vendeur")} />
            <Choice title={t("buy")} active={role === "acheteur"} onPress={() => { setRole("acheteur"); setSellerType("particulier"); }} />
          </View>
          {role === "vendeur" ? <><Text style={styles.label}>{t("sellerType")}</Text><View style={styles.row}>
            <Choice title={t("individual")} active={sellerType === "particulier"} onPress={() => setSellerType("particulier")} />
            <Choice title={t("company")} active={sellerType === "entreprise"} onPress={() => setSellerType("entreprise")} />
          </View></> : null}
          {role === "vendeur" && sellerType === "entreprise" ? <View style={styles.panel}>
            <Text style={styles.panelTitle}>{t("companyInfo")}</Text>
            <Text style={styles.helper}>Les justificatifs IFU et RCCM seront déposés de manière privée depuis le profil après connexion.</Text>
            {updateField("Nom légal",company.nom_entreprise,"nom_entreprise")}
            {updateField("Pays",company.pays_entreprise,"pays_entreprise")}
            {updateField("Ville",company.ville_entreprise,"ville_entreprise")}
            {updateField("Téléphone international (+...)",company.telephone_entreprise,"telephone_entreprise")}
            {updateField("E-mail professionnel",company.email_entreprise,"email_entreprise")}
            {updateField("IFU",company.ifu_entreprise,"ifu_entreprise")}
            {updateField("RCCM",company.rccm_entreprise,"rccm_entreprise")}
            {updateField("Prénom du responsable",company.gerant_prenom,"gerant_prenom")}
            {updateField("Nom du responsable",company.gerant_nom,"gerant_nom")}
            {updateField("Adresse professionnelle",company.adresse_entreprise,"adresse_entreprise")}
          </View> : null}
          {!(role === "vendeur" && sellerType === "entreprise") ? <Field label={t("name")} value={name} onChangeText={setName} /> : null}
          <Field label={t("phone") + " (+229...)"} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Field label={t("optionalEmail")} value={email} onChangeText={setEmail} keyboardType="email-address" />
          <Text style={styles.helper}>Vous pouvez vous inscrire avec votre téléphone seul et ajouter votre véritable e-mail plus tard depuis votre profil.</Text>
          <Field label={t("country")} value={country} onChangeText={setCountry} />
          <Field label={t("city")} value={city} onChangeText={setCity} />
          <Field label="Mot de passe (8 caractères minimum)" value={password} onChangeText={setPassword} secureTextEntry />
          <Field label={t("confirmPassword")} value={confirm} onChangeText={setConfirm} secureTextEntry />
          <View style={styles.terms}><Switch value={accepted} onValueChange={setAccepted} trackColor={{ true:GOLD }} /><Pressable onPress={() => router.push("/conditions")}><Text style={styles.helper}>{t("acceptTerms")} · {t("conditionsLink")}</Text></Pressable></View>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Pressable disabled={busy} onPress={() => void register()} style={styles.submit}>{busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>{t("createAction")}</Text>}</Pressable>
          <Pressable onPress={() => router.push("/connexion")} style={styles.link}><Text style={styles.linkText}>{t("alreadyAccount")}</Text></Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Choice({ title, active, onPress }: { title:string; active:boolean; onPress:() => void }) {
  return <Pressable onPress={onPress} style={[styles.choice,active && styles.choiceOn]}><Text style={styles.choiceText}>{title}</Text></Pressable>;
}
function Field({ label,value,onChangeText,keyboardType,secureTextEntry }: { label:string;value:string;onChangeText:(v:string)=>void;keyboardType?:"default"|"email-address"|"phone-pad";secureTextEntry?:boolean }) {
  return <><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={label} placeholderTextColor="#929BA8" style={styles.input} keyboardType={keyboardType ?? "default"} autoCapitalize="none" secureTextEntry={secureTextEntry} /></>;
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:"#FFFFFF"},flex:{flex:1},top:{minHeight:60,paddingHorizontal:20,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:"#EEF0F3"},back:{color:NAVY,fontSize:14,fontWeight:"600"},brand:{color:GOLD,fontSize:19,fontWeight:"900"},languageButton:{borderWidth:1,borderColor:"#E5E9EF",borderRadius:10,paddingHorizontal:9,paddingVertical:7},languageButtonText:{color:NAVY,fontSize:10,fontWeight:"800"},
  body:{paddingHorizontal:22,paddingTop:24,paddingBottom:42},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.3},title:{color:NAVY,fontSize:26,fontWeight:"800",marginTop:8},sub:{color:"#687386",fontSize:13,marginTop:7,marginBottom:14},
  label:{color:NAVY,fontSize:13,fontWeight:"700",marginTop:15,marginBottom:7},input:{minHeight:48,borderRadius:12,borderWidth:1,borderColor:"#E3E7ED",paddingHorizontal:13,color:NAVY,fontSize:14,backgroundColor:"#FFFFFF"},row:{flexDirection:"row",gap:10},choice:{flex:1,minHeight:46,borderWidth:1,borderColor:"#E3E7ED",borderRadius:12,alignItems:"center",justifyContent:"center"},choiceOn:{borderColor:"#347C83",backgroundColor:"#EDF3F7"},choiceText:{color:NAVY,fontSize:13,fontWeight:"700"},
  panel:{marginTop:16,padding:14,borderRadius:14,backgroundColor:"#FBF6E8",borderWidth:1,borderColor:"#E9D9A8"},panelTitle:{color:NAVY,fontSize:14,fontWeight:"800"},helper:{color:"#687386",fontSize:11,lineHeight:17,marginTop:8},terms:{flexDirection:"row",alignItems:"center",gap:10,marginTop:18},error:{color:"#B42318",fontSize:12,lineHeight:18,marginTop:14},submit:{minHeight:52,backgroundColor:NAVY,borderRadius:14,alignItems:"center",justifyContent:"center",marginTop:22},submitText:{color:"#FFFFFF",fontSize:14,fontWeight:"800"},link:{alignItems:"center",paddingVertical:18},linkText:{color:"#123B5D",fontSize:12,fontWeight:"700"}
});
