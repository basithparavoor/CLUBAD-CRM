import { supabase } from './supabase-client.js';

const currentUser = localStorage.getItem('crm_active_username');
const currentRole = localStorage.getItem('crm_user_role');

// --- UI Helpers ---
function toggleInteractionLoader(show, text = "") {
  const loader = document.getElementById('globalLoader');
  if (!loader) return;
  if (text) document.getElementById('globalLoaderText').innerText = text;
  show ? loader.classList.remove('hidden') : loader.classList.add('hidden');
}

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

  // Security Lock: Only Admins can mass-ingest data
  if (currentRole === 'Assistant') {
    window.location.href = 'leads.html';
    return;
  }

  document.getElementById('sessionUserBadge').innerText = currentUser.toUpperCase();
  await renderBatchLogsView();
});

// --- CSV Parsing Engine ---
function parseCsvPayloadToObjects(text) {
  const lines = []; 
  let currentCols = [""]; 
  let inQuotes = false;
  
  for (let i = 0; i < text.length; i++) {
    let char = text[i];
    let nextChar = text[i+1];
    
    if (char === '"') { 
      if (inQuotes && nextChar === '"') { currentCols[currentCols.length - 1] += '"'; i++; } 
      else inQuotes = !inQuotes; 
    } 
    else if (char === ',' && !inQuotes) {
      currentCols.push('');
    } 
    else if ((char === '\r' || char === '\n') && !inQuotes) { 
      if (char === '\r' && nextChar === '\n') i++; 
      lines.push(currentCols); 
      currentCols = ['']; 
    } 
    else {
      currentCols[currentCols.length - 1] += char;
    }
  }
  
  if (currentCols.length > 1 || currentCols[0] !== '') lines.push(currentCols); 
  if (lines.length <= 1) return [];
  
  const headers = lines[0].map(x => x.trim().toLowerCase()); // Standardize headers
  const out = [];
  
  for (let i = 1; i < lines.length; i++) { 
    const row = lines[i]; 
    if (row.length !== headers.length) continue; 
    let obj = {}; 
    for(let j = 0; j < headers.length; j++) obj[headers[j]] = row[j].trim(); 
    out.push(obj); 
  }
  return out;
}

// --- Upload Handler ---
document.getElementById('csvFileInput').addEventListener('change', async (e) => {
  const file = e.target.files[0]; 
  if (!file) return; 
  
  const batchNameInput = document.getElementById('batchNameInput');
  const batchName = batchNameInput ? batchNameInput.value.trim() : '';
  
  if (!batchName) { 
    spawnToastNotification("Batch Name is required before uploading.", "error"); 
    e.target.value = ''; 
    return; 
  }
  
  toggleInteractionLoader(true, "Analyzing binary blocks...");
  
  const reader = new FileReader();
  reader.onload = async (evt) => {
    try {
      const parsedArray = parseCsvPayloadToObjects(evt.target.result); 
      if (parsedArray.length === 0) throw new Error("Empty or invalid CSV structure.");

      toggleInteractionLoader(true, "Executing mass ingest to Supabase...");
      
      const batchToken = `BATCH-${new Date().getTime()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const payload = [];
      const assignedDateStr = new Date().toISOString().split('T')[0];

      // Format records for Supabase insertion
      parsedArray.forEach((row, index) => {
        // Fallbacks for header names based on original dummy template
        const name = row['name'] || "Ingest Data";
        const place = row['place'] || "";
        const mobile = row['mobile'] || "";
        const altMobile = row['altmobile'] || row['alt mobile'] || "";
        const remarks = row['remarks'] || batchToken; // Store the token in remarks for batch-deletion
        const followUp = row['followupdate'] || row['follow up date'] || null;
        const assignedTo = row['assignedto'] || row['assigned to'] || null;

        const recordId = `LID-${Math.floor(100000 + Math.random() * 900000)}-${index}`;

        payload.push({
          id: recordId,
          name: name,
          place: place,
          mobile: mobile,
          alt_mobile: altMobile,
          status: 'NEW LEAD',
          assigned_to: assignedTo,
          remarks: remarks,
          follow_up_date: followUp,
          assigned_date: assignedTo ? assignedDateStr : null
        });
      });

      // 1. Insert records to customers
      const { error: insertErr } = await supabase.from('customers').insert(payload);
      if (insertErr) throw insertErr;

      // 2. Log action to history
      const logAction = `BATCH_INGEST|${batchName.replace(/\|/g, '')}|${batchToken}|${payload.length}`;
      await supabase.from('history').insert([{
        lead_id: 'SYS-BATCH',
        username: currentUser,
        action: logAction
      }]);

      spawnToastNotification(`Ingested ${payload.length} leads successfully.`, "success");
      batchNameInput.value = '';
      e.target.value = '';

      await renderBatchLogsView();

    } catch (err) {
      spawnToastNotification("Schema or Import error: " + err.message, "error");
    } finally {
      toggleInteractionLoader(false);
    }
  }; 
  
  reader.readAsText(file);
});

// --- Render Batch Logs ---
async function renderBatchLogsView() {
  const tbody = document.getElementById('batchLogsTableBody');
  tbody.innerHTML = '';

  const { data, error } = await supabase
    .from('history')
    .select('*')
    .eq('lead_id', 'SYS-BATCH')
    .ilike('action', 'BATCH_INGEST|%')
    .order('created_at', { ascending: false });

  if (error || !data || data.length === 0) { 
    tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-400 dark:text-slate-500 italic">No batches uploaded.</td></tr>'; 
    return; 
  }
  
  data.forEach(h => {
    const parts = h.action.split('|');
    // parts[0] = 'BATCH_INGEST', parts[1] = BatchName, parts[2] = Token, parts[3] = Count
    if (parts.length >= 4) {
      const dateFormatted = new Date(h.created_at).toLocaleString();
      tbody.innerHTML += `
        <tr class="border-b border-slate-100 dark:border-slate-700/50 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
          <td class="p-3 font-bold text-slate-900 dark:text-white">${parts[1]}</td>
          <td class="p-3 text-slate-500 dark:text-slate-400 font-mono text-[10px]">${dateFormatted}</td>
          <td class="p-3 font-bold text-indigo-600 dark:text-indigo-400">${parts[3]}</td>
          <td class="p-3 text-slate-400 dark:text-slate-500 font-mono text-[9px]">${parts[2]}</td>
          <td class="p-3 text-right">
            <button data-action="undo" data-token="${parts[2]}" class="text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 text-[10px] font-bold bg-rose-50 dark:bg-rose-900/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 px-2 py-1.5 rounded-lg transition-colors cursor-pointer">
              <i class="fa-solid fa-trash-can mr-1 pointer-events-none"></i> Undo
            </button>
          </td>
        </tr>`;
    }
  });

  // Attach Undo listener
  tbody.removeEventListener('click', handleUndoClick);
  tbody.addEventListener('click', handleUndoClick);
}

// --- Specific Batch Purge (Undo) ---
async function handleUndoClick(e) {
  const btn = e.target.closest('button[data-action="undo"]');
  if (!btn) return;
  
  const token = btn.dataset.token;
  if (!confirm("🚨 UNDO BATCH: Erase all records from this specific import?")) return;
  
  toggleInteractionLoader(true, "Purging batch records...");
  
  // Delete all leads that have this batch token stored in the 'remarks' column
  const { data, error } = await supabase.from('customers').delete().eq('remarks', token).select();
  
  if (error) {
    spawnToastNotification("Error purging batch: " + error.message, "error");
  } else {
    // Log the purge
    await supabase.from('history').insert([{
      lead_id: 'SYS-PURGE',
      username: currentUser,
      action: `Purged specific batch cleanly: ${token}`
    }]);

    spawnToastNotification(`Destroyed ${data ? data.length : 0} leads mapped to batch.`, "success");
    await renderBatchLogsView();
  }
  
  toggleInteractionLoader(false);
}

// --- Template Download ---
document.getElementById('downloadTemplateBtn').addEventListener('click', () => {
  const csvContent = "\uFEFFName,Place,Mobile,AltMobile,Remarks,FollowUpDate,AssignedTo\nJohn Doe,Dhanbad,9876543210,,Test row,2026-06-15,david\n";
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }); 
  const link = document.createElement("a"); 
  link.href = URL.createObjectURL(blob); 
  link.setAttribute("download", "CLUBAD_Ingest_Template.csv"); 
  document.body.appendChild(link); 
  link.click(); 
  document.body.removeChild(link);
});

// --- Global Handlers ---
document.getElementById('logoutBtn').addEventListener('click', async () => {
  await supabase.auth.signOut();
  localStorage.clear();
  window.location.href = 'login.html';
});