import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A";
const GOLD="#D6A928";

const copy:Record<string,{title:string;eyebrow:string;hero:string;platformTitle:string;platformBody:string;historyTitle:string;historyBody:string;status:string;back:string;discover:string;contact:string}>={
 fr:{title:"À propos de ROCYINTER",eyebrow:"NOTRE PLATEFORME",hero:"Le commerce, sans frontières. ROCYINTER est une marketplace conçue pour rapprocher les acheteurs et les vendeurs et faciliter les échanges commerciaux au-delà des frontières.",platformTitle:"Notre plateforme",platformBody:"Un espace commun pour découvrir des articles, entrer en relation avec des vendeurs et réaliser des achats dans un cadre organisé.",historyTitle:"Notre histoire et notre mission",historyBody:"Cette rubrique sera complétée progressivement avec l’histoire de ROCYINTER, sa mission, ses engagements, son fonctionnement et les informations institutionnelles.",status:"Contenu en préparation",back:"Retour",discover:"Découvrir la marketplace",contact:"Nous contacter"},
 en:{title:"About ROCYINTER",eyebrow:"OUR PLATFORM",hero:"Trade without borders. ROCYINTER is a marketplace designed to connect buyers and sellers and make commercial exchanges easier across borders.",platformTitle:"Our platform",platformBody:"A shared space to discover products, connect with sellers and make purchases within an organized framework.",historyTitle:"Our history and mission",historyBody:"This section will be progressively expanded with ROCYINTER’s history, mission, commitments, how it works and institutional information.",status:"Content in preparation",back:"Back",discover:"Explore the marketplace",contact:"Contact us"},
 es:{title:"Acerca de ROCYINTER",eyebrow:"NUESTRA PLATAFORMA",hero:"El comercio, sin fronteras. ROCYINTER es un marketplace diseñado para acercar a compradores y vendedores y facilitar los intercambios comerciales más allá de las fronteras.",platformTitle:"Nuestra plataforma",platformBody:"Un espacio común para descubrir productos, ponerse en contacto con vendedores y realizar compras en un entorno organizado.",historyTitle:"Nuestra historia y misión",historyBody:"Esta sección se completará progresivamente con la historia de ROCYINTER, su misión, sus compromisos, su funcionamiento y la información institucional.",status:"Contenido en preparación",back:"Volver",discover:"Descubrir el marketplace",contact:"Contactarnos"},
 pt:{title:"Sobre a ROCYINTER",eyebrow:"A NOSSA PLATAFORMA",hero:"O comércio, sem fronteiras. A ROCYINTER é um marketplace concebido para aproximar compradores e vendedores e facilitar as trocas comerciais além-fronteiras.",platformTitle:"A nossa plataforma",platformBody:"Um espaço comum para descobrir artigos, contactar vendedores e realizar compras num ambiente organizado.",historyTitle:"A nossa história e missão",historyBody:"Esta secção será progressivamente enriquecida com a história da ROCYINTER, a sua missão, os seus compromissos, o seu funcionamento e as informações institucionais.",status:"Conteúdo em preparação",back:"Voltar",discover:"Descobrir o marketplace",contact:"Contactar"},
 de:{title:"Über ROCYINTER",eyebrow:"UNSERE PLATTFORM",hero:"Handel ohne Grenzen. ROCYINTER ist ein Marktplatz, der Käufer und Verkäufer zusammenbringt und den grenzüberschreitenden Handel erleichtert.",platformTitle:"Unsere Plattform",platformBody:"Ein gemeinsamer Ort, um Produkte zu entdecken, mit Verkäufern in Kontakt zu treten und Einkäufe in einem geordneten Rahmen zu tätigen.",historyTitle:"Unsere Geschichte und Mission",historyBody:"Dieser Bereich wird schrittweise um die Geschichte von ROCYINTER, seine Mission, Verpflichtungen, Funktionsweise und institutionelle Informationen ergänzt.",status:"Inhalt in Vorbereitung",back:"Zurück",discover:"Marktplatz entdecken",contact:"Kontakt"},
 ar:{title:"من نحن — ROCYINTER",eyebrow:"منصتنا",hero:"التجارة بلا حدود. ROCYINTER سوق إلكتروني صُمم لربط المشترين بالبائعين وتسهيل التبادل التجاري عبر الحدود.",platformTitle:"منصتنا",platformBody:"مساحة مشتركة لاكتشاف المنتجات والتواصل مع البائعين وإتمام عمليات الشراء ضمن إطار منظم.",historyTitle:"قصتنا ورسالتنا",historyBody:"سيُستكمل هذا القسم تدريجياً بتاريخ ROCYINTER ورسالتها والتزاماتها وطريقة عملها والمعلومات المؤسسية.",status:"المحتوى قيد الإعداد",back:"رجوع",discover:"اكتشف السوق",contact:"اتصل بنا"},
 yo:{title:"Nípa ROCYINTER",eyebrow:"PẸ̀LÚ WA",hero:"Ìṣòwò láìsí ààlà. ROCYINTER jẹ́ ọjà orí ayélujára tí a ṣe láti so àwọn olùrà pọ̀ mọ́ àwọn olùtajà, kí ìṣòwò kọjá ààlà sì rọrùn.",platformTitle:"Pẹpẹ wa",platformBody:"Ibi kan ṣoṣo láti ṣàwárí ọjà, bá àwọn olùtajà sọ̀rọ̀, àti ra nǹkan ní ọ̀nà tó ṣètò.",historyTitle:"Ìtàn wa àti iṣẹ́ wa",historyBody:"A ó fi ìtàn ROCYINTER, iṣẹ́ rẹ̀, àwọn ìlérí rẹ̀, bí ó ṣe ń ṣiṣẹ́ àti àlàyé ilé-iṣẹ́ kún apá yìí díẹ̀díẹ̀.",status:"A ń pèsè àlàyé sí i",back:"Padà",discover:"Wo ọjà",contact:"Kàn sí wa"}
};

export default function AboutScreen(){
 const router=useRouter();
 const {language}=useTranslation();
 const c=copy[language]||copy.fr;
 const rtl=language==="ar";
 return(
  <SafeAreaView style={styles.safe}>
   <View style={[styles.header,rtl&&styles.rtlHeader]}>
    <Pressable onPress={()=>router.back()}><Text style={[styles.back,rtl&&styles.rtlText]}>‹ {c.back}</Text></Pressable>
    <Text style={styles.brand}>ROCYINTER</Text>
    <View style={styles.spacer}/>
   </View>
   <ScrollView contentContainerStyle={styles.content}>
    <View style={styles.hero}>
     <Text style={[styles.eyebrow,rtl&&styles.rtlText]}>{c.eyebrow}</Text>
     <Text style={[styles.title,rtl&&styles.rtlText]}>{c.title}</Text>
     <Text style={[styles.intro,rtl&&styles.rtlText]}>{c.hero}</Text>
    </View>
    <View style={styles.grid}>
     <View style={styles.card}>
      <Text style={[styles.cardTitle,rtl&&styles.rtlText]}>{c.platformTitle}</Text>
      <Text style={[styles.body,rtl&&styles.rtlText]}>{c.platformBody}</Text>
     </View>
     <View style={styles.card}>
      <Text style={[styles.status,rtl&&styles.rtlText]}>{c.status}</Text>
      <Text style={[styles.cardTitle,rtl&&styles.rtlText]}>{c.historyTitle}</Text>
      <Text style={[styles.body,rtl&&styles.rtlText]}>{c.historyBody}</Text>
     </View>
    </View>
    <View style={[styles.actions,rtl&&styles.rtlActions]}>
     <Pressable style={styles.primary} onPress={()=>router.push("/")}><Text style={[styles.primaryText,rtl&&styles.rtlText]}>{c.discover}</Text></Pressable>
     <Pressable style={styles.secondary} onPress={()=>router.push("/contact")}><Text style={[styles.secondaryText,rtl&&styles.rtlText]}>{c.contact}</Text></Pressable>
    </View>
   </ScrollView>
  </SafeAreaView>
 );
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F5EF"},rtlText:{textAlign:"right",writingDirection:"rtl"},rtlHeader:{flexDirection:"row-reverse"},rtlActions:{flexDirection:"row-reverse"},
 header:{minHeight:58,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#E5E9EF",paddingHorizontal:18,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:NAVY,fontSize:17,fontWeight:"900",letterSpacing:1},spacer:{width:42},
 content:{padding:18,gap:14},
 hero:{backgroundColor:NAVY,borderRadius:20,padding:24,gap:10},
 eyebrow:{color:GOLD,fontSize:11,fontWeight:"800",letterSpacing:1.4},
 title:{color:"#FFFFFF",fontSize:26,fontWeight:"900",lineHeight:32},
 intro:{color:"#E1E7EF",fontSize:14,lineHeight:23},
 grid:{gap:14},
 card:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E3E7EC",borderRadius:17,padding:20,gap:10},
 cardTitle:{color:NAVY,fontSize:17,fontWeight:"800"},body:{color:"#536273",fontSize:14,lineHeight:23},
 status:{alignSelf:"flex-start",color:"#654D12",backgroundColor:"#F8F0D9",fontSize:11,fontWeight:"800",paddingHorizontal:10,paddingVertical:6,borderRadius:20},
 actions:{flexDirection:"row",flexWrap:"wrap",gap:10},
 primary:{flex:1,minWidth:150,backgroundColor:GOLD,borderRadius:12,minHeight:46,alignItems:"center",justifyContent:"center",padding:12},
 primaryText:{color:NAVY,fontSize:13,fontWeight:"800"},
 secondary:{flex:1,minWidth:130,borderWidth:1,borderColor:"#D8DEE7",backgroundColor:"#FFFFFF",borderRadius:12,minHeight:46,alignItems:"center",justifyContent:"center",padding:12},
 secondaryText:{color:NAVY,fontSize:13,fontWeight:"800"}
});
