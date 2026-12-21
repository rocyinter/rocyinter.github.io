import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CURRENCIES, useCurrency } from "../lib/currency";

const NAVY = "#17243A";
const GOLD = "#E6B800";

export function CurrencySelector() {
  const { currency, setCurrency } = useCurrency();
  const [open, setOpen] = useState(false);
  const current = CURRENCIES.find((item) => item.code === currency);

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
            <Text style={styles.title}>Devise d’affichage</Text>
            <Text style={styles.subtitle}>Les paiements ROCYINTER restent effectués en FCFA.</Text>
            {CURRENCIES.map((item) => (
              <Pressable key={item.code} style={[styles.option, item.code === currency && styles.selected]} onPress={() => { void setCurrency(item.code); setOpen(false); }}>
                <View style={styles.optionText}>
                  <Text style={styles.code}>{item.code} · {item.symbol}</Text>
                  <Text style={styles.label}>{item.label}</Text>
                </View>
                {item.code === currency ? <Text style={styles.check}>✓</Text> : null}
              </Pressable>
            ))}
            <Pressable style={styles.close} onPress={() => setOpen(false)}><Text style={styles.closeText}>Fermer</Text></Pressable>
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
  title:{color:NAVY,fontSize:18,fontWeight:"900"},subtitle:{color:"#687386",fontSize:12,lineHeight:18,marginTop:5,marginBottom:12},
  option:{minHeight:52,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:12,paddingVertical:8,borderRadius:12,borderWidth:1,borderColor:"#EDF0F3",marginTop:7},
  selected:{borderColor:GOLD,backgroundColor:"#FFF9E8"},optionText:{gap:2},code:{color:NAVY,fontSize:13,fontWeight:"800"},label:{color:"#687386",fontSize:11},check:{color:"#9B7600",fontSize:18,fontWeight:"900"},
  close:{marginTop:13,backgroundColor:NAVY,borderRadius:12,paddingVertical:12,alignItems:"center"},closeText:{color:"#FFFFFF",fontWeight:"800",fontSize:13}
});
