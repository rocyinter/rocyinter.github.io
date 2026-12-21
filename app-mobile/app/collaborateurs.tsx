import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/i18n";

const NAVY="#17243A",GOLD="#E6B800";
type Collaborator={user_id:string;nom_complet:string|null;email:string|null;role:string;permissions:Record<string,boolean>|null;actif:boolean;created_at:string};
type Account={user_id:string;nom_complet:string|null;email:string|null;role_actuel:string|null};
type PermissionConfig={permissions_autorisees?:string[];permissions_par_role?:Record<string,Record<string,boolean>>};
const roles=[{value:"admin_secondaire",key:"collaboratorSecondaryAdmin"},{value:"gestionnaire_annonces",key:"collaboratorListingManager"},{value:"gestionnaire_commandes",key:"collaboratorOrderManager"},{value:"gestionnaire_financier",key:"collaboratorFinanceManager"},{value:"service_client",key:"collaboratorCustomerService"}] as const;
const permissionLabels:Record<string,string>={
 "produits.lire":"permProductsRead","produits.valider":"permProductsApprove","produits.refuser":"permProductsReject","produits.signaler":"permProductsFlag",
 "commandes.lire":"permOrdersRead","commandes.modifier":"permOrdersManage","livraisons.lire":"permDeliveriesRead","livraisons.modifier":"permDeliveriesManage",
 "paiements.lire":"permPaymentsRead","commissions.lire":"permCommissionsRead","fonds.lire":"permFundsRead","retraits.lire":"permWithdrawalsRead",
 "retraits.modifier":"permWithdrawalsManage","retraits.refuser":"permWithdrawalsReject","retraits.declarer_paiement_manuel":"permManualPayoutDeclare","retraits.preuves.lire":"permWithdrawalProofsRead",
 "journal_financier.lire":"permFinancialJournalRead","remboursements.traiter":"permRefundsProcess","messages.lire":"permMessagesRead","messages.repondre":"permMessagesReply",
 "reclamations.lire":"permClaimsRead","reclamations.traiter":"permClaimsProcess","litiges.lire":"permDisputesRead","litiges.traiter":"permDisputesProcess",
 "litiges.instruire":"permDisputesInvestigate","avantages.lire":"permBenefitsRead","avantages.attribuer":"permBenefitsAssign","paiements.verifier":"permPaymentsVerify",
 "kyc.gerer":"permKycManage","telephones.verifier":"permPhoneVerify"
};
function parse(value:unknown):unknown{if(typeof value==="string"){try{return JSON.parse(value);}catch{return null;}}return value;}
function permissionObject(keys:string[]){return Object.fromEntries(keys.map(key=>[key,true]));}
export default function CollaboratorsScreen(){
 const router=useRouter();const {user,access,loading:authLoading}=useAuth();const {t}=useTranslation();
 const [items,setItems]=useState<Collaborator[]>([]);const [config,setConfig]=useState<PermissionConfig|null>(null);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
 const [search,setSearch]=useState("");const [searching,setSearching]=useState(false);const [results,setResults]=useState<Account[]>([]);
 const [selected,setSelected]=useState<Account|null>(null);const [existingRole,setExistingRole]=useState("admin_secondaire");const [existingPermissions,setExistingPermissions]=useState<string[]>([]);
 const [newName,setNewName]=useState("");const [newEmail,setNewEmail]=useState("");const [newRole,setNewRole]=useState("admin_secondaire");const [newPermissions,setNewPermissions]=useState<string[]>([]);
 const load=useCallback(async()=>{
  if(!user)return;setLoading(true);setError("");
  try{
   const [listResult,configResult]=await Promise.all([
    supabase.rpc("rocy_liste_collaborateurs"),
    supabase.rpc("rocy_configuration_permissions_collaborateur")
   ]);
   if(listResult.error)throw listResult.error;if(configResult.error)throw configResult.error;
   const list=parse(listResult.data);const cfg=parse(configResult.data) as PermissionConfig|null;
   setItems(Array.isArray(list)?list as Collaborator[]:[]);setConfig(cfg);
  }catch{setError(t("collaboratorsLoadError"));}
  finally{setLoading(false);}
 },[user?.id,t]);
 useEffect(()=>{
  if(authLoading)return;
  if(!user){router.replace("/connexion");return;}
  if(access?.est_admin_principal!==true){router.replace("/compte");return;}
  void load();
 },[authLoading,user,access?.est_admin_principal,router,load]);
 const authorizedPermissions=config?.permissions_autorisees??[];
 function togglePermission(current:string[],key:string,setter:(next:string[])=>void){
  setter(current.includes(key)?current.filter(x=>x!==key):[...current,key]);
 }
 async function searchAccounts(){
  const query=search.trim();setMessage("");setResults([]);
  if(query.length<3){setMessage(t("collaboratorsMinSearch"));return;}
  setSearching(true);
  try{
   const {data,error:rpcError}=await supabase.rpc("rocy_rechercher_comptes_collaborateurs",{p_recherche:query});
   if(rpcError)throw rpcError;
   const rows=parse(data);setResults(Array.isArray(rows)?rows as Account[]:[]);
  }catch{setMessage(t("collaboratorsSearchError"));}
  finally{setSearching(false);}
 }
 function chooseAccount(account:Account){
  setSelected(account);setExistingRole("admin_secondaire");setExistingPermissions([]);
  setResults([]);setMessage("");
 }
 async function assignExisting(){
  if(!selected||saving)return;
  if(existingRole==="admin_secondaire"&&!existingPermissions.length){setMessage(t("collaboratorsNoPermissions"));return;}
  setSaving(true);setMessage("");setError("");
  try{
   const {error:rpcError}=await supabase.rpc("rocy_gerer_collaborateur",{
    p_user_id:selected.user_id,p_role:existingRole,p_permissions:permissionObject(existingPermissions),p_actif:true
   });
   if(rpcError)throw rpcError;
   setMessage(t("collaboratorsSuccess"));setSelected(null);setSearch("");setResults([]);await load();
  }catch{setMessage(t("collaboratorsError"));}
  finally{setSaving(false);}
 }
 async function inviteNew(){
  if(saving)return;
  const name=newName.trim(),email=newEmail.trim().toLowerCase();
  if(name.length<2||!/^\S+@\S+\.\S+$/.test(email)){setMessage(t("collaboratorsInvalidDetails"));return;}
  if(newRole==="admin_secondaire"&&!newPermissions.length){setMessage(t("collaboratorsNoPermissions"));return;}
  setSaving(true);setMessage("");setError("");
  try{
   const {data,error:invokeError}=await supabase.functions.invoke("rocy-inviter-collaborateur",{
    body:{nom_complet:name,email,role:newRole,permissions:permissionObject(newPermissions)}
   });
   if(invokeError||!data||data.success!==true)throw new Error("invite");
   setMessage(t("collaboratorsInviteSuccess"));setNewName("");setNewEmail("");setNewRole("admin_secondaire");setNewPermissions([]);await load();
  }catch{setMessage(t("collaboratorsInviteError"));}
  finally{setSaving(false);}
 }
 function confirmToggle(item:Collaborator){
  if(!user||item.user_id===user.id)return;
  const next=!item.actif;
  Alert.alert(t("collaboratorsConfirmState"),next?t("collaboratorsConfirmActivate"):t("collaboratorsConfirmDeactivate"),[
   {text:t("back"),style:"cancel"},
   {text:next?t("collaboratorsActivate"):t("collaboratorsDeactivate"),style:next?"default":"destructive",onPress:()=>void toggleActive(item,next)}
  ]);
 }
 async function toggleActive(item:Collaborator,active:boolean){
  if(saving)return;setSaving(true);setMessage("");
  try{
   const {error:rpcError}=await supabase.rpc("rocy_gerer_collaborateur",{
    p_user_id:item.user_id,p_role:item.role,p_permissions:item.permissions??{},p_actif:active
   });
   if(rpcError)throw rpcError;
   setMessage(t("collaboratorsStateUpdated"));await load();
  }catch{setMessage(t("collaboratorsError"));}
  finally{setSaving(false);}
 }
 const roleName=(role:string)=>{const item=roles.find(x=>x.value===role);return item?t(item.key):role;};
 if(authLoading||!user||loading)return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD}/></SafeAreaView>;
 return <SafeAreaView style={styles.safe}>
  <View style={styles.header}><Pressable onPress={()=>router.replace("/compte")}><Text style={styles.back}>‹ {t("back")}</Text></Pressable><Text style={styles.brand}>ROCYINTER</Text><Pressable onPress={()=>void load()}><Text style={styles.refresh}>↻</Text></Pressable></View>
  <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
   <Text style={styles.eyebrow}>ROCYINTER</Text><Text style={styles.title}>{t("collaboratorsTitle")}</Text><Text style={styles.subtitle}>{t("collaboratorsSubtitle")}</Text>
   {!!error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
   {!!message?<Text accessibilityRole="alert" style={styles.message}>{message}</Text>:null}
   <View style={styles.card}>
    <Text style={styles.sectionTitle}>{t("collaboratorsExistingAccount")}</Text>
    <TextInput value={search} onChangeText={setSearch} style={styles.input} placeholder={t("collaboratorsSearchPlaceholder")} autoCapitalize="none"/>
    <Pressable disabled={searching} style={styles.primary} onPress={()=>void searchAccounts()}>{searching?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>{t("collaboratorsSearchAction")}</Text>}</Pressable>
    {results.map(account=><View key={account.user_id} style={styles.result}><Text style={styles.name}>{account.nom_complet||t("myAccount")}</Text><Text style={styles.muted}>{account.email||t("notProvided")}</Text><Text style={styles.muted}>{t("collaboratorsCurrentRole")}: {account.role_actuel==="acheteur"?t("profileBuyer"):account.role_actuel==="vendeur"?t("profileSeller"):account.role_actuel==="admin"?t("profileAdmin"):account.role_actuel||"—"}</Text><Pressable style={styles.secondary} onPress={()=>chooseAccount(account)}><Text style={styles.secondaryText}>{t("collaboratorsSelectAccount")}</Text></Pressable></View>)}
    {selected?<View style={styles.selected}><Text style={styles.name}>{t("collaboratorsSelectedAccount")}</Text><Text style={styles.muted}>{selected.nom_complet} · {selected.email}</Text><Text style={styles.label}>{t("collaboratorsRole")}</Text><View style={styles.roles}>{roles.map(role=><Pressable key={role.value} onPress={()=>setExistingRole(role.value)} style={[styles.roleChip,existingRole===role.value&&styles.roleSelected]}><Text style={[styles.roleText,existingRole===role.value&&styles.roleTextSelected]}>{t(role.key)}</Text></Pressable>)}</View>
     {existingRole==="admin_secondaire"?<View style={styles.permissions}><Text style={styles.label}>{t("collaboratorsCustomPermissions")}</Text>{authorizedPermissions.map(key=><Pressable key={key} onPress={()=>togglePermission(existingPermissions,key,setExistingPermissions)} style={styles.permission}><View style={[styles.check,existingPermissions.includes(key)&&styles.checked]}>{existingPermissions.includes(key)?<Text style={styles.checkMark}>✓</Text>:null}</View><Text style={styles.permissionText}>{t(permissionLabels[key]||"collaboratorsUnknownPermission")}</Text></Pressable>)}</View>:null}
     <Pressable disabled={saving} style={styles.primary} onPress={()=>void assignExisting()}>{saving?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>{t("collaboratorsSaveExisting")}</Text>}</Pressable>
     <Pressable style={styles.secondary} onPress={()=>setSelected(null)}><Text style={styles.secondaryText}>{t("back")}</Text></Pressable>
    </View>:null}
   </View>
   <View style={styles.card}>
    <Text style={styles.sectionTitle}>{t("collaboratorsInviteNew")}</Text>
    <TextInput value={newName} onChangeText={setNewName} style={styles.input} placeholder={t("collaboratorsNewName")}/>
    <TextInput value={newEmail} onChangeText={setNewEmail} style={styles.input} placeholder={t("collaboratorsNewEmail")} keyboardType="email-address" autoCapitalize="none"/>
    <Text style={styles.label}>{t("collaboratorsRole")}</Text><View style={styles.roles}>{roles.map(role=><Pressable key={role.value} onPress={()=>setNewRole(role.value)} style={[styles.roleChip,newRole===role.value&&styles.roleSelected]}><Text style={[styles.roleText,newRole===role.value&&styles.roleTextSelected]}>{t(role.key)}</Text></Pressable>)}</View>
    {newRole==="admin_secondaire"?<View style={styles.permissions}><Text style={styles.label}>{t("collaboratorsCustomPermissions")}</Text>{authorizedPermissions.map(key=><Pressable key={key} onPress={()=>togglePermission(newPermissions,key,setNewPermissions)} style={styles.permission}><View style={[styles.check,newPermissions.includes(key)&&styles.checked]}>{newPermissions.includes(key)?<Text style={styles.checkMark}>✓</Text>:null}</View><Text style={styles.permissionText}>{t(permissionLabels[key]||"collaboratorsUnknownPermission")}</Text></Pressable>)}</View>:null}
    <Pressable disabled={saving} style={styles.primary} onPress={()=>void inviteNew()}>{saving?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.primaryText}>{t("collaboratorsInviteAction")}</Text>}</Pressable>
   </View>
   <View style={styles.card}>
    <Text style={styles.sectionTitle}>{t("collaboratorsListTitle")}</Text>
    {items.length===0?<Text style={styles.muted}>{t("collaboratorsEmpty")}</Text>:items.map(item=><View key={item.user_id} style={styles.collaborator}>
     <Text style={styles.name}>{item.nom_complet||t("myAccount")}</Text><Text style={styles.muted}>{item.email||t("notProvided")}</Text>
     <Text style={styles.muted}>{t("collaboratorsRole")}: {roleName(item.role)}</Text>
     <Text style={[styles.state,item.actif?styles.active:styles.inactive]}>{item.actif?t("collaboratorsActive"):t("collaboratorsInactive")}</Text>
     <Text style={styles.muted}>{t("collaboratorsPermissions")}: {Object.keys(item.permissions??{}).filter(key=>item.permissions?.[key]===true).map(key=>t(permissionLabels[key]||"collaboratorsUnknownPermission")).join(" · ")||"—"}</Text>
     {item.user_id!==user.id?<Pressable disabled={saving} style={[styles.secondary,item.actif&&styles.danger]} onPress={()=>confirmToggle(item)}><Text style={[styles.secondaryText,item.actif&&styles.dangerText]}>{item.actif?t("collaboratorsDeactivate"):t("collaboratorsActivate")}</Text></Pressable>:<Text style={styles.muted}>{t("collaboratorsSelfProtected")}</Text>}
    </View>)}
   </View>
  </ScrollView>
 </SafeAreaView>;
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#F7F8FA"},header:{height:62,paddingHorizontal:18,backgroundColor:"#FFFFFF",borderBottomWidth:1,borderBottomColor:"#EDF0F3",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:NAVY,fontSize:14,fontWeight:"700"},brand:{color:GOLD,fontSize:18,fontWeight:"900",letterSpacing:1},refresh:{color:NAVY,fontSize:22,fontWeight:"700"},
 content:{padding:18,paddingBottom:40},eyebrow:{color:"#9A7B00",fontSize:10,fontWeight:"800",letterSpacing:1.2},title:{color:NAVY,fontSize:25,fontWeight:"900",marginTop:8},subtitle:{color:"#687386",fontSize:13,lineHeight:19,marginTop:6,marginBottom:14},
 card:{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E6EAF0",borderRadius:15,padding:14,marginBottom:12},sectionTitle:{color:NAVY,fontSize:15,fontWeight:"900",marginBottom:10},input:{minHeight:45,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,paddingHorizontal:12,color:NAVY,marginBottom:9,backgroundColor:"#FFFFFF"},primary:{minHeight:45,backgroundColor:NAVY,borderRadius:10,alignItems:"center",justifyContent:"center",paddingHorizontal:12,marginTop:6},primaryText:{color:"#FFFFFF",fontSize:12,fontWeight:"900"},secondary:{minHeight:40,borderWidth:1,borderColor:"#DCE2E9",borderRadius:10,alignItems:"center",justifyContent:"center",paddingHorizontal:10,marginTop:8},secondaryText:{color:NAVY,fontSize:11,fontWeight:"800"},result:{borderWidth:1,borderColor:"#E6EAF0",borderRadius:11,padding:11,marginTop:10},selected:{backgroundColor:"#FBF6E8",borderRadius:11,padding:11,marginTop:12},name:{color:NAVY,fontSize:13,fontWeight:"900"},muted:{color:"#687386",fontSize:11,lineHeight:17,marginTop:3},label:{color:NAVY,fontSize:12,fontWeight:"800",marginTop:12,marginBottom:7},roles:{flexDirection:"row",flexWrap:"wrap",gap:7},roleChip:{borderWidth:1,borderColor:"#DCE2E9",borderRadius:18,paddingHorizontal:10,paddingVertical:8,backgroundColor:"#FFFFFF"},roleSelected:{borderColor:GOLD,backgroundColor:"#F8F0D9"},roleText:{color:"#536273",fontSize:10,fontWeight:"700"},roleTextSelected:{color:NAVY},permissions:{marginTop:10,borderTopWidth:1,borderTopColor:"#E6EAF0",paddingTop:8},permission:{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:7},check:{width:20,height:20,borderRadius:5,borderWidth:1,borderColor:"#AAB4C1",alignItems:"center",justifyContent:"center"},checked:{backgroundColor:NAVY,borderColor:NAVY},checkMark:{color:"#FFFFFF",fontSize:12,fontWeight:"900"},permissionText:{color:"#536273",fontSize:11,flex:1},collaborator:{borderTopWidth:1,borderTopColor:"#E6EAF0",paddingVertical:11},state:{fontSize:10,fontWeight:"900",marginTop:7},active:{color:"#16794A"},inactive:{color:"#B42318"},danger:{borderColor:"#E6C6C4"},dangerText:{color:"#A33A32"},error:{color:"#B42318",fontSize:12,marginBottom:9},message:{color:"#536273",fontSize:12,marginBottom:9}
});
