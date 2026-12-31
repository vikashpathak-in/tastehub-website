
const SHEET_API = "https://script.google.com/macros/s/AKfycbw9-76VMjCdoxDoVP1cR8a9FahAoDApO47zPqpE8aSMN1os0KR6S-JszGnNTX_j4CJJ/exec";

let ADMIN_EMAIL = "";
let ADMIN_PASSWORD = "";
let MENU = {};
let activeMeal = "breakfast";
let activeSection = "daily";
let SUBS = [], PARTIES = [], SNACKS_ADMIN = [];

function switchSection(sec) {
  activeSection = sec;
  document.querySelectorAll(".sec-tab-btn").forEach(b => b.classList.remove("active"));
  document.getElementById("sectab-" + sec).classList.add("active");
  ["daily", "sub", "party", "snack", "orders", "invoices"].forEach(s => {
    document.getElementById(s + "Section").classList.toggle("hidden", s !== sec);
  });
  if (sec === "sub" && SUBS.length === 0) loadSubscriptions();
  if (sec === "party" && PARTIES.length === 0) loadParties();
  if (sec === "snack" && SNACKS_ADMIN.length === 0) loadSnacksAdmin();
  if (sec === "orders") { loadOrders(); loadSnacksAdmin().then(initManualOrderItems); }
  if (sec === "invoices") loadInvoices();
}

function onNewMealChange() {
  const breakfastSelected = [...document.querySelectorAll(".new-meal-category:checked")].some(el => el.value === "breakfast");
  document.getElementById("newTomorrowRow").classList.toggle("hidden", !breakfastSelected);
  const hasSize = document.getElementById("new500Enabled").checked || document.getElementById("new1kgEnabled").checked;
  document.getElementById("newStandardPortion").classList.toggle("hidden", hasSize);
}
document.querySelectorAll(".new-meal-category, #new500Enabled, #new1kgEnabled").forEach(el => el.addEventListener("change", onNewMealChange));

async function login() {
  const pass = document.getElementById("loginPass").value;
  const statusEl = document.getElementById("loginStatus");

  if (!pass) {
    statusEl.textContent = "Please enter the admin password";
    statusEl.className = "status error";
    return;
  }

  statusEl.textContent = "Verifying login...";
  statusEl.className = "status";
  ADMIN_EMAIL = "";
  ADMIN_PASSWORD = pass;

  const result = await callApi({ action: "verifyAdmin" });

  if (!result.success) {
    statusEl.textContent = "Login failed: " + (result.error || "The backend did not return an error detail. Check the Web App deployment URL and deployment access.");
    statusEl.className = "status error";
    ADMIN_PASSWORD = "";
    return;
  }

  sessionStorage.setItem("th_admin_pass", pass);
  document.getElementById("loginScreen").classList.add("hidden");
  document.getElementById("adminPanel").classList.remove("hidden");
  loadMenu();
}

// Restore and re-verify the password for this browser session.
window.addEventListener("load", async () => {
  const savedPassword = sessionStorage.getItem("th_admin_pass");

  if (savedPassword) {
    ADMIN_EMAIL = "";
    ADMIN_PASSWORD = savedPassword;

    const result = await callApi({ action: "verifyAdmin" });

    if (result.success) {
      document.getElementById("loginScreen").classList.add("hidden");
      document.getElementById("adminPanel").classList.remove("hidden");
      loadMenu();
    } else {
      sessionStorage.removeItem("th_admin_pass");
      ADMIN_PASSWORD = "";
      document.getElementById("loginStatus").textContent = "Please log in again.";
      document.getElementById("loginStatus").className = "status error";
    }
  }
});

async function loadMenu() {
  try {
    const res = await fetch(SHEET_API);
    MENU = await res.json();
    renderTabs();
    renderList();
  } catch (err) {
    document.getElementById("itemList").innerHTML = `<div class="status error">Failed to load menu. Check your internet connection.</div>`;
  }
}

function renderTabs() {
  const tabs = [
    { key: "breakfast", label: "🌅 Breakfast" },
    { key: "lunch", label: "☀️ Lunch" },
    { key: "snacks", label: "🍿 Snacks" },
    { key: "dinner", label: "🌙 Dinner" },
  ];
  document.getElementById("mealTabs").innerHTML = tabs.map(t => `
    <button class="tab-btn ${t.key === activeMeal ? 'active' : ''}" onclick="switchMeal('${t.key}')">${t.label}</button>
  `).join("");
}

function switchMeal(key) {
  activeMeal = key;
  renderTabs();
  renderList();
}

function renderList() {
  const titles = { breakfast: "🌅 Breakfast Items", lunch: "☀️ Lunch Items", snacks: "🍿 Snacks Items", dinner: "🌙 Dinner Items" };
  document.getElementById("listTitle").textContent = titles[activeMeal];

  const items = MENU[activeMeal]?.items || [];
  const list = document.getElementById("itemList");

  if (items.length === 0) {
    list.innerHTML = `<div class="status">No items yet in this category.</div>`;
    return;
  }

  list.innerHTML = items.map(item => `
    <div class="item-row">
      <div class="item-info">
        <span class="item-name">${escapeHtml(item.name)}</span>
        <span class="badge ${item.available ? 'on' : 'off'}">${item.available ? 'Available' : 'Off'}</span>
        ${activeMeal === 'breakfast' && item.tomorrow ? `<span class="badge tomorrow">📅 Tomorrow</span>` : ''}
        <div class="item-price">₹${item.price}</div>
        ${item.quantity ? `<div style="font-size:12px;color:var(--muted);margin-top:3px">${escapeHtml(String(item.quantity))}</div>` : ''}
      </div>
      <div class="item-actions">
        <button class="toggle-btn" onclick="editItem(${item.row})">Edit</button>
        ${activeMeal === 'breakfast' ? `
        <button class="toggle-btn ${item.tomorrow ? 'tomorrow-on' : ''}" onclick="toggleTomorrow(${item.row}, ${!item.tomorrow})">
          📅 ${item.tomorrow ? 'Unset Tmrw' : 'Set Tmrw'}
        </button>` : ''}
        <button class="toggle-btn" onclick="toggleAvailable(${item.row}, ${!item.available})">
          ${item.available ? 'Mark Off' : 'Mark On'}
        </button>
        <button class="btn-danger btn-sm" onclick="deleteItem(${item.row})">Delete</button>
      </div>
    </div>
  `).join("");
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

async function addItem() {
  const meals = [...document.querySelectorAll(".new-meal-category:checked")].map(el => el.value);
  const name = document.getElementById("newName").value.trim();
  const statusEl = document.getElementById("addStatus");
  const has500 = document.getElementById("new500Enabled").checked;
  const has1kg = document.getElementById("new1kgEnabled").checked;
  const tomorrow = document.getElementById("newTomorrow").checked;
  if (imgUploading) { statusEl.textContent = "Please wait, image is still uploading..."; statusEl.className = "status error"; return; }
  if (!meals.length || !name) {
    statusEl.textContent = "Please select at least one category and enter the item name.";
    statusEl.className = "status error"; return;
  }
  const variants = [];
  if (has500) variants.push({quantity:"500 gm",price:document.getElementById("new500Price").value,available:document.getElementById("new500Available").checked});
  if (has1kg) variants.push({quantity:"1 kg",price:document.getElementById("new1kgPrice").value,available:document.getElementById("new1kgAvailable").checked});
  if (!variants.length) variants.push({quantity:document.getElementById("newQuantity").value.trim(),price:document.getElementById("newPrice").value,available:document.getElementById("newAvailable").checked});
  if (variants.some(v => v.price === "" || !Number.isFinite(Number(v.price)) || Number(v.price) < 0)) {
    statusEl.textContent = "Enter a valid price for every selected size or item.";
    statusEl.className = "status error"; return;
  }
  statusEl.textContent = "Adding item to selected categories...";
  statusEl.className = "status";
  const image = document.getElementById("newImage").value;
  let saved = 0;
  for (const meal of meals) {
    for (const variant of variants) {
      const result = await callApi({
        action:"add", meal, name, price:Number(variant.price),
        available:variant.available, tomorrow:meal === "breakfast" && tomorrow,
        quantity:variant.quantity, img:image
      });
      if (!result.success) {
        statusEl.textContent = "Saved " + saved + " entries, but one entry failed: " + (result.error || "unknown error") + ". Please refresh before retrying to avoid duplicates.";
        statusEl.className = "status error";
        await loadMenu(); return;
      }
      saved++;
    }
  }
  statusEl.textContent = "✅ Saved " + saved + " menu entries across " + meals.length + " category/categories.";
  statusEl.className = "status success";
  ["newName","newQuantity","newPrice","new500Price","new1kgPrice"].forEach(id => document.getElementById(id).value = "");
  ["new500Enabled","new1kgEnabled","newTomorrow"].forEach(id => document.getElementById(id).checked = false);
  document.getElementById("newAvailable").checked = true;
  document.getElementById("new500Available").checked = true;
  document.getElementById("new1kgAvailable").checked = true;
  document.querySelectorAll(".new-meal-category").forEach(el => el.checked = el.value === "breakfast");
  resetImg("new");
  activeMeal = meals[0];
  await loadMenu();
  onNewMealChange();
}
async function editItem(row) {
  const item = Object.values(MENU).flatMap(section => section.items || []).find(x => Number(x.row) === Number(row));
  if (!item) return alert("Item not found. Please refresh the menu.");

  const name = prompt("Product name:", item.name || "");
  if (name === null) return;
  const quantity = prompt("Quantity / portion (e.g. 4 pieces, 200 grams):", item.quantity || "");
  if (quantity === null) return;
  const price = prompt("Price (₹):", item.price);
  if (price === null) return;
  if (!name.trim() || price.trim() === "" || !Number.isFinite(Number(price))) {
    alert("Please enter a product name and a valid price.");
    return;
  }

  let image = item.img || "";
  if (confirm("Do you want to upload or replace this product photo?")) {
    const uploaded = await chooseEditImage();
    if (uploaded === null) return;
    if (uploaded) image = uploaded;
  }

  const result = await callApi({
    action: "update",
    row: Number(row),
    meal: activeMeal,
    name: name.trim(),
    quantity: quantity.trim(),
    price: Number(price),
    available: item.available,
    tomorrow: item.tomorrow,
    img: image
  });

  if (result.success) await loadMenu();
  else alert("Update failed: " + (result.error || "unknown error"));
}

async function toggleAvailable(row, newAvailable) {
  const result = await callApi({ action: "toggleAvailable", row, available: newAvailable });
  if (result.success) {
    await loadMenu();
  } else {
    alert("Failed: " + (result.error || "unknown error"));
  }
}

async function toggleTomorrow(row, newTomorrow) {
  const result = await callApi({ action: "toggleTomorrow", row, tomorrow: newTomorrow });
  if (result.success) {
    await loadMenu();
  } else {
    alert("Failed: " + (result.error || "unknown error"));
  }
}

async function deleteItem(row) {
  if (!confirm("Delete this item permanently?")) return;
  const result = await callApi({ action: "delete", row });
  if (result.success) {
    await loadMenu();
  } else {
    alert("Failed: " + (result.error || "unknown error"));
  }
}

// ══════════ SUBSCRIPTIONS ══════════
async function loadSubscriptions() {
  const list = document.getElementById("subList");
  list.innerHTML = `<div class="loader">Loading...</div>`;
  try {
    const res = await fetch(`${SHEET_API}?type=subscription&all=1`);
    SUBS = await res.json();
    renderSubList();
  } catch (err) {
    list.innerHTML = `<div class="status error">Failed to load plans.</div>`;
  }
}

function renderSubList() {
  const list = document.getElementById("subList");
  if (!SUBS.length) { list.innerHTML = `<div class="status">No plans yet.</div>`; return; }
  list.innerHTML = SUBS.map(s => {
    const active = String(s.active).trim().toLowerCase() === "yes";
    return `
    <div class="item-row">
      <div class="item-info">
        <span class="item-name">${escapeHtml(s.plan)}</span>
        <span class="badge ${active ? 'on' : 'off'}">${active ? 'Active' : 'Inactive'}</span>
        <div class="item-price">₹${s.price} · ${escapeHtml(String(s.duration || ""))}</div>
      </div>
      <div class="item-actions">
        <button class="toggle-btn" onclick="toggleSubscriptionActive(${s.row}, ${!active})">${active ? "Deactivate" : "Activate"}</button>
        <button class="btn-danger btn-sm" onclick="deleteSubscription(${s.row})">Delete</button>
      </div>
    </div>`;
  }).join("");
}

async function addSubscription() {
  const plan = document.getElementById("subName").value.trim();
  const description = document.getElementById("subDesc").value.trim();
  const statusEl = document.getElementById("subStatus");
  if (!plan) { statusEl.textContent = "Please enter a plan name."; statusEl.className = "status error"; return; }
  const variants = [];
  for (let i=1;i<=3;i++) if (document.getElementById("subOption"+i).checked) {
    variants.push({meals:document.getElementById("subMeals"+i).value,duration:document.getElementById("subDuration"+i).value.trim(),price:document.getElementById("subPrice"+i).value,active:document.getElementById("subActive"+i).checked});
  }
  if (!variants.length || variants.some(v => !v.duration || v.meals === "" || Number(v.meals)<1 || v.price === "" || !Number.isFinite(Number(v.price)) || Number(v.price)<0)) {
    statusEl.textContent = "Select at least one option and enter valid meals, duration and price for each selected option.";
    statusEl.className = "status error"; return;
  }
  statusEl.textContent = "Adding subscription options..."; statusEl.className = "status";
  let saved=0;
  for (const v of variants) {
    const result=await callApi({action:"addSubscription",plan,meals:Number(v.meals),duration:v.duration,price:Number(v.price),description,active:v.active?"Yes":"No"});
    if(!result.success){statusEl.textContent="Saved "+saved+" options, but one failed: "+(result.error||"unknown error")+". Refresh before retrying.";statusEl.className="status error";await loadSubscriptions();return;}
    saved++;
  }
  statusEl.textContent="✅ Saved "+saved+" subscription option(s).";statusEl.className="status success";
  ["subName","subDesc","subMeals1","subDuration1","subPrice1","subMeals2","subDuration2","subPrice2","subMeals3","subDuration3","subPrice3"].forEach(id=>document.getElementById(id).value="");
  ["subOption2","subOption3"].forEach(id=>document.getElementById(id).checked=false);
  document.getElementById("subOption1").checked=true;
  ["subActive1","subActive2","subActive3"].forEach(id=>document.getElementById(id).checked=true);
  await loadSubscriptions();
}

async function toggleSubscriptionActive(row, newActive) {
  const result = await callApi({ action: "toggleSubscriptionActive", row, active: newActive ? "Yes" : "No" });
  if (result.success) await loadSubscriptions();
  else alert("Failed: " + (result.error || "unknown error"));
}

async function deleteSubscription(row) {
  if (!confirm("Delete this plan permanently?")) return;
  const result = await callApi({ action: "deleteSubscription", row });
  if (result.success) await loadSubscriptions();
  else alert("Failed: " + (result.error || "unknown error"));
}

// ══════════ PARTY PACKAGES ══════════
async function loadParties() {
  const list = document.getElementById("partyList");
  list.innerHTML = `<div class="loader">Loading...</div>`;
  try {
    const res = await fetch(`${SHEET_API}?type=partyorders&all=1`);
    PARTIES = await res.json();
    renderPartyList();
  } catch (err) {
    list.innerHTML = `<div class="status error">Failed to load packages.</div>`;
  }
}

function renderPartyList() {
  const list = document.getElementById("partyList");
  if (!PARTIES.length) { list.innerHTML = `<div class="status">No packages yet.</div>`; return; }
  list.innerHTML = PARTIES.map(p => {
    const active = String(p.active).trim().toLowerCase() === "yes";
    return `
    <div class="item-row">
      <div class="item-info">
        <span class="item-name">${escapeHtml(p.package)}</span>
        <span class="badge ${active ? 'on' : 'off'}">${active ? 'Active' : 'Inactive'}</span>
        <div class="item-price">₹${p.price} · Serves ${p.serves}</div>
      </div>
      <div class="item-actions">
        <button class="toggle-btn" onclick="togglePartyActive(${p.row}, ${!active})">${active ? "Deactivate" : "Activate"}</button>
        <button class="btn-danger btn-sm" onclick="deleteParty(${p.row})">Delete</button>
      </div>
    </div>`;
  }).join("");
}

async function addParty() {
  const pkg=document.getElementById("partyName").value.trim();
  const includes=document.getElementById("partyIncludes").value.trim();
  const statusEl=document.getElementById("partyStatus");
  if(!pkg){statusEl.textContent="Please enter a package name.";statusEl.className="status error";return;}
  const variants=[];
  for(let i=1;i<=3;i++) if(document.getElementById("partyOption"+i).checked) variants.push({serves:document.getElementById("partyServes"+i).value,price:document.getElementById("partyPrice"+i).value,active:document.getElementById("partyActive"+i).checked});
  if(!variants.length||variants.some(v=>v.serves===""||Number(v.serves)<1||v.price===""||!Number.isFinite(Number(v.price))||Number(v.price)<0)){
    statusEl.textContent="Select at least one guest-size option and enter valid guest count and price.";statusEl.className="status error";return;
  }
  statusEl.textContent="Adding party package options...";statusEl.className="status";
  let saved=0;
  for(const v of variants){
    const result=await callApi({action:"addParty",package:pkg,serves:Number(v.serves),price:Number(v.price),includes,active:v.active?"Yes":"No"});
    if(!result.success){statusEl.textContent="Saved "+saved+" options, but one failed: "+(result.error||"unknown error")+". Refresh before retrying.";statusEl.className="status error";await loadParties();return;}
    saved++;
  }
  statusEl.textContent="✅ Saved "+saved+" party package option(s).";statusEl.className="status success";
  ["partyName","partyIncludes","partyServes1","partyPrice1","partyServes2","partyPrice2","partyServes3","partyPrice3"].forEach(id=>document.getElementById(id).value="");
  ["partyOption2","partyOption3"].forEach(id=>document.getElementById(id).checked=false);
  document.getElementById("partyOption1").checked=true;
  ["partyActive1","partyActive2","partyActive3"].forEach(id=>document.getElementById(id).checked=true);
  await loadParties();
}

async function togglePartyActive(row, newActive) {
  const result = await callApi({ action: "togglePartyActive", row, active: newActive ? "Yes" : "No" });
  if (result.success) await loadParties();
  else alert("Failed: " + (result.error || "unknown error"));
}

async function deleteParty(row) {
  if (!confirm("Delete this package permanently?")) return;
  const result = await callApi({ action: "deleteParty", row });
  if (result.success) await loadParties();
  else alert("Failed: " + (result.error || "unknown error"));
}

// ══════════ SNACKS ══════════
async function loadSnacksAdmin() {
  const list = document.getElementById("snackList");
  list.innerHTML = `<div class="loader">Loading...</div>`;
  try {
    const res = await fetch(`${SHEET_API}?type=snacks&all=1`);
    SNACKS_ADMIN = await res.json();
    renderSnackList();
  } catch (err) {
    list.innerHTML = `<div class="status error">Failed to load snacks.</div>`;
  }
}

function renderSnackList() {
  const list = document.getElementById("snackList");
  if (!SNACKS_ADMIN.length) { list.innerHTML = `<div class="status">No snacks yet.</div>`; return; }
  list.innerHTML = SNACKS_ADMIN.map(s => {
    const available = String(s.available).trim().toLowerCase() === "yes";
    return `
    <div class="item-row">
      <div class="item-info">
        <span class="item-name">${escapeHtml(s.item)}</span>
        <span class="badge ${available ? 'on' : 'off'}">${available ? 'Available' : 'Off'}</span>
        <div class="item-price">₹${s.price} · ${escapeHtml(String(s.category || ""))}</div>
        ${s.quantity ? `<div style="font-size:12px;color:var(--muted);margin-top:3px">${escapeHtml(String(s.quantity))}</div>` : ''}
      </div>
      <div class="item-actions">
        <button class="toggle-btn" onclick="editSnack(${s.row})">Edit</button>
        <button class="toggle-btn" onclick="toggleSnackAvailable(${s.row}, ${!available})">${available ? "Mark Off" : "Mark On"}</button>
        <button class="btn-danger btn-sm" onclick="deleteSnack(${s.row})">Delete</button>
      </div>
    </div>`;
  }).join("");
}

async function addSnack() {
  const item = document.getElementById("snackName").value.trim();
  const category = document.getElementById("snackCategory").value.trim();
  const statusEl = document.getElementById("snackStatus");
  if (imgUploading) { statusEl.textContent = "Please wait, image is still uploading..."; statusEl.className = "status error"; return; }
  if (!item) {
    statusEl.textContent = "Please enter the snack name.";
    statusEl.className = "status error"; return;
  }
  const variants = [];
  if (document.getElementById("snack500Enabled").checked) variants.push({quantity:"200 gm",price:document.getElementById("snack500Price").value,available:document.getElementById("snack500Available").checked});
  if (document.getElementById("snack1kgEnabled").checked) variants.push({quantity:"400 gm",price:document.getElementById("snack1kgPrice").value,available:document.getElementById("snack1kgAvailable").checked});
  if (document.getElementById("snackOtherEnabled").checked) variants.push({quantity:document.getElementById("snackOtherQuantity").value.trim(),price:document.getElementById("snackOtherPrice").value,available:document.getElementById("snackOtherAvailable").checked});
  if (!variants.length) {
    statusEl.textContent = "Select at least one pack size or custom quantity.";
    statusEl.className = "status error"; return;
  }
  if (variants.some(v => !v.quantity || v.price === "" || !Number.isFinite(Number(v.price)) || Number(v.price) < 0)) {
    statusEl.textContent = "Enter a quantity and valid price for every selected size.";
    statusEl.className = "status error"; return;
  }
  statusEl.textContent = "Adding snack sizes...";
  statusEl.className = "status";
  const image = document.getElementById("snackImage").value;
  let saved = 0;
  for (const variant of variants) {
    const result = await callApi({
      action:"addSnack", item, price:Number(variant.price), category,
      available:variant.available ? "Yes" : "No",
      quantity:variant.quantity, image
    });
    if (!result.success) {
      statusEl.textContent = "Saved " + saved + " sizes, but one entry failed: " + (result.error || "unknown error") + ". Refresh the list before retrying.";
      statusEl.className = "status error";
      await loadSnacksAdmin(); return;
    }
    saved++;
  }
  statusEl.textContent = "✅ Saved " + saved + " snack size(s).";
  statusEl.className = "status success";
  ["snackName","snackCategory","snack500Price","snack1kgPrice","snackOtherQuantity","snackOtherPrice"].forEach(id => document.getElementById(id).value = "");
  ["snack500Enabled","snack1kgEnabled","snackOtherEnabled"].forEach(id => document.getElementById(id).checked = false);
  ["snack500Available","snack1kgAvailable","snackOtherAvailable"].forEach(id => document.getElementById(id).checked = true);
  resetImg("snack");
  await loadSnacksAdmin();
}

async function editSnack(row) {
  const snack = SNACKS_ADMIN.find(x => Number(x.row) === Number(row));
  if (!snack) return alert("Snack not found. Please refresh the list.");

  const item = prompt("Product name:", snack.item || "");
  if (item === null) return;
  const quantity = prompt("Quantity / portion:", snack.quantity || "");
  if (quantity === null) return;
  const price = prompt("Price (₹):", snack.price);
  if (price === null) return;
  const category = prompt("Category:", snack.category || "");
  if (category === null) return;
  if (!item.trim() || price.trim() === "" || !Number.isFinite(Number(price))) {
    alert("Please enter a product name and a valid price.");
    return;
  }

  let image = snack.image || "";
  if (confirm("Do you want to upload or replace this snack photo?")) {
    const uploaded = await chooseEditImage();
    if (uploaded === null) return;
    if (uploaded) image = uploaded;
  }

  const result = await callApi({
    action: "updateSnack",
    row: Number(row),
    item: item.trim(),
    quantity: quantity.trim(),
    price: Number(price),
    category: category.trim(),
    available: snack.available,
    image: image
  });

  if (result.success) await loadSnacksAdmin();
  else alert("Update failed: " + (result.error || "unknown error"));
}

async function toggleSnackAvailable(row, newAvailable) {
  const result = await callApi({ action: "toggleSnackAvailable", row, available: newAvailable ? "Yes" : "No" });
  if (result.success) await loadSnacksAdmin();
  else alert("Failed: " + (result.error || "unknown error"));
}

async function deleteSnack(row) {
  if (!confirm("Delete this snack permanently?")) return;
  const result = await callApi({ action: "deleteSnack", row });
  if (result.success) await loadSnacksAdmin();
  else alert("Failed: " + (result.error || "unknown error"));
}

// ══════════ CUSTOMER ORDERS ══════════
let ORDERS_ADMIN = [];
let INVOICES_ADMIN = [];

async function loadOrders() {
  const list = document.getElementById("ordersList");
  list.innerHTML = '<div class="loader">Loading orders...</div>';
  const result = await callApi({ action: "getOrders" });
  if (!result.success) {
    list.innerHTML = '<div class="status error">' + escapeHtml(result.error || "Could not load orders") + '</div>';
    return;
  }
  ORDERS_ADMIN = result.orders || [];
  renderOrders();
}

function renderOrders() {
  const list = document.getElementById("ordersList");
  if (!ORDERS_ADMIN.length) {
    list.innerHTML = '<div class="status">No orders have been received yet.</div>';
    return;
  }
  list.innerHTML = ORDERS_ADMIN.map(o => {
    const status = String(o.status || "Pending");
    const options = ["Pending","Confirmed","Preparing","Ready","Out for Delivery","Delivered","Cancelled"];
    return `
      <div class="item-row" style="display:block">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong>${escapeHtml(o.orderId)}</strong>
          <span class="badge ${status === "Delivered" ? "on" : "off"}">${escapeHtml(status)}</span>
        </div>
        <div style="font-size:13px;margin-top:7px"><b>${escapeHtml(o.customerName)}</b> · ${escapeHtml(o.mobile)}</div>
        <div style="font-size:12px;color:var(--muted);margin-top:4px">${escapeHtml(o.items)} · Qty: ${escapeHtml(o.quantity)}</div>
        <div style="font-size:12px;color:var(--muted);margin-top:4px">${escapeHtml(o.address)}</div>
        <div class="item-price" style="margin:7px 0">₹${Number(o.totalAmount || 0).toFixed(2)}</div>
        <div class="row">
          <div>
            <label>Order Status</label>
            <select id="orderStatus-${o.row}" style="margin-bottom:8px">
              ${options.map(x => `<option value="${x}" ${x === status ? "selected" : ""}>${x}</option>`).join("")}
            </select>
          </div>
          <div>
            <label>Estimated Delivery</label>
            <input id="orderEta-${o.row}" value="${escapeHtml(o.estimatedDelivery || "")}" placeholder="e.g. 7:30 PM" style="margin-bottom:8px"/>
          </div>
        </div>
        <label>Admin Notes</label>
        <input id="orderNotes-${o.row}" value="${escapeHtml(o.notes || "")}" placeholder="Notes" style="margin-bottom:8px"/>
        <div class="item-actions" style="flex-wrap:wrap">
          <button class="btn-save btn-sm" onclick="saveOrderUpdate('${escapeHtml(o.orderId)}',${o.row})">Save Update</button>
          <button class="btn-primary btn-sm" onclick="makeInvoice('${escapeHtml(o.orderId)}')">Create Invoice</button>
        </div>
      </div>`;
  }).join("");
}

async function saveOrderUpdate(orderId, row) {
  const result = await callApi({
    action: "updateOrder",
    orderId,
    status: document.getElementById("orderStatus-" + row).value,
    estimatedDelivery: document.getElementById("orderEta-" + row).value.trim(),
    notes: document.getElementById("orderNotes-" + row).value.trim()
  });
  if (result.success) {
    alert("Order updated.");
    await loadOrders();
  } else alert("Update failed: " + (result.error || "Unknown error"));
}

let MANUAL_CATALOG = [];
let manualItemRowCount = 0;

function initManualOrderItems() {
  MANUAL_CATALOG = [];
  const mealLabels = { breakfast: "Breakfast", lunch: "Lunch", snacks: "Snacks", dinner: "Dinner" };
  Object.keys(mealLabels).forEach(meal => {
    (MENU[meal]?.items || []).forEach(item => {
      if (item.available && Number(item.price) >= 0) {
        MANUAL_CATALOG.push({ name: item.name, price: Number(item.price), portion: item.quantity || "", category: mealLabels[meal] });
      }
    });
  });
  (SNACKS_ADMIN || []).forEach(item => {
    if (String(item.available).trim().toLowerCase() === "yes" && Number(item.price) >= 0) {
      MANUAL_CATALOG.push({ name: item.item, price: Number(item.price), portion: item.quantity || "", category: "Snacks" });
    }
  });
  const rows = document.getElementById("manualItemRows");
  if (rows && !rows.children.length) addManualItemRow();
  updateManualOrderTotal();
}

function addManualItemRow() {
  const container = document.getElementById("manualItemRows");
  if (!container) return;
  const rowId = ++manualItemRowCount;
  const options = MANUAL_CATALOG.map((item, index) =>
    '<option value="' + index + '">' + escapeHtml(item.name) + ' · ₹' + item.price + (item.portion ? ' · ' + escapeHtml(item.portion) : '') + '</option>'
  ).join("");
  const row = document.createElement("div");
  row.className = "row";
  row.id = "manualItemRow-" + rowId;
  row.style.cssText = "grid-template-columns:minmax(0,1fr) 90px 42px;align-items:end;gap:8px;margin-bottom:10px";
  row.innerHTML = `
    <div><label>Menu Item</label><select class="manual-item-select" onchange="updateManualOrderTotal()">
      <option value="">Choose an available item</option>${options}
    </select></div>
    <div><label>Qty</label><input class="manual-item-qty" type="number" min="1" step="1" value="1" oninput="updateManualOrderTotal()"/></div>
    <div><label>&nbsp;</label><button type="button" class="btn-danger btn-sm" style="width:100%;padding:10px 0" onclick="removeManualItemRow(${rowId})" aria-label="Remove item">×</button></div>`;
  container.appendChild(row);
  if (!MANUAL_CATALOG.length) {
    row.querySelector("select").innerHTML = '<option value="">No available menu items</option>';
  }
  updateManualOrderTotal();
}

function removeManualItemRow(rowId) {
  const row = document.getElementById("manualItemRow-" + rowId);
  if (row) row.remove();
  if (!document.querySelector("#manualItemRows .manual-item-select")) addManualItemRow();
  updateManualOrderTotal();
}

function updateManualOrderTotal() {
  let total = 0;
  let totalQty = 0;
  document.querySelectorAll("#manualItemRows .row").forEach(row => {
    const select = row.querySelector(".manual-item-select");
    const qtyInput = row.querySelector(".manual-item-qty");
    const index = select ? select.value : "";
    const qty = Math.max(0, Math.floor(Number(qtyInput?.value || 0)));
    if (index !== "" && MANUAL_CATALOG[Number(index)] && qty > 0) {
      total += MANUAL_CATALOG[Number(index)].price * qty;
      totalQty += qty;
    }
  });
  document.getElementById("manualTotal").value = total.toFixed(2);
  document.getElementById("manualQuantity").value = totalQty || "";
}

async function addManualOrder() {
  const status = document.getElementById("manualOrderStatus");
  const customerName = document.getElementById("manualCustomer").value.trim();
  const mobile = document.getElementById("manualMobile").value.trim();
  const selectedItems = [];
  document.querySelectorAll("#manualItemRows .row").forEach(row => {
    const select = row.querySelector(".manual-item-select");
    const qty = Math.floor(Number(row.querySelector(".manual-item-qty")?.value || 0));
    const item = select && select.value !== "" ? MANUAL_CATALOG[Number(select.value)] : null;
    if (item && qty > 0) selectedItems.push({ ...item, qty });
  });
  const totalAmount = selectedItems.reduce((sum, item) => sum + item.price * item.qty, 0);
  const items = selectedItems.map(item => item.name + " × " + item.qty).join(", ");
  const quantity = selectedItems.reduce((sum, item) => sum + item.qty, 0);
  if (!customerName || !mobile || !selectedItems.length) {
    status.textContent = "Enter customer name and mobile, then select at least one menu item with quantity.";
    status.className = "status error";
    return;
  }
  status.textContent = "Saving...";
  status.className = "status";
  const result = await callApi({
    action: "addManualOrder",
    customerName,
    mobile,
    totalAmount,
    items,
    quantity: String(quantity),
    address: document.getElementById("manualAddress").value.trim(),
    notes: document.getElementById("manualNotes").value.trim()
  });
  if (result.success) {
    status.textContent = "Order saved: " + result.orderId;
    status.className = "status success";
    ["manualCustomer","manualMobile","manualAddress","manualNotes"].forEach(id => document.getElementById(id).value = "");
    document.getElementById("manualItemRows").innerHTML = "";
    addManualItemRow();
    updateManualOrderTotal();
    await loadOrders();
  } else {
    status.textContent = result.error || "Could not save order";
    status.className = "status error";
  }
}

// Invoice totals use the saved order total. The customer checkout total
// already includes any delivery fee, so delivery is not added twice here.
async function makeInvoice(orderId) {
  const order = ORDERS_ADMIN.find(o => String(o.orderId) === String(orderId));
  if (!order) return alert("Order not found. Refresh the order list.");
  if (!confirm("Create invoice for " + orderId + " for ₹" + Number(order.totalAmount || 0) + "?")) return;
  const result = await callApi({
    action: "createInvoice",
    orderId,
    subtotal: Number(order.totalAmount || 0),
    deliveryCharges: 0,
    amountPaid: 0,
    paymentMethod: ""
  });
  if (result.success) {
    alert("Invoice created: " + result.invoiceNumber);
    loadInvoices();
  } else alert("Invoice creation failed: " + (result.error || "Unknown error"));
}

async function loadInvoices() {
  const list = document.getElementById("invoicesList");
  list.innerHTML = '<div class="loader">Loading invoices...</div>';
  const result = await callApi({ action: "getInvoices" });
  if (!result.success) {
    list.innerHTML = '<div class="status error">' + escapeHtml(result.error || "Could not load invoices") + '</div>';
    return;
  }
  INVOICES_ADMIN = result.invoices || [];
  renderInvoices();
}

function renderInvoices() {
  const list = document.getElementById("invoicesList");
  if (!INVOICES_ADMIN.length) {
    list.innerHTML = '<div class="status">No invoices created yet. Create an invoice from the Orders tab.</div>';
    return;
  }
  list.innerHTML = INVOICES_ADMIN.map(inv => `
    <div class="item-row" style="display:block">
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <strong>${escapeHtml(inv.invoiceNumber)}</strong>
        <span class="badge ${inv.paymentStatus === "Paid" ? "on" : "off"}">${escapeHtml(inv.paymentStatus || "Pending")}</span>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-top:6px">Order: ${escapeHtml(inv.orderId)} · ${escapeHtml(inv.customerName)}</div>
      <div class="item-price" style="margin-top:6px">Total ₹${Number(inv.invoiceTotal || 0).toFixed(2)}</div>
      <div style="font-size:12px;margin-top:4px">Paid: ₹${Number(inv.amountPaid || 0).toFixed(2)} · Balance: ₹${Number(inv.balanceDue || 0).toFixed(2)}</div>
      <div class="item-actions" style="margin-top:10px;flex-wrap:wrap">
        <button class="btn-save btn-sm" onclick="recordPayment('${escapeHtml(inv.invoiceNumber)}',${Number(inv.invoiceTotal || 0)},${Number(inv.amountPaid || 0)})">Update Payment</button>
        <button class="toggle-btn" onclick="printInvoice(${inv.row})">Download PDF</button>
        <button class="toggle-btn" onclick="downloadInvoiceWord(${inv.row})">Download Word</button>
      </div>
    </div>`).join("");
}

async function recordPayment(invoiceNumber, total, alreadyPaid) {
  const input = prompt("Enter total amount paid so far (₹):", String(alreadyPaid));
  if (input === null) return;
  const amountPaid = Number(input);
  if (!Number.isFinite(amountPaid) || amountPaid < 0 || amountPaid > total) {
    alert("Enter an amount between ₹0 and ₹" + total);
    return;
  }
  const paymentMethod = prompt("Payment method (UPI / Cash / Bank Transfer / Card / Other):", "UPI");
  if (paymentMethod === null) return;
  const result = await callApi({
    action: "updatePayment",
    invoiceNumber,
    amountPaid,
    paymentMethod
  });
  if (result.success) {
    alert("Payment updated. Balance due: ₹" + result.balanceDue);
    await loadInvoices();
  } else alert("Payment update failed: " + (result.error || "Unknown error"));
}

function getInvoiceDocument(inv) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(inv.invoiceNumber)}</title>
    <style>
      @page { size: A4; margin: 14mm; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; color: #222; font-family: Arial, sans-serif; }
      body { min-height: 269mm; display: flex; align-items: center; justify-content: center; }
      .invoice { width: 100%; max-width: 720px; margin: auto; padding: 25px 32px; border: 1px solid #ddd; }
      .brand { text-align: center; border-bottom: 2px solid #b94b12; padding-bottom: 14px; margin-bottom: 22px; }
      h1 { color: #b94b12; margin: 0 0 5px; font-size: 30px; }
      .tagline { margin: 0; color: #666; }
      h2 { text-align: center; margin: 18px 0; }
      .meta { display: flex; justify-content: space-between; gap: 18px; margin-bottom: 18px; }
      .customer { line-height: 1.7; margin-bottom: 20px; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      td { padding: 10px 8px; border-bottom: 1px solid #ddd; vertical-align: top; }
      td:last-child { text-align: right; }
      .total { font-weight: bold; font-size: 18px; background: #fff7f1; }
      .footer { text-align: center; margin-top: 28px; color: #555; }
      @media print { body { min-height: 269mm; } .invoice { border: none; } }
    </style></head><body><div class="invoice">
    <div class="brand"><h1>TasteHub</h1><p class="tagline">Homemade Vegetarian Food</p></div>
    <h2>INVOICE · ${escapeHtml(inv.invoiceNumber)}</h2>
    <div class="meta"><span><b>Date:</b> ${escapeHtml(inv.invoiceDate)}</span><span><b>Order ID:</b> ${escapeHtml(inv.orderId)}</span></div>
    <div class="customer"><b>Bill To</b><br>${escapeHtml(inv.customerName)}<br><b>Mobile:</b> ${escapeHtml(inv.mobile)}<br><b>Address:</b> ${escapeHtml(inv.address)}</div>
    <table><tr><td><b>Items</b></td><td>${escapeHtml(inv.items)}</td></tr>
    <tr><td>Subtotal</td><td>₹${Number(inv.subtotal || 0).toFixed(2)}</td></tr>
    <tr><td>Delivery</td><td>₹${Number(inv.deliveryCharges || 0).toFixed(2)}</td></tr>
    <tr class="total"><td>Invoice Total</td><td>₹${Number(inv.invoiceTotal || 0).toFixed(2)}</td></tr>
    <tr><td>Amount Paid</td><td>₹${Number(inv.amountPaid || 0).toFixed(2)}</td></tr>
    <tr><td>Balance Due</td><td>₹${Number(inv.balanceDue || 0).toFixed(2)}</td></tr>
    <tr><td>Payment Status</td><td>${escapeHtml(inv.paymentStatus || "Pending")}</td></tr></table>
    <p class="footer">Thank you for ordering from TasteHub.</p></div></body></html>`;
}

function printInvoice(row) {
  const inv = INVOICES_ADMIN.find(x => Number(x.row) === Number(row));
  if (!inv) return;
  const w = window.open("", "_blank");
  if (!w) return alert("Allow pop-ups for invoice PDF export.");
  w.document.open();
  w.document.write(getInvoiceDocument(inv));
  w.document.close();
  w.onload = () => {
    w.focus();
    w.print(); // In the print dialog, choose "Save as PDF".
  };
}

function downloadInvoiceWord(row) {
  const inv = INVOICES_ADMIN.find(x => Number(x.row) === Number(row));
  if (!inv) return;
  const wordHtml = getInvoiceDocument(inv).replace("</head>", '<meta name="ProgId" content="Word.Document"></head>');
  const blob = new Blob(["\\ufeff", wordHtml], { type: "application/msword;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = (inv.invoiceNumber || "TasteHub-Invoice") + ".doc";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ── IMAGE UPLOAD (resized in browser and saved to GitHub by Apps Script) ──
let imgUploading = false;

// Opens the computer's file picker when editing an existing product.
// Returns the uploaded GitHub image URL, an empty string if no file was
// selected, or null if the upload was cancelled/failed.
function chooseEditImage() {
  return new Promise(resolve => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/png,image/jpeg,image/webp";
    picker.style.display = "none";
    document.body.appendChild(picker);

    picker.addEventListener("change", async () => {
      const file = picker.files && picker.files[0];
      picker.remove();
      if (!file) return resolve("");

      const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        alert("Choose a PNG, JPG/JPEG, or WebP image.");
        return resolve(null);
      }
      if (file.size > 12 * 1024 * 1024) {
        alert("Image too large. Choose an image under 12 MB.");
        return resolve(null);
      }

      imgUploading = true;
      try {
        const dataUrl = await resizeToPng(file, 800);
        const base = file.name
          .replace(/\\.[^.]+$/, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "food";

        const result = await callApi({
          action: "uploadImage",
          filename: base + "-" + Date.now() + ".png",
          data: dataUrl.split(",")[1]
        });

        if (result.success && result.url) {
          alert("Photo uploaded successfully.");
          return resolve(result.url);
        }

        alert("Photo upload failed: " + (result.error || "Please try again."));
        resolve(null);
      } catch (err) {
        alert("Photo upload failed: " + (err.message || "Please try again."));
        resolve(null);
      } finally {
        imgUploading = false;
      }
    }, { once: true });

    picker.click();
  });
}

function resetImg(p) {
  document.getElementById(p + "File").value = "";
  document.getElementById(p + "Image").value = "";
  document.getElementById(p + "Preview").classList.add("hidden");
  document.getElementById(p + "ImgStatus").textContent = "";
}

function resizeToPng(file, maxSize) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("Could not read image"));
    img.src = url;
  });
}

async function handleImg(p) {
  const file = document.getElementById(p + "File").files[0];
  const st = document.getElementById(p + "ImgStatus");
  if (!file) return;
  const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
  if (!allowedTypes.includes(file.type)) {
    st.textContent = "❌ Choose a PNG, JPG/JPEG, or WebP image"; st.className = "status error";
    document.getElementById(p + "File").value = "";
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    st.textContent = "❌ Image too large. Choose an image under 12 MB."; st.className = "status error";
    document.getElementById(p + "File").value = "";
    return;
  }
  imgUploading = true;
  document.getElementById(p + "Image").value = "";
  st.textContent = "Uploading image..."; st.className = "status";
  try {
    const dataUrl = await resizeToPng(file, 800);
    const base = file.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "food";
    const result = await callApi({
      action: "uploadImage",
      filename: base + "-" + Date.now() + ".png",
      data: dataUrl.split(",")[1]
    });
    if (result.success && result.url) {
      document.getElementById(p + "Image").value = result.url;
      const prev = document.getElementById(p + "Preview");
      prev.src = dataUrl; prev.classList.remove("hidden");
      st.textContent = "✅ Image uploaded"; st.className = "status success";
    } else {
      st.textContent = "❌ " + (result.error || "Upload failed"); st.className = "status error";
    }
  } catch (e) {
    st.textContent = "❌ Upload failed: " + (e?.message || "Please retry"); st.className = "status error";
  } finally {
    imgUploading = false;
  }
}

async function callApi(payload) {
  payload.password = ADMIN_PASSWORD;
  try {
    const res = await fetch(SHEET_API, {
      method: "POST",
      headers: { "Content-Type": "text/plain" }, // avoids CORS preflight on Apps Script
      body: JSON.stringify(payload)
    });
    return await res.json();
  } catch (err) {
    return { success: false, error: "Network error" };
  }
}
