import { supabase } from './supabase-client.js';

let cachedLeads = [];
let selectedLeadIds = new Set();
const currentUser = localStorage.getItem('crm_active_username');

// --- Initialization ---
window.addEventListener('DOMContentLoaded', () => {
  if (!currentUser) {
    window.location.href = 'login.html';
    return;
  }
  document.getElementById('sessionUserBadge').innerText = currentUser.toUpperCase();
  fetchLeads();
});

// --- Data Fetching ---
async function fetchLeads() {
  // Determine role. Admins see all; assistants see only assigned leads.
  const role = localStorage.getItem('crm_user_role');
  let query = supabase.from('customers').select('*').order('created_at', { ascending: false });
  
  if (role === 'Assistant') {
    query = query.eq('assigned_to', currentUser);
  }

  const { data, error } = await query;
  if (error) {
    alert("Failed to load leads: " + error.message);
    return;
  }
  
  cachedLeads = data;
  renderTable();
}

// --- Table Rendering ---
function renderTable() {
  const tbody = document.getElementById('leadsTableBody');
  const query = document.getElementById('filterTextQuery').value.toLowerCase();
  const status = document.getElementById('filterStatus').value;
  const followUp = document.getElementById('filterFollowUpDate').value;

  tbody.innerHTML = '';
  
  // Filtering logic
  const filtered = cachedLeads.filter(l => {
    if (status && l.status !== status) return false;
    if (followUp && l.follow_up_date !== followUp) return false;
    if (query) {
      const matchName = (l.name || '').toLowerCase().includes(query);
      const matchMobile = (l.mobile || '').includes(query);
      if (!matchName && !matchMobile) return false;
    }
    return true;
  });

  filtered.forEach(l => {
    const isChecked = selectedLeadIds.has(l.id) ? 'checked' : '';
    const tr = document.createElement('tr');
    tr.className = "hover:bg-slate-50 dark:hover:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800";
    tr.innerHTML = `
      <td class="py-3 px-4"><input type="checkbox" class="row-checkbox rounded cursor-pointer" data-id="${l.id}" ${isChecked}></td>
      <td class="py-3 px-4"><div class="font-bold">${l.name}</div><div class="text-[10px] text-slate-400"><i class="fa-solid fa-location-dot"></i> ${l.place || 'N/A'}</div></td>
      <td class="py-3 px-4 font-mono">${l.mobile}</td>
      <td class="py-3 px-4"><span class="text-[10px] font-bold px-2 py-0.5 rounded-md uppercase border border-slate-200 dark:border-slate-700">${l.status || 'NEW LEAD'}</span></td>
      <td class="py-3 px-4 hidden lg:table-cell font-mono text-slate-500">${l.follow_up_date || '-'}</td>
      <td class="py-3 px-4 text-right">
        <button type="button" class="edit-btn p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer" data-id="${l.id}">
          <i class="fa-solid fa-sliders text-xs pointer-events-none"></i>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  attachTableEvents();
  updateBulkActionVisibility();
}

// --- Event Listeners ---
document.getElementById('filterTextQuery').addEventListener('input', renderTable);
document.getElementById('filterStatus').addEventListener('change', renderTable);
document.getElementById('filterFollowUpDate').addEventListener('change', renderTable);
document.getElementById('logoutBtn').addEventListener('click', async () => {
  // Destroy the secure Supabase JWT session
  await supabase.auth.signOut();
  localStorage.clear();
  window.location.href = 'login.html';
});

// Selection Logic
document.getElementById('selectAllCheckbox').addEventListener('change', (e) => {
  const isChecked = e.target.checked;
  const checkboxes = document.querySelectorAll('.row-checkbox');
  checkboxes.forEach(cb => {
    cb.checked = isChecked;
    const id = cb.getAttribute('data-id');
    isChecked ? selectedLeadIds.add(id) : selectedLeadIds.delete(id);
  });
  updateBulkActionVisibility();
});

function attachTableEvents() {
  document.querySelectorAll('.row-checkbox').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const id = e.target.getAttribute('data-id');
      e.target.checked ? selectedLeadIds.add(id) : selectedLeadIds.delete(id);
      updateBulkActionVisibility();
    });
  });

  document.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', (e) => openModal(e.target.getAttribute('data-id')));
  });
}

function updateBulkActionVisibility() {
  const deleteBtn = document.getElementById('deleteSelectedBtn');
  selectedLeadIds.size > 0 ? deleteBtn.classList.remove('hidden-force') : deleteBtn.classList.add('hidden-force');
}

// --- Modal & Upsert Logic ---
const modal = document.getElementById('leadModal');

document.getElementById('addLeadBtn').addEventListener('click', () => openModal(null));
document.getElementById('closeModalBtn').addEventListener('click', () => modal.classList.add('hidden'));

function openModal(leadId) {
  const form = document.getElementById('leadForm');
  form.reset();

  if (leadId) {
    document.getElementById('leadModalTitle').innerText = "Mutate Matrix";
    const lead = cachedLeads.find(l => l.id === leadId);
    if (lead) {
      document.getElementById('formLeadId').value = lead.id;
      document.getElementById('formLeadName').value = lead.name || '';
      document.getElementById('formLeadPlace').value = lead.place || '';
      document.getElementById('formLeadMobile').value = lead.mobile || '';
      document.getElementById('formLeadStatus').value = lead.status || 'NEW LEAD';
      document.getElementById('formLeadFollowUp').value = lead.follow_up_date || '';
      document.getElementById('formLeadRemarks').value = lead.remarks || '';
    }
  } else {
    document.getElementById('leadModalTitle').innerText = "Manual Schema Ingestion";
    document.getElementById('formLeadId').value = '';
  }
  
  modal.classList.remove('hidden');
}

document.getElementById('leadForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const leadId = document.getElementById('formLeadId').value;
  const payload = {
    name: document.getElementById('formLeadName').value,
    place: document.getElementById('formLeadPlace').value,
    mobile: document.getElementById('formLeadMobile').value,
    status: document.getElementById('formLeadStatus').value,
    follow_up_date: document.getElementById('formLeadFollowUp').value,
    remarks: document.getElementById('formLeadRemarks').value,
    assigned_to: currentUser // Default routing to acting user
  };

  if (leadId) payload.id = leadId; // Upsert condition

  const { error } = await supabase.from('customers').upsert(payload);
  
  if (error) {
    alert("Transaction Failed: " + error.message);
  } else {
    modal.classList.add('hidden');
    await fetchLeads(); // Refresh table
  }
});

// --- Bulk Destruction ---
document.getElementById('deleteSelectedBtn').addEventListener('click', async () => {
  if (!confirm(`Permanently delete ${selectedLeadIds.size} records?`)) return;
  
  const idsToDelete = Array.from(selectedLeadIds);
  const { error } = await supabase.from('customers').delete().in('id', idsToDelete);
  
  if (error) {
    alert("Destruction failed: " + error.message);
  } else {
    selectedLeadIds.clear();
    await fetchLeads();
  }
});