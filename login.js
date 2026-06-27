import { supabase } from './supabase-client.js';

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

// --- Event Listeners ---
document.getElementById('togglePwdBtn').addEventListener('click', () => {
  const input = document.getElementById('authPassword');
  const icon = document.getElementById('authPwdIcon');
  if (input.type === 'password') {
    input.type = 'text';
    icon.classList.replace('fa-eye', 'fa-eye-slash');
  } else {
    input.type = 'password';
    icon.classList.replace('fa-eye-slash', 'fa-eye');
  }
});

// --- Supabase Native Login ---
document.getElementById('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const rawUsername = document.getElementById('authUsername').value.trim().toLowerCase();
  const password = document.getElementById('authPassword').value;
  
  // Format the username into a Supabase-compliant email address behind the scenes
  const authEmail = `${rawUsername}@clubad.local`;

  toggleInteractionLoader(true, "Authenticating via Supabase Auth...");

  // 1. Authenticate with Supabase
  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email: authEmail,
    password: password
  });

  if (authError) {
    toggleInteractionLoader(false);
    spawnToastNotification("Invalid credentials or access revoked.", "error");
    return;
  }

  // 2. Fetch the user's role and details from the assistants table
  const { data: profile, error: profileError } = await supabase
    .from('assistants')
    .select('role, name, username')
    .eq('auth_id', authData.user.id)
    .single();

  if (profileError || !profile) {
    toggleInteractionLoader(false);
    spawnToastNotification("Profile linkage error. Contact Admin.", "error");
    return;
  }

  // 3. Set Local UI State
  localStorage.setItem('crm_active_username', profile.username);
  localStorage.setItem('crm_user_role', profile.role);
  localStorage.setItem('crm_user_name', profile.name);
  
  spawnToastNotification("Access granted.", "success");
  
  setTimeout(() => {
    window.location.href = 'leads.html';
  }, 800);
});

// --- Auto-Login Check ---
window.addEventListener('DOMContentLoaded', async () => {
  toggleInteractionLoader(true, "Verifying active session...");
  
  const { data: { session } } = await supabase.auth.getSession();
  
  if (session) {
    // Session is valid, route immediately
    window.location.href = 'leads.html';
  } else {
    toggleInteractionLoader(false);
    localStorage.clear(); // Clear dead state
  }
});