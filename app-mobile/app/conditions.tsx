import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";
import { termsSections } from "../src/i18n/terms";

const NAVY = "#17243A";
const GOLD = "#D6A928";

const copy: Record<string, Record<string, string>> = {
  fr: { back:"Retour", title:"Conditions générales", intro:"Les règles essentielles pour acheter, vendre et utiliser les services ROCYINTER en toute clarté.", reference:"Texte des conditions repris de la version publiée sur le site ROCYINTER.", acceptance:"Acceptation des conditions", checkbox:"J’ai lu et j’accepte les conditions générales d’utilisation de ROCYINTER.", accept:"Accepter et continuer", accepted:"Votre acceptation est déjà enregistrée.", mustCheck:"Cochez la case pour confirmer votre acceptation.", saving:"Enregistrement de votre acceptation…", saved:"Votre acceptation a bien été enregistrée.", error:"Impossible d’enregistrer votre acceptation pour le moment. Réessayez.", signIn:"Connectez-vous pour enregistrer votre acceptation.", questionTitle:"Une question sur ces conditions ?", questionBody:"Le support peut vous aider à comprendre une règle ou une étape de commande.", contact:"Contacter le support", summaryTitle:"À retenir", summaryBody:"Vérifiez le prix, les frais et les modalités de livraison avant de confirmer une commande. Utilisez toujours le parcours ROCYINTER.", discover:"Découvrir la marketplace" },
  en: { back:"Back", title:"Terms and conditions", intro:"The essential rules for buying, selling and using ROCYINTER services clearly.", reference:"Terms reproduced from the version published on the ROCYINTER website.", acceptance:"Acceptance of the terms", checkbox:"I have read and accept ROCYINTER’s terms of use.", accept:"Accept and continue", accepted:"Your acceptance is already recorded.", mustCheck:"Tick the box to confirm your acceptance.", saving:"Saving your acceptance…", saved:"Your acceptance has been recorded.", error:"Your acceptance could not be saved. Please try again.", signIn:"Sign in to record your acceptance.", questionTitle:"Questions about these terms?", questionBody:"Our support team can help you understand a rule or an order step.", contact:"Contact support", summaryTitle:"Please remember", summaryBody:"Check the price, fees and delivery terms before confirming an order. Always use the ROCYINTER checkout process.", discover:"Explore the marketplace" },
  es: { back:"Volver", title:"Términos y condiciones", intro:"Las reglas esenciales para comprar, vender y utilizar los servicios de ROCYINTER con claridad.", reference:"Condiciones reproducidas de la versión publicada en el sitio web de ROCYINTER.", acceptance:"Aceptación de las condiciones", checkbox:"He leído y acepto las condiciones de uso de ROCYINTER.", accept:"Aceptar y continuar", accepted:"Tu aceptación ya está registrada.", mustCheck:"Marca la casilla para confirmar tu aceptación.", saving:"Guardando tu aceptación…", saved:"Tu aceptación se ha registrado correctamente.", error:"No se pudo guardar tu aceptación. Inténtalo de nuevo.", signIn:"Inicia sesión para registrar tu aceptación.", questionTitle:"¿Tienes preguntas sobre estas condiciones?", questionBody:"El equipo de soporte puede ayudarte a entender una regla o una etapa del pedido.", contact:"Contactar con soporte", summaryTitle:"Recuerda", summaryBody:"Comprueba el precio, los gastos y las condiciones de entrega antes de confirmar un pedido. Utiliza siempre el proceso de ROCYINTER.", discover:"Descubrir el marketplace" },
  pt: { back:"Voltar", title:"Termos e condições", intro:"As regras essenciais para comprar, vender e utilizar os serviços da ROCYINTER com clareza.", reference:"Condições reproduzidas da versão publicada no site da ROCYINTER.", acceptance:"Aceitação dos termos", checkbox:"Li e aceito os termos de utilização da ROCYINTER.", accept:"Aceitar e continuar", accepted:"A sua aceitação já está registada.", mustCheck:"Marque a caixa para confirmar a sua aceitação.", saving:"A guardar a sua aceitação…", saved:"A sua aceitação foi registada.", error:"Não foi possível guardar a sua aceitação. Tente novamente.", signIn:"Inicie sessão para registar a sua aceitação.", questionTitle:"Tem dúvidas sobre estes termos?", questionBody:"O suporte pode ajudar a compreender uma regra ou uma etapa da encomenda.", contact:"Contactar o suporte", summaryTitle:"A reter", summaryBody:"Verifique o preço, os custos e as condições de entrega antes de confirmar uma encomenda. Utilize sempre o processo da ROCYINTER.", discover:"Descobrir o marketplace" },
  de: { back:"Zurück", title:"Allgemeine Geschäftsbedingungen", intro:"Die wichtigsten Regeln für den Kauf, Verkauf und die Nutzung der ROCYINTER-Dienste.", reference:"Bedingungen aus der auf der ROCYINTER-Website veröffentlichten Fassung.", acceptance:"Annahme der Bedingungen", checkbox:"Ich habe die Nutzungsbedingungen von ROCYINTER gelesen und akzeptiere sie.", accept:"Akzeptieren und fortfahren", accepted:"Deine Zustimmung ist bereits gespeichert.", mustCheck:"Aktiviere das Kästchen, um deine Zustimmung zu bestätigen.", saving:"Zustimmung wird gespeichert…", saved:"Deine Zustimmung wurde gespeichert.", error:"Deine Zustimmung konnte nicht gespeichert werden. Bitte versuche es erneut.", signIn:"Melde dich an, um deine Zustimmung zu speichern.", questionTitle:"Fragen zu diesen Bedingungen?", questionBody:"Unser Support hilft dir, eine Regel oder einen Bestellschritt zu verstehen.", contact:"Support kontaktieren", summaryTitle:"Wichtig zu wissen", summaryBody:"Prüfe Preis, Gebühren und Lieferbedingungen, bevor du eine Bestellung bestätigst. Nutze immer den ROCYINTER-Bestellablauf.", discover:"Marktplatz entdecken" },
  ar: { back:"رجوع", title:"الشروط والأحكام", intro:"القواعد الأساسية للشراء والبيع واستخدام خدمات ROCYINTER بوضوح.", reference:"الشروط من النسخة المنشورة على موقع ROCYINTER.", acceptance:"الموافقة على الشروط", checkbox:"قرأت شروط استخدام ROCYINTER وأوافق عليها.", accept:"أوافق وأتابع", accepted:"تم تسجيل موافقتك بالفعل.", mustCheck:"يرجى تحديد المربع لتأكيد موافقتك.", saving:"جارٍ حفظ موافقتك…", saved:"تم تسجيل موافقتك بنجاح.", error:"تعذر حفظ موافقتك الآن. حاول مرة أخرى.", signIn:"سجّل الدخول لحفظ موافقتك.", questionTitle:"هل لديك سؤال حول هذه الشروط؟", questionBody:"يمكن لفريق الدعم مساعدتك في فهم إحدى القواعد أو خطوات الطلب.", contact:"اتصل بالدعم", summaryTitle:"تذكّر", summaryBody:"تحقق من السعر والرسوم وشروط التوصيل قبل تأكيد الطلب. استخدم دائماً مسار الطلب على ROCYINTER.", discover:"اكتشف السوق" },
  yo: { back:"Padà", title:"Àwọn òfin àti àdéhùn", intro:"Àwọn òfin pàtàkì fún ríra, títà àti lílo ROCYINTER ní kedere.", reference:"Àwọn àdéhùn láti inú ẹ̀dà tí a tẹ̀ jáde lórí ojúlé ROCYINTER.", acceptance:"Ìfọwọ́sí àwọn àdéhùn", checkbox:"Mo ti ka, mo sì gba àwọn àdéhùn lílo ROCYINTER.", accept:"Gba kí o sì tẹ̀síwájú", accepted:"A ti forúkọ ìfọwọ́sí rẹ sílẹ̀ tẹ́lẹ̀.", mustCheck:"Samisi àpótí náà láti jẹ́rìí ìfọwọ́sí rẹ.", saving:"A ń fi ìfọwọ́sí rẹ pamọ́…", saved:"A ti forúkọ ìfọwọ́sí rẹ sílẹ̀.", error:"A kò lè fi ìfọwọ́sí rẹ pamọ́ báyìí. Gbìyànjú lẹ́ẹ̀kansi.", signIn:"Wọlé kí a lè forúkọ ìfọwọ́sí rẹ sílẹ̀." }
};

  { title:"1. Rôle de la plateforme", body:"ROCYINTER met en relation des acheteurs et des vendeurs et propose un parcours de commande avec paiement sécurisé et suivi de livraison. Le vendeur reste responsable de la conformité, de la description, de la disponibilité et de la qualité des articles proposés. L’acheteur doit vérifier les informations de sa commande avant de la confirmer." },
  { title:"2. Commission sur les ventes", body:"La commission ROCYINTER est calculée selon le montant total de la commande. Jusqu’à 500 000 XOF : 8,5 % de commission et 91,5 % pour le vendeur. De 500 001 à 2 000 000 XOF : 7,5 % et 92,5 % pour le vendeur. Au-delà de 2 000 000 XOF : 6,5 % et 93,5 % pour le vendeur. La commission applicable est affichée dans le parcours de commande et déduite du montant revenant au vendeur." },
  { title:"3. Publication et abonnement PRO", body:"Offre gratuite : jusqu’à 5 produits publiés simultanément. La publication dans cette limite est gratuite. Offre PRO : 2 000 XOF par mois, publication sans la limite de l’offre gratuite, badge PRO, mise en avant sur l’accueil et un boost offert par mois." },
  { title:"4. Mise en avant des produits", body:"Un boost payant coûte 500 XOF pour une durée de 7 jours. Les vendeurs PRO disposent d’un boost offert par mois, selon les conditions de leur abonnement." },
  { title:"5. Paiement, livraison et protection des fonds", body:"L’acheteur passe commande et effectue le paiement via le parcours proposé sur ROCYINTER. Les fonds sont conservés dans le circuit de paiement sécurisé pendant le traitement de la commande. Le vendeur expédie l’article et les informations de suivi sont mises à jour dans la commande. À réception, l’acheteur peut enregistrer sa confirmation de réception dans son espace. Cette confirmation ne libère pas automatiquement les fonds. Le déblocage suit une validation administrative et les contrôles prévus par ROCYINTER. En cas de problème, signale-le depuis la commande et ouvre un litige avant toute démarche de paiement en dehors de la plateforme. Le crédit vendeur intervient après les contrôles prévus, notamment le délai de sécurité de 48 heures suivant la confirmation de réception et l’absence de litige ouvert." },
  { title:"6. Livraison et réception", body:"Les modes, frais et délais de livraison dépendent du produit, du vendeur, du pays et de la destination. Les informations disponibles doivent être vérifiées avant le paiement." },
  { title:"7. Retraits et vérification du compte", body:"Pour demander un retrait, le vendeur doit disposer d’un compte éligible, d’une adresse e-mail vérifiée, d’une identité validée et d’un numéro de téléphone vérifié manuellement par ROCYINTER. Le montant minimum et les informations de traitement applicables sont indiqués dans l’espace de retrait avant la validation de la demande." },
  { title:"8. Données personnelles", body:"ROCYINTER traite les informations nécessaires à la gestion des comptes, des commandes, des paiements, de la livraison, de la prévention des abus et des vérifications requises. Les accès aux données sont limités aux besoins du service et aux personnes habilitées. Les documents d’identité sont utilisés pour les vérifications prévues par la plateforme. ROCYINTER ne vend pas les données personnelles des utilisateurs. Toute demande relative à tes données ou à ton compte peut être adressée au support. Certaines informations peuvent devoir être conservées pour respecter les obligations applicables ou traiter un litige. Responsable de la plateforme : ROCYINTER, Cotonou, Bénin." },
  { title:"9. Règles d’utilisation", body:"Il est interdit de proposer des produits illicites, volés, contrefaits ou dangereux, de tromper les utilisateurs, de contourner le paiement sécurisé ou d’utiliser la plateforme à des fins frauduleuses. Les coordonnées et liens de contact ne doivent pas être utilisés dans les échanges pour détourner une transaction de son parcours sécurisé. En cas de manquement, ROCYINTER peut limiter ou suspendre l’accès au compte après examen, dans le respect des règles applicables et du traitement des opérations en cours." }
];

export default function ConditionsScreen() {
  const router = useRouter();
  const { user, loading: authLoading, refreshAccount } = useAuth();
  const { language } = useTranslation();
  const text = copy[language] || copy.fr;
  const sections = termsSections[language] || termsSections.fr;
  const [checked, setChecked] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const loadAcceptance = useCallback(async () => {
    if (!user) { setAccepted(false); setLoading(false); return; }
    setLoading(true);
    const { data, error } = await supabase.from("profils").select("conditions_acceptees").eq("id", user.id).maybeSingle();
    if (error) setMessage(text.error);
    else setAccepted(data?.conditions_acceptees === true);
    setLoading(false);
  }, [user?.id, text.error]);

  useEffect(() => { if (!authLoading) void loadAcceptance(); }, [authLoading, loadAcceptance]);

  async function acceptTerms() {
    setMessage("");
    if (!checked) { setMessage(text.mustCheck); return; }
    if (!user) { setMessage(text.signIn); router.push("/connexion"); return; }
    setSaving(true);
    try {
      const { data, error } = await supabase.from("profils").update({ conditions_acceptees: true }).eq("id", user.id).select("id").maybeSingle();
      if (error || !data) throw error || new Error("acceptance_not_confirmed");
      setAccepted(true);
      setMessage(text.saved);
      await refreshAccount().catch(() => undefined);
    } catch {
      setMessage(text.error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ {text.back}</Text></Pressable>
        <Text style={styles.brand}>ROCYINTER</Text>
        <View style={{ width: 48 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>ROCYINTER · BÉNIN</Text>
        <Text style={styles.title}>{text.title}</Text>
        <Text style={styles.intro}>{text.intro}</Text>
        <View style={styles.note}><Text style={styles.noteText}>{text.reference}</Text></View>
        {sections.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <Text style={styles.sectionBody}>{section.body}</Text>
          </View>
        ))}
        <View style={styles.sideCard}>
          <Text style={styles.sideTitle}>{text.questionTitle}</Text>
          <Text style={styles.sectionBody}>{text.questionBody}</Text>
          <Pressable style={styles.sideButton} onPress={() => router.push("/contact")}><Text style={styles.sideButtonText}>{text.contact}</Text></Pressable>
        </View>
        <View style={styles.sideCard}>
          <Text style={styles.sideTitle}>{text.summaryTitle}</Text>
          <Text style={styles.sectionBody}>{text.summaryBody}</Text>
          <Pressable style={styles.sideButton} onPress={() => router.push("/")}><Text style={styles.sideButtonText}>{text.discover}</Text></Pressable>
        </View>
        <View style={styles.acceptCard}>
          <Text style={styles.acceptTitle}>{text.acceptance}</Text>
          {accepted ? <Text style={styles.accepted}>{text.accepted}</Text> : (
            <>
              <Pressable style={styles.checkRow} onPress={() => setChecked((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked }}>
                <View style={[styles.checkbox, checked && styles.checkboxChecked]}>{checked ? <Text style={styles.checkmark}>✓</Text> : null}</View>
                <Text style={styles.checkText}>{text.checkbox}</Text>
              </Pressable>
              <Pressable disabled={saving || loading} style={[styles.button, (saving || loading) && styles.disabled]} onPress={() => void acceptTerms()}>
                {saving ? <ActivityIndicator color={NAVY} /> : <Text style={styles.buttonText}>{text.accept}</Text>}
              </Pressable>
            </>
          )}
          {loading ? <ActivityIndicator color={GOLD} style={{ marginTop: 12 }} /> : null}
          {!!message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:"#F7F5EF"},
  header:{height:60,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#E3E7EC",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},
  content:{padding:18,paddingBottom:36},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},
  title:{color:NAVY,fontSize:26,fontWeight:"900",marginTop:8},intro:{color:"#536273",fontSize:14,lineHeight:21,marginTop:8,marginBottom:14},
  note:{backgroundColor:"#F8F0D9",borderWidth:1,borderColor:"#E8D7A5",borderRadius:12,padding:12,marginBottom:12},noteText:{color:"#654D12",fontSize:12,lineHeight:18},
  section:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E3E7EC",borderRadius:14,padding:15,marginBottom:10},
  sectionTitle:{color:NAVY,fontSize:15,fontWeight:"800",marginBottom:8},sectionBody:{color:"#536273",fontSize:13,lineHeight:20},
  sideCard:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E3E7EC",borderRadius:14,padding:15,marginBottom:10},
  sideTitle:{color:NAVY,fontSize:15,fontWeight:"800",marginBottom:8},
  sideButton:{alignSelf:"flex-start",minHeight:38,justifyContent:"center",paddingHorizontal:12,marginTop:10,borderRadius:9,backgroundColor:"#F8F0D9"},
  sideButtonText:{color:"#654D12",fontSize:12,fontWeight:"800"},
  acceptCard:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#D6A928",borderRadius:15,padding:16,marginTop:8},
  acceptTitle:{color:NAVY,fontSize:16,fontWeight:"900",marginBottom:12},checkRow:{flexDirection:"row",alignItems:"flex-start",gap:10},
  checkbox:{width:22,height:22,borderWidth:1.5,borderColor:"#A7AFBA",borderRadius:6,alignItems:"center",justifyContent:"center"},
  checkboxChecked:{backgroundColor:GOLD,borderColor:GOLD},checkmark:{color:NAVY,fontSize:15,fontWeight:"900"},
  checkText:{flex:1,color:NAVY,fontSize:13,lineHeight:19},button:{minHeight:46,backgroundColor:GOLD,borderRadius:11,alignItems:"center",justifyContent:"center",padding:12,marginTop:14},
  buttonText:{color:NAVY,fontSize:13,fontWeight:"900"},disabled:{opacity:0.55},accepted:{color:"#167A49",fontSize:13,fontWeight:"700",lineHeight:19},
  message:{color:"#A02A2A",fontSize:12,lineHeight:18,marginTop:10}
});
