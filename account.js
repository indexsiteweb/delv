const SUPABASE_URL="https://vyanyfltvlrosnzkkcoo.supabase.co";
const SUPABASE_KEY="sb_publishable_ywgCNV_KrcMIP4vJU3MzQ_mgUzSDy0";
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
const $=s=>document.querySelector(s);
const page=location.pathname.endsWith("partenaire.html")?"provider":"customer";
const table=page==="customer"?"customer_profiles":"provider_profiles";
let activeProfile=null;
function msg(id,v){const n=document.getElementById(id);if(n)n.textContent=v;}
function serviceLabel(v){return ({delivery:"Livraison & courses",passenger_transport:"Transport de personnes",goods_transport:"Transport de marchandises"})[v]||v;}
function statusLabel(v){return ({pending:"En attente",confirmed:"Acceptée",preparing:"En préparation",in_delivery:"En cours",delivered:"Livrée / terminée",cancelled:"Annulée"})[v]||v;}
function makeCard(title,details,status){
 const card=document.createElement("article");card.className="account-card";card.style.cssText="padding:16px;margin:12px 0;border:1px solid #e7e7e7;border-radius:14px;background:#fff";
 const h=document.createElement("strong");h.textContent=title;card.append(h);
 const p=document.createElement("p");p.className="muted-copy";p.textContent=details;card.append(p);
 if(status){const s=document.createElement("span");s.className="eyebrow";s.textContent=statusLabel(status);card.append(s);}
 return card;
}
function show(p){
 activeProfile=p;$("#auth-card").hidden=true;
 const workspace=$("#"+(page==="customer"?"customer-workspace":"provider-workspace"));workspace.hidden=false;
 $("#welcome-name").textContent="Bonjour, "+p.full_name;
 if(page==="provider"){
  const ok=p.is_approved===true;$("#approval-note").textContent=ok?"Votre profil est validé. Activez votre disponibilité pour recevoir les demandes compatibles.":"Votre profil est en attente de validation. Vous pourrez passer en ligne après approbation.";
  $("#online-toggle").disabled=!ok;$("#online-toggle").checked=p.is_online===true;loadProviderOrders();
 }else loadCustomerOrders();
}
async function loadCustomerOrders(){
 const host=$("#customer-orders");if(!host)return;host.replaceChildren();
 const {data,error}=await db.from("orders").select("public_reference,service_type,request_description,status,created_at,final_fee_dzd").order("created_at",{ascending:false}).limit(30);
 if(error){host.textContent="Impossible de charger vos commandes pour le moment.";return;}
 if(!data?.length){host.textContent="Vous n’avez pas encore de commande.";return;}
 data.forEach(o=>{const card=makeCard(o.public_reference,serviceLabel(o.service_type)+" · "+o.request_description,o.status);if(o.final_fee_dzd!=null){const fee=document.createElement("p");fee.textContent="Montant final : "+Number(o.final_fee_dzd).toLocaleString("fr-FR")+" DA";card.append(fee);}host.append(card);});
}
async function loadProviderOrders(){
 const host=$("#provider-orders");if(!host)return;host.replaceChildren();
 if(!activeProfile?.is_approved){host.textContent="Votre compte doit être validé par l’équipe MICHLET LOGISTIC avant de recevoir des demandes.";return;}
 if(!activeProfile.is_online){host.textContent="Passez En ligne pour afficher les demandes compatibles avec vos services et votre véhicule.";return;}
 const {data,error}=await db.rpc("provider_available_orders");
 if(error){host.textContent="Impossible de charger les demandes. Vérifiez votre connexion puis réessayez.";return;}
 if(!data?.length){host.textContent="Aucune demande compatible pour le moment. Les nouvelles demandes apparaîtront ici.";return;}
 data.forEach(o=>{
  const card=makeCard(o.public_reference,serviceLabel(o.service_type)+" · "+o.request_description,"pending");
  const route=document.createElement("p");route.className="muted-copy";route.textContent="Départ : "+(o.pickup_address||"À préciser")+" — Arrivée : "+o.delivery_address;card.append(route);
  const accept=document.createElement("button");accept.type="button";accept.className="btn";accept.textContent="Accepter cette demande";
  accept.addEventListener("click",async()=>{accept.disabled=true;accept.textContent="Acceptation…";const {data:accepted,error:acceptError}=await db.rpc("accept_provider_order",{p_order_id:o.id});if(acceptError){accept.disabled=false;accept.textContent="Accepter cette demande";alert("Cette demande n’est peut-être plus disponible. Actualisez la liste.");await loadProviderOrders();return;}alert("Demande acceptée : "+(accepted?.[0]?.public_reference||o.public_reference));await loadProviderOrders();});
  card.append(accept);host.append(card);
 });
}
async function load(){
 const {data,error}=await db.from(table).select("*").maybeSingle();if(!error&&data)show(data);
}
async function signup(e){
 e.preventDefault();const f=new FormData(e.currentTarget),id=page+"-signup-message";msg(id,"Création du compte…");
 const meta={account_type:page,full_name:String(f.get("full_name")).trim(),phone:String(f.get("phone")).trim()};
 if(page==="provider"){meta.vehicle_type=f.get("vehicle_type");meta.service_types=f.getAll("service_types");if(!meta.service_types.length){msg(id,"Choisissez au moins un service.");return;}}
 const {data,error}=await db.auth.signUp({email:String(f.get("email")).trim(),password:String(f.get("password")),options:{data:meta,emailRedirectTo:location.origin+location.pathname}});
 if(error){msg(id,"Inscription impossible : "+error.message);return;}
 if(!data.session){msg(id,"Compte créé. Confirmez votre adresse email, puis connectez-vous.");e.currentTarget.reset();return;}
 await load();msg(id,"Compte créé avec succès.");
}
async function login(e){
 e.preventDefault();const f=new FormData(e.currentTarget),id=page+"-login-message";msg(id,"Connexion…");
 const {error}=await db.auth.signInWithPassword({email:String(f.get("email")).trim(),password:String(f.get("password"))});
 if(error){msg(id,"Connexion impossible. Vérifiez vos identifiants.");return;}
 const {data,error:pe}=await db.from(table).select("*").maybeSingle();
 if(pe||!data){await db.auth.signOut();msg(id,"Ce compte n’appartient pas à cet espace. Utilisez le bon type de connexion.");return;}
 show(data);
}
$("#"+page+"-signup-form").addEventListener("submit",signup);
$("#"+page+"-login-form").addEventListener("submit",login);
$("#logout")?.addEventListener("click",async()=>{await db.auth.signOut();location.reload();});
if(page==="provider")$("#online-toggle").addEventListener("change",async e=>{
 const desired=e.target.checked;const {data:{user}}=await db.auth.getUser();
 const {error}=await db.from("provider_profiles").update({is_online:desired,updated_at:new Date().toISOString()}).eq("user_id",user.id);
 if(error){e.target.checked=!desired;msg("online-message","Impossible de modifier votre disponibilité.");}
 else{activeProfile.is_online=desired;msg("online-message",desired?"Vous êtes en ligne.":"Vous êtes hors ligne.");loadProviderOrders();}
});
if(page==="customer")$("#order-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=new FormData(e.currentTarget),asap=f.get("is_asap")==="on";msg("order-message","Envoi en cours…");
 const {data,error}=await db.rpc("submit_public_order",{p_customer_name:activeProfile?.full_name||"",p_customer_phone:activeProfile?.phone||"",p_service_type:f.get("service_type"),p_request_description:f.get("request_description"),p_pickup_address:f.get("pickup_address")||"",p_pickup_latitude:null,p_pickup_longitude:null,p_delivery_address:f.get("delivery_address"),p_delivery_latitude:null,p_delivery_longitude:null,p_requested_date:asap?null:(f.get("requested_date")||null),p_requested_time:asap?null:(f.get("requested_time")||null),p_is_asap:asap});
 if(error){msg("order-message","Impossible d’envoyer la demande. Vérifiez les champs et réessayez.");console.error(error);return;}
 msg("order-message","Demande envoyée ! Référence : "+(data?.[0]?.public_reference||"confirmée"));e.currentTarget.reset();await loadCustomerOrders();
});
(async()=>{const {data:{session}}=await db.auth.getSession();if(session)await load();})();
