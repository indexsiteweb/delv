// Retire the legacy offline cache so visitors always receive the current Pages build.
if("serviceWorker" in navigator)navigator.serviceWorker.getRegistrations().then(registrations=>registrations.forEach(registration=>registration.unregister())).catch(()=>{});
if("caches" in window)caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("michlet-static-")).map(key=>caches.delete(key)))).catch(()=>{});
const SUPABASE_URL="https://vyanyfltvlrosnzkkcoo.supabase.co";
const SUPABASE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ5YW55Zmx0dmxyb3NuemtrY29vIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg3MTgyMDUsImV4cCI6MjExNDI5NDIwNX0.ym_7JYYpZPaRkIblvmhGi6rilQY2yAqRREeQ_oML-70";
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
const $=s=>document.querySelector(s);
const page=location.pathname.includes("partenaire")?"provider":"customer";
const table=page==="customer"?"customer_profiles":"provider_profiles";
const MAP_CENTER=[36.57,4.31];
let startBookingFlow=null,selectedPublicService=null,selectedPublicKind=null,customerGpsPosition=null,activeProfile=null,providerMap=null,providerMarker=null,providerAccuracyCircle=null,watchId=null,lastPositionWrite=0,providerPickupMarker=null,providerDeliveryMarker=null,providerRouteLine=null,refreshTimer=null,lastProviderActiveId=null,lastProviderRouteKey=null,providerOfferMaps=[],providerOfferSignature=null,realtimeChannel=null;
function msg(id,v){const n=document.getElementById(id);if(n&&!(id==="order-message"&&n.closest(".ml-booking-panel")?.hidden)){n.textContent=v;return;}if(id==="order-message"){const visible=document.querySelector(".ml-booking-panel:not([hidden]) .ml-booking-step-message");if(visible)visible.textContent=v;}}
function serviceLabel(v,kind){if(v==="delivery")return ({food:"Livraison de repas",parcel:"Livraison de colis",shopping:"Livraison de courses"})[kind]||"Livraison";return ({passenger_transport:"Transport de personnes",goods_transport:"Transport de marchandises"})[v]||v;}
function statusLabel(v,order){const type=order?.service_type,kind=order?.delivery_kind;const stages={confirmed:"Demande acceptée",heading_to_pickup:type==="passenger_transport"?"En route vers le passager":type==="goods_transport"?"En route vers le chargement":"En route vers le point de retrait",picked_up:type==="passenger_transport"?"Passager à bord":type==="goods_transport"?"Marchandise chargée":kind==="food"?"Repas récupéré":kind==="parcel"?"Colis récupéré":"Achats récupérés",in_delivery:type==="passenger_transport"?"Trajet en cours":type==="goods_transport"?"Transport en cours":"En cours de livraison",awaiting_customer_confirmation:"En attente de confirmation du client",delivered:type==="passenger_transport"?"Réception confirmée":type==="goods_transport"?"Réception confirmée":kind==="food"?"Repas reçu":kind==="parcel"?"Colis reçu":"Livraison confirmée",pending:"En attente",cancelled:"Annulée"};return stages[v]||v;}
function orderTypeLabel(o){return serviceLabel(o.service_type,o.delivery_kind);}
function makeCard(title,details,status,order){const card=document.createElement("article");card.className="account-card";card.style.cssText="padding:16px;margin:12px 0;border:1px solid #e7e7e7;border-radius:14px;background:#fff";const h=document.createElement("strong");h.textContent=title;card.append(h);const p=document.createElement("p");p.className="muted-copy";p.textContent=details;card.append(p);if(status){const s=document.createElement("span");s.className="eyebrow";s.textContent=statusLabel(status,order);card.append(s);}return card;}
function hasValidCoordinatePair(prefix){
 const lat=$("#"+prefix+"-latitude")?.value,lng=$("#"+prefix+"-longitude")?.value;
 if(lat===null||lat===undefined||lat===""||lng===null||lng===undefined||lng==="")return false;
 const a=Number(lat),b=Number(lng);
 return Number.isFinite(a)&&Number.isFinite(b)&&a>=-90&&a<=90&&b>=-180&&b<=180;
}
function customerGpsTarget(){
 return $("#service-type")?.value==="passenger_transport"?"pickup":"delivery";
}
function customerGpsIsFresh(){
 const timestamp=customerGpsPosition?.timestamp;
 return Number.isFinite(timestamp)&&Date.now()-timestamp<=5*60*1000&&timestamp<=Date.now()+30000;
}
function updateCustomerLocationStatus(text,ok=false){
 const node=$("#customer-location-status");
 if(node){node.textContent=text;node.classList.toggle("is-ready",ok);node.classList.toggle("is-error",!ok);}
 const submit=$("#order-form .submit-order");if(submit)submit.disabled=!ok;
}
function applyCustomerGpsToService(){
 if(!customerGpsPosition)return;
 const target=customerGpsTarget(),p=customerGpsPosition;
 ["pickup","delivery"].forEach(which=>{$("#"+which+"-latitude").value="";$("#"+which+"-longitude").value="";});
 $("#"+target+"-latitude").value=Number(p.latitude).toFixed(7);
 $("#"+target+"-longitude").value=Number(p.longitude).toFixed(7);
 $("#"+target+"-address").value=p.address||p.latitude.toFixed(6)+", "+p.longitude.toFixed(6);
 updateCustomerLocationStatus("Position GPS réelle obtenue · précision ±"+Math.round(p.accuracy)+" m. Elle sera transmise au prestataire après acceptation.",true);
}
function requestCustomerLocation(silent=false){
 if(!navigator.geolocation){
  customerGpsPosition=null;updateCustomerLocationStatus("La géolocalisation n’est pas disponible. Activez la localisation de votre appareil.",false);return;
 }
 updateCustomerLocationStatus("Recherche de votre position GPS précise…",false);
 navigator.geolocation.getCurrentPosition(async pos=>{
  const {latitude,longitude,accuracy}=pos.coords;
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!Number.isFinite(accuracy)||accuracy>100){
   customerGpsPosition=null;updateCustomerLocationStatus("Précision GPS insuffisante (±"+Math.round(accuracy||0)+" m). Activez la localisation précise, sortez à l’extérieur puis réessayez.",false);return;
  }
  customerGpsPosition={latitude,longitude,accuracy,timestamp:Number.isFinite(pos.timestamp)?pos.timestamp:Date.now(),address:""};
  try{customerGpsPosition.address=await reverseGeocode(latitude,longitude);}catch(_){}
  applyCustomerGpsToService();
 },err=>{
  customerGpsPosition=null;
  const message=err.code===1
   ?"Autorisation refusée. Autorisez la localisation précise pour ce site dans les réglages du navigateur, puis réessayez."
   :err.code===2
    ?"Localisation du téléphone désactivée ou position indisponible. Activez les Services de localisation et autorisez Safari ou Chrome."
    :"La recherche GPS a expiré. Vérifiez le signal puis appuyez sur Réessayer.";
  updateCustomerLocationStatus(message,false);
 },{enableHighAccuracy:true,maximumAge:0,timeout:30000});
}
async function reverseGeocode(lat,lng){
 const url="https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat="+encodeURIComponent(lat)+"&lon="+encodeURIComponent(lng)+"&zoom=18&addressdetails=1";
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),7000);
 try{const r=await fetch(url,{signal:controller.signal,headers:{Accept:"application/json"}});if(!r.ok)throw new Error("reverse geocoding unavailable");const d=await r.json();return d.display_name||"";}
 finally{clearTimeout(timeout);}
}
let orderGeocodeSequence=0;
async function geocodeOrderAddress(which){
 const input=$("#"+which+"-address"),latInput=$("#"+which+"-latitude"),lngInput=$("#"+which+"-longitude");
 const query=input?.value.trim()||"";
 if(!query)return false;
 if(latInput?.value&&lngInput?.value)return true;
 const sequence=++orderGeocodeSequence;
 msg("order-message","Recherche de l’adresse sur la carte…");
 const params=new URLSearchParams({format:"jsonv2",q:query+", Aïn El Hammam, Tizi Ouzou, Algérie",limit:"1",countrycodes:"dz",addressdetails:"1"});
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);
 try{
  const response=await fetch("https://nominatim.openstreetmap.org/search?"+params.toString(),{signal:controller.signal,headers:{Accept:"application/json"}});
  if(!response.ok)throw new Error("geocoding unavailable");
  const results=await response.json();
  if(sequence!==orderGeocodeSequence||!results?.length)throw new Error("address not found");
  const latitude=Number(results[0].lat),longitude=Number(results[0].lon);
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude < -90||latitude > 90||longitude < -180||longitude > 180)throw new Error("invalid coordinates");
  latInput.value=latitude.toFixed(7);lngInput.value=longitude.toFixed(7);
  if(results[0].display_name)input.value=results[0].display_name;
  return true;
 }catch(error){
  msg("order-message",which==="delivery"?"Destination introuvable. Précisez l’adresse dans Aïn El Hammam puis réessayez.":"Point de retrait introuvable. Précisez l’adresse ou laissez ce champ vide pour convenir du lieu avec le prestataire.");
  return false;
 }finally{clearTimeout(timeout);}
}

async function geocodeProviderPickupAddress(query){
 const params=new URLSearchParams({format:"jsonv2",q:query+", Aïn El Hammam, Tizi Ouzou, Algérie",limit:"1",countrycodes:"dz",addressdetails:"1"});
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);
 try{
  const response=await fetch("https://nominatim.openstreetmap.org/search?"+params.toString(),{signal:controller.signal,headers:{Accept:"application/json"}});
  if(!response.ok)throw new Error("geocoding unavailable");
  const results=await response.json();if(!results?.length)throw new Error("address not found");
  const latitude=Number(results[0].lat),longitude=Number(results[0].lon);
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude < -90||latitude > 90||longitude < -180||longitude > 180)throw new Error("invalid coordinates");
  return {address:results[0].display_name||query,latitude,longitude};
 }catch(error){return null;}finally{clearTimeout(timeout);}
}

function initProviderMap(){
 if(providerMap||!window.L||!$("#provider-map"))return;
 providerMap=L.map("provider-map").setView(MAP_CENTER,13);
 L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(providerMap);
 setTimeout(()=>providerMap.invalidateSize(),250);
}
function stopLocationWatch(){if(watchId!==null){navigator.geolocation.clearWatch(watchId);watchId=null;}msg("location-message","Position non partagée.");}
async function saveProviderPosition(pos){
 const {latitude,longitude,accuracy}=pos.coords;
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!Number.isFinite(accuracy)||latitude < -90||latitude > 90||longitude < -180||longitude > 180){msg("location-message","Lecture GPS invalide. Nouvelle tentative en cours…");return;}
 if(accuracy>100){msg("location-message","Signal GPS faible (±"+Math.round(accuracy)+" m). Activez la localisation précise et rapprochez-vous d’un espace dégagé.");return;}
 initProviderMap();
 if(providerMarker){providerMarker.setLatLng([latitude,longitude]);}else{providerMarker=L.marker([latitude,longitude]).bindPopup("Ma position GPS").addTo(providerMap);providerMap.setView([latitude,longitude],16);}
 if(providerAccuracyCircle){providerAccuracyCircle.setLatLng([latitude,longitude]);providerAccuracyCircle.setRadius(Math.max(accuracy,5));}
 else{providerAccuracyCircle=L.circle([latitude,longitude],{radius:Math.max(accuracy,5),color:"#2877d4",weight:1,fillColor:"#2877d4",fillOpacity:.10}).addTo(providerMap);}
 // La position du marqueur suit chaque bonne lecture GPS, mais l’écriture réseau reste limitée pour économiser la batterie.
 const now=Date.now();
 msg("location-message","Précision GPS actuelle : ±"+Math.round(accuracy)+" m. "+(accuracy<=20?"Très bonne":accuracy<=50?"Bonne":"Moyenne")+" — cercle bleu = marge d’erreur estimée.");
 if(now-lastPositionWrite<8000)return;
 lastPositionWrite=now;
 const {data:{user}}=await db.auth.getUser();if(!user)return;
 const {error}=await db.from("provider_locations").upsert({provider_user_id:user.id,latitude,longitude,accuracy_m:accuracy,updated_at:new Date().toISOString()},{onConflict:"provider_user_id"});
 if(error){msg("location-message","Impossible d’actualiser votre position partagée. Vérifiez la connexion.");return;}
}
function startLocationWatch(){
 if(!navigator.geolocation){msg("location-message","La géolocalisation n’est pas disponible sur cet appareil.");return;}
 initProviderMap();msg("location-message","En attente de l’autorisation de localisation…");
 watchId=navigator.geolocation.watchPosition(saveProviderPosition,err=>{const text=err.code===1?"Autorisation refusée. Autorisez la localisation précise pour partager votre position.":err.code===3?"Le GPS met du temps à répondre. Sortez à l’extérieur et attendez une nouvelle lecture.":"Position GPS indisponible. Vérifiez les services de localisation et réessayez.";msg("location-message",text);},{enableHighAccuracy:true,maximumAge:0,timeout:30000});
}

function renderOrderTimeline(status,serviceType,deliveryKind,audience="customer"){
 const steps=[
  ...(audience==="provider"?[]:[{key:"pending",title:"Demande envoyée",note:"Votre demande est transmise au réseau."}]),
  {key:"confirmed",title:audience==="provider"?"Mission acceptée":"Prestataire trouvé",note:"Un prestataire a accepté la mission."},
  {key:"heading_to_pickup",title:serviceType==="passenger_transport"?"En route vers vous":"En route vers le retrait",note:"Le prestataire rejoint le point de départ."},
  {key:"picked_up",title:serviceType==="passenger_transport"?"Passager à bord":serviceType==="goods_transport"?"Chargement effectué":deliveryKind==="food"?"Commande récupérée":"Colis / achats récupérés",note:"La prise en charge est terminée."},
  {key:"in_delivery",title:serviceType==="passenger_transport"?"Trajet en cours":serviceType==="goods_transport"?"Transport en cours":"En route vers vous",note:"Le service est en cours."},
  {key:"awaiting_customer_confirmation",title:audience==="provider"?"En attente du client":"À confirmer",note:audience==="provider"?"Vous avez terminé. Le client doit confirmer la réception.":"Le prestataire a terminé. Confirmez la réception du service."},
  ...(audience==="provider"?[]:[{key:"delivered",title:"Réception confirmée",note:"La mission est terminée."}])
 ];
 const current=status==="cancelled"?-1:Math.max(0,steps.findIndex(s=>s.key===status));
 const wrap=document.createElement("div");wrap.className="ml-order-timeline";
 const head=document.createElement("div");head.className="ml-timeline-head";
 const label=document.createElement("span");label.textContent=status==="cancelled"?"Demande annulée":audience==="provider"?"Progression de la mission":"Progression de votre demande";
 const count=document.createElement("b");count.textContent=status==="cancelled"?"Annulée":(current+1)+" / "+steps.length;
 head.append(label,count);wrap.append(head);
 if(status==="cancelled"){const note=document.createElement("p");note.className="ml-timeline-cancelled";note.textContent="Cette demande a été annulée.";wrap.append(note);return wrap;}
 const rail=document.createElement("div");rail.className="ml-timeline-rail";
 steps.forEach((step,i)=>{
  const item=document.createElement("div");item.className="ml-timeline-step"+(i<current?" is-done":i===current?" is-current":"");
  const dot=document.createElement("span");dot.className="ml-timeline-dot";dot.textContent=i<current?"✓":String(i+1).padStart(2,"0");
  const copy=document.createElement("div");copy.className="ml-timeline-copy";
  const title=document.createElement("b");title.textContent=step.title;copy.append(title);
  if(i===current){const note=document.createElement("small");note.textContent=step.note;copy.append(note);}
  item.append(dot,copy);rail.append(item);
 });
 wrap.append(rail);return wrap;
}
function initClientTabs(){
 const workspace=$("#customer-workspace");if(!workspace||workspace.querySelector(".ml-client-tabs"))return;
 const picker=workspace.querySelector(".service-picker"),booking=workspace.querySelector(".booking-panel"),grid=workspace.querySelector(".client-work-grid");
 const orders=workspace.querySelector(".orders-panel"),tracking=workspace.querySelector(".mini-map-info");
 const top=workspace.querySelector(".dashboard-top");
 if(top){top.hidden=false;top.classList.add("ml-client-welcome");}
 const intro=document.createElement("div");intro.className="ml-service-intro";intro.innerHTML="<div class=\"ml-service-intro-copy\"><span class=\"ml-section-kicker\">NOS SERVICES</span><h2>Que souhaitez-vous faire aujourd’hui ?</h2><p>Choisissez une catégorie pour commencer. Nous vous guiderons simplement, étape par étape.</p></div><span class=\"ml-service-count\">03 SERVICES</span>";
 const content=document.createElement("div");content.className="ml-client-tab-content";
 const servicePanel=document.createElement("section");servicePanel.className="ml-client-tab-panel";servicePanel.dataset.clientPanel="services";
 const ordersPanel=document.createElement("section");ordersPanel.className="ml-client-tab-panel";ordersPanel.dataset.clientPanel="orders";
 const trackingPanel=document.createElement("section");trackingPanel.className="ml-client-tab-panel";trackingPanel.dataset.clientPanel="tracking";
 servicePanel.append(intro);
 if(picker)servicePanel.append(picker);
 if(booking)servicePanel.append(booking);
 if(orders)ordersPanel.append(orders);
 if(tracking)trackingPanel.append(tracking);
 content.append(servicePanel,ordersPanel,trackingPanel);
 if(grid)grid.remove();
 if(top)top.after(content);else workspace.prepend(content);
 const nav=document.createElement("nav");nav.className="ml-client-tabs";nav.setAttribute("aria-label","Navigation espace client");
 const tabs=[["services","⌂","Services"],["orders","▤","Mes commandes"],["tracking","◎","Suivi en cours"]];
 tabs.forEach(([key,icon,label])=>{
  const button=document.createElement("button");button.type="button";button.className="ml-client-tab";button.dataset.clientTab=key;
  button.innerHTML="<span>"+icon+"</span><small>"+label+"</small>";
  button.addEventListener("click",()=>activate(key));nav.append(button);
 });
 workspace.append(nav);
 function activate(key){
  workspace.querySelectorAll("[data-client-panel]").forEach(p=>p.hidden=p.dataset.clientPanel!==key);
  nav.querySelectorAll("[data-client-tab]").forEach(b=>{const active=b.dataset.clientTab===key;b.classList.toggle("is-active",active);b.setAttribute("aria-current",active?"page":"false");});
  if(key==="orders")loadCustomerOrders();
  if(key==="tracking")loadCustomerTracking();
  workspace.dataset.activeTab=key;
 }
 const initial=document.body.classList.contains("client-booking-page")?"services":"services";
 activate(initial);
}
function enhanceOrderForm(){
 const form=$("#order-form");if(!form||form.querySelector(".ml-booking-flow"))return;
 form.noValidate=true;
 const flow=document.createElement("div");flow.className="ml-booking-flow";
 const bar=document.createElement("div");bar.className="ml-booking-progress";bar.setAttribute("aria-label","Étapes de réservation");
 const definitions=[
  {key:"service",label:"Service",title:"Quel service souhaitez-vous ?",note:"Choisissez le service à réserver.",nodes:[".service-select-label"],when:()=>!form.dataset.serviceChosen},
  {key:"kind",label:"Type",title:"Quel type de demande ?",note:"Précisez ce que vous souhaitez faire.",nodes:["#delivery-kind-wrap"],when:()=>$("#service-type").value==="delivery"},
  {key:"restaurant",label:"Retrait",title:"Où souhaitez-vous commander ?",note:"Indiquez le restaurant concerné.",nodes:["#restaurant-fields"],when:()=>$("#service-type").value==="delivery"&&$("#delivery-kind").value==="food"},
  {key:"details",label:"Détails",title:"Que faut-il faire ?",note:"Décrivez simplement votre demande.",nodes:["#request-description-label"]},
  {key:"location",label:"Position",title:"Où êtes-vous ?",note:"Votre position GPS réelle est nécessaire pour transmettre la demande.",nodes:[".route-fields",".customer-gps-card"]},
  {key:"time",label:"Horaire",title:"Quand souhaitez-vous le service ?",note:"Choisissez maintenant ou programmez votre demande.",nodes:[".schedule-row",".asap-check"]},
  {key:"review",label:"Envoi",title:"Vérifiez votre demande",note:"Tout est prêt ? Envoyez votre demande.",nodes:[]}
 ];
 const panels=definitions.map((step,i)=>{
  const panel=document.createElement("section");panel.className="ml-booking-panel";panel.dataset.step=step.key;
  const head=document.createElement("div");head.className="ml-booking-step-heading";
  const number=document.createElement("span");number.textContent=String(i+1).padStart(2,"0");
  const copy=document.createElement("div"),title=document.createElement("b"),note=document.createElement("small");
  title.textContent=step.title;note.textContent=step.note;copy.append(title,note);head.append(number,copy);panel.append(head);
  step.nodes.forEach(selector=>{const node=form.querySelector(selector);if(node)panel.append(node);});
  if(i!==6){const stepMessage=document.createElement("p");stepMessage.className="ml-booking-step-message";panel.append(stepMessage);}
  flow.append(panel);return panel;
 });
 const submit=form.querySelector(".submit-order"),message=form.querySelector("#order-message");
 const nav=document.createElement("div");nav.className="ml-booking-nav";
 const back=document.createElement("button");back.type="button";back.className="btn secondary ml-booking-back";back.textContent="Retour";
 const next=document.createElement("button");next.type="button";next.className="btn ml-booking-next";next.textContent="Continuer →";
 nav.append(back,next);
 form.insertBefore(bar,form.firstChild);form.insertBefore(flow,bar.nextSibling);
 if(submit)panels[6].append(submit);
 if(message)panels[6].append(message);
 form.append(nav);
 let activeKey="service";
 const changeService=document.createElement("button");changeService.type="button";changeService.className="btn secondary ml-change-service";changeService.textContent="← Changer de service";changeService.addEventListener("click",()=>{form.dataset.serviceChosen="";const picker=document.querySelector("#customer-workspace .service-picker"),booking=document.querySelector("#customer-workspace .booking-panel");if(booking)booking.hidden=true;if(picker)picker.hidden=false;changeService.hidden=true;activeKey="service";render();picker?.scrollIntoView({behavior:"smooth",block:"start"});});
 form.insertBefore(changeService,bar);
 changeService.hidden=true;
 function visibleSteps(){return definitions.filter(s=>!s.when||s.when());}
 startBookingFlow=value=>{form.dataset.serviceChosen="true";const picker=document.querySelector("#customer-workspace .service-picker"),booking=document.querySelector("#customer-workspace .booking-panel");if(picker)picker.hidden=true;if(booking)booking.hidden=false;changeService.hidden=false;activeKey=value==="delivery"?"kind":"details";render();booking?.scrollIntoView({behavior:"smooth",block:"start"});};
 function render(){
  const visible=visibleSteps();let idx=visible.findIndex(s=>s.key===activeKey);
  if(idx<0){activeKey=visible[0].key;idx=0;}
  panels.forEach((p,i)=>p.hidden=definitions[i].key!==activeKey);
  bar.replaceChildren();
  visible.forEach((step,i)=>{
   const button=document.createElement("button");button.type="button";button.className="ml-booking-progress-step";
   button.innerHTML="<span>"+String(i+1).padStart(2,"0")+"</span><b>"+step.label+"</b>";
   button.classList.toggle("is-current",step.key===activeKey);
   button.classList.toggle("is-done",i<idx);
   button.disabled=i>=idx;
   if(i<idx)button.addEventListener("click",()=>{activeKey=step.key;render();});
   bar.append(button);
  });
  bar.style.setProperty("--step-progress",(visible.length>1?idx/(visible.length-1)*100:0)+"%");
  back.hidden=idx===0;next.hidden=stepIsLast(visible,idx);submit.hidden=!stepIsLast(visible,idx);
  next.textContent=idx===visible.length-2?"Vérifier ma demande →":"Continuer →";
  nav.classList.toggle("is-final",stepIsLast(visible,idx));
  if(message)message.textContent="";
  panels.forEach(panel=>{const stepMessage=panel.querySelector(".ml-booking-step-message");if(stepMessage)stepMessage.textContent="";});
  if(activeKey==="review")renderSummary();
 }
 function stepIsLast(visible,idx){return idx===visible.length-1;}
 function renderSummary(){
  let box=panels[6].querySelector(".ml-booking-summary");if(box)box.remove();
  box=document.createElement("div");box.className="ml-booking-summary";
  const service=$("#service-type")?.selectedOptions[0]?.textContent||"Service";
  const kind=$("#delivery-kind")?.selectedOptions[0]?.textContent||"";
  const description=$("#request-description")?.value.trim()||"";
  const locationText=$("#service-type").value==="passenger_transport"?$("#pickup-address").value:($("#delivery-address").value||"Position GPS");
  const asap=$("#order-form input[name=is_asap]").checked;
 const schedule=asap?"Dès que possible":($("#order-form input[name=requested_date]").value+" · "+$("#order-form input[name=requested_time]").value);
 const rows=[["Service",service],...(service==="delivery"?[["Type",kind]]:[]),["Description",description],["Position GPS",locationText],["Retrait",$("#pickup-address").value||"À convenir si nécessaire"],["Horaire",schedule]];
  const title=document.createElement("b");title.textContent="Récapitulatif";box.append(title);
  rows.filter(x=>x[1]).forEach(([label,value])=>{const row=document.createElement("p");const strong=document.createElement("strong");strong.textContent=label+" : ";row.append(strong,document.createTextNode(value));box.append(row);});
  panels[6].insertBefore(box,submit||message);
 }
 async function validateCurrent(){
  const service=$("#service-type").value;
  if(activeKey==="service"&&!service){msg("order-message","Choisissez un service.");return false;}
  if(activeKey==="kind"&&!$("#delivery-kind").value){msg("order-message","Choisissez le type de demande.");return false;}
  if(activeKey==="restaurant"&&!$("#restaurant-name").value.trim()){msg("order-message","Indiquez le nom du restaurant.");$("#restaurant-name").focus();return false;}
  if(activeKey==="details"&&$("#request-description").value.trim().length<3){msg("order-message","Ajoutez quelques détails sur votre demande.");$("#request-description").focus();return false;}
  if(activeKey==="location"){
   const target=service==="passenger_transport"?"pickup":"delivery";
   if(!customerGpsIsFresh()||!hasValidCoordinatePair(target)){msg("order-message",customerGpsPosition?"Votre position GPS date de plus de 5 minutes. Actualisez-la pour continuer.":"Votre position GPS précise est obligatoire. Actualisez votre position puis réessayez.");requestCustomerLocation(false);return false;}
   if(service==="passenger_transport"&&!$("#delivery-address").value.trim()){msg("order-message","Saisissez votre destination.");$("#delivery-address").focus();return false;}
   if(service==="passenger_transport"&&!await geocodeOrderAddress("delivery"))return false;
   if($("#pickup-address").value.trim()&&!await geocodeOrderAddress("pickup"))return false;
  }
  if(activeKey==="time"&&!$("#order-form input[name=is_asap]").checked){
   const date=$("#order-form input[name=requested_date]").value,time=$("#order-form input[name=requested_time]").value;
   if(!date||!time){msg("order-message","Choisissez la date et l’heure souhaitées, ou réactivez « Dès que possible ».");return false;}
   if(new Date(date+"T"+time+":00").getTime()<=Date.now()){msg("order-message","Choisissez une date et une heure futures.");return false;}
  }
  return true;
 }
 next.addEventListener("click",async()=>{if(!await validateCurrent())return;const visible=visibleSteps(),idx=visible.findIndex(s=>s.key===activeKey);activeKey=visible[Math.min(idx+1,visible.length-1)].key;render();});
 back.addEventListener("click",()=>{const visible=visibleSteps(),idx=visible.findIndex(s=>s.key===activeKey);activeKey=visible[Math.max(0,idx-1)].key;render();});
 $("#service-type")?.addEventListener("change",()=>{activeKey="service";render();});
 $("#delivery-kind")?.addEventListener("change",()=>{if(activeKey==="restaurant"&&!visibleSteps().some(s=>s.key==="restaurant"))activeKey="details";render();});
 render();
}
async function loadCustomerTracking(){
 const host=$("#customer-active-order-info");if(!host)return;
 const {data,error}=await db.rpc("customer_active_order");
 if(error){host.textContent="Le suivi sera disponible dès que votre demande sera acceptée.";return;}
 const order=data?.[0];
 if(!order){host.textContent="Aucune mission en cours. Retrouvez vos demandes terminées dans « Mes commandes ».";return;}
 host.replaceChildren();
 const heading=document.createElement("strong");heading.textContent=order.public_reference+" · "+statusLabel(order.status,order);host.append(heading);
 const info=document.createElement("p");info.className="muted-copy";info.textContent=orderTypeLabel(order)+" — "+order.request_description;host.append(info);
 host.append(renderOrderTimeline(order.status,order.service_type,order.delivery_kind));
 const provider=document.createElement("p");provider.className="tracking-provider";provider.textContent="Votre prestataire : "+(order.provider_name||"Partenaire MICHLET");host.append(provider);
 if(order.provider_phone){const phone=document.createElement("a");phone.href="tel:"+order.provider_phone.replace(/[^+0-9]/g,"");phone.className="tracking-call";phone.textContent="Appeler le prestataire";host.append(phone);}
 const updated=document.createElement("small");updated.className="muted-copy";const locationAge=order.provider_location_updated_at?Math.max(0,Math.round((Date.now()-new Date(order.provider_location_updated_at).getTime())/1000)):null;updated.textContent=order.status==="awaiting_customer_confirmation"?"Le prestataire a signalé la fin de la mission.":locationAge===null?"En attente de la première position GPS du prestataire.":locationAge<=60?"Position GPS actualisée il y a "+locationAge+" s.":"Dernière position GPS reçue il y a "+locationAge+" s. Elle peut ne plus refléter la position actuelle.";host.append(updated);
 if(order.status==="awaiting_customer_confirmation"){
  const confirm=document.createElement("button");confirm.type="button";confirm.className="btn customer-confirm-order";confirm.textContent="Confirmer la réception";
  confirm.addEventListener("click",async()=>{confirm.disabled=true;confirm.textContent="Confirmation…";const {error:confirmError}=await db.rpc("customer_confirm_order",{p_order_id:order.id});if(confirmError){confirm.disabled=false;confirm.textContent="Confirmer la réception";msg("order-message","Impossible de confirmer pour le moment. Réessayez.");return;}await loadCustomerTracking();await loadCustomerOrders();});
  host.append(confirm);
 }
}
async function drawProviderActiveRoute(order){
 if(!providerMap||!order)return;
 const host=$("#provider-active-order");
 let statusNode=host?.querySelector(".provider-route-status");
 if(!statusNode&&host){statusNode=document.createElement("p");statusNode.className="muted-copy provider-route-status";host.append(statusNode);}
 if(order.status==="awaiting_customer_confirmation"){if(providerRouteLine){providerRouteLine.remove();providerRouteLine=null;}if(statusNode)statusNode.textContent="Mission terminée. En attente de la confirmation du client.";return;}
 if(statusNode)statusNode.textContent="Récupération de votre position GPS…";
 const numeric=(v,min,max)=>{if(v===null||v===undefined||v==="")return null;const n=Number(v);return Number.isFinite(n)&&n>=min&&n<=max?n:null;};const latitude=v=>numeric(v,-90,90),longitude=v=>numeric(v,-180,180),meters=v=>numeric(v,0,10000);
 let current=providerMarker?.getLatLng()||null,accuracy=null,locationUpdatedAt=null;
 if(!current){
  const {data:{user}}=await db.auth.getUser();
  if(user){
   const {data,error}=await db.from("provider_locations").select("latitude,longitude,accuracy_m,updated_at").eq("provider_user_id",user.id).maybeSingle();
   const lat=latitude(data?.latitude),lng=longitude(data?.longitude);
   if(!error&&lat!==null&&lng!==null){
    current=L.latLng(lat,lng);accuracy=meters(data.accuracy_m);locationUpdatedAt=data.updated_at;
    providerMarker=L.marker([lat,lng]).bindPopup("Ma position GPS").addTo(providerMap);
   }
  }
 }else{
  const {data:{user}}=await db.auth.getUser();
  if(user){const {data}=await db.from("provider_locations").select("accuracy_m,updated_at").eq("provider_user_id",user.id).maybeSingle();accuracy=meters(data?.accuracy_m);locationUpdatedAt=data?.updated_at||null;}
 }
 if(!current){
  if(statusNode)statusNode.textContent="Votre position GPS n’est pas disponible. Activez En ligne et autorisez la localisation.";
  return;
 }
 if(!providerMarker)providerMarker=L.marker([current.lat,current.lng]).bindPopup("Ma position GPS").addTo(providerMap);
 else providerMarker.setLatLng([current.lat,current.lng]);
 const pickupLat=latitude(order.pickup_latitude),pickupLng=longitude(order.pickup_longitude);
 const deliveryLat=latitude(order.delivery_latitude),deliveryLng=longitude(order.delivery_longitude);
 const pickupExists=pickupLat!==null&&pickupLng!==null,deliveryExists=deliveryLat!==null&&deliveryLng!==null;
 const pickupPending=!["picked_up","in_delivery","delivered"].includes(order.status);
 if(deliveryExists){
  const p=[deliveryLat,deliveryLng];
  if(providerDeliveryMarker)providerDeliveryMarker.setLatLng(p);
  else providerDeliveryMarker=L.marker(p).bindPopup("Position du client / destination").addTo(providerMap);
 }else if(providerDeliveryMarker){providerDeliveryMarker.remove();providerDeliveryMarker=null;}
 if(pickupExists){
  const p=[pickupLat,pickupLng];
  if(providerPickupMarker)providerPickupMarker.setLatLng(p);
  else providerPickupMarker=L.circleMarker(p,{radius:8,color:"#16865f",weight:3,fillColor:"#35b88b",fillOpacity:1}).bindPopup("Point de retrait").addTo(providerMap);
 }else if(providerPickupMarker){providerPickupMarker.remove();providerPickupMarker=null;}
 let target=null,targetLabel="";
 if(pickupPending){
  if(pickupExists){target=L.latLng(pickupLat,pickupLng);targetLabel="point de retrait";}
 }else if(deliveryExists){target=L.latLng(deliveryLat,deliveryLng);targetLabel=order.service_type==="passenger_transport"?"destination finale":"client / destination";}
 const visible=[providerMarker,providerPickupMarker,providerDeliveryMarker].filter(Boolean);
 if(visible.length){providerMap.invalidateSize();providerMap.fitBounds(L.featureGroup(visible).getBounds().pad(.2));}
 const googleTarget=target;
 let nav=$("#provider-google-navigation");
 if(!nav&&host){nav=document.createElement("a");nav.id="provider-google-navigation";nav.className="btn secondary";nav.target="_blank";nav.rel="noopener noreferrer";nav.textContent="Démarrer la navigation Google Maps";host.append(nav);}
 if(nav&&googleTarget){nav.href="https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(googleTarget.lat+","+googleTarget.lng)+"&travelmode=driving&dir_action=navigate";nav.hidden=false;}else if(nav){nav.hidden=true;nav.removeAttribute("href");}
 if(!target){
  if(providerRouteLine){providerRouteLine.remove();providerRouteLine=null;}
  if(statusNode)statusNode.textContent=pickupPending?"Le point de retrait n’est pas encore défini. Les positions GPS disponibles sont affichées ; confirmez le lieu de retrait avec le client.":"Les coordonnées de la destination ne sont pas disponibles.";
  return;
 }
 const coords=current.lng+","+current.lat+";"+target.lng+","+target.lat;
 const geometryKey=order.id+":"+order.status+":"+coords;
 if(providerRouteLine&&providerRouteLine._geometryKey===geometryKey){
  if(statusNode)statusNode.textContent="Itinéraire routier vers "+targetLabel+" affiché."+(accuracy!==null?" GPS ±"+Math.round(accuracy)+" m.":"");
  return;
 }
 if(statusNode)statusNode.textContent="Calcul de l’itinéraire routier vers "+targetLabel+"…";
 try{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  let response;
  try{response=await fetch("https://router.project-osrm.org/route/v1/driving/"+coords+"?overview=full&geometries=geojson&steps=false",{signal:controller.signal});}
  finally{clearTimeout(timeout);}
  if(!response.ok)throw new Error("routing unavailable");
  const result=await response.json();if(!result.routes?.[0])throw new Error("no route");
  if(providerRouteLine)providerRouteLine.remove();
  providerRouteLine=L.geoJSON(result.routes[0].geometry,{style:{color:"#e6ad28",weight:7,opacity:1}}).addTo(providerMap);
  providerRouteLine._geometryKey=geometryKey;
  providerMap.fitBounds(L.featureGroup([providerRouteLine,...visible]).getBounds().pad(.18));
  const km=(result.routes[0].distance/1000).toFixed(1).replace(".",",");
  const age=locationUpdatedAt?Math.max(0,Math.round((Date.now()-new Date(locationUpdatedAt).getTime())/1000)):null;
  if(statusNode)statusNode.textContent="Itinéraire vers "+targetLabel+" · "+km+" km par la route"+(accuracy!==null?" · GPS ±"+Math.round(accuracy)+" m":"")+(age!==null?" · position mise à jour il y a "+age+" s":"")+".";
 }catch(error){
  if(statusNode)statusNode.textContent="Les deux positions sont affichées, mais le tracé routier est momentanément indisponible. Utilisez Google Maps pour la navigation.";
 }
}
async function loadProviderActiveOrder(){
 const host=$("#provider-active-order");if(!host)return;
 const {data,error}=await db.rpc("provider_active_order");
 if(error){host.textContent="Impossible de charger la mission en cours.";return;}
 const order=data?.[0];
 if(!order){
  host.textContent="Aucune mission acceptée en cours.";lastProviderActiveId=null;lastProviderRouteKey=null;
  if(providerRouteLine){providerRouteLine.remove();providerRouteLine=null;}
  if(providerPickupMarker){providerPickupMarker.remove();providerPickupMarker=null;}
  if(providerDeliveryMarker){providerDeliveryMarker.remove();providerDeliveryMarker=null;}
  return;
 }
 host.replaceChildren();
 const title=document.createElement("strong");title.textContent=order.public_reference+" · "+statusLabel(order.status,order);host.append(title);
 const details=document.createElement("p");details.className="muted-copy";details.textContent=orderTypeLabel(order)+" — "+order.request_description;host.append(details);
 host.append(renderOrderTimeline(order.status,order.service_type,order.delivery_kind,"provider"));
 if(order.restaurant_name){const rest=document.createElement("p");rest.className="muted-copy";rest.textContent="Restaurant : "+order.restaurant_name;host.append(rest);}
 const contact=document.createElement("p");contact.className="muted-copy";contact.textContent="Client : "+order.customer_name+" · "+order.customer_phone;host.append(contact);
 const route=document.createElement("p");route.className="muted-copy";route.textContent="Départ : "+(order.pickup_address||"Point de retrait à définir")+" → Destination : "+order.delivery_address;host.append(route);
 const hasPickup=order.pickup_latitude!==null&&order.pickup_latitude!==undefined&&order.pickup_longitude!==null&&order.pickup_longitude!==undefined&&Number.isFinite(Number(order.pickup_latitude))&&Number.isFinite(Number(order.pickup_longitude));
 if(order.service_type!=="passenger_transport"&&!hasPickup&&["confirmed","heading_to_pickup"].includes(order.status)){
  const editor=document.createElement("div");editor.className="provider-pickup-editor";
  const label=document.createElement("strong");label.textContent="Définir le point de retrait";
  const hint=document.createElement("small");hint.textContent="Saisissez l’adresse du restaurant, du magasin ou du lieu de chargement convenu avec le client.";
  const input=document.createElement("input");input.type="text";input.value=order.pickup_address||"";input.placeholder="Adresse du point de retrait";input.autocomplete="street-address";
  const save=document.createElement("button");save.type="button";save.className="btn secondary";save.textContent="Enregistrer le point de retrait";
  save.addEventListener("click",async()=>{
   const address=input.value.trim();if(address.length<3){msg("online-message","Saisissez une adresse de retrait valide.");input.focus();return;}
   save.disabled=true;save.textContent="Recherche de l’adresse…";
   const point=await geocodeProviderPickupAddress(address);
   if(!point){save.disabled=false;save.textContent="Enregistrer le point de retrait";msg("online-message","Adresse introuvable. Précisez le lieu dans Aïn El Hammam puis réessayez.");return;}
   const {error:pickupError}=await db.rpc("provider_set_pickup_location",{p_order_id:order.id,p_pickup_address:point.address,p_pickup_latitude:point.latitude,p_pickup_longitude:point.longitude});
   if(pickupError){save.disabled=false;save.textContent="Enregistrer le point de retrait";msg("online-message","Impossible d’enregistrer le point de retrait. Réessayez.");return;}
   msg("online-message","Point de retrait enregistré. L’itinéraire est actualisé.");
   await loadProviderActiveOrder();
  });
  editor.append(label,hint,input,save);host.append(editor);
 }
 const pickupAction=order.service_type==="passenger_transport"?"Je pars vers le passager":order.service_type==="goods_transport"?"Je pars vers le chargement":order.delivery_kind==="food"?"Je pars au restaurant":order.delivery_kind==="shopping"?"Je pars au magasin":"Je pars récupérer le colis";
 const pickedAction=order.service_type==="passenger_transport"?"Le passager est à bord":order.service_type==="goods_transport"?"Marchandise chargée":order.delivery_kind==="food"?"Repas récupéré":order.delivery_kind==="shopping"?"Achats récupérés":"Colis récupéré";
 const next={confirmed:["heading_to_pickup",pickupAction],heading_to_pickup:["picked_up",pickedAction],picked_up:["in_delivery",order.service_type==="passenger_transport"?"Démarrer le trajet":order.service_type==="goods_transport"?"Démarrer le transport":"Démarrer la livraison"],in_delivery:["awaiting_customer_confirmation","J’ai terminé la mission"]}[order.status];
 if(next&&!(order.service_type!=="passenger_transport"&&!hasPickup&&["confirmed","heading_to_pickup"].includes(order.status))){
  const btn=document.createElement("button");btn.type="button";btn.className="btn";btn.textContent=next[1];
  btn.addEventListener("click",async()=>{btn.disabled=true;btn.textContent="Mise à jour…";const {error:updateError}=await db.rpc("provider_update_order_status",{p_order_id:order.id,p_new_status:next[0]});if(updateError){btn.disabled=false;btn.textContent=next[1];msg("online-message","Impossible de mettre à jour le statut. Réessayez.");return;}msg("online-message","Statut mis à jour : "+statusLabel(next[0],order));await loadProviderActiveOrder();});
  host.append(btn);
 }else if(order.status==="awaiting_customer_confirmation"){
  const note=document.createElement("p");note.className="muted-copy";note.textContent="La mission est terminée. Elle sera clôturée lorsque le client confirmera la réception.";host.append(note);
 }
 initProviderMap();const providerPos=providerMarker?providerMarker.getLatLng():null;const routeKey=order.id+":"+order.status+":"+(providerPos?providerPos.lat.toFixed(4)+","+providerPos.lng.toFixed(4):"no-gps");lastProviderRouteKey=routeKey;await drawProviderActiveRoute(order);lastProviderActiveId=order.id;
}

async function startRealtime(){
 const {data:{user}}=await db.auth.getUser();if(!user)return;
 if(realtimeChannel){await db.removeChannel(realtimeChannel);realtimeChannel=null;}
 realtimeChannel=db.channel("michlet-live-"+page+"-"+user.id)
  .on("postgres_changes",{event:"*",schema:"public",table:"orders"},()=>{
   if(page==="customer"){loadCustomerOrders();loadCustomerTracking();}
   else{loadProviderActiveOrder();}
  })
  .on("postgres_changes",{event:"*",schema:"public",table:"provider_locations"},()=>{
   if(page==="customer")loadCustomerTracking();
   else loadProviderActiveOrder();
  })
  .subscribe();
}
function startRefresh(){
 if(refreshTimer)clearInterval(refreshTimer);
 refreshTimer=setInterval(()=>{
  if(!activeProfile)return;
  if(page==="customer"){loadCustomerOrders();loadCustomerTracking();}
  else{loadProviderOrders();loadProviderActiveOrder();}
 },5000);
}

function show(p){
 activeProfile=p;startRealtime();const workspace=$("#"+(page==="customer"?"customer-workspace":"provider-workspace"));if(!workspace){location.href=page==="customer"?"./client.html":"./partenaire.html";return;}if($("#client-public-home"))$("#client-public-home").hidden=true;if($("#auth-card"))$("#auth-card").hidden=true;workspace.hidden=false;$("#welcome-name").textContent="Bonjour, "+p.full_name;const headerAccount=document.querySelector(".ml-client-header-account");if(headerAccount)headerAccount.hidden=false;const headerName=$("#client-header-name");if(headerName)headerName.textContent=p.full_name||"Mon compte";
 if(page==="provider"){const toggle=$("#online-toggle");if(!toggle)return;const ok=p.is_approved===true;$("#approval-note").textContent=ok?"Votre profil est validé. Activez votre disponibilité pour recevoir les demandes compatibles.":"Votre profil est en attente de validation. Vous pourrez passer en ligne après approbation.";toggle.disabled=!ok;toggle.checked=p.is_online===true;initProviderMap();if(p.is_online)startLocationWatch();loadProviderOrders();loadProviderActiveOrder();}
 else{const queryService=new URLSearchParams(location.search).get("service");const requested=selectedPublicService||(["delivery","passenger_transport","goods_transport"].includes(queryService)?queryService:null);if(requested){const service=$("#service-type");if(service){service.value=requested;service.dispatchEvent(new Event("change"));}if(selectedPublicKind&&$("#delivery-kind")){$("#delivery-kind").value=selectedPublicKind;$("#delivery-kind").dispatchEvent(new Event("change"));}startBookingFlow?.(requested);requestCustomerLocation(true);}loadCustomerOrders();loadCustomerTracking();}
 startRefresh();
}
async function loadCustomerOrders(){const host=$("#customer-orders");if(!host)return;host.replaceChildren();const {data,error}=await db.from("orders").select("id,public_reference,service_type,delivery_kind,restaurant_name,request_description,status,created_at,final_fee_dzd").order("created_at",{ascending:false}).limit(30);if(error){host.textContent="Impossible de charger vos commandes pour le moment.";return;}if(!data?.length){host.textContent="Vous n’avez pas encore de commande.";return;}data.forEach(o=>{const card=makeCard(o.public_reference,orderTypeLabel(o)+" · "+o.request_description,o.status,o);if(o.final_fee_dzd!=null){const fee=document.createElement("p");fee.textContent="Montant final : "+Number(o.final_fee_dzd).toLocaleString("fr-FR")+" DA";card.append(fee);}if(o.status==="pending"){const cancel=document.createElement("button");cancel.type="button";cancel.className="btn secondary";cancel.textContent="Annuler la demande";cancel.addEventListener("click",async()=>{if(!window.confirm("Voulez-vous vraiment annuler cette demande ?"))return;cancel.disabled=true;cancel.textContent="Annulation…";const {error:cancelError}=await db.rpc("customer_cancel_pending_order",{p_order_id:o.id});if(cancelError){cancel.disabled=false;cancel.textContent="Annuler la demande";msg("order-message","Impossible d’annuler. La demande a peut-être déjà été acceptée.");return;}msg("order-message","Votre demande a été annulée.");await loadCustomerOrders();await loadCustomerTracking();});card.append(cancel);}host.append(card);});}
function addOfferMap(card,o){
 if(!window.L||!Number.isFinite(o.pickup_latitude_approx)||!Number.isFinite(o.delivery_latitude_approx))return;
 const mapHost=document.createElement("div");mapHost.className="offer-map";card.append(mapHost);
 const note=document.createElement("p");note.className="offer-map-note";note.textContent=o.delivery_kind==="food"?"Point du restaurant affiché. L’adresse exacte du client sera révélée après acceptation.":"Positions approximatives avant acceptation. Les adresses exactes seront révélées après acceptation.";card.append(note);
 const map=L.map(mapHost,{zoomControl:false,scrollWheelZoom:false,dragging:false,doubleClickZoom:false,boxZoom:false,keyboard:false,touchZoom:false}).setView([o.pickup_latitude_approx,o.pickup_longitude_approx],10);
 L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:'© OpenStreetMap'}).addTo(map);
 const a=[o.pickup_latitude_approx,o.pickup_longitude_approx],b=[o.delivery_latitude_approx,o.delivery_longitude_approx];
 L.circleMarker(a,{radius:7,color:"#218a68",fillColor:"#35b88b",fillOpacity:1}).bindTooltip(o.delivery_kind==="food"?"Restaurant":"Départ approximatif").addTo(map);
 L.circleMarker(b,{radius:7,color:"#b77a17",fillColor:"#f4c957",fillOpacity:1}).bindTooltip("Destination approximative").addTo(map);
 const legend=document.createElement("p");legend.className="offer-map-legend";legend.textContent=(o.delivery_kind==="food"?"● Restaurant":"● Départ approximatif")+"   ◆ Destination approximative";card.append(legend);
 map.fitBounds([a,b],{padding:[18,18]});providerOfferMaps.push(map);setTimeout(()=>map.invalidateSize(),180);
}
async function loadProviderOrders(){
 const host=$("#provider-orders");if(!host)return;
 if(!activeProfile?.is_approved){providerOfferMaps.forEach(m=>m.remove());providerOfferMaps=[];providerOfferSignature=null;host.replaceChildren();host.textContent="Votre compte doit être validé par l’équipe MICHLET LOGISTIC avant de recevoir des demandes.";return;}
 if(!activeProfile.is_online){providerOfferMaps.forEach(m=>m.remove());providerOfferMaps=[];providerOfferSignature=null;host.replaceChildren();host.textContent="Passez En ligne pour afficher les demandes compatibles avec vos services et votre véhicule.";return;}
 const {data,error}=await db.rpc("provider_order_offers");
 if(error){host.textContent=String(error.message||"").toLowerCase().includes("recent gps position")?"Votre position GPS n’est pas encore actualisée. Gardez la localisation activée quelques secondes puis réessayez.":"Impossible de charger les demandes. Vérifiez votre connexion puis réessayez.";return;}
 const signature=(data||[]).map(o=>[o.id,o.created_at,o.pickup_latitude_approx,o.pickup_longitude_approx,o.delivery_latitude_approx,o.delivery_longitude_approx].join(":")).join("|");
 if(signature===providerOfferSignature)return;
 providerOfferMaps.forEach(m=>m.remove());providerOfferMaps=[];host.replaceChildren();providerOfferSignature=signature;
 if(!data?.length){host.textContent="Aucune demande compatible pour le moment. Les nouvelles demandes apparaîtront ici.";return;}
 data.forEach(o=>{
  const card=makeCard(o.public_reference,orderTypeLabel(o)+" · "+o.request_description,"pending",o);
  if(o.restaurant_name){const rest=document.createElement("p");rest.className="muted-copy";rest.textContent="Restaurant : "+o.restaurant_name;card.append(rest);}
  const schedule=document.createElement("p");schedule.className="muted-copy";schedule.textContent=o.is_asap?"Demande immédiate":("Prévue le "+(o.requested_date||"")+" à "+(o.requested_time||""));card.append(schedule);
  addOfferMap(card,o);
  const accept=document.createElement("button");accept.type="button";accept.className="btn";accept.textContent="Accepter cette demande";
  accept.addEventListener("click",async()=>{accept.disabled=true;accept.textContent="Acceptation…";const {data:accepted,error:acceptError}=await db.rpc("accept_provider_order",{p_order_id:o.id});if(acceptError){accept.disabled=false;accept.textContent="Accepter cette demande";msg("online-message","Cette demande n’est plus disponible ou ne correspond plus à votre profil.");await loadProviderOrders();return;}msg("online-message","Mission acceptée : "+(accepted?.[0]?.public_reference||o.public_reference));await loadProviderOrders();await loadProviderActiveOrder();});
  card.append(accept);host.append(card);
 });
}
async function load(){const {data,error}=await db.from(table).select("*").maybeSingle();if(!error&&data)show(data);}
async function signup(e){e.preventDefault();const f=new FormData(e.currentTarget),id=page+"-signup-message";msg(id,"Création du compte…");const meta={account_type:page,full_name:String(f.get("full_name")).trim(),phone:String(f.get("phone")).trim()};if(page==="provider"){meta.vehicle_type=f.get("vehicle_type");meta.service_types=f.getAll("service_types");if(!meta.service_types.length){msg(id,"Choisissez au moins un service.");return;}}const {data,error}=await db.auth.signUp({email:String(f.get("email")).trim(),password:String(f.get("password")),options:{data:meta,emailRedirectTo:location.origin+location.pathname}});if(error){msg(id,"Inscription impossible : "+error.message);return;}if(!data.session){msg(id,"Compte créé. Confirmez votre adresse email, puis connectez-vous.");e.currentTarget.reset();return;}await load();msg(id,"Compte créé avec succès.");}
async function login(e){e.preventDefault();const f=new FormData(e.currentTarget),id=page+"-login-message";msg(id,"Connexion…");const {error}=await db.auth.signInWithPassword({email:String(f.get("email")).trim(),password:String(f.get("password"))});if(error){msg(id,"Connexion impossible. Vérifiez vos identifiants.");return;}const {data,error:pe}=await db.from(table).select("*").maybeSingle();if(pe||!data){await db.auth.signOut();msg(id,"Ce compte n’appartient pas à cet espace. Utilisez le bon type de connexion.");return;}show(data);}
$("#"+page+"-signup-form")?.addEventListener("submit",signup);$("#"+page+"-login-form")?.addEventListener("submit",login);
if(page==="provider"){
 const vehicleInputs=[...document.querySelectorAll('input[name="vehicle_type"]')];
 const serviceInputs=[...document.querySelectorAll('input[name="service_types"]')];
 const compatible={motorcycle:["delivery"],car:["delivery","passenger_transport","goods_transport"],van:["delivery","passenger_transport","goods_transport"],truck:["delivery","goods_transport"]};
 const applyVehicleServices=()=>{
  const vehicle=vehicleInputs.find(input=>input.checked)?.value;
  if(!vehicle)return;
  serviceInputs.forEach(input=>{
   const allowed=(compatible[vehicle]||[]).includes(input.value);
   input.disabled=!allowed;
   input.checked=allowed;
  });
 };
 vehicleInputs.forEach(input=>input.addEventListener("change",applyVehicleServices));
 applyVehicleServices();
}
if(page==="customer"&&$("#order-form")){
 const publicHome=$("#client-public-home"),authCard=$("#auth-card");
 document.querySelectorAll("[data-public-service]").forEach(button=>button.addEventListener("click",()=>{
  selectedPublicService=button.dataset.publicService;
  selectedPublicKind=button.dataset.publicKind||null;
  publicHome.hidden=true;authCard.hidden=false;
  authCard.scrollIntoView({behavior:"smooth",block:"start"});
 }));
 $("#public-login-cta")?.addEventListener("click",()=>{publicHome.hidden=true;authCard.hidden=false;authCard.scrollIntoView({behavior:"smooth",block:"start"});});
 $("#back-to-public")?.addEventListener("click",()=>{authCard.hidden=true;publicHome.hidden=false;publicHome.scrollIntoView({behavior:"smooth",block:"start"});});
 enhanceOrderForm();initClientTabs();
 const bookingPanel=$(".booking-panel");if(bookingPanel)bookingPanel.hidden=true;
 const serviceSelect=$("#service-type"),kind=$("#delivery-kind"),kindWrap=$("#delivery-kind-wrap"),restaurant=$("#restaurant-fields"),description=$("#request-description"),descriptionTitle=$("#request-description-title");
 const modes={
  delivery:{pickup:"Point de retrait / restaurant (facultatif)",destination:"Votre position actuelle (GPS)",description:"Détails de la commande",placeholder:"Décrivez le repas, le colis ou les achats…"},
  passenger_transport:{pickup:"Votre position de départ (GPS)",destination:"Où souhaitez-vous aller ?",description:"Informations sur les passagers",placeholder:"Nombre de passagers, bagages ou précisions…"},
  goods_transport:{pickup:"Lieu de chargement (facultatif)",destination:"Votre position actuelle (GPS)",description:"Que souhaitez-vous transporter ?",placeholder:"Type de marchandise, volume, poids et précisions…"}
 };
 function setService(value){
  serviceSelect.value=value;const mode=modes[value]||modes.delivery;kindWrap.hidden=value!=="delivery";restaurant.hidden=!(value==="delivery"&&kind.value==="food");
  $("#pickup-label").textContent=mode.pickup;$("#destination-label").textContent=mode.destination;
  $("#pickup-address").required=value==="passenger_transport";$("#delivery-address").required=true;
  $("#pickup-address").readOnly=value==="passenger_transport";$("#delivery-address").readOnly=value!=="passenger_transport";
  descriptionTitle.firstChild.textContent=mode.description;description.placeholder=mode.placeholder;
  if(customerGpsPosition)applyCustomerGpsToService();
  document.querySelectorAll("[data-service-choice]").forEach(btn=>btn.classList.toggle("active",btn.dataset.serviceChoice===value));
 }
 function setDeliveryKind(){
  restaurant.hidden=kind.value!=="food";
  $("#pickup-label").textContent=kind.value==="food"?"Restaurant / point de retrait (facultatif)":kind.value==="parcel"?"Lieu de récupération du colis (facultatif)":"Magasin / lieu des achats (facultatif)";
  descriptionTitle.firstChild.textContent=kind.value==="food"?"Que souhaitez-vous commander ?":kind.value==="parcel"?"Description du colis":"Liste des courses / achats";
  description.placeholder=kind.value==="food"?"Ex. : pizza, sandwich, boissons…":kind.value==="parcel"?"Décrivez le colis à récupérer…":"Décrivez les achats à effectuer…";
 }
 document.querySelectorAll("[data-service-choice]").forEach(btn=>btn.addEventListener("click",()=>{const value=btn.dataset.serviceChoice;serviceSelect.value=value;serviceSelect.dispatchEvent(new Event("change"));startBookingFlow?.(value);requestCustomerLocation(true);}));
 serviceSelect.addEventListener("change",()=>{customerGpsPosition=null;["pickup","delivery"].forEach(which=>{$("#"+which+"-latitude").value="";$("#"+which+"-longitude").value="";$("#"+which+"-address").value="";});setService(serviceSelect.value);updateCustomerLocationStatus("Actualisez votre position GPS pour ce service.",false);});kind.addEventListener("change",setDeliveryKind);["pickup","delivery"].forEach(which=>$("#"+which+"-address")?.addEventListener("input",()=>{$("#"+which+"-latitude").value="";$("#"+which+"-longitude").value="";}));
 const requestedService=new URLSearchParams(location.search).get("service");setService(["delivery","passenger_transport","goods_transport"].includes(requestedService)?requestedService:"delivery");setDeliveryKind();serviceSelect.dispatchEvent(new Event("change"));kind.dispatchEvent(new Event("change"));
}
async function providerHasActiveMission(){const {data,error}=await db.rpc("provider_active_order");if(error){msg("online-message","Impossible de vérifier votre mission en cours. Réessayez avant de changer votre disponibilité.");return null;}return Boolean(data?.length);}
$("#logout")?.addEventListener("click",async()=>{if(page==="provider"){const active=await providerHasActiveMission();if(active===null)return;if(active){msg("online-message","Vous avez une mission en cours. Restez connecté jusqu’à la confirmation du client afin de conserver le suivi GPS.");$("#provider-active-order")?.scrollIntoView({behavior:"smooth",block:"center"});return;}const {data:{user}}=await db.auth.getUser();if(user)await db.from("provider_profiles").update({is_online:false,updated_at:new Date().toISOString()}).eq("user_id",user.id);}stopLocationWatch();if(realtimeChannel)await db.removeChannel(realtimeChannel);if(refreshTimer)clearInterval(refreshTimer);await db.auth.signOut();location.reload();});
if(page==="provider")$("#online-toggle")?.addEventListener("change",async e=>{const desired=e.target.checked;if(!desired){const active=await providerHasActiveMission();if(active===null){e.target.checked=true;return;}if(active){e.target.checked=true;msg("online-message","Impossible de passer hors ligne pendant une mission. Attendez la confirmation du client.");return;}}const {data:{user}}=await db.auth.getUser();const {error}=await db.from("provider_profiles").update({is_online:desired,updated_at:new Date().toISOString()}).eq("user_id",user.id);if(error){e.target.checked=!desired;msg("online-message","Impossible de modifier votre disponibilité.");}else{activeProfile.is_online=desired;msg("online-message",desired?"Vous êtes en ligne.":"Vous êtes hors ligne.");if(desired)startLocationWatch();else stopLocationWatch();loadProviderOrders();loadProviderActiveOrder();}});
if(page==="customer")$("#use-my-location")?.addEventListener("click",()=>requestCustomerLocation(false));
if(page==="customer")$("#order-form")?.addEventListener("submit",async e=>{
 e.preventDefault();let f=new FormData(e.currentTarget);const asap=f.get("is_asap")==="on",service=f.get("service_type"),kind=f.get("delivery_kind"),restaurantName=String(f.get("restaurant_name")||"").trim();
 const gpsTarget=service==="passenger_transport"?"pickup":"delivery";
 if(!customerGpsPosition||!customerGpsIsFresh()||!hasValidCoordinatePair(gpsTarget)){
  msg("order-message",customerGpsPosition?"Votre position GPS est absente ou trop ancienne. Actualisez-la avant l’envoi.":"Votre position GPS est obligatoire. Appuyez sur « Obtenir ma position GPS » et autorisez l’accès à la localisation.");requestCustomerLocation(false);return;
 }
 if(service==="passenger_transport"&&!String(f.get("delivery_address")||"").trim()){
  msg("order-message","Saisissez l’adresse de destination de votre trajet.");return;
 }
 if(service==="passenger_transport"&&!await geocodeOrderAddress("delivery"))return;
 if(String(f.get("pickup_address")||"").trim()&&(!f.get("pickup_latitude")||!f.get("pickup_longitude"))&&!await geocodeOrderAddress("pickup"))return;
 f=new FormData(e.currentTarget);
 if(service!=="passenger_transport"&&!hasValidCoordinatePair("delivery")){
  msg("order-message","Votre position GPS n’a pas été ajoutée. Réessayez la localisation.");return;
 }
 const descriptionText=String(f.get("request_description")||"").trim();
 if(descriptionText.length<3){msg("order-message","Ajoutez quelques détails à votre demande.");return;}
 if(service==="delivery"&&!["food","parcel","shopping"].includes(kind)){msg("order-message","Choisissez le type de livraison.");return;}
 if(service==="delivery"&&kind==="food"&&restaurantName.length<2){msg("order-message","Indiquez le nom du restaurant.");return;}
 if(!asap){
  const requestedDate=String(f.get("requested_date")||""),requestedTime=String(f.get("requested_time")||"");
  if(!requestedDate||!requestedTime||new Date(requestedDate+"T"+requestedTime+":00").getTime()<Date.now()-60000){msg("order-message","Choisissez une date et une heure futures, ou activez « Dès que possible ».");return;}
 }
 let details=descriptionText;
 if(service==="delivery")details="["+({food:"REPAS",parcel:"COLIS",shopping:"COURSES"}[kind]||"LIVRAISON")+"] "+(kind==="food"?"Restaurant : "+restaurantName+" · ":"")+details;
 msg("order-message","Envoi en cours…");
 const {data,error}=await db.rpc("submit_service_order",{p_customer_name:activeProfile?.full_name||"",p_customer_phone:activeProfile?.phone||"",p_service_type:service,p_delivery_kind:service==="delivery"?kind:null,p_restaurant_name:service==="delivery"&&kind==="food"?restaurantName:null,p_request_description:details,p_pickup_address:String(f.get("pickup_address")||"").trim()||null,p_pickup_latitude:f.get("pickup_latitude")?Number(f.get("pickup_latitude")):null,p_pickup_longitude:f.get("pickup_longitude")?Number(f.get("pickup_longitude")):null,p_delivery_address:f.get("delivery_address"),p_delivery_latitude:f.get("delivery_latitude")?Number(f.get("delivery_latitude")):null,p_delivery_longitude:f.get("delivery_longitude")?Number(f.get("delivery_longitude")):null,p_requested_date:asap?null:(f.get("requested_date")||null),p_requested_time:asap?null:(f.get("requested_time")||null),p_is_asap:asap});
 if(error){if(error.code==="23505"&&String(error.message||"").includes("orders_one_active_per_customer_idx"))msg("order-message","Vous avez déjà une demande en cours. Attendez sa clôture avant d’envoyer une nouvelle demande.");else msg("order-message","Impossible d’envoyer la demande. Vérifiez les champs et réessayez.");console.error(error);return;}
 msg("order-message","Demande envoyée ! Référence : "+(data?.[0]?.public_reference||"confirmée"));
 e.currentTarget.reset();customerGpsPosition=null;serviceSelect.value=service;kind.value=kind||"food";setService(service);setDeliveryKind();updateCustomerLocationStatus("Actualisez votre position GPS pour la prochaine commande.",false);
 ["pickup","delivery"].forEach(which=>{$("#"+which+"-latitude").value="";$("#"+which+"-longitude").value="";});
 $("#delivery-kind").value="food";setDeliveryKind();requestCustomerLocation(true);
 await loadCustomerOrders();await loadCustomerTracking();
});
(async()=>{const {data:{session}}=await db.auth.getSession();if(session)await load();})();
