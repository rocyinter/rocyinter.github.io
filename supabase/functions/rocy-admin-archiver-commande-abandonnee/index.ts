import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const ADMIN_ID="70220846-67a5-4f26-ac18-59adf380d9a0";
const FEDAPAY="https://api.fedapay.com";
function json(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});}
function unwrap(body:any){return body?.["v1/transaction"]??body?.transaction??body;}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return json({error:"Méthode non autorisée."},405);
 try{
  const authorization=req.headers.get("Authorization");
  if(!authorization?.startsWith("Bearer "))return json({error:"Connexion obligatoire."},401);
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),secret=Deno.env.get("FEDAPAY_SECRET_KEY");
  if(!url||!anon||!service||!secret)return json({error:"Service momentanément indisponible."},503);
  if((Deno.env.get("FEDAPAY_ENVIRONMENT")||"").toLowerCase()!=="live")return json({error:"Vérification FedaPay de production indisponible."},503);
  const userClient=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const {data:userData,error:authError}=await userClient.auth.getUser();
  if(authError||!userData.user)return json({error:"Session invalide."},401);
  if(userData.user.id!==ADMIN_ID)return json({error:"Action réservée à l’administrateur principal."},403);
  const {data:access,error:accessError}=await userClient.rpc("rocy_mes_acces");
  if(accessError||!access?.connecte||!access?.actif||!access?.est_admin_principal)return json({error:"Accès administrateur principal non confirmé."},403);
  const body=await req.json(),id=body?.commande_id,motif=typeof body?.motif==="string"?body.motif.trim():"";
  if(typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||motif.length<10||motif.length>1000)return json({error:"Commande invalide ou motif trop court."},400);
  const {data:c,error:ce}=await admin.from("commandes").select("id,statut,created_at,date_commande,archivee_admin_at,date_envoi,numero_colis,preuve_envoi").eq("id",id).maybeSingle();
  if(ce)throw ce;if(!c)return json({error:"Commande introuvable."},404);
  if(c.archivee_admin_at)return json({error:"Commande déjà archivée."},409);
  if(String(c.statut||"").toLowerCase()!=="en_attente_paiement")return json({error:"Seules les commandes en attente de paiement sont archivables."},409);
  const created=c.created_at||c.date_commande,age=created?Date.now()-new Date(created).getTime():0;
  if(!Number.isFinite(age)||age<30*86400000)return json({error:"La commande doit avoir au moins 30 jours."},409);
  if(c.date_envoi||c.numero_colis||c.preuve_envoi)return json({error:"Informations d’expédition détectées : archivage refusé."},409);
  const preflight=await Promise.all([
   admin.from("rocy_litiges").select("id").eq("commande_id",id).limit(1),
   admin.from("rocy_reglements_litiges").select("id").eq("commande_id",id).limit(1),
   admin.from("rocy_mouvements_vendeurs").select("id").eq("commande_id",id).limit(1),
   admin.from("rocy_journal_financier").select("id").eq("commande_id",id).limit(1),
   admin.from("rocy_confirmations_reception").select("id").eq("commande_id",id).limit(1),
   admin.from("rocy_suivi_livraisons").select("id").eq("commande_id",id).limit(1)
  ]);
  if(preflight.some(x=>x.error))throw preflight.find(x=>x.error).error;
  if(preflight.some(x=>Array.isArray(x.data)&&x.data.length>0))return json({error:"Litige, mouvement, journal, suivi ou confirmation lié : archivage refusé avant toute annulation FedaPay."},409);
  const {data:transactions,error:te}=await admin.from("transactions").select("id,statut_escrow,date_paiement,date_expedition,date_reception,acheteur_a_confirme_recu,fedapay_transaction_id,fedapay_checkout_url,fedapay_creation_token,fedapay_creation_started_at").eq("commande_id",id);
  if(te)throw te;const txs=Array.isArray(transactions)?transactions:[];
  if(txs.length>1)return json({error:"Plusieurs transactions liées : vérification manuelle requise."},409);
  if(txs.some(t=>String(t.statut_escrow||"").toLowerCase()!=="en_attente_paiement"||t.date_paiement||t.date_expedition||t.date_reception||t.acheteur_a_confirme_recu))return json({error:"La transaction locale n’est pas strictement en attente."},409);
  if(txs[0]&&!txs[0].fedapay_transaction_id&&(txs[0].fedapay_checkout_url||txs[0].fedapay_creation_token||txs[0].fedapay_creation_started_at)){
   return json({error:"Création FedaPay potentiellement inachevée. Vérification manuelle requise; commande conservée."},409);
  }
  const fedapayId=txs[0]?.fedapay_transaction_id;
  if(fedapayId){
   const apiUrl=`${FEDAPAY}/v1/transactions/${encodeURIComponent(String(fedapayId))}`,headers={Authorization:`Bearer ${secret}`,Accept:"application/json"};
   const currentResponse=await fetch(apiUrl,{method:"GET",headers});
   if(!currentResponse.ok)return json({error:"FedaPay ne permet pas de vérifier cette transaction. La commande est conservée."},502);
   const current=unwrap(await currentResponse.json()),status=String(current?.status||"").toLowerCase();
   if(["approved","transferred","refunded"].includes(status))return json({error:"FedaPay indique un paiement effectué ou remboursé. Archivage refusé."},409);
   if(status==="pending"){
    const cancel=await fetch(apiUrl,{method:"DELETE",headers});
    if(!cancel.ok)return json({error:"FedaPay n’a pas confirmé l’annulation. La commande est conservée."},409);
    const verify=await fetch(apiUrl,{method:"GET",headers});
    if(verify.status!==404){
     if(!verify.ok)return json({error:"Impossible de confirmer l’annulation auprès de FedaPay."},502);
     const v=unwrap(await verify.json()),vs=String(v?.status||"").toLowerCase();
     if(!["canceled","declined"].includes(vs)&&!v?.deleted_at)return json({error:"FedaPay n’a pas confirmé l’annulation définitive."},409);
    }
   }else if(!["canceled","declined"].includes(status)&&!current?.deleted_at)return json({error:"Statut FedaPay incertain. Commande conservée pour contrôle manuel."},409);
  }
  const {data:result,error:archiveError}=await admin.rpc("rocy_admin_archiver_commande_abandonnee",{p_commande_id:id,p_admin_id:userData.user.id,p_motif:motif});
  if(archiveError){console.error("Archivage DB refusé:",archiveError);return json({error:"Les contrôles locaux ont refusé l’archivage. La commande reste conservée."},409);}
  return json({success:true,result});
 }catch(error){console.error("Erreur archivage commande:",error);return json({error:"Archivage impossible. La commande reste conservée."},500);}
});
