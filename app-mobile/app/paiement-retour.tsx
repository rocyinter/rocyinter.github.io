import { useEffect } from "react";
import { ActivityIndicator, SafeAreaView, StyleSheet, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PaymentReturnScreen(){
  const router=useRouter();
  const params=useLocalSearchParams<{commande_id?:string}>();
  const orderId=typeof params.commande_id==="string"?params.commande_id:"";
  useEffect(()=>{
    const timer=setTimeout(()=>{
      if(UUID.test(orderId))router.replace({pathname:"/achats/[id]",params:{id:orderId}});
      else router.replace("/achats");
    },250);
    return ()=>clearTimeout(timer);
  },[orderId,router]);
  return <SafeAreaView style={styles.safe}>
    <ActivityIndicator color="#D6A928" size="large"/>
    <Text style={styles.text}>Retour vers votre commande…</Text>
    <Text style={styles.note}>La confirmation du paiement est vérifiée par ROCYINTER.</Text>
  </SafeAreaView>;
}
const styles=StyleSheet.create({safe:{flex:1,backgroundColor:"#F7F5EF",alignItems:"center",justifyContent:"center",padding:24,gap:12},text:{color:"#17243A",fontSize:16,fontWeight:"800"},note:{color:"#536273",fontSize:13,textAlign:"center",lineHeight:20}});
