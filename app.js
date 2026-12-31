/* Public browser configuration: publishable keys are designed for browser use; RLS protects all data. */
const SUPABASE_URL = "https://vyanyfltvlrosnzkkcoo.supabase.co";
const SUPABASE_KEY = "sb_publishable_ywgCNV_cKrcMIP4vJU3MzQ_mgUzSDy0";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (s) => document.querySelector(s);
const form = $("#order-form");
const msg = $("#form-message");
const dateInput = $("#date");
const timeSelect = $("#time");
const asap = $("#asap");
const day = new Date().getDay();
const closedFriday = 5;
function buildTimes(){timeSelect.innerHTML='<option value="">Choisir une heure</option>';const month=dateInput.value?new Date(dateInput.value+"T12:00:00").getMonth():new Date().getMonth();const summer=month>=5&&month<=7;for(let mins=510;mins<=(summer?1410:1260);mins+=30){const h=Math.floor(mins/60),m=mins%60;const t=String(h).padStart(2,"0")+":"+String(m).padStart(2,"0");timeSelect.add(new Option(t,t));}} 
buildTimes();
const minDate=new Date();minDate.setDate(minDate.getDate()+1);dateInput.min=minDate.toISOString().slice(0,10);
asap.addEventListener("change",()=>{dateInput.disabled=timeSelect.disabled=asap.checked;dateInput.required=timeSelect.required=!asap.checked;});
asap.dispatchEvent(new Event("change"));
dateInput.addEventListener("change",()=>{const d=new Date(dateInput.value+"T12:00:00");if(d.getDay()===closedFriday){msg.textContent="Le vendredi est un jour de repos. Choisissez un autre jour.";dateInput.value="";}buildTimes();});
form.addEventListener("submit",async(e)=>{e.preventDefault();msg.textContent="Envoi en cours…";const f=new FormData(form);const payload={p_customer_name:f.get("customer_name"),p_customer_phone:f.get("customer_phone"),p_service_type:f.get("service_type"),p_request_description:f.get("request_description"),p_pickup_address:f.get("pickup_address")||"",p_pickup_latitude:f.get("pickup_latitude")?Number(f.get("pickup_latitude")):null,p_pickup_longitude:f.get("pickup_longitude")?Number(f.get("pickup_longitude")):null,p_delivery_address:f.get("delivery_address"),p_delivery_latitude:f.get("delivery_latitude")?Number(f.get("delivery_latitude")):null,p_delivery_longitude:f.get("delivery_longitude")?Number(f.get("delivery_longitude")):null,p_requested_date:f.get("is_asap")?null:f.get("requested_date"),p_requested_time:f.get("is_asap")?null:f.get("requested_time"),p_is_asap:Boolean(f.get("is_asap"))};const {data,error}=await db.rpc("submit_public_order",payload);if(error){msg.textContent="Impossible d’envoyer la demande. Vérifiez les champs puis réessayez.";console.error(error);return;}const ref=data?.[0]?.public_reference||"Envoyée";$("#last-reference").textContent=ref;msg.textContent="Demande envoyée ! Nous vous contacterons pour confirmer le prix et le créneau.";form.reset();asap.dispatchEvent(new Event("change"));});
$("#login-form").addEventListener("submit",async(e)=>{e.preventDefault();const f=new FormData(e.currentTarget);$("#login-message").textContent="Connexion…";const {error}=await db.auth.signInWithPassword({email:f.get("email"),password:f.get("password")});if(error){$("#login-message").textContent="Connexion impossible. Vérifiez vos identifiants et l’accès administrateur.";return;}await loadDashboard();});
async function loadDashboard(){const {data:{user}}=await db.auth.getUser();if(!user)return;const {data:admin}=await db.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();if(!admin){$("#login-message").textContent="Compte connecté mais non autorisé comme administrateur. Ajoutez son UUID à admin_users dans Supabase.";await db.auth.signOut();return;}$("#login-form").hidden=true;$("#dashboard").hidden=false;await Promise.all([loadOrders(),loadPricing()]);}
async function loadOrders(){const box=$("#orders-list");const {data,error}=await db.from("orders").select("*").order("created_at",{ascending:false}).limit(100);if(error){box.textContent="Impossible de charger les commandes.";return;}box.innerHTML="";if(!data.length){box.textContent="Aucune commande pour le moment.";return;}for(const o of data){const card=document.createElement("article");card.className="order-card";const title=document.createElement("header");const strong=document.createElement("b");strong.textContent=o.public_reference+" · "+o.customer_name;const small=document.createElement("small");small.textContent=new Date(o.created_at).toLocaleString("fr-FR");title.append(strong,small);const p=document.createElement("p");p.textContent=o.service_type.toUpperCase()+" — "+o.request_description+" | Livraison : "+o.delivery_address+" | Ramassage : "+(o.pickup_address||"À définir")+" | "+o.customer_phone;const select=document.createElement("select");for(const [v,l] of [["pending","En attente"],["confirmed","Confirmée"],["preparing","En préparation"],["in_delivery","En livraison"],["delivered","Livrée"],["cancelled","Annulée"]])select.add(new Option(l,v,v===o.status,v===o.status));select.addEventListener("change",async()=>{const {error}=await db.from("orders").update({status:select.value}).eq("id",o.id);if(error)alert("Modification impossible");});const wa=document.createElement("a");wa.href="https://wa.me/"+o.customer_phone.replace(/\D/g,"");wa.target="_blank";wa.rel="noopener";wa.textContent="Contacter via WhatsApp";wa.className="btn";card.append(title,p,select,document.createTextNode(" "),wa);box.append(card);}}
async function loadPricing(){const {data}=await db.from("pricing_settings").select("*").eq("id",true).maybeSingle();if(data)for(const k of ["base_fee_dzd","per_km_fee_dzd","minimum_fee_dzd"])$("#pricing-form").elements[k].value=data[k];}
$("#pricing-form").addEventListener("submit",async(e)=>{e.preventDefault();const f=new FormData(e.currentTarget);const row={id:true,base_fee_dzd:Number(f.get("base_fee_dzd")),per_km_fee_dzd:Number(f.get("per_km_fee_dzd")),minimum_fee_dzd:Number(f.get("minimum_fee_dzd"))};const {error}=await db.from("pricing_settings").upsert(row);$("#pricing-message").textContent=error?"Enregistrement impossible.":"Tarification enregistrée.";});
$("#logout").addEventListener("click",async()=>{await db.auth.signOut();location.reload();});
db.auth.onAuthStateChange((_event,session)=>{if(session)loadDashboard();});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));

// Interactive location picker: map clicks and GPS both populate the existing RPC fields.
const serviceAreaCenter = [36.565, 4.306]; // Aïn El Hammam
const locationMaps = {};
let lastReverseLookup = 0;
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function reverseLookup(lat, lon) {
  const delay = Math.max(0, 1100 - (Date.now() - lastReverseLookup));
  if (delay) await wait(delay);
  lastReverseLookup = Date.now();
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.search = new URLSearchParams({format:"jsonv2",lat:String(lat),lon:String(lon),zoom:"18",addressdetails:"1"}).toString();
  try {
    const response = await fetch(url, {headers:{Accept:"application/json"}});
    if (!response.ok) throw new Error("Geocoding indisponible");
    const result = await response.json();
    return result.display_name || "";
  } catch (error) {
    console.warn("Reverse geocoding unavailable", error);
    return "";
  }
}

function saveLocation(kind, latlng, label) {
  const lat = Number(latlng.lat), lon = Number(latlng.lng);
  form.elements[kind + "_latitude"].value = lat.toFixed(7);
  form.elements[kind + "_longitude"].value = lon.toFixed(7);
  const addressInput = form.elements[kind + "_address"];
  if (label) addressInput.value = label;
  const status = document.querySelector("#" + kind + "-location-status");
  status.textContent = label
    ? "Position sélectionnée : " + label
    : "Position enregistrée (" + lat.toFixed(5) + ", " + lon.toFixed(5) + "). Vous pouvez préciser l’adresse.";
}

async function chooseLocation(kind, latlng) {
  const mapState = locationMaps[kind];
  if (mapState) {
    if (mapState.marker) mapState.marker.setLatLng(latlng);
    else mapState.marker = L.marker(latlng).addTo(mapState.map);
  }
  const status = document.querySelector("#" + kind + "-location-status");
  saveLocation(kind, latlng, "");
  status.textContent = "Recherche de l’adresse…";
  const label = await reverseLookup(latlng.lat, latlng.lng);
  saveLocation(kind, latlng, label);
  if (!label) status.textContent += " Saisissez l’adresse manuellement si nécessaire.";
}

function openLocationMap(kind) {
  if (!window.L) {
    document.querySelector("#" + kind + "-location-status").textContent = "La carte ne peut pas se charger. Vous pouvez utiliser le GPS ou saisir l’adresse manuellement.";
    return;
  }
  const container = document.querySelector("#" + kind + "-map");
  const toggle = document.querySelector('[data-map-toggle="' + kind + '"]');
  container.hidden = !container.hidden;
  toggle.textContent = container.hidden ? "⌖ Choisir sur la carte" : "Fermer la carte";
  if (container.hidden) return;
  if (!locationMaps[kind]) {
    const savedLat = Number(form.elements[kind + "_latitude"].value);
    const savedLon = Number(form.elements[kind + "_longitude"].value);
    const hasSavedPoint = Number.isFinite(savedLat) && Number.isFinite(savedLon) && form.elements[kind + "_latitude"].value !== "" && form.elements[kind + "_longitude"].value !== "";
    const map = L.map(container, {scrollWheelZoom:false}).setView(hasSavedPoint ? [savedLat, savedLon] : serviceAreaCenter, hasSavedPoint ? 17 : 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom:19,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(map);
    map.on("click", event => chooseLocation(kind, event.latlng));
    locationMaps[kind] = {map, marker:hasSavedPoint ? L.marker([savedLat, savedLon]).addTo(map) : null};
  }
  setTimeout(() => locationMaps[kind].map.invalidateSize(), 120);
}

document.querySelectorAll("[data-map-toggle]").forEach(button => {
  button.addEventListener("click", () => openLocationMap(button.dataset.mapToggle));
});

document.querySelectorAll("[data-location]").forEach(button => {
  button.addEventListener("click", () => {
    const kind = button.dataset.location;
    const status = document.querySelector("#" + kind + "-location-status");
    if (!navigator.geolocation) {
      status.textContent = "La géolocalisation n'est pas disponible sur cet appareil.";
      return;
    }
    button.disabled = true;
    status.textContent = "Recherche de votre position GPS…";
    navigator.geolocation.getCurrentPosition(async pos => {
      const point = L.latLng(pos.coords.latitude, pos.coords.longitude);
      const existing = locationMaps[kind];
      if (existing) {
        existing.map.setView(point, 17);
        if (existing.marker) existing.marker.setLatLng(point);
        else existing.marker = L.marker(point).addTo(existing.map);
      }
      await chooseLocation(kind, point);
      button.disabled = false;
    }, err => {
      status.textContent = err.code === 1
        ? "Autorisation de localisation refusée. Vous pouvez choisir sur la carte ou saisir l'adresse."
        : "Position indisponible. Choisissez sur la carte ou saisissez l'adresse.";
      button.disabled = false;
    }, {enableHighAccuracy:true,timeout:12000,maximumAge:60000});
  });
});

// If an address is edited manually after map selection, discard stale coordinates.
["pickup","delivery"].forEach(kind => {
  form.elements[kind + "_address"].addEventListener("input", () => {
    form.elements[kind + "_latitude"].value = "";
    form.elements[kind + "_longitude"].value = "";
    const state = locationMaps[kind];
    if (state && state.marker) { state.map.removeLayer(state.marker); state.marker = null; }
  });
});
