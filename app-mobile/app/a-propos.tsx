import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "../src/i18n";

const NAVY = "#17243A";
const GOLD = "#E6B800";

const copy = {
  fr: { title:"À propos de ROCYINTER", eyebrow:"NOTRE PLATEFORME", intro:"Le commerce, sans frontières.", body:"ROCYINTER est une marketplace pensée pour rapprocher les acheteurs et les vendeurs et faciliter les échanges commerciaux, au-delà des frontières.", mission:"Notre rubrique À propos sera enrichie prochainement avec la présentation de notre histoire, de notre mission, de nos engagements et de notre fonctionnement.", status:"Contenu en préparation", back:"Retour", contact:"Nous contacter" },
  en: { title:"About ROCYINTER", eyebrow:"OUR PLATFORM", intro:"Trade without borders.", body:"ROCYINTER is a marketplace designed to connect buyers and sellers and make trade easier across borders.", mission:"This About section will be expanded with our story, mission, commitments and how the platform works.", status:"More information coming soon", back:"Back", contact:"Contact us" },
  es: { title:"Acerca de ROCYINTER", eyebrow:"NUESTRA PLATAFORMA", intro:"El comercio, sin fronteras.", body:"ROCYINTER es un marketplace diseñado para conectar compradores y vendedores y facilitar el comercio más allá de las fronteras.", mission:"Esta sección se ampliará próximamente con nuestra historia, misión, compromisos y funcionamiento.", status:"Contenido en preparación", back:"Volver", contact:"Contáctenos" },
  pt: { title:"Sobre a ROCYINTER", eyebrow:"A NOSSA PLATAFORMA", intro:"O comércio, sem fronteiras.", body:"A ROCYINTER é um marketplace criado para aproximar compradores e vendedores e facilitar o comércio além-fronteiras.", mission:"Esta secção será enriquecida com a nossa história, missão, compromissos e funcionamento.", status:"Conteúdo em preparação", back:"Voltar", contact:"Contactar" },
  de: { title:"Über ROCYINTER", eyebrow:"UNSERE PLATTFORM", intro:"Handel ohne Grenzen.", body:"ROCYINTER ist ein Marktplatz, der Käufer und Verkäufer zusammenbringt und den grenzüberschreitenden Handel erleichtert.", mission:"Dieser Bereich wird später um unsere Geschichte, Mission, Verpflichtungen und Funktionsweise ergänzt.", status:"Inhalt in Vorbereitung", back:"Zurück", contact:"Kontakt" },
  ar: { title:"من نحن — ROCYINTER", eyebrow:"منصتنا", intro:"تجارة بلا حدود.", body:"ROCYINTER سوق إلكتروني يهدف إلى ربط المشترين بالبائعين وتسهيل التبادل التجاري عبر الحدود.", mission:"سيتم إثراء هذا القسم لاحقاً بقصتنا ورسالتنا والتزاماتنا وطريقة عمل المنصة.", status:"المحتوى قيد الإعداد", back:"رجوع", contact:"اتصل بنا" },
  yo: { title:"Nípa ROCYINTER", eyebrow:"PẸ̀LÚ WA", intro:"Ìṣòwò láìsí ààlà.", body:"ROCYINTER jẹ́ ọjà orí ayélujára tó ń so àwọn olùrà pọ̀ mọ́ àwọn olùtajà, tó sì ń mú kí ìṣòwò rọrùn láàárín àwọn orílẹ̀-èdè.", mission:"A ó fi ìtàn wa, iṣẹ́ wa, ìlérí wa àti bí pẹpẹ náà ṣe ń ṣiṣẹ́ kún apá yìí láìpẹ́.", status:"A ń pèsè àlàyé sí i", back:"Padà", contact:"Kàn sí wa" }
} as const;

export default function AboutScreen() {
  const router = useRouter();
  const { language } = useTranslation();
  const c = copy[language] || copy.fr;
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ {c.back}</Text></Pressable>
        <Text style={styles.brand}>ROCYINTER</Text>
        <View style={styles.spacer}/>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>{c.eyebrow}</Text>
          <Text style={styles.title}>{c.title}</Text>
          <Text style={styles.intro}>{c.intro}</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{c.intro}</Text>
          <Text style={styles.body}>{c.body}</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.status}>{c.status}</Text>
          <Text style={styles.body}>{c.mission}</Text>
        </View>
        <Pressable style={styles.contact} onPress={() => router.push("/contact")}><Text style={styles.contactText}>{c.contact}</Text></Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:"#F7F5EF"},
  header:{minHeight:58,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#E5E9EF",paddingHorizontal:18,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:NAVY,fontSize:17,fontWeight:"900",letterSpacing:1},spacer:{width:42},
  content:{padding:18,gap:14},
  hero:{backgroundColor:NAVY,borderRadius:20,padding:24,gap:10},
  eyebrow:{color:GOLD,fontSize:11,fontWeight:"800",letterSpacing:1.4},
  title:{color:"#FFFFFF",fontSize:26,fontWeight:"900",lineHeight:32},
  intro:{color:"#F4E6B2",fontSize:17,fontWeight:"700",lineHeight:24},
  card:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E3E7EC",borderRadius:17,padding:20,gap:10},
  cardTitle:{color:NAVY,fontSize:17,fontWeight:"800"},body:{color:"#536273",fontSize:14,lineHeight:23},
  status:{color:"#8A6810",fontSize:12,fontWeight:"800"},
  contact:{backgroundColor:GOLD,borderRadius:12,minHeight:48,alignItems:"center",justifyContent:"center",padding:12},
  contactText:{color:NAVY,fontSize:14,fontWeight:"800"}
});
