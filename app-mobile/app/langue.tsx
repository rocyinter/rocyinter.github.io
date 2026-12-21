import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { LANGUAGES, Language, useTranslation } from "../src/i18n";

const NAVY="#17243A";
const GOLD="#E6B800";

export default function LanguageScreen() {
  const router=useRouter();
  const { language, setLanguage, t }=useTranslation();

  async function choose(code: Language) {
    await setLanguage(code);
    router.back();
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ {t("back")}</Text></Pressable>
        <Text style={styles.brand}>ROCYINTER</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>{t("language")}</Text>
        <Text style={styles.subtitle}>{t("chooseLanguage")}</Text>
        {LANGUAGES.map(item=>(
          <Pressable key={item.code} onPress={()=>void choose(item.code)} style={[styles.option,language===item.code&&styles.selected]}>
            <View><Text style={styles.native}>{item.native}</Text><Text style={styles.label}>{item.label}</Text></View>
            {language===item.code?<Text style={styles.check}>✓</Text>:null}
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:"#F7F8FA"},
  header:{height:62,paddingHorizontal:20,flexDirection:"row",alignItems:"center",justifyContent:"space-between",backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3"},
  back:{color:NAVY,fontSize:14,fontWeight:"600"},brand:{color:GOLD,fontSize:19,fontWeight:"900",letterSpacing:1},
  body:{padding:22},title:{color:NAVY,fontSize:24,fontWeight:"800"},subtitle:{color:"#687386",fontSize:13,marginTop:7,marginBottom:20},
  option:{minHeight:66,paddingHorizontal:16,paddingVertical:12,backgroundColor:"#FFFFFF",borderRadius:14,borderWidth:1,borderColor:"#E7EAF0",marginBottom:10,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  selected:{borderColor:"#B38E00",backgroundColor:"#FFFCF1"},native:{color:NAVY,fontSize:15,fontWeight:"700"},label:{color:"#7A8493",fontSize:11,marginTop:3},check:{color:"#927400",fontSize:20,fontWeight:"800"}
});
