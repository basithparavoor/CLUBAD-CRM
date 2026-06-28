import { supabase } from './supabase-client.js';

const currentUser = localStorage.getItem('crm_active_username');
const currentRole = localStorage.getItem('crm_user_role');

// --- Replicate SHA-256 for Password Updates ---
async function computeSHA256(input) {
  const msgBuffer = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// --- UI Helpers ---
function spawnToastNotification(text, flag = 'info') {
  const parent = document.getElementById('toastContainer');
  if (!parent) return;
  const container = document.createElement('div');
  
  let borderClass = 'border-slate-200 dark:border-slate-700';
  let iconHtml = '<i class="fa-solid fa-circle-info text-slate-900 dark:text-white"></i>';
  
  if (flag === 'success') {
    iconHtml = '<i class="fa-solid fa-circle-check text-emerald-500"></i>';
  } else if (flag === 'error') {
    borderClass = 'border-rose-100 dark:border-rose-900/50 bg-rose-50/10 dark:bg-rose-900/20';
    iconHtml = '<i class="fa-solid fa-circle-exclamation text-rose-500"></i>';
  }
  
  container.className = `flex items-center gap-2.5 p-3.5 rounded-xl border shadow-xl bg-white dark:bg-slate-800 pointer-events-auto transform transition-all duration-300 translate-y-2 opacity-0 text-xs font-semibold ${borderClass}`;
  container.innerHTML = `${iconHtml}<span class="text-slate-800 dark:text-slate-200 flex-1">${text}</span>`;
  
  parent.appendChild(container);
  setTimeout(() => container.classList.remove('translate-y-2', 'opacity-0'), 50);
  setTimeout(() => { container.classList.add('opacity-0', 'translate-x-4'); setTimeout(() => container.remove(), 300); }, 4000);
}

// --- Initialization ---
window.addEventListener('DOMContentLoaded', async () => {
  if (!currentUser) {
    window.location.href = 'login.html';
    return;
  }

  document.getElementById('sessionUserBadge').innerText = currentUser.toUpperCase();
  document.getElementById('profileUser').value = currentUser;

  // Role-based visibility
  if (currentRole === 'Admin' || currentRole === 'MasterAdmin') {
    document.getElementById('adminBrandContainer').classList.remove('hidden-force');
    document.getElementById('adminGeofenceContainer').classList.remove('hidden-force');
    document.getElementById('adminDangerZone').classList.remove('hidden-force');
    await fetchAdminConfigs();
  }

  await fetchUserProfile();
});

// --- Data Fetching ---
async function fetchAdminConfigs() {
  const { data, error } = await supabase.from('profiles').select('key, value');
  if (error) return;

  const config = {};
  data.forEach(row => config[row.key] = row.value);

  document.getElementById('companyNameInput').value = config['COMPANY_NAME'] || 'CLUBAD CRM';
  document.getElementById('geoLat').value = config['GEOFENCE_LAT'] || '';
  document.getElementById('geoLng').value = config['GEOFENCE_LNG'] || '';
  document.getElementById('geoRadius').value = config['GEOFENCE_RADIUS'] || '50';
}

async function fetchUserProfile() {
  const { data, error } = await supabase
    .from('assistants')
    .select('name')
    .eq('username', currentUser)
    .single();

  if (!error && data) {
    document.getElementById('profileName').value = data.name || '';
  }
}

// --- Form Handlers ---

// 1. Branding Form (Admin)
document.getElementById('brandForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('companyNameInput').value.trim();
  
  const { error } = await supabase.from('profiles').upsert({ key: 'COMPANY_NAME', value: name });
  if (error) spawnToastNotification("Failed to update brand.", "error");
  else spawnToastNotification("Branding updated successfully.", "success");
});

// 2. Geofence Form (Admin)
document.getElementById('detectLocationBtn').addEventListener('click', () => {
  if ("geolocation" in navigator) {
    spawnToastNotification("Acquiring GPS lock...", "info");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        document.getElementById('geoLat').value = position.coords.latitude;
        document.getElementById('geoLng').value = position.coords.longitude;
        if(!document.getElementById('geoRadius').value) document.getElementById('geoRadius').value = '50';
        spawnToastNotification("GPS Coordinates Acquired.", "success");
      },
      (error) => spawnToastNotification("GPS Error: " + error.message, "error"),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  } else {
    spawnToastNotification("Geolocation is not supported by your browser.", "error");
  }
});

document.getElementById('geofenceForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const lat = document.getElementById('geoLat').value;
  const lng = document.getElementById('geoLng').value;
  const rad = document.getElementById('geoRadius').value;

  const updates = [
    { key: 'GEOFENCE_LAT', value: lat },
    { key: 'GEOFENCE_LNG', value: lng },
    { key: 'GEOFENCE_RADIUS', value: rad }
  ];

  const { error } = await supabase.from('profiles').upsert(updates);
  
  if (error) spawnToastNotification("Geofence update failed.", "error");
  else spawnToastNotification("Security zone locked.", "success");
});

// 3. Profile Form (Everyone)
document.getElementById('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('profileName').value.trim();
  const rawPass = document.getElementById('profilePass').value;

  const updates = { name: name };
  let authError = null;

  // If the user typed a new password, tell Supabase Auth to update it securely
  if (rawPass.trim() !== '') {
    const { error } = await supabase.auth.updateUser({ password: rawPass });
    authError = error;
    
    // We also store a hash for your internal reference if needed
    updates.raw_key = rawPass;
    updates.password_hash = await computeSHA256(rawPass);
  }

  if (authError) {
    spawnToastNotification("Auth update failed: " + authError.message, "error");
    return;
  }

  // Update the display name in the assistants table
  const { error } = await supabase.from('assistants').update(updates).eq('username', currentUser);

  if (error) {
    spawnToastNotification("Profile update failed.", "error");
  } else {
    spawnToastNotification("Profile updated securely.", "success");
    document.getElementById('profilePass').value = '';
  }
});

// 4. Danger Zone (Admin)
document.getElementById('wipeLeadsBtn').addEventListener('click', async () => {
  if (!confirm("⚠️ DATA DESTRUCTION: Clear all customer data rows?")) return;
  if (!confirm("🚨 FINAL VERIFICATION: Wipe leads table completely?")) return;

  // Supabase delete requires a filter. .neq('id', 'dummy') deletes all rows.
  const { error } = await supabase.from('customers').delete().neq('id', 'dummy_value_to_force_delete_all');
  
  if (error) spawnToastNotification("Purge failed: " + error.message, "error");
  else spawnToastNotification("Master database wiped.", "success");
});

// Utility
document.getElementById('logoutBtn').addEventListener('click', async () => {
  // Destroy the secure Supabase JWT session
  await supabase.auth.signOut();
  localStorage.clear();
  window.location.href = 'login.html';
});