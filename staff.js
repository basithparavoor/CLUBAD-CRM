import { supabase } from './supabase-client.js';

let cachedAssistants = [];
const currentUser = localStorage.getItem('crm_active_username');
const currentRole = localStorage.getItem('crm_user_role');

// Replicates SHA-256 logic for creating hashes client-side
async function computeSHA256(input) {
  const msgBuffer = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// --- Initialization ---
window.addEventListener('DOMContentLoaded', async () => {
  if (!currentUser) {
    window.location.href = 'login.html';
    return;
  }
  
  // Security check: Only Admins can access this page
  if (currentRole === 'Assistant') {
    window.location.href = 'leads.html';
    return;
  }

  document.getElementById('sessionUserBadge').innerText = currentUser.toUpperCase();
  await fetchAssistants();
});

// --- Data Fetching ---
async function fetchAssistants() {
  const { data, error } = await supabase
    .from('assistants')
    .select('*')
    .eq('role', 'Assistant') // Ensures we don't display or edit MasterAdmins here
    .order('name', { ascending: true });

  if (error) {
    alert("Error fetching staff list: " + error.message);
    return;
  }
  
  cachedAssistants = data || [];
  renderStaffTable();
}

function renderStaffTable() {
  const tbody = document.getElementById('staffTableBody');
  tbody.innerHTML = '';

  if (cachedAssistants.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="p-4 text-center text-slate-400 dark:text-slate-500 italic">No operators provisioned.</td></tr>';
    return;
  }

  cachedAssistants.forEach(a => {
    tbody.innerHTML += `
      <tr class="border-b border-slate-100 dark:border-slate-700/50 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
        <td class="p-3 font-bold text-slate-900 dark:text-white">${a.name}</td>
        <td class="p-3 font-mono text-slate-500 dark:text-slate-400">${a.username}</td>
        <td class="p-3 text-center">
          <button data-action="progress" data-user="${a.username}" data-name="${a.name}" class="text-[10px] bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-2 py-1.5 rounded-lg font-bold mr-1 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer">
            <i class="fa-solid fa-chart-bar pointer-events-none"></i> Progress
          </button>
          <button data-action="edit" data-user="${a.username}" class="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-1.5 rounded-lg font-bold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
            <i class="fa-solid fa-pen pointer-events-none"></i> Edit
          </button>
        </td>
        <td class="p-3 text-right">
          <button data-action="revoke" data-user="${a.username}" class="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer">
            <i class="fa-solid fa-user-minus pointer-events-none"></i> Revoke
          </button>
        </td>
      </tr>`;
  });

  attachTableEvents();
}

function attachTableEvents() {
  const tbody = document.getElementById('staffTableBody');
  tbody.addEventListener('click', (e) => {
    if (!e.target.dataset.action) return;
    const action = e.target.dataset.action;
    const user = e.target.dataset.user;
    
    if (action === 'edit') openEditModal(user);
    if (action === 'progress') openProgressModal(user, e.target.dataset.name);
    if (action === 'revoke') revokeStaff(user);
  });
}

// --- Provisioning Logic ---
document.getElementById('provisionStaffForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const payload = {
    name: document.getElementById('staffName').value.trim(),
    username: document.getElementById('staffUser').value.toLowerCase().trim(),
    shift_start: document.getElementById('staffShiftStart').value,
    shift_end: document.getElementById('staffShiftEnd').value,
    download_permission: document.getElementById('staffDownloadPerm').checked,
    raw_key: document.getElementById('staffPass').value,
    role: 'Assistant'
  };

  // Hash the password securely client-side
  payload.password_hash = await computeSHA256(payload.raw_key);

  const { error } = await supabase.from('assistants').insert([payload]);
  
  if (error) {
    alert("Provisioning failed. Username may already exist.");
  } else {
    document.getElementById('provisionStaffForm').reset();
    await fetchAssistants();
  }
});

// --- Edit Staff Logic ---
const editModal = document.getElementById('staffEditModal');

function openEditModal(username) {
  const staff = cachedAssistants.find(a => a.username === username);
  if (!staff) return;
  
  document.getElementById('editStaffUserHidden').value = staff.username;
  document.getElementById('editStaffName').value = staff.name || '';
  document.getElementById('editStaffShiftStart').value = staff.shift_start || '09:00';
  document.getElementById('editStaffShiftEnd').value = staff.shift_end || '18:00';
  document.getElementById('editStaffPass').value = ''; // Leave blank by default

  editModal.classList.remove('hidden');
}

document.getElementById('closeStaffEditModalBtn').addEventListener('click', () => editModal.classList.add('hidden'));

document.getElementById('staffEditForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const targetUser = document.getElementById('editStaffUserHidden').value;
  const newPass = document.getElementById('editStaffPass').value;
  
  const updates = {
    name: document.getElementById('editStaffName').value,
    shift_start: document.getElementById('editStaffShiftStart').value,
    shift_end: document.getElementById('editStaffShiftEnd').value
  };

  if (newPass.trim() !== '') {
    updates.raw_key = newPass;
    updates.password_hash = await computeSHA256(newPass);
  }

  const { error } = await supabase.from('assistants').update(updates).eq('username', targetUser);
  
  if (error) alert("Update failed: " + error.message);
  else {
    editModal.classList.add('hidden');
    await fetchAssistants();
  }
});

// --- Revoke Staff Logic ---
async function revokeStaff(username) {
  if (!confirm(`Revoke access for ${username}? This will block their login permanently.`)) return;
  
  const { error } = await supabase.from('assistants').delete().eq('username', username);
  
  if (error) alert("Revocation failed: " + error.message);
  else await fetchAssistants();
}

// --- Analytics / Progress Modal ---
const progressModal = document.getElementById('staffProgressModal');
let activeProgressUser = null;

async function openProgressModal(username, name) {
  activeProgressUser = username;
  document.getElementById('progStaffName').innerText = name;
  document.getElementById('progStaffUsernameHidden').value = username;
  document.getElementById('visitLogDate').value = new Date().toISOString().split('T')[0];
  document.getElementById('visitLogCount').value = '';

  // 1. Fetch assigned leads count
  const { count: leadsCount, error: leadsErr } = await supabase
    .from('customers')
    .select('*', { count: 'exact', head: true })
    .eq('assigned_to', username);

  // 2. Fetch total visits count
  const { data: visitsData, error: visitsErr } = await supabase
    .from('visits')
    .select('count')
    .eq('username', username);

  if (leadsErr || visitsErr) {
    alert("Error loading statistics.");
    return;
  }

  let totalVisits = 0;
  if (visitsData) visitsData.forEach(v => totalVisits += (parseInt(v.count) || 0));

  document.getElementById('progAssigned').innerText = leadsCount || 0;
  document.getElementById('progVisitsCount').innerText = totalVisits;
  document.getElementById('progPointsTotal').innerText = totalVisits * 10;

  progressModal.classList.remove('hidden');
}

document.getElementById('closeProgressModalBtn').addEventListener('click', () => progressModal.classList.add('hidden'));

// --- Log Visit ---
document.getElementById('visitLogForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const username = document.getElementById('progStaffUsernameHidden').value;
  const dateStr = document.getElementById('visitLogDate').value;
  const countInc = parseInt(document.getElementById('visitLogCount').value);

  if (isNaN(countInc) || countInc <= 0) return;

  // Supabase logic: Check if visit entry for this date exists
  const { data: existingData, error: fetchErr } = await supabase
    .from('visits')
    .select('id, count')
    .eq('username', username)
    .eq('date', dateStr)
    .single();

  let actionErr = null;

  if (existingData) {
    // Update existing
    const newCount = parseInt(existingData.count) + countInc;
    const { error } = await supabase.from('visits').update({ count: newCount }).eq('id', existingData.id);
    actionErr = error;
  } else {
    // Insert new
    const { error } = await supabase.from('visits').insert([{ username, date: dateStr, count: countInc }]);
    actionErr = error;
  }

  if (actionErr) {
    alert("Failed to log visit: " + actionErr.message);
  } else {
    // Refresh modal
    const staffName = document.getElementById('progStaffName').innerText;
    await openProgressModal(username, staffName);
  }
});

// --- Simple PDF Generation Hook ---
document.getElementById('exportPdfBtn').addEventListener('click', () => {
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'pt', 'a4');
    const u = document.getElementById('progStaffUsernameHidden').value;
    const name = document.getElementById('progStaffName').innerText;
    
    doc.setFillColor("#0f172a"); doc.rect(0, 0, 595, 90, 'F');
    doc.setTextColor("#ffffff"); doc.setFont("Helvetica", "bold"); doc.setFontSize(18);
    doc.text("EXECUTIVE PERFORMANCE SUMMARY", 40, 42);
    
    doc.setTextColor("#0f172a"); doc.setFont("Helvetica", "bold"); doc.setFontSize(14);
    doc.text(`Staff Evaluation Matrix: ${name} (${u})`, 40, 130);

    const leads = document.getElementById('progAssigned').innerText;
    const visits = document.getElementById('progVisitsCount').innerText;
    const pts = document.getElementById('progPointsTotal').innerText;

    doc.setFontSize(10);
    doc.text(`Total Assigned Portfolio Leads: ${leads}`, 40, 170);
    doc.text(`Total Recorded Client Visits: ${visits}`, 40, 190);
    doc.text(`Aggregated Gamification Score: ${pts} PTS`, 40, 210);

    doc.save(`Performance_Report_${u}_${new Date().toISOString().split('T')[0]}.pdf`);
  } catch (err) {
    alert("PDF Engine Failure: " + err.message);
  }
});

// Utility
document.getElementById('logoutBtn').addEventListener('click', async () => {
  // Destroy the secure Supabase JWT session
  await supabase.auth.signOut();
  localStorage.clear();
  window.location.href = 'login.html';
});