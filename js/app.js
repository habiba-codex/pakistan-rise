// Pakistan Rise - Shared UI
(function(){
  const $ = (s, ctx=document) => ctx.querySelector(s);
  const $$ = (s, ctx=document) => Array.from(ctx.querySelectorAll(s));

  function getCurrentPage(){
    const p = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    return p === '' ? 'index.html' : p;
  }

  function navLinksHTML(active){
    const links = [
      {href:'index.html', label:'Home'},
      {href:'investment.html', label:'Investment Centre'},
      {href:'marketplace.html', label:'Marketplace'},
      {href:'live-kitchen.html', label:'Live Kitchen'},
      {href:'skills.html', label:'Skill Exchange'}
    ];
    return links.map(l => `<li><a href="${l.href}" class="${active===l.href?'active':''}">${l.label}</a></li>`).join('');
  }

  function authActionsHTML(mobile){
    const user = PR.currentUser();
    if (user) {
      const name = PR.escapeHTML(user.name.split(' ')[0]);
      const initials = PR.escapeHTML(PR.avatarFor(user.name));
      return `
        <a class="user-pill" href="dashboard.html" title="Go to dashboard">
          <span class="avatar">${initials}</span>
          <span>${name}</span>
        </a>
        <a class="btn btn-outline btn-sm" href="dashboard.html">Dashboard</a>
        <button class="btn btn-primary btn-sm" data-action="logout">Log out</button>
      `;
    }
    return `
      <a class="btn btn-outline btn-sm" href="login.html">Log in</a>
      <a class="btn btn-primary btn-sm" href="signup.html">Sign up</a>
    `;
  }

  function renderNav(){
    const mount = $('#site-header');
    if(!mount) return;
    const active = getCurrentPage();
    mount.innerHTML = `
      <div class="container nav-wrap">
        <a class="brand" href="index.html" aria-label="Pakistan Rise home">
          <div class="brand-mark"><span>PR</span></div>
          <div>
            <div class="brand-name">Pakistan <span>Rise</span></div>
            <span class="brand-tag">Together we rise</span>
          </div>
        </a>
        <ul class="nav-links desktop">${navLinksHTML(active)}</ul>
        <div class="nav-actions desktop">${authActionsHTML(false)}</div>
        <button class="nav-toggle" id="navToggle" aria-label="Open menu" aria-expanded="false"><i class="fa-solid fa-bars"></i></button>
      </div>
      <div class="container mobile-menu" id="mobileMenu">
        <ul class="nav-links">${navLinksHTML(active)}</ul>
        <div class="nav-actions">${authActionsHTML(true)}</div>
      </div>
    `;

    const toggle = $('#navToggle');
    const menu = $('#mobileMenu');
    toggle && toggle.addEventListener('click', () => {
      const open = menu.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.innerHTML = open ? '<i class="fa-solid fa-xmark"></i>' : '<i class="fa-solid fa-bars"></i>';
    });

    $$('#site-header [data-action="logout"]').forEach(btn => btn.addEventListener('click', async (e) => {
      e.preventDefault();
      await PR.logout();
      showToast('Signed out', 'You have been logged out safely.');
      setTimeout(()=>{ window.location.href = 'index.html'; }, 400);
    }));
  }

  function renderFooter(){
    const mount = $('#site-footer');
    if(!mount) return;
    mount.innerHTML = `
      <div class="container footer-grid">
        <div class="footer-brand">
          <div class="brand" style="gap:12px;">
            <div class="brand-mark"><span>PR</span></div>
            <div>
              <div class="brand-name">Pakistan <span>Rise</span></div>
              <span class="brand-tag">Together we rise</span>
            </div>
          </div>
          <p>A digital ecosystem empowering Pakistanis through investment, trade, homemade food, and skills. Built on the values of Unity, Faith, and Discipline.</p>
          <div class="socials">
            <a href="https://www.facebook.com" target="_blank" rel="noopener" aria-label="Facebook"><i class="fa-brands fa-facebook-f"></i></a>
            <a href="https://www.instagram.com" target="_blank" rel="noopener" aria-label="Instagram"><i class="fa-brands fa-instagram"></i></a>
            <a href="https://www.linkedin.com" target="_blank" rel="noopener" aria-label="LinkedIn"><i class="fa-brands fa-linkedin-in"></i></a>
            <a href="https://www.youtube.com" target="_blank" rel="noopener" aria-label="YouTube"><i class="fa-brands fa-youtube"></i></a>
          </div>
        </div>
        <div class="footer-col">
          <h4>Platform</h4>
          <ul>
            <li><a href="investment.html">Investment Centre</a></li>
            <li><a href="marketplace.html">Pakistan Marketplace</a></li>
            <li><a href="live-kitchen.html">Live Kitchen</a></li>
            <li><a href="skills.html">Skill Exchange</a></li>
            <li><a href="dashboard.html">My Dashboard</a></li>
          </ul>
        </div>
        <div class="footer-col">
          <h4>Community</h4>
          <ul>
            <li><a href="about.html">About the Vision</a></li>
            <li><a href="signup.html">Join Pakistan Rise</a></li>
            <li><a href="login.html">Log in</a></li>
            <li><a href="contact.html">Contact & Support</a></li>
          </ul>
        </div>
        <div class="footer-col">
          <h4>Contact</h4>
          <ul>
            <li><i class="fa-solid fa-location-dot ic"></i><span>Islamabad, Pakistan</span></li>
            <li><i class="fa-solid fa-envelope ic"></i><span>support@pakistanrise.pk</span></li>
            <li><i class="fa-solid fa-globe ic"></i><span>Serving communities across Pakistan</span></li>
            <li><i class="fa-solid fa-clock ic"></i><span>Mon - Sat, 9:00 AM - 6:00 PM</span></li>
          </ul>
        </div>
      </div>
      <div class="container footer-bottom">
        <div>&copy; ${new Date().getFullYear()} Pakistan Rise. Built for the people of Pakistan.</div>
        <div>Developer: <strong>Habiba Yousaf</strong> &middot; Inspired by the vision of Quaid-e-Azam Muhammad Ali Jinnah. <a href="about.html">Read our vision</a></div>
      </div>
    `;
  }

  // Toasts
  function ensureToastContainer(){
    let c = $('#toastContainer');
    if(!c){ c = document.createElement('div'); c.id='toastContainer'; c.className='toast-container'; document.body.appendChild(c); }
    return c;
  }
  function showToast(title, message, type='success'){
    const c = ensureToastContainer();
    const t = document.createElement('div');
    t.className = `toast ${type==='error'?'error':type==='gold'?'gold':''}`;
    t.innerHTML = `<strong>${PR.escapeHTML(title)}</strong><p>${PR.escapeHTML(message||'')}</p>`;
    c.appendChild(t);
    setTimeout(()=>{ t.style.opacity='0'; t.style.transform='translateX(10px)'; setTimeout(()=>t.remove(), 250); }, 3200);
  }

  // Modal helpers
  function openModal(id){ const m = document.getElementById(id); if(m){ m.classList.add('open'); document.body.style.overflow='hidden'; } }
  function closeModal(id){ const m = document.getElementById(id); if(m){ m.classList.remove('open'); if(!$$('.modal-overlay.open').length) document.body.style.overflow=''; } }
  function bindModalClosers(){
    $$('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e)=>{ if(e.target === overlay) closeModal(overlay.id); });
    });
    $$('.modal-close, [data-close-modal]').forEach(btn => {
      btn.addEventListener('click', ()=>{ const id = btn.getAttribute('data-close-modal'); if(id) closeModal(id); else { const ov = btn.closest('.modal-overlay'); if(ov) closeModal(ov.id);} });
    });
    document.addEventListener('keydown', (e)=>{ if(e.key==='Escape'){ $$('.modal-overlay.open').forEach(m=>closeModal(m.id)); } });
  }

  function requireAuth(message){
    const user = PR.currentUser();
    if (user) return user;
    showToast('Please sign in', message || 'You need to log in to continue.', 'gold');
    setTimeout(()=>{ window.location.href = 'login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.search); }, 700);
    return null;
  }

  function fmtDate(iso){
    if(!iso) return '';
    const d = new Date(iso + (iso.length===10 ? 'T00:00:00' : ''));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric'});
  }

  function getParam(name){ return new URLSearchParams(location.search).get(name); }

  function stars(rating){
    const r = Math.round((rating||0) * 2) / 2;
    let out = '';
    for(let i=1;i<=5;i++){
      if(r >= i) out += '<i class="fa-solid fa-star"></i>';
      else if(r >= i-0.5) out += '<i class="fa-solid fa-star-half-stroke"></i>';
      else out += '<i class="fa-regular fa-star"></i>';
    }
    return out;
  }

  async function handleAsync(btn, fn){
    if(btn){ btn.disabled = true; btn.dataset._orig = btn.innerHTML; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Please wait...'; }
    try { return await fn(); }
    finally { if(btn){ btn.disabled = false; btn.innerHTML = btn.dataset._orig || 'Done'; } }
  }

  function showApiError(err, fallback='Something went wrong. Please try again.'){
    console.error(err);
    showToast('Error', (err && err.message) ? err.message : fallback, 'error');
  }

  // expose
  window.UI = { $, $$, renderNav, renderFooter, showToast, openModal, closeModal, bindModalClosers, requireAuth, fmtDate, getParam, stars, getCurrentPage, handleAsync, showApiError };
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await PR.bootstrap();
    } catch (e) {
      console.error('Bootstrap failed', e);
      document.body.insertAdjacentHTML('afterbegin', `<div style="background:#c0392b;color:#fff;padding:14px 18px;text-align:center;font-weight:600;">Could not connect to the Pakistan Rise server. Start the backend with <code>python backend/app.py</code>, then open <code>http://127.0.0.1:5000</code>.</div>`);
    }
    renderNav();
    renderFooter();
    bindModalClosers();
    document.dispatchEvent(new CustomEvent('pr:ready'));
  });
})();
