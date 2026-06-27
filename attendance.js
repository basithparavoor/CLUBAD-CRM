import { supabase } from './supabase-client.js';

const currentUser = localStorage.getItem('crm_active_username');
const currentRole = localStorage.getItem('crm_user_role');

window.addEventListener('DOMContentLoaded', async () => {
  if (!currentUser) window.location.href = 'login.html';
  
  if (currentRole !== 'Assistant') {
    document.getElementById('punchSection').classList.add('hidden');
    document.getElementById('adminRosterSection').classList.remove('hidden-force');
    loadAdminRoster();
  } else {
    updateMyPunchStatus();
  }
});

// --- Haversine Formula for Geofence ---
function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const φ1 = lat1 * Math.PI/180, φ2 = lat2 * Math.PI/180;
  const Δλ = (lon2-lon1) * Math.PI/180;
  return R * Math.acos(Math.sin(φ1) * Math.sin(φ2) + Math.cos(φ1) * Math.cos(φ2) * Math.cos(Δλ));
}

// --- Punch Logic ---
async function handlePunch(type) {
  const { data: config } = await supabase.from('profiles').select('value').in('key', ['geofence_lat', 'geofence_lng', 'geofence_radius']);
  
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const dist = getDistance(pos.coords.latitude, pos.coords.longitude, config[0].value, config[1].value);
    
    if (dist > config[2].value) return alert("Outside office perimeter!");

    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];
    const timeStr = now.toLocaleTimeString();

    if (type === 'CHECK_IN') {
      await supabase.from('attendance').insert([{ 
        username: currentUser, date: dateStr, check_in_time: timeStr, status: 'PRESENT', location_verify: 'OK' 
      }]);
    } else {
      await supabase.from('attendance').update({ check_out_time: timeStr })
        .eq('username', currentUser).eq('date', dateStr);
    }
    updateMyPunchStatus();
  });
}

document.getElementById('checkInBtn').addEventListener('click', () => handlePunch('CHECK_IN'));
document.getElementById('checkOutBtn').addEventListener('click', () => handlePunch('CHECK_OUT'));

// --- Admin Roster ---
async function loadAdminRoster() {
  const today = new Date().toISOString().split('T')[0];
  const { data } = await supabase.from('attendance').select('*').eq('date', today);
  const tbody = document.getElementById('adminAttendanceBody');
  data.forEach(r => {
    tbody.innerHTML += `<tr><td class="p-3">${r.username}</td><td class="p-3">${r.check_in_time}</td><td class="p-3">${r.check_out_time || '-'}</td><td class="p-3">${r.status}</td></tr>`;
  });
}