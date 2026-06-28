// auth-guard.js

(function() {
  const currentUser = localStorage.getItem('crm_active_username');
  const currentRole = localStorage.getItem('crm_user_role');
  
  // Get the current filename (e.g., "staff.html")
  const pathArray = window.location.pathname.split('/');
  const currentPage = pathArray[pathArray.length - 1] || 'index.html';

  // 1. Force Login Check
  if (!currentUser && currentPage !== 'login.html') {
    window.location.replace('login.html');
    return; // Stop execution
  }

  // 2. Prevent logged-in users from seeing the login page
  if (currentUser && currentPage === 'login.html') {
    window.location.replace('leads.html');
    return;
  }

  // 3. Strict Role-Based Page Blocking
  const adminOnlyPages = ['staff.html', 'reports.html', 'master.html'];
  
  if (currentRole === 'Assistant' && adminOnlyPages.includes(currentPage)) {
    // Instantly redirect an Assistant trying to access an Admin URL
    window.location.replace('leads.html');
    return;
  }

  // 4. Inject Dynamic CSS to Hide Restricted UI Elements Globally
  // By doing this in the <head>, the browser never draws the restricted elements on screen.
  const style = document.createElement('style');
  let cssRules = '';

  // Hide admin elements from Assistants
  if (currentRole === 'Assistant') {
    cssRules += '.admin-controlled { display: none !important; } ';
  }

  // Hide master elements from everyone except MasterAdmin
  if (currentRole !== 'MasterAdmin') {
    cssRules += '.master-controlled { display: none !important; } ';
  }

  style.innerHTML = cssRules;
  document.head.appendChild(style);
})();