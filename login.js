// login.js
import { supabase } from './supabase-client.js';

// Wait for the HTML to fully load before attaching scripts
document.addEventListener('DOMContentLoaded', async () => {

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

  // --- Password Visibility Toggle ---
  const toggleBtn = document.getElementById('togglePwdBtn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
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
  }

  // --- Supabase Native Login ---
  const authForm = document.getElementById('authForm');
  if (authForm) {
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault(); // Stop the page from refreshing
      
      const rawUsername = document.getElementById('authUsername').value.trim().toLowerCase();
      const password = document.getElementById('authPassword').value;
      const authEmail = `${rawUsername}@clubad.local`; // Format for Supabase Auth

      toggleInteractionLoader(true, "Authenticating via Supabase Auth...");

      try {
        const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password: password
        });

        if (authError) throw new Error("Invalid credentials or access revoked.");

        // Fetch user profile from database
        const { data: profile, error: profileError } = await supabase
          .from('assistants')
          .select('role, name, username')
          .eq('auth_id', authData.user.id)
          .single();

        if (profileError || !profile) throw new Error("Profile linkage error. Contact Admin.");

        // Set Local UI State
        localStorage.setItem('crm_active_username', profile.username);
        localStorage.setItem('crm_user_role', profile.role);
        localStorage.setItem('crm_user_name', profile.name);
        
        spawnToastNotification("Access granted.", "success");
        
        setTimeout(() => {
          window.location.replace('dashboard.html');
        }, 800);

      } catch (err) {
        toggleInteractionLoader(false);
        spawnToastNotification(err.message, "error");
      }
    });
  }

  // --- Auto-Login Check ---
  toggleInteractionLoader(true, "Verifying active session...");
  const { data: { session } } = await supabase.auth.getSession();
  
  if (session) {
    window.location.replace('dashboard.html');
  } else {
    toggleInteractionLoader(false);
    localStorage.clear(); 
  }
});