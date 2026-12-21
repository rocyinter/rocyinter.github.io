import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CURRENCIES, useCurrency } from "../lib/currency";
import { useTranslation } from "../i18n";

const NAVY = "#17243A";
const GOLD = "#E6B800";

export function CurrencySelector() {
  const { currency, setCurrency, rateSource, rateDate } = useCurrency();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rateStatus = currency === "XOF" ? t("currencyBase") : rateSource === "live" ? t("currencyLive") + (rateDate ? " · " + rateDate : "") : rateSource === "cache" ? t("currencyCache") + (rateDate ? " · " + rateDate : "") : t("currencyReference");

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Choisir la devise" style={styles.trigger} onPress={() => setOpen(true)}>
        <Text style={styles.triggerText}>{currency}</Text>
        <Text style={styles.chevron}>⌄</Text>
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel="Fermer le sélecteur de devise" />
          <View style={styles.panel}>
            <Text style={styles.title}>{t("currencyTitle")}</Text>
            <Text style={styles.subtitle}>{t("currencyPaymentNote")}</Text>
            <Text style={styles.rateStatus}>{rateStatus}</Text>
            {CURRENCIES.map((item) => (
              <Pressable key={item.code} style={[styles.option, item.code === currency && styles.selected]} onPress={() => { void setCurrency(item.code); setOpen(false); }}>
                <View style={styles.optionText}>
                  <Text style={styles.code}>{item.code} · {item.symbol}</Text>
                </View>
                {item.code === currency ? <Text style={styles.check}>✓</Text> : null}
              </Pressable>
            ))}
            <Pressable style={styles.close} onPress={() => setOpen(false)}><Text style={styles.closeText}>{t("close")}</Text></Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger:{flexDirection:"row",alignItems:"center",gap:5,borderWidth:1,borderColor:"#E5E9EF",paddingHorizontal:9,paddingVertical:9,borderRadius:11,backgroundColor:"#FFFFFF"},
  triggerText:{color:NAVY,fontWeight:"800",fontSize:11},chevron:{color:NAVY,fontWeight:"900",fontSize:13,marginTop:-3},
  overlay:{flex:1,justifyContent:"center",alignItems:"center",padding:20,backgroundColor:"rgba(16,28,44,0.48)"},
  panel:{width:"100%",maxWidth:380,borderRadius:20,backgroundColor:"#FFFFFF",padding:18},
  title:{color:NAVY,fontSize:18,fontWeight:"900"},subtitle:{color:"#687386",fontSize:12,lineHeight:18,marginTop:5,marginBottom:6},rateStatus:{color:"#8A6B12",fontSize:11,fontWeight:"700",marginBottom:10},
  option:{minHeight:52,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:12,paddingVertical:8,borderRadius:12,borderWidth:1,borderColor:"#EDF0F3",marginTop:7},
  selected:{borderColor:GOLD,backgroundColor:"#FFF9E8"},optionText:{gap:2},code:{color:NAVY,fontSize:13,fontWeight:"800"},label:{color:"#687386",fontSize:11},check:{color:"#9B7600",fontSize:18,fontWeight:"900"},
  close:{marginTop:13,backgroundColor:NAVY,borderRadius:12,paddingVertical:12,alignItems:"center"},closeText:{color:"#FFFFFF",fontWeight:"800",fontSize:13}
});
