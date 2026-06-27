import { supabase } from './supabase-client.js';

const CHART_COLORS = ['#4f46e5', '#10b981', '#a855f7', '#f43f5e', '#06b6d4', '#d946ef', '#3b82f6'];

let cachedData = {
  customers: [],
  statuses: [],
  visits: [],
  history: [],
  assistants: []
};

const currentUser = localStorage.getItem('crm_active_username');
const currentRole = localStorage.getItem('crm_user_role');

// --- Initialization ---
window.addEventListener('DOMContentLoaded', async () => {
  if (!currentUser) {
    window.location.href = 'login.html';
    return;
  }
  
  document.getElementById('sessionUserBadge').innerText = currentUser.toUpperCase();
  document.getElementById('dashboardTitleText').innerText = currentRole === 'Assistant' ? 'My Personal Pipeline' : 'Global Operations Analytics';
  
  if (currentRole !== 'Assistant') {
    document.getElementById('adminUserFilterContainer').classList.remove('hidden-force');
    document.getElementById('activityFeedContainer').classList.remove('hidden-force');
  }

  await fetchAllDashboardData();
  bindFilterEvents();
});

// --- Data Fetching ---
async function fetchAllDashboardData() {
  try {
    // Fetch dependencies in parallel to maximize speed
    const [customersRes, statusesRes, visitsRes, historyRes, assistantsRes] = await Promise.all([
      supabase.from('customers').select('*'),
      supabase.from('statuses').select('*'),
      supabase.from('visits').select('*'),
      (currentRole !== 'Assistant') ? supabase.from('history').select('*').order('created_at', { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
      supabase.from('assistants').select('username, name')
    ]);

    if (customersRes.error) throw customersRes.error;
    
    // Store in cache
    cachedData.customers = customersRes.data || [];
    cachedData.statuses = statusesRes.data || [];
    cachedData.visits = visitsRes.data || [];
    cachedData.history = historyRes.data || [];
    cachedData.assistants = assistantsRes.data || [];

    // Populate user filter dropdown for admins
    if (currentRole !== 'Assistant') {
      const select = document.getElementById('dashUserFilter');
      cachedData.assistants.forEach(a => {
        select.innerHTML += `<option value="${a.username}">${a.name}</option>`;
      });
    }

    renderAnalytics();

  } catch (err) {
    alert("Error fetching dashboard matrices: " + err.message);
  }
}

// --- Render Engine ---
function renderAnalytics() {
  const sd = document.getElementById('dashStartDate').value;
  const ed = document.getElementById('dashEndDate').value;
  let targetUser = document.getElementById('dashUserFilter') ? document.getElementById('dashUserFilter').value.toLowerCase().trim() : '';

  // Enforce staff visibility lock
  if (currentRole === 'Assistant') {
    targetUser = currentUser.toLowerCase();
  }

  // 1. Date Filtering
  let filteredCustomers = cachedData.customers.filter(c => {
    const created = c.created_at ? c.created_at.split('T')[0] : '';
    if (sd && created < sd) return false;
    if (ed && created > ed) return false;
    return true;
  });

  let filteredVisits = cachedData.visits.filter(v => {
    if (sd && v.date < sd) return false;
    if (ed && v.date > ed) return false;
    return true;
  });

  // 2. User Filtering (for top cards and pipeline)
  let userFilteredCustomers = filteredCustomers;
  if (targetUser) {
    userFilteredCustomers = filteredCustomers.filter(c => (c.assigned_to || '').toLowerCase() === targetUser);
  }

  // Map "Is Final" constraints
  const finalStatusMap = {};
  cachedData.statuses.forEach(s => finalStatusMap[s.status_name] = s.is_final);

  // Calculate Metrics
  let finalCount = 0;
  let attentionCount = 0;
  let newCount = 0;
  const today = new Date().toISOString().split('T')[0];
  
  const statusCounts = { 'NEW LEAD': 0 };
  cachedData.statuses.forEach(s => statusCounts[s.status_name] = 0);

  userFilteredCustomers.forEach(c => {
    const sName = c.status || 'NEW LEAD';
    if (finalStatusMap[sName]) finalCount++;
    if (c.follow_up_date === today && !finalStatusMap[sName]) attentionCount++;
    if (sName === 'NEW LEAD' || sName === 'UNPROCESSED') newCount++;
    
    if (statusCounts[sName] !== undefined) statusCounts[sName]++;
    else statusCounts[sName] = 1;
  });

  const total = userFilteredCustomers.length;

  // Render Top Cards
  document.getElementById('dashTotalLeads').innerText = total;
  document.getElementById('dashConvRate').innerText = total > 0 ? Math.round((finalCount / total) * 100) + '%' : '0%';
  document.getElementById('dashAttention').innerText = attentionCount;
  document.getElementById('dashNewLeads').innerText = newCount;

  // Render Pipeline
  renderPipeline(statusCounts, total);

  // Render Leaderboard
  renderLeaderboard(filteredCustomers, filteredVisits, targetUser);

  // Render Activity Feed
  if (currentRole !== 'Assistant') {
    renderActivityFeed(targetUser);
  }
}

function renderPipeline(statusCounts, total) {
  const bar = document.getElementById('dashPipelineBar');
  const legend = document.getElementById('dashPipelineLegend');
  bar.innerHTML = '';
  legend.innerHTML = '';

  let cIdx = 0;
  for (const [stat, cnt] of Object.entries(statusCounts)) {
    if (cnt === 0) continue;
    const pct = (cnt / total) * 100;
    const color = CHART_COLORS[cIdx % CHART_COLORS.length];
    
    bar.innerHTML += `<div style="width: ${pct}%; background-color: ${color};" title="${stat}: ${cnt}" class="h-full hover:brightness-110 transition-all cursor-pointer"></div>`;
    legend.innerHTML += `
      <div class="flex items-center gap-1.5">
        <div class="w-2.5 h-2.5 rounded-sm shrink-0" style="background-color: ${color};"></div>
        <span class="text-[10px] font-bold text-slate-600 dark:text-slate-400 truncate" title="${stat}">${stat} (${cnt})</span>
      </div>`;
    cIdx++;
  }
}

function renderLeaderboard(allFilteredCustomers, allFilteredVisits, activeUserFilter) {
  const tbody = document.getElementById('leaderboardTableBody');
  tbody.innerHTML = '';

  let statsMap = {};
  
  // Initialize staff
  cachedData.assistants.forEach(a => {
    statsMap[a.username.toLowerCase()] = { name: a.name, leads: 0, visits: 0, points: 0 };
  });

  // Tally leads per staff
  allFilteredCustomers.forEach(c => {
    const owner = (c.assigned_to || '').toLowerCase();
    if (owner && statsMap[owner]) statsMap[owner].leads++;
  });

  // Tally visits per staff
  allFilteredVisits.forEach(v => {
    const owner = (v.username || '').toLowerCase();
    if (owner && statsMap[owner]) {
      const count = parseInt(v.count) || 0;
      statsMap[owner].visits += count;
      statsMap[owner].points += (count * 10);
    }
  });

  // Convert to array and sort by points, then leads
  let sortedStaff = Object.keys(statsMap)
    .map(uname => ({ username: uname, ...statsMap[uname] }))
    .sort((a, b) => b.points - a.points || b.leads - a.leads);

  sortedStaff.forEach((staff, index) => {
    // Hide others if filter is applied
    if (activeUserFilter && staff.username !== activeUserFilter) return;

    const rank = index + 1;
    const isMe = staff.username === currentUser.toLowerCase();
    const highlightClass = (isMe || activeUserFilter) ? "bg-indigo-50/70 dark:bg-indigo-950/40 border-l-4 border-indigo-600 shadow-xs" : "";
    
    let badgeColor = "bg-slate-100 text-slate-500 dark:bg-slate-800";
    if (rank === 1) badgeColor = "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400";
    else if (rank === 2) badgeColor = "bg-slate-200 text-slate-800";
    else if (rank === 3) badgeColor = "bg-orange-100 text-orange-800";

    tbody.innerHTML += `
      <tr class="border-b border-slate-100 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors ${highlightClass}">
        <td class="p-3 text-center"><span class="inline-flex items-center justify-center w-5 h-5 rounded-md font-bold text-[10px] ${badgeColor}">${rank}</span></td>
        <td class="p-3 font-medium text-slate-900 dark:text-white">${staff.name} ${isMe ? '<span class="text-[9px] font-bold text-indigo-500 ml-1">(You)</span>':''}</td>
        <td class="p-3 text-center text-slate-500 font-mono">${staff.leads}</td>
        <td class="p-3 text-center text-slate-500 font-mono">${staff.visits}</td>
        <td class="p-3 text-right pr-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">${staff.points.toLocaleString()}</td>
      </tr>`;
  });
}

function renderActivityFeed(activeUserFilter) {
  const feed = document.getElementById('dashActivityFeed');
  feed.innerHTML = '';

  let displayHistory = cachedData.history;
  
  if (activeUserFilter) {
    displayHistory = displayHistory.filter(h => 
      (h.username || '').toLowerCase() === activeUserFilter || 
      (h.action || '').toLowerCase().includes(activeUserFilter)
    );
  }

  if (displayHistory.length === 0) {
    feed.innerHTML = '<p class="text-xs text-slate-400 dark:text-slate-500 italic">No recent system activity.</p>';
    return;
  }

  displayHistory.forEach(h => {
    const timeFormatted = new Date(h.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dateFormatted = new Date(h.created_at).toLocaleDateString();
    
    feed.innerHTML += `
      <div class="flex items-start gap-3 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-700/50">
        <div class="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 flex items-center justify-center text-[10px] shrink-0">
          <i class="fa-solid fa-bolt"></i>
        </div>
        <div class="min-w-0">
          <p class="text-[11px] font-bold text-slate-900 dark:text-white truncate">
            <span class="text-indigo-600 dark:text-indigo-400">${h.username}</span> acted on <span class="font-mono text-slate-500">${h.lead_id}</span>
          </p>
          <p class="text-[10px] text-slate-500 dark:text-slate-400 truncate">${h.action}</p>
          <p class="text-[9px] text-slate-400 font-mono mt-0.5">${dateFormatted} ${timeFormatted}</p>
        </div>
      </div>`;
  });
}

// --- Event Binding ---
function bindFilterEvents() {
  document.getElementById('dashStartDate').addEventListener('change', renderAnalytics);
  document.getElementById('dashEndDate').addEventListener('change', renderAnalytics);
  
  const userFilter = document.getElementById('dashUserFilter');
  if (userFilter) userFilter.addEventListener('change', renderAnalytics);

  document.getElementById('clearFiltersBtn').addEventListener('click', () => {
    document.getElementById('dashStartDate').value = '';
    document.getElementById('dashEndDate').value = '';
    if (userFilter) userFilter.value = '';
    renderAnalytics();
  });

  document.getElementById('logoutBtn').addEventListener('click', () => {
    localStorage.clear();
    window.location.href = 'login.html';
  });
}