import { supabase } from './supabase-client.js';

const currentUser = localStorage.getItem('crm_active_username');
const currentRole = localStorage.getItem('crm_user_role');

// --- UI Helpers ---
function spawnToastNotification(text, flag = 'info') {
  const parent = document.getElementById('toastContainer');
  if (!parent) return;
  const container = document.createElement('div');
  
  let borderClass = 'border-slate-200 dark:border-slate-700';
  let iconHtml = '<i class="fa-solid fa-circle-info text-slate-900 dark:text-white"></i>';
  if (flag === 'success') iconHtml = '<i class="fa-solid fa-circle-check text-emerald-500"></i>';
  else if (flag === 'error') {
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
  
  // Security lock: Only Admins/MasterAdmins can access this page
  if (currentRole === 'Assistant') {
    window.location.href = 'leads.html';
    return;
  }

  document.getElementById('sessionUserBadge').innerText = currentUser.toUpperCase();

  // Load Pipeline Data (for both Admin & MasterAdmin)
  await loadPipelineData();

  // Load Master Data (Only MasterAdmin)
  if (currentRole === 'MasterAdmin') {
    document.getElementById('masterAdminSection').classList.remove('hidden-force');
    await loadMasterDashboard();
  }
});

// ==========================================
// PIPELINE NODES LOGIC
// ==========================================
async function loadPipelineData() {
  const [statusRes, leadsRes] = await Promise.all([
    supabase.from('statuses').select('*'),
    supabase.from('customers').select('status') // Used to count active leads per node
  ]);

  if (statusRes.error) {
    spawnToastNotification("Failed to load statuses.", "error");
    return;
  }

  const statuses = statusRes.data || [];
  const leads = leadsRes.data || [];
  
  // Aggregate leads by status
  const leadCounts = {};
  leads.forEach(l => {
    const sName = l.status || 'NEW LEAD';
    leadCounts[sName] = (leadCounts[sName] || 0) + 1;
  });

  const tbody = document.getElementById('pipelineTableBody');
  tbody.innerHTML = '';

  statuses.forEach(s => {
    const count = leadCounts[s.status_name] || 0;
    const isLocked = s.is_final ? 
      '<span class="bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400 px-2 py-0.5 rounded font-bold text-[10px] uppercase tracking-wide">Locked</span>' : 
      '<span class="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-0.5 rounded font-bold text-[10px] uppercase tracking-wide">Standard</span>';

    tbody.innerHTML += `
      <tr class="border-b border-slate-100 dark:border-slate-700/50">
        <td class="p-3 font-bold text-slate-900 dark:text-white">${s.status_name}</td>
        <td class="p-3"><span class="font-bold text-indigo-600 dark:text-indigo-400">${count}</span> <span class="text-[10px] text-slate-500">Leads</span></td>
        <td class="p-3">${isLocked}</td>
        <td class="p-3 text-right whitespace-nowrap">
          <button data-action="edit" data-name="${s.status_name}" data-final="${s.is_final}" class="pipeline-btn text-[11px] text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer mr-1"><i class="fa-solid fa-pen pointer-events-none"></i> Edit</button>
          <button data-action="delete" data-name="${s.status_name}" class="pipeline-btn text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"><i class="fa-solid fa-trash-can pointer-events-none"></i> Delete</button>
        </td>
      </tr>`;
  });

  // Attach event delegation for table buttons
  tbody.removeEventListener('click', handlePipelineTableClick); // Prevent duplicates if re-rendering
  tbody.addEventListener('click', handlePipelineTableClick);
}

function handlePipelineTableClick(e) {
  const btn = e.target.closest('.pipeline-btn');
  if (!btn) return;
  
  const action = btn.dataset.action;
  const sName = btn.dataset.name;

  if (action === 'edit') {
    const isFinal = btn.dataset.final === 'true';
    document.getElementById('editOldStatusName').value = sName;
    document.getElementById('statusLabel').value = sName;
    document.getElementById('statusIsFinal').checked = isFinal;
    document.getElementById('pipelineSubmitBtn').innerText = 'Update Node';
    spawnToastNotification("Edit mode activated. Modify label and update.", "info");
  } else if (action === 'delete') {
    if(confirm(`Purge constraint for [${sName}]?`)) deletePipelineNode(sName);
  }
}

document.getElementById('pipelineNodeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const sName = document.getElementById('statusLabel').value.trim();
  const isFinal = document.getElementById('statusIsFinal').checked;
  const oldName = document.getElementById('editOldStatusName').value.trim();

  // If oldName exists, it's an update, otherwise an insert
  if (oldName && oldName !== sName) {
    // If the name changed, we need to update all existing leads under that status first to preserve data
    const { error: updErr } = await supabase.from('customers').update({ status: sName }).eq('status', oldName);
    if(updErr) return spawnToastNotification("Failed migrating old status leads.", "error");

    // Delete old node and insert new one (or update if your Supabase schema allows PK mutation)
    await supabase.from('statuses').delete().eq('status_name', oldName);
  }

  const { error } = await supabase.from('statuses').upsert({ status_name: sName, is_final: isFinal });
  
  if (error) {
    spawnToastNotification("Failed to save node.", "error");
  } else {
    spawnToastNotification("Tracking node saved.", "success");
    document.getElementById('pipelineNodeForm').reset();
    document.getElementById('editOldStatusName').value = '';
    document.getElementById('pipelineSubmitBtn').innerText = 'Append Node';
    await loadPipelineData();
  }
});

async function deletePipelineNode(sName) {
  const { error } = await supabase.from('statuses').delete().eq('status_name', sName);
  if (error) spawnToastNotification("Failed to delete node.", "error");
  else {
    spawnToastNotification("Node purged.", "success");
    await loadPipelineData();
  }
}

// ==========================================
// MASTER ADMIN CONTROLS LOGIC
// ==========================================
let activeBillingConfig = {};

async function loadMasterDashboard() {
  // Fetch profiles (Billing), Assistants, and recent leads
  const dateStr = new Date().toISOString().substring(0, 7); // yyyy-mm format for filtering current month
  
  const [profilesRes, assistantsRes, leadsRes] = await Promise.all([
    supabase.from('profiles').select('key, value'),
    supabase.from('assistants').select('*'),
    supabase.from('customers').select('id', { count: 'exact', head: true }).gte('created_at', `${dateStr}-01T00:00:00.000Z`)
  ]);

  if (profilesRes.data) {
    profilesRes.data.forEach(row => activeBillingConfig[row.key] = row.value);
  }

  const totalUsers = (assistantsRes.data ? assistantsRes.data.length : 0) + 1; // +1 for the Master
  const currentLeadsMonth = leadsRes.count || 0;

  // Map to UI
  document.getElementById('masterPlanName').innerText = activeBillingConfig['PLAN_NAME'] || 'TRIAL';
  document.getElementById('masterUserCount').innerText = totalUsers;
  document.getElementById('masterUserLimit').innerText = activeBillingConfig['PLAN_MAX_USERS'] || 0;
  document.getElementById('masterLeadCount').innerText = currentLeadsMonth;
  document.getElementById('masterLeadLimit').innerText = activeBillingConfig['PLAN_MAX_LEADS'] || 0;

  // Form Population
  document.getElementById('masterOverridePlan').value = activeBillingConfig['PLAN_NAME'] || 'TRIAL';
  document.getElementById('masterOverrideUsers').value = activeBillingConfig['PLAN_MAX_USERS'] || 0;
  document.getElementById('masterOverrideLeads').value = activeBillingConfig['PLAN_MAX_LEADS'] || 0;

  // Account Toggle
  const stBadge = document.getElementById('masterAccountStatusBadge');
  if (activeBillingConfig['ACCOUNT_STATUS'] === 'BLOCKED') {
    stBadge.innerText = 'SUSPENDED';
    stBadge.className = 'bg-rose-100 text-rose-700 font-bold px-3 py-1.5 rounded-lg text-xs tracking-wider shadow-sm uppercase';
  } else {
    stBadge.innerText = 'ACTIVE';
    stBadge.className = 'bg-white text-indigo-900 font-bold px-3 py-1.5 rounded-lg text-xs tracking-wider shadow-sm uppercase';
  }

  // Pending Upgrade Alert
  const aBox = document.getElementById('masterUpgradeAlertBox');
  if (activeBillingConfig['UPGRADE_REQUEST'] && activeBillingConfig['UPGRADE_REQUEST'] !== 'NONE') {
    aBox.classList.remove('hidden-force');
    document.getElementById('masterUpgradeRequestedTier').innerText = activeBillingConfig['UPGRADE_REQUEST'];
  } else {
    aBox.classList.add('hidden-force');
  }

  // Security Credentials List
  const credsList = document.getElementById('masterCredentialsList');
  credsList.innerHTML = '';
  
  if (assistantsRes.data) {
    assistantsRes.data.forEach(a => {
      let displayPass = a.raw_key ? a.raw_key : '<span class="italic">Hash Captured</span>';
      credsList.innerHTML += `
        <div class="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-700/50">
          <div class="flex justify-between items-center mb-1">
            <span class="font-bold text-xs text-slate-900 dark:text-white">${a.name}</span>
            <span class="text-[9px] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 px-1 rounded font-mono">${a.username}</span>
          </div>
          <p class="text-[9px] font-mono text-slate-500 dark:text-slate-400 mb-1">Pass: ${displayPass}</p>
        </div>`;
    });
  }
}

document.getElementById('toggleStatusBtn').addEventListener('click', async () => {
  const current = activeBillingConfig['ACCOUNT_STATUS'] || 'ACTIVE';
  const newStatus = current === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE';

  const { error } = await supabase.from('profiles').upsert({ key: 'ACCOUNT_STATUS', value: newStatus });
  if (!error) {
    spawnToastNotification(`Account is now ${newStatus}.`, "success");
    await loadMasterDashboard();
  }
});

document.getElementById('planOverrideForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const pName = document.getElementById('masterOverridePlan').value;
  const pUsers = document.getElementById('masterOverrideUsers').value;
  const pLeads = document.getElementById('masterOverrideLeads').value;

  const updates = [
    { key: 'PLAN_NAME', value: pName },
    { key: 'PLAN_MAX_USERS', value: pUsers },
    { key: 'PLAN_MAX_LEADS', value: pLeads },
    { key: 'UPGRADE_REQUEST', value: 'NONE' }
  ];

  const { error } = await supabase.from('profiles').upsert(updates);
  if (!error) {
    spawnToastNotification("Company limits updated.", "success");
    await loadMasterDashboard();
  }
});

document.getElementById('approveUpgradeBtn').addEventListener('click', async () => {
  const plan = activeBillingConfig['UPGRADE_REQUEST'];
  if (!plan || plan === 'NONE') return;

  let u = 2, l = 20;
  if(plan === 'BASIC') { u = 5; l = 5000; } 
  else if(plan === 'PRO') { u = 10; l = 10000; } 
  else if(plan === 'ADVANCED') { u = 20; l = 30000; } 
  else if(plan === 'ENTERPRISE') { u = 999; l = 999999; }

  const updates = [
    { key: 'PLAN_NAME', value: plan },
    { key: 'PLAN_MAX_USERS', value: u.toString() },
    { key: 'PLAN_MAX_LEADS', value: l.toString() },
    { key: 'UPGRADE_REQUEST', value: 'NONE' }
  ];

  const { error } = await supabase.from('profiles').upsert(updates);
  if (!error) {
    spawnToastNotification(`Upgrade to ${plan} approved.`, "success");
    await loadMasterDashboard();
  }
});

// Logout utility
document.getElementById('logoutBtn').addEventListener('click', async () => {
  // Destroy the secure Supabase JWT session
  await supabase.auth.signOut();
  localStorage.clear();
  window.location.href = 'login.html';
});