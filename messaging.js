import { supabase } from './supabase-client.js';

const currentUser = localStorage.getItem('crm_active_username');
const currentRole = localStorage.getItem('crm_user_role');

window.addEventListener('DOMContentLoaded', async () => {
  if (!currentUser) {
    window.location.href = 'login.html';
    return;
  }
  
  document.getElementById('sessionUserBadge').innerText = currentUser.toUpperCase();
  
  await buildReceiverDropdown();
  await fetchMessages();
});

// --- Dynamic Dropdown ---
async function buildReceiverDropdown() {
  const select = document.getElementById('messageReceiver');
  select.innerHTML = '';
  
  if (currentRole === 'Admin' || currentRole === 'MasterAdmin') {
    select.innerHTML += '<option value="ALL">📢 Global Broadcast</option>';
    
    // Fetch active staff
    const { data, error } = await supabase.from('assistants').select('username, name').eq('role', 'Assistant');
    if (!error && data) {
      data.forEach(a => {
        select.innerHTML += `<option value="${a.username}">👤 Private: ${a.name} (${a.username})</option>`;
      });
    }
  } else {
    select.innerHTML = '<option value="ADMIN">🛡️ System Administrator</option>';
  }
}

// --- Fetch and Render Feed ---
async function fetchMessages() {
  let query = supabase.from('messages').select('*').order('created_at', { ascending: true });
  
  // Apply Row-Level equivalent filtering client-side for UI display if needed 
  // (In a production app, use Supabase RLS policies for strict security)
  if (currentRole === 'Assistant') {
    query = query.or(`receiver.eq.ALL,receiver.eq.${currentUser},sender.eq.${currentUser},sender.eq.ADMIN`);
  }

  const { data, error } = await query;
  
  if (error) {
    console.error("Error fetching messages:", error.message);
    return;
  }

  renderFeed(data);
}

function renderFeed(messages) {
  const container = document.getElementById('messagesFeedContainer');
  container.innerHTML = '';

  if (!messages || messages.length === 0) {
    container.innerHTML = '<div class="text-center py-8 text-slate-400 text-xs italic">No comms traces detected.</div>';
    return;
  }

  messages.forEach(m => {
    const isMe = m.sender === currentUser;
    const isBroadcast = m.receiver === 'ALL';
    const isAdmin = (currentRole === 'Admin' || currentRole === 'MasterAdmin');
    
    // UI Layout alignments
    let wrapperClass = isMe ? "flex justify-end pl-10" : "flex justify-start pr-10";
    if (isBroadcast && !isMe) wrapperClass = "flex justify-center px-5";
    
    // Bubble Colors
    let bubbleBg = isMe 
      ? "bg-indigo-600 text-white rounded-br-sm" 
      : (isBroadcast ? "bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-100 border border-amber-200 dark:border-amber-800" 
                     : "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-bl-sm");
    
    let headerTxt = isMe ? "You" : (m.sender === 'ADMIN' ? '🛡️ System Admin' : m.sender);
    let lbl = m.receiver === 'ALL' ? 'BROADCAST' : (m.receiver === 'ADMIN' ? 'ADMIN' : m.receiver);

    // Tags
    let tagsHtml = '';
    if (isBroadcast) {
        tagsHtml = `<span class="text-[8px] bg-amber-200 dark:bg-amber-800 text-amber-700 dark:text-amber-300 px-1 rounded uppercase tracking-wider font-bold">Broadcast</span>`;
    } else if (isMe) {
        tagsHtml = `<span class="text-[8px] bg-indigo-500 text-white px-1.5 rounded uppercase tracking-wider shadow-sm border border-indigo-400">To: ${lbl}</span>`;
    } else {
        tagsHtml = `<span class="text-[8px] bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 px-1 rounded uppercase tracking-wider">To: ${lbl}</span>`;
    }

    // Formatting: @mentions and blockquotes
    let formattedText = m.message
      .replace(/</g, "&lt;").replace(/>/g, "&gt;") // Escape HTML
      .replace(/@(LID-\d+)/g, `<span class="font-bold underline cursor-pointer hover:opacity-80 text-blue-400">@$1</span>`)
      .replace(/^&gt; (.*)$/gm, `<div class="border-l-2 border-indigo-300 bg-black/10 pl-2 py-1 my-1 text-[10px] italic rounded-r opacity-80">$1</div>`);

    // Controls
    let controls = '';
    if (isAdmin) {
      controls = `
        <div class="mt-2 pt-1.5 border-t ${isMe ? 'border-indigo-500/50' : 'border-slate-200 dark:border-slate-700'} flex items-center justify-end gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
          <button data-action="delete" data-id="${m.id}" class="text-[9px] font-bold ${isMe?'text-rose-300 hover:text-white':'text-rose-500 hover:text-rose-700'} uppercase tracking-wider hover:underline"><i class="fa-solid fa-trash pointer-events-none"></i> Purge</button>
        </div>`;
    } else if (!isMe) {
      controls = `
        <div class="mt-2 pt-1.5 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
           <button data-action="reply" data-sender="${m.sender}" data-msg="${m.message}" class="text-[9px] font-bold uppercase tracking-wider hover:underline"><i class="fa-solid fa-reply pointer-events-none"></i> Reply</button>
        </div>`;
    }

    // Time parsing
    const timeStr = new Date(m.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});

    container.innerHTML += `
      <div class="${wrapperClass} group mb-2">
        <div class="flex flex-col ${isMe ? 'items-end' : (isBroadcast ? 'items-center' : 'items-start')} max-w-[85%]">
          <div class="flex items-center gap-2 mb-1 px-1">
            <span class="text-[10px] font-bold text-slate-500 dark:text-slate-400">${headerTxt}</span>
            ${tagsHtml}
            <span class="text-[9px] text-slate-400 font-mono">${timeStr}</span>
          </div>
          <div class="p-3 rounded-2xl ${bubbleBg} shadow-sm w-full relative">
            <p class="text-xs whitespace-pre-wrap leading-relaxed">${formattedText}</p>
            ${controls}
          </div>
        </div>
      </div>`;
  });

  // Auto-scroll to bottom
  setTimeout(() => { container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' }); }, 50);
  attachMessageControls();
}

// --- Submit Message ---
document.getElementById('messagingForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const receiver = document.getElementById('messageReceiver').value;
  const messageEl = document.getElementById('messageText');
  const message = messageEl.value.trim();

  const btn = document.getElementById('dispatchBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

  const { error } = await supabase.from('messages').insert([{ 
    sender: currentUser, 
    receiver: receiver, 
    message: message 
  }]);

  btn.disabled = false;
  btn.innerHTML = '<i class="fa-solid fa-paper-plane mr-1.5"></i> Dispatch';

  if (error) {
    alert("Dispatch failed: " + error.message);
  } else {
    messageEl.value = '';
    await fetchMessages();
  }
});

// --- Actions (Reply & Delete) ---
function attachMessageControls() {
  document.getElementById('messagesFeedContainer').addEventListener('click', async (e) => {
    if (!e.target.dataset.action) return;
    const action = e.target.dataset.action;

    if (action === 'delete') {
      const id = e.target.dataset.id;
      if (!confirm("Permanently destroy this block?")) return;
      
      const { error } = await supabase.from('messages').delete().eq('id', id);
      if (!error) await fetchMessages();
    }

    if (action === 'reply') {
      const targetUser = e.target.dataset.sender;
      const originalMsg = e.target.dataset.msg;
      
      const recvSelect = document.getElementById('messageReceiver');
      if (Array.from(recvSelect.options).some(opt => opt.value === targetUser)) {
        recvSelect.value = targetUser;
      } else {
        recvSelect.value = 'ADMIN';
      }

      const textEl = document.getElementById('messageText');
      const snippet = originalMsg.split('\n')[0].substring(0, 50) + (originalMsg.length > 50 ? '...' : '');
      textEl.value = `> ${snippet}\n\n`;
      textEl.focus();
    }
  });
}

document.getElementById('refreshFeedBtn').addEventListener('click', fetchMessages);

document.getElementById('logoutBtn').addEventListener('click', async () => {
  // Destroy the secure Supabase JWT session
  await supabase.auth.signOut();
  localStorage.clear();
  window.location.href = 'login.html';
});