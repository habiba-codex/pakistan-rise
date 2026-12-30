/* Dashboard logic (real API) */
(function(){
  const $ = UI.$;
  const $$ = UI.$$;

  function init(){
  const user = PR.currentUser();
  if(!user){ window.location.href = 'login.html?next=dashboard.html'; return; }

  // Header
  $('#dashAvatar').textContent = PR.avatarFor(user.name);
  $('#dashName').textContent = user.name;
  $('#dashEmail').textContent = user.email;
  $('#welcomeTitle').textContent = `Welcome, ${user.name.split(' ')[0]}`;
  const rolesWrap = $('#dashRoles');
  const roleLabels = {investor:'Investor',entrepreneur:'Entrepreneur',seller:'Seller',cook:'Home Cook',freelancer:'Freelancer',buyer:'Buyer',admin:'Admin'};
  rolesWrap.innerHTML = (user.roles||[]).map(r=>`<span class="tag" style="font-size:.68rem;">${PR.escapeHTML(roleLabels[r]||r)}</span>`).join('');

  if ((user.roles||[]).includes('admin') || user.role === 'admin') { $('#adminNavItem').style.display = 'block'; }

  let dash = null;
  async function loadDash(force){
    if(!dash || force){
      const [d, tracking] = await Promise.all([PR.fetchDashboard(), PR.fetchOrderTracking().catch(()=>null)]);
      dash = d;
      if(tracking) dash.trackingOrders = tracking;
    }
    return dash;
  }

  const navBtns = $$('#dashNav button[data-panel]');
  async function showPanel(name){
    navBtns.forEach(b=>b.classList.toggle('active', b.dataset.panel===name));
    $$('.dash-panel').forEach(p=>p.classList.toggle('active', p.id === 'panel-' + name));
    try {
      await loadDash(true);
      if(name==='overview') renderOverview();
      if(name==='profile') renderProfile();
      if(name==='businesses') renderMyBusinesses();
      if(name==='products') renderMyProducts();
      if(name==='orders') renderMyOrders();
      if(name==='kitchen') renderMyKitchen();
      if(name==='skills') renderMySkills();
      if(name==='requests') renderRequests();
      if(name==='admin') await renderAdmin();
    } catch(e){ UI.showApiError(e, 'Could not load dashboard data.'); }
  }
  navBtns.forEach(b=>b.addEventListener('click', ()=>showPanel(b.dataset.panel)));
  $('#dashLogout').addEventListener('click', async ()=>{ await PR.logout(); window.location.href='index.html'; });

  function refreshCounts(){
    if(!dash) return;
    const myBiz = dash.myBusinesses||[];
    const myProd = dash.myProducts||[];
    const myOrd = dash.myOrders||[];
    const myFood = dash.myFoodItems||[];
    const mySkills = dash.mySkills||[];
    const reqCount = (dash.interestsIn||[]).length + (dash.interestsOut||[]).length + (dash.skillRequestsIn||[]).length + (dash.skillRequestsOut||[]).length + (dash.foodOrdersIn||[]).length + (dash.foodOrdersOut||[]).length;
    $('#countBiz').textContent = myBiz.length;
    $('#countProd').textContent = myProd.length;
    $('#countOrd').textContent = myOrd.length;
    $('#countFood').textContent = myFood.length;
    $('#countSkill').textContent = mySkills.length;
    $('#countReq').textContent = reqCount;
    $('#stBiz').textContent = myBiz.length;
    $('#stProd').textContent = myProd.length;
    $('#stOrd').textContent = myOrd.length;
    $('#stSkill').textContent = mySkills.length;
  }

  function renderOverview(){
    refreshCounts();
    const rows = [];
    (dash.myBusinesses||[]).forEach(b=>rows.push({type:'Business', detail:`Posted "${b.name}"`, date:b.createdAt, status:'Active'}));
    (dash.myProducts||[]).forEach(p=>rows.push({type:'Product', detail:`Listed "${p.name}"`, date:p.createdAt, status:p.stock>0?'In stock':'Out of stock'}));
    (dash.myOrders||[]).forEach(o=>rows.push({type:'Order', detail:`Placed order (${(o.items||[]).length} item${(o.items||[]).length===1?'':'s'}) - ${PR.fmtPKR(o.total)}`, date:o.date, status:o.status}));
    (dash.mySkills||[]).forEach(s=>rows.push({type:'Service', detail:`Published "${s.title}"`, date:s.createdAt||PR.today(), status:'Live'}));
    if(dash.myCook) rows.push({type:'Kitchen', detail:`Registered "${dash.myCook.kitchenName}"`, date:PR.today(), status:'Live'});
    (dash.foodOrdersOut||[]).forEach(o=>rows.push({type:'Food Order', detail:`Ordered ${o.foodName} (${o.qty})`, date:o.date, status:o.status}));
    (dash.skillRequestsOut||[]).forEach(r=>rows.push({type:'Service Request', detail:`Requested "${r.title}"`, date:r.date, status:r.status}));
    (dash.interestsOut||[]).forEach(i=>rows.push({type:'Investment', detail:`Expressed interest in "${i.businessName||'a business'}" (${PR.fmtPKR(i.amount)})`, date:i.date, status:i.status}));
    rows.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    const body = $('#recentActivityBody');
    if(!rows.length){ body.innerHTML = `<tr><td colspan="4" style="padding:28px;text-align:center;color:var(--muted);">No activity yet. Explore the platform to get started.</td></tr>`; return; }
    body.innerHTML = rows.slice(0,10).map(r=>`
      <tr>
        <td><span class="tag">${PR.escapeHTML(r.type)}</span></td>
        <td>${PR.escapeHTML(r.detail)}</td>
        <td>${PR.escapeHTML(UI.fmtDate(r.date))}</td>
        <td><span class="pill ${statusPill(r.status)}">${PR.escapeHTML(r.status)}</span></td>
      </tr>`).join('');
  }
  function statusPill(s){ s=(s||'').toLowerCase(); if(['active','live','in stock','placed','pending','open','completed'].includes(s)) return 'pill-green'; if(['closed','cancelled','out of stock'].includes(s)) return 'pill-red'; return 'pill-gold'; }

  function renderProfile(){
    const u = PR.currentUser(); if(!u) return;
    $('#pName').value = u.name || ''; $('#pEmail').value = u.email || ''; $('#pPhone').value = u.phone || '';
    $('#pCity').value = u.city || ''; $('#pNeighbourhood').value = u.neighbourhood || ''; $('#pBio').value = u.bio || ''; $('#pPassword').value = '';
    $$('#profileForm input[name="pRoles"]').forEach(cb => { cb.checked = (u.roles||[]).includes(cb.value); });
    $('#profileError').className='inline-alert error'; $('#profileSuccess').className='inline-alert success';
  }

  $('#profileForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const name = $('#pName').value.trim(); const phone = $('#pPhone').value.trim(); const city = $('#pCity').value.trim();
    const neighbourhood = $('#pNeighbourhood').value.trim(); const bio = $('#pBio').value.trim(); const password = $('#pPassword').value;
    const roles = $$('#profileForm input[name="pRoles"]:checked').map(i=>i.value);
    const err = $('#profileError'); const ok = $('#profileSuccess'); err.className='inline-alert error'; ok.className='inline-alert success';
    if(!name){ err.textContent='Name is required.'; err.classList.add('show'); return; }
    if(password && password.length < 6){ err.textContent='New password must be at least 6 characters.'; err.classList.add('show'); return; }
    const patch = {name, phone, city, neighbourhood, bio, roles: roles.length?roles:['buyer']};
    if(password) patch.password = password;
    try {
      await UI.handleAsync($('#profileForm button[type="submit"]'), async ()=>{ await PR.updateUser(user.id, patch); });
      const updated = PR.currentUser(); Object.assign(user, updated);
      $('#dashName').textContent = user.name; $('#dashAvatar').textContent = PR.avatarFor(user.name);
      $('#welcomeTitle').textContent = `Welcome, ${user.name.split(' ')[0]}`;
      rolesWrap.innerHTML = (user.roles||[]).map(r=>`<span class="tag" style="font-size:.68rem;">${PR.escapeHTML(roleLabels[r]||r)}</span>`).join('');
      ok.textContent = 'Profile updated successfully.'; ok.classList.add('show');
      UI.showToast('Profile saved', 'Your profile has been updated.'); UI.renderNav();
    } catch(ex){ err.textContent=ex.message||'Could not save profile.'; err.classList.add('show'); }
  });

  function emptyBlock(icon, title, text, href, linkText){
    return `<div class="empty-state" style="background:#fff;border:1px solid var(--line);border-radius:14px;"><i class="fa-solid ${icon}"></i><h3>${PR.escapeHTML(title)}</h3><p>${PR.escapeHTML(text)}</p><a class="btn btn-primary" href="${href}">${PR.escapeHTML(linkText)}</a></div>`;
  }

  function renderMyBusinesses(){
    const list = $('#myBizList'); const items = dash.myBusinesses||[]; refreshCounts();
    if(!items.length){ list.innerHTML = emptyBlock('fa-hand-holding-dollar','No businesses yet','Post your business or idea to connect with investors.','investment.html','Go to Investment Centre'); return; }
    list.innerHTML = items.map(b=>`
      <div class="list-item">
        <img src="${PR.escapeHTML(b.image||PR.placeholder(b.name))}" alt="${PR.escapeHTML(b.name)}" onerror="this.src='${PR.placeholder('Business')}'">
        <div class="list-item-body"><h4>${PR.escapeHTML(b.name)}</h4><p>${PR.escapeHTML(b.category)} &middot; ${PR.escapeHTML(b.city)} &middot; Goal ${PR.fmtPKR(b.goal)} &middot; Raised ${PR.fmtPKR(b.raised)}</p><p style="margin-top:4px;"><span class="pill ${statusPill(b.status)}">${PR.escapeHTML(b.status||'active')}</span></p></div>
        <div class="list-item-actions"><a class="btn btn-outline btn-sm" href="investment.html">View</a><button class="btn btn-outline btn-sm" data-del-biz="${b.id}" style="color:#c0392b;border-color:#e7caca;">Delete</button></div>
      </div>`).join('');
    list.querySelectorAll('[data-del-biz]').forEach(btn=>btn.addEventListener('click', async ()=>{
      if(!confirm('Delete this business listing?')) return;
      try { await PR.remove('businesses', btn.dataset.delBiz); await loadDash(true); renderMyBusinesses(); renderOverview(); UI.showToast('Deleted','Business listing removed.'); }
      catch(e){ UI.showApiError(e); }
    }));
  }

  function renderMyProducts(){
    const list = $('#myProdList'); const items = dash.myProducts||[]; refreshCounts();
    if(!items.length){ list.innerHTML = emptyBlock('fa-store','No products yet','List a product and reach customers across Pakistan.','marketplace.html','Go to Marketplace'); return; }
    list.innerHTML = items.map(p=>`
      <div class="list-item">
        <img src="${PR.escapeHTML(p.image||PR.placeholder(p.name))}" alt="${PR.escapeHTML(p.name)}" onerror="this.src='${PR.placeholder('Product')}'">
        <div class="list-item-body"><h4>${PR.escapeHTML(p.name)}</h4><p>${PR.fmtPKR(p.price)} &middot; ${PR.escapeHTML(p.category)} &middot; Stock: ${p.stock}</p></div>
        <div class="list-item-actions"><a class="btn btn-outline btn-sm" href="marketplace.html">View</a><button class="btn btn-outline btn-sm" data-del-prod="${p.id}" style="color:#c0392b;border-color:#e7caca;">Delete</button></div>
      </div>`).join('');
    list.querySelectorAll('[data-del-prod]').forEach(btn=>btn.addEventListener('click', async ()=>{
      if(!confirm('Delete this product?')) return;
      try { await PR.remove('products', btn.dataset.delProd); await loadDash(true); renderMyProducts(); renderOverview(); UI.showToast('Deleted','Product removed.'); } catch(e){ UI.showApiError(e); }
    }));
  }

  const ORDER_STEPS = ['placed','confirmed','packed','dispatched','delivered'];
  const STEP_LABELS = {placed:'Placed',confirmed:'Confirmed',packed:'Packed',dispatched:'Dispatched',delivered:'Delivered',cancelled:'Cancelled'};
  const NEXT_STEP = {placed:'confirmed',confirmed:'packed',packed:'dispatched',dispatched:'delivered'};
  const INTEREST_STEPS = ['pending','reviewing','accepted'];
  const INTEREST_LABELS = {pending:'Pending',reviewing:'Reviewing',accepted:'Accepted',declined:'Declined',withdrawn:'Withdrawn'};

  function stepperHTML(steps, current, labels, cancelled){
    if(cancelled) return `<div class="track-alert"><i class="fa-solid fa-circle-xmark"></i> This record was cancelled/closed.</div>`;
    const idx = steps.indexOf(current);
    return `<div class="track-steps">${steps.map((st,i)=>`
      <div class="track-step ${i<=idx?'done':''} ${i===idx?'current':''}"><span>${i<idx?'<i class="fa-solid fa-check"></i>':i+1}</span><em>${labels[st]||st}</em></div>`).join('')}</div>`;
  }

  function timelineHTML(events){
    const list = (events||[]).slice();
    if(!list.length) return '';
    return `<div class="track-log"><div class="track-log-title">Activity Timeline</div>${list.map(ev=>`
      <div class="track-log-item"><span class="dot"></span><div><strong>${PR.escapeHTML(STEP_LABELS[ev.status]||INTEREST_LABELS[ev.status]||ev.status)}</strong>
      <p>${PR.escapeHTML(ev.note||'')}</p><small>${PR.escapeHTML(ev.actor||'')} &middot; ${PR.escapeHTML(ev.created_at||'')}</small></div></div>`).join('')}</div>`;
  }

  function orderCard(o, role){
    const cancelled = o.status==='cancelled';
    const items = o.items||[];
    let action = '';
    if(!cancelled && o.status!=='delivered'){
      if(role==='buyer' && o.status==='placed'){
        action = `<button class="btn btn-outline btn-sm" data-ord-status="${PR.escapeHTML(o.id)}" data-status="cancelled" style="color:#c0392b;border-color:#e7caca;">Cancel order</button>`;
      } else if(role==='seller' && NEXT_STEP[o.status]){
        const next = NEXT_STEP[o.status];
        action = `<button class="btn btn-primary btn-sm" data-ord-status="${PR.escapeHTML(o.id)}" data-status="${next}">Mark ${STEP_LABELS[next]}</button>`;
      } else if(role==='admin' && NEXT_STEP[o.status]){
        const next = NEXT_STEP[o.status];
        action = `<button class="btn btn-primary btn-sm" data-ord-status="${PR.escapeHTML(o.id)}" data-status="${next}">Advance to ${STEP_LABELS[next]}</button>`;
      }
    }
    return `<div class="track-card">
      <div class="track-card-head">
        <div><span class="track-id">${PR.escapeHTML(o.id)}</span><span class="text-muted" style="font-size:.82rem;margin-left:10px;">${PR.escapeHTML(UI.fmtDate(o.date||o.created_at))} &middot; ${role==='seller'?'Received as seller':role==='admin'?'Platform order':'Placed by you'}</span></div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;"><span class="pill ${statusPill(o.status)}">${PR.escapeHTML(STEP_LABELS[o.status]||o.status)}</span><strong style="color:var(--green-dark);">${PR.fmtPKR(o.total)}</strong></div>
      </div>
      <div class="track-meta">
        <span><i class="fa-solid fa-credit-card"></i> ${PR.escapeHTML(o.paymentMethod||'Cash on Delivery')} (${PR.escapeHTML(o.paymentStatus||'pending')})</span>
        <span><i class="fa-solid fa-user"></i> ${PR.escapeHTML(o.customerName||'')}</span>
        ${o.address?`<span><i class="fa-solid fa-location-dot"></i> ${PR.escapeHTML(o.address)}</span>`:''}
        ${o.phone?`<span><i class="fa-solid fa-phone"></i> ${PR.escapeHTML(o.phone)}</span>`:''}
      </div>
      <div class="track-items">${items.map(it=>`<div><span>${PR.escapeHTML(it.name)} ${it.image?`<img src="${PR.escapeHTML(it.image)}" alt="" class="track-thumb">`:''}</span><span>${PR.escapeHTML(it.sellerName||'')} &middot; x${it.qty} &middot; <strong>${PR.fmtPKR(it.price*it.qty)}</strong></span></div>`).join('')}</div>
      ${stepperHTML(ORDER_STEPS, o.status, STEP_LABELS, cancelled)}
      ${action?`<div class="track-actions">${action}</div>`:''}
      ${timelineHTML(o.events)}
    </div>`;
  }

  function renderMyOrders(){
    const wrap = $('#myOrdersList'); refreshCounts();
    const all = dash.trackingOrders || [...(dash.myOrders||[]), ...(dash.incomingOrders||[])];
    const placed = all.filter(o=>o.role!=='seller' && o.role!=='admin');
    const received = all.filter(o=>o.role==='seller');
    if(!all.length){ wrap.innerHTML = emptyBlock('fa-bag-shopping','No orders yet','Once you place an order or receive one as a seller, its full tracking timeline will appear here - nothing disappears.','marketplace.html','Browse Marketplace'); return; }
    const activePlaced = placed.filter(o=>!['delivered','cancelled'].includes(o.status)).length;
    const delivered = placed.filter(o=>o.status==='delivered').length;
    const summary = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:18px;">
      <div style="background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px 18px;"><div style="font-size:.78rem;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.04em;">Total Orders Placed</div><div style="font-size:1.8rem;font-weight:800;color:var(--green-dark);margin-top:4px;">${placed.length}</div></div>
      <div style="background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px 18px;"><div style="font-size:.78rem;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.04em;">Active / In Progress</div><div style="font-size:1.8rem;font-weight:800;color:#b9770e;margin-top:4px;">${activePlaced}</div></div>
      <div style="background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px 18px;"><div style="font-size:.78rem;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.04em;">Delivered</div><div style="font-size:1.8rem;font-weight:800;color:#1e8449;margin-top:4px;">${delivered}</div></div>
      <div style="background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px 18px;"><div style="font-size:.78rem;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.04em;">Orders Received (Seller)</div><div style="font-size:1.8rem;font-weight:800;color:var(--green-dark);margin-top:4px;">${received.length}</div></div>
    </div>`;
    const group = (title, list, note) => `<div class="table-wrap" style="margin-bottom:22px;"><div class="table-head"><h3>${title}</h3><span class="text-muted" style="font-size:.85rem;">${list.length} order(s) ${note||''}</span></div>${list.length?list.map(o=>orderCard(o,o.role||'buyer')).join(''):`<div class="empty-state" style="padding:26px;"><p style="margin:0;">${note||'None yet.'}</p></div>`}</div>`;
    wrap.innerHTML = summary + group('Orders I Placed & Live Tracking', placed, 'Persistent history with status timeline') + group('Orders I Received (Seller)', received, 'Update fulfilment status as you prepare and dispatch');
    wrap.querySelectorAll('[data-ord-status]').forEach(btn=>btn.addEventListener('click', async ()=>{
      if(btn.dataset.status==='cancelled' && !confirm('Cancel this order?')) return;
      try {
        await UI.handleAsync(btn, async ()=>{ await PR.updateOrderStatus(btn.dataset.ordStatus, btn.dataset.status); });
        await loadDash(true); renderMyOrders(); renderOverview();
        UI.showToast('Status updated', `Order is now ${STEP_LABELS[btn.dataset.status]||btn.dataset.status}.`);
      } catch(e){ UI.showApiError(e); }
    }));
  }

  function renderMyKitchen(){
    const wrap = $('#myKitchenWrap');
    const cook = dash.myCook;
    const foods = dash.myFoodItems||[];
    const orders = dash.foodOrdersIn||[];
    refreshCounts();
    if(!cook){ wrap.innerHTML = emptyBlock('fa-utensils','No kitchen yet','Register as a home cook and start sharing your dishes.','live-kitchen.html','Go to Live Kitchen'); return; }
    wrap.innerHTML = `
      <div style="background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:22px;margin-bottom:20px;box-shadow:0 4px 14px rgba(0,0,0,.03);">
        <div style="display:flex;gap:16px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;">
          <div><h3 style="margin:0 0 6px;font-family:'Playfair Display',Georgia,serif;color:var(--green-dark);">${PR.escapeHTML(cook.kitchenName)}</h3>
          <p style="margin:0;color:var(--muted);">${PR.escapeHTML(cook.area)} &middot; ${PR.escapeHTML(cook.pickup)}</p></div>
          <a class="btn btn-outline btn-sm" href="live-kitchen.html">Open Live Kitchen</a>
        </div>
      </div>
      <div class="table-wrap" style="margin-bottom:20px;">
        <div class="table-head"><h3>My Dishes</h3><span class="text-muted" style="font-size:.85rem;">${foods.length} item(s)</span></div>
        <div class="table-responsive"><table><thead><tr><th>Dish</th><th>Price</th><th>Category</th><th>Availability</th><th>Action</th></tr></thead><tbody>
          ${foods.length ? foods.map(f=>`<tr><td style="font-weight:600;color:var(--green-dark);">${PR.escapeHTML(f.name)}</td><td>${PR.fmtPKR(f.price)}</td><td>${PR.escapeHTML(f.category)}</td><td><span class="pill ${f.available?'pill-green':'pill-gray'}">${f.available?'Available':'Unavailable'}</span></td><td><button class="btn btn-outline btn-sm" data-toggle-food="${f.id}">${f.available?'Mark unavailable':'Mark available'}</button> <button class="btn btn-outline btn-sm" data-del-food="${f.id}" style="color:#c0392b;border-color:#e7caca;margin-left:6px;">Delete</button></td></tr>`).join('') : `<tr><td colspan="5" style="padding:24px;text-align:center;color:var(--muted);">No dishes yet. Add one from the Live Kitchen page.</td></tr>`}
        </tbody></table></div>
      </div>
      <div class="table-wrap">
        <div class="table-head"><h3>Incoming Food Orders</h3><span class="text-muted" style="font-size:.85rem;">${orders.length} order(s)</span></div>
        <div class="table-responsive"><table><thead><tr><th>Date</th><th>Customer</th><th>Dish</th><th>Total</th><th>Status</th><th>Action</th></tr></thead><tbody>
          ${orders.length ? orders.map(o=>`<tr><td>${PR.escapeHTML(UI.fmtDate(o.date))}</td><td>${PR.escapeHTML(o.customerName)}</td><td>${PR.escapeHTML(o.foodName)} x${o.qty}<div style="font-size:.78rem;color:var(--muted);">${PR.escapeHTML(o.fulfilment)}${o.note?(' · '+PR.escapeHTML(o.note)):''}</div></td><td>${PR.fmtPKR(o.total)}</td><td><span class="pill ${statusPill(o.status)}">${PR.escapeHTML(o.status)}</span></td><td>${o.status==='pending'?`<button class="btn btn-outline btn-sm" data-food-done="${o.id}">Mark done</button>`:'—'}</td></tr>`).join('') : `<tr><td colspan="6" style="padding:24px;text-align:center;color:var(--muted);">No food orders yet.</td></tr>`}
        </tbody></table></div>
      </div>`;
    wrap.querySelectorAll('[data-toggle-food]').forEach(btn=>btn.addEventListener('click', async ()=>{
      const f = (dash.myFoodItems||[]).find(x=>x.id===btn.dataset.toggleFood);
      if(f){ try{ await PR.update('foodItems', f.id, {available: !f.available}); await loadDash(true); renderMyKitchen(); }catch(e){UI.showApiError(e);} }
    }));
    wrap.querySelectorAll('[data-del-food]').forEach(btn=>btn.addEventListener('click', async ()=>{
      if(!confirm('Delete this dish?')) return;
      try{ await PR.remove('foodItems', btn.dataset.delFood); await loadDash(true); renderMyKitchen(); renderOverview(); }catch(e){UI.showApiError(e);}
    }));
    wrap.querySelectorAll('[data-food-done]').forEach(btn=>btn.addEventListener('click', async ()=>{
      try{ await PR.update('foodOrders', btn.dataset.foodDone, {status:'completed'}); await loadDash(true); renderMyKitchen(); renderRequests(); }catch(e){UI.showApiError(e);}
    }));
  }

  function renderMySkills(){
    const list = $('#mySkillsList'); const items = dash.mySkills||[]; refreshCounts();
    if(!items.length){ list.innerHTML = emptyBlock('fa-laptop-code','No services yet','Offer your skills and start earning on Pakistan Rise.','skills.html','Go to Skill Exchange'); return; }
    list.innerHTML = items.map(s=>`
      <div class="list-item">
        <img src="${PR.escapeHTML(s.image||PR.placeholder(s.title,'1a5276'))}" alt="${PR.escapeHTML(s.title)}" onerror="this.src='${PR.placeholder('Service','1a5276')}'">
        <div class="list-item-body"><h4>${PR.escapeHTML(s.title)}</h4><p>${PR.escapeHTML(s.category)} &middot; ${PR.fmtPKR(s.price)} &middot; ${PR.escapeHTML(s.deliveryTime)} &middot; <span class="rating" style="display:inline-flex;">${UI.stars(s.rating||5)}</span></p></div>
        <div class="list-item-actions"><a class="btn btn-outline btn-sm" href="skills.html">View</a><button class="btn btn-outline btn-sm" data-del-skill="${s.id}" style="color:#c0392b;border-color:#e7caca;">Delete</button></div>
      </div>`).join('');
    list.querySelectorAll('[data-del-skill]').forEach(btn=>btn.addEventListener('click', async ()=>{
      if(!confirm('Delete this service listing?')) return;
      try{ await PR.remove('skills', btn.dataset.delSkill); await loadDash(true); renderMySkills(); renderOverview(); UI.showToast('Deleted','Service removed.'); }catch(e){UI.showApiError(e);}
    }));
  }

  function interestCard(i){
    const role = i.role || 'investor';
    const owner = i.ownerName || i.business_owner_name || 'Business owner';
    const closed = ['accepted','declined','withdrawn'].includes(i.status);
    let action = '';
    if(!closed){
      if(role==='owner'){
        action = `<button class="btn btn-outline btn-sm" data-int-status="${PR.escapeHTML(i.id)}" data-status="reviewing">Mark Reviewing</button>
                  <button class="btn btn-primary btn-sm" data-int-status="${PR.escapeHTML(i.id)}" data-status="accepted" style="margin-left:6px;">Accept</button>
                  <button class="btn btn-outline btn-sm" data-int-status="${PR.escapeHTML(i.id)}" data-status="declined" style="margin-left:6px;color:#c0392b;border-color:#e7caca;">Decline</button>`;
      } else if(role==='investor'){
        action = `<button class="btn btn-outline btn-sm" data-int-status="${PR.escapeHTML(i.id)}" data-status="withdrawn" style="color:#c0392b;border-color:#e7caca;">Withdraw interest</button>`;
      }
    }
    return `<div class="track-card">
      <div class="track-card-head">
        <div><strong style="color:var(--green-dark);">${PR.escapeHTML(i.businessName||'Business')}</strong><span class="text-muted" style="font-size:.82rem;margin-left:10px;">${role==='owner'?`From ${PR.escapeHTML(i.investorName||'Investor')}`:`Owner: ${PR.escapeHTML(owner)}`} &middot; ${PR.escapeHTML(UI.fmtDate(i.date))}</span></div>
        <div style="display:flex;align-items:center;gap:10px;"><span class="pill ${statusPill(i.status)}">${PR.escapeHTML(INTEREST_LABELS[i.status]||i.status)}</span><strong style="color:var(--green-dark);">${PR.fmtPKR(i.amount)}</strong></div>
      </div>
      <div style="background:#f7faf8;border:1px solid #e3ece8;border-radius:10px;padding:12px 14px;font-size:.9rem;color:#43544d;margin:12px 0;">
        <strong>Your message:</strong> ${PR.escapeHTML(i.message||'')}
      </div>
      ${stepperHTML(INTEREST_STEPS, i.status, INTEREST_LABELS, ['declined','withdrawn'].includes(i.status))}
      ${action?`<div class="track-actions">${action}</div>`:''}
      ${timelineHTML(i.events)}
    </div>`;
  }

  function renderRequests(){
    const wrap = $('#myRequestsWrap'); refreshCounts();
    const interestsIn = dash.interestsIn||[]; const interestsOut = dash.interestsOut||[];
    const skillReqIn = dash.skillRequestsIn||[]; const skillReqOut = dash.skillRequestsOut||[];
    const foodOrdersIn = dash.foodOrdersIn||[];
    const section = (title, content, sub) => `<div class="table-wrap" style="margin-bottom:20px;"><div class="table-head"><h3>${title}</h3>${sub?`<span class="text-muted" style="font-size:.85rem;">${sub}</span>`:''}</div>${content}</div>`;
    let html = '';
    html += section('Investment Connections ? Interests Sent', interestsOut.length ? interestsOut.map(i=>interestCard({...i, role:'investor'})).join('') : `<div class="empty-state" style="padding:28px;"><p style="margin:0;">You haven't connected with any business owner yet. <a href="investment.html">Explore the Investment Centre</a>.</p></div>`, 'Full trace of every connection');
    html += section('Investment Connections ? Interests Received', interestsIn.length ? interestsIn.map(i=>interestCard({...i, role:'owner'})).join('') : `<div class="empty-state" style="padding:28px;"><p style="margin:0;">No investment interests received for your businesses yet.</p></div>`, 'Respond to investors');
    html += section('Service requests received (for your services)', skillReqIn.length ? `<div class="table-responsive"><table><thead><tr><th>Date</th><th>Client</th><th>Service</th><th>Budget</th><th>Message</th><th>Status</th><th>Action</th></tr></thead><tbody>${skillReqIn.map(r=>`<tr><td>${PR.escapeHTML(UI.fmtDate(r.date))}</td><td>${PR.escapeHTML(r.buyerName)}</td><td>${PR.escapeHTML(r.title)}</td><td>${PR.fmtPKR(r.budget)}</td><td>${PR.escapeHTML(r.message)}</td><td><span class="pill ${statusPill(r.status)}">${PR.escapeHTML(r.status)}</span></td><td>${r.status==='pending'?`<button class="btn btn-outline btn-sm" data-req-done="${r.id}">Mark done</button>`:'-'}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty-state" style="padding:28px;"><p style="margin:0;">No service requests received yet.</p></div>`);
    html += section('Service requests you sent', skillReqOut.length ? `<div class="table-responsive"><table><thead><tr><th>Date</th><th>Service</th><th>Budget</th><th>Status</th></tr></thead><tbody>${skillReqOut.map(r=>`<tr><td>${PR.escapeHTML(UI.fmtDate(r.date))}</td><td>${PR.escapeHTML(r.title)}</td><td>${PR.fmtPKR(r.budget)}</td><td><span class="pill ${statusPill(r.status)}">${PR.escapeHTML(r.status)}</span></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty-state" style="padding:28px;"><p style="margin:0;">You haven't requested any services yet.</p></div>`);
    html += section('Food orders received (your kitchen)', foodOrdersIn.length ? `<div class="table-responsive"><table><thead><tr><th>Date</th><th>Customer</th><th>Dish</th><th>Total</th><th>Status</th></tr></thead><tbody>${foodOrdersIn.map(o=>`<tr><td>${PR.escapeHTML(UI.fmtDate(o.date))}</td><td>${PR.escapeHTML(o.customerName)}</td><td>${PR.escapeHTML(o.foodName)} x${o.qty}</td><td>${PR.fmtPKR(o.total)}</td><td><span class="pill ${statusPill(o.status)}">${PR.escapeHTML(o.status)}</span></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty-state" style="padding:28px;"><p style="margin:0;">No food orders received yet.</p></div>`);
    wrap.innerHTML = html;
    wrap.querySelectorAll('[data-int-status]').forEach(btn=>btn.addEventListener('click', async ()=>{
      try {
        await UI.handleAsync(btn, async ()=>{ await PR.updateInterestStatus(btn.dataset.intStatus, btn.dataset.status); });
        await loadDash(true); renderRequests(); renderOverview();
        UI.showToast('Connection updated', `Status is now ${INTEREST_LABELS[btn.dataset.status]||btn.dataset.status}.`);
      } catch(e){ UI.showApiError(e); }
    }));
    wrap.querySelectorAll('[data-req-done]').forEach(btn=>btn.addEventListener('click', async ()=>{
      try{ await PR.update('skillRequests', btn.dataset.reqDone, {status:'completed'}); await loadDash(true); renderRequests(); }catch(e){UI.showApiError(e);}
    }));
  }

  async function renderAdmin(){
    if(!((user.roles||[]).includes('admin') || user.role==='admin')) return;
    const admin = await PR.fetchAdmin();
    const users = admin.users || [];
    const messages = admin.messages || [];
    const allListings = [
      ...(admin.businesses||[]).map(b=>({type:'Business', id:b.id, title:b.name, owner:b.ownerName||'—', kind:'businesses'})),
      ...(admin.products||[]).map(p=>({type:'Product', id:p.id, title:p.name, owner:p.sellerName||'—', kind:'products'})),
      ...(admin.skills||[]).map(s=>({type:'Service', id:s.id, title:s.title, owner:s.providerName||'—', kind:'skills'})),
      ...(admin.foodItems||[]).map(f=>({type:'Food', id:f.id, title:f.name, owner:f.cookName||'—', kind:'foodItems'}))
    ];
    $('#adUsers').textContent = users.length;
    $('#adListings').textContent = allListings.length;
    $('#adOrders').textContent = (admin.orders||[]).length;
    $('#adMsgs').textContent = messages.length;

    $('#adminUsersBody').innerHTML = users.map(u=>`
      <tr>
        <td style="font-weight:600;color:var(--green-dark);">${PR.escapeHTML(u.name)}</td>
        <td>${PR.escapeHTML(u.email)}</td>
        <td>${(u.roles||[]).map(r=>`<span class="tag" style="font-size:.65rem;">${PR.escapeHTML(r)}</span>`).join(' ')}</td>
        <td>${PR.escapeHTML(u.city||'-')}</td>
        <td>${u.email==='admin@pakistanrise.pk' ? '<span class="text-muted" style="font-size:.8rem;">Primary admin</span>' : `<button class="btn btn-outline btn-sm" data-del-user="${u.id}" style="color:#c0392b;border-color:#e7caca;">Delete</button>`}</td>
      </tr>`).join('') || `<tr><td colspan="5" style="padding:20px;text-align:center;color:var(--muted);">No users.</td></tr>`;

    $('#adminMsgsBody').innerHTML = messages.length ? messages.slice().reverse().map(m=>`
      <tr>
        <td>${PR.escapeHTML(UI.fmtDate(m.date))}</td>
        <td>${PR.escapeHTML(m.name)}<div style="font-size:.75rem;color:var(--muted);">${PR.escapeHTML(m.email)}</div></td>
        <td>${PR.escapeHTML(m.subject)}</td>
        <td style="max-width:320px;">${PR.escapeHTML(m.message)}</td>
        <td>${m.status==='resolved' ? '<span class="pill pill-green">Resolved</span>' : `<button class="btn btn-outline btn-sm" data-resolve-msg="${m.id}">Resolve</button>`}</td>
      </tr>`).join('') : `<tr><td colspan="5" style="padding:20px;text-align:center;color:var(--muted);">No messages yet.</td></tr>`;

    $('#adminListingsBody').innerHTML = allListings.slice(0,40).map(l=>`
      <tr>
        <td><span class="tag">${PR.escapeHTML(l.type)}</span></td>
        <td>${PR.escapeHTML(l.title)}</td>
        <td>${PR.escapeHTML(l.owner)}</td>
        <td><button class="btn btn-outline btn-sm" data-ad-del-kind="${l.kind}" data-ad-del-id="${l.id}" style="color:#c0392b;border-color:#e7caca;">Remove</button></td>
      </tr>`).join('') || `<tr><td colspan="4" style="padding:20px;text-align:center;color:var(--muted);">No listings.</td></tr>`;

    $$('#adminUsersBody [data-del-user]').forEach(btn=>btn.addEventListener('click', async ()=>{
      if(!confirm('Delete this user and their data?')) return;
      try{ await PR.adminDeleteUser(btn.dataset.delUser); await loadDash(true); await renderAdmin(); UI.showToast('User removed'); }catch(e){UI.showApiError(e);}
    }));
    $$('#adminMsgsBody [data-resolve-msg]').forEach(btn=>btn.addEventListener('click', async ()=>{
      try{ await PR.adminResolveMessage(btn.dataset.resolveMsg); await renderAdmin(); }catch(e){UI.showApiError(e);}
    }));
    $$('#adminListingsBody [data-ad-del-id]').forEach(btn=>btn.addEventListener('click', async ()=>{
      if(!confirm('Remove this listing?')) return;
      try{
        await PR.adminDeleteListing(btn.dataset.adDelKind, btn.dataset.adDelId);
        await loadDash(true); await renderAdmin(); renderOverview(); UI.showToast('Listing removed');
      }catch(e){UI.showApiError(e);}
    }));
  }

  // init
  (async ()=>{
    try {
      await loadDash(true);
      const requested = UI.getParam('panel');
      const target = navBtns.some(b=>b.dataset.panel===requested) ? requested : 'overview';
      await showPanel(target);
    } catch(e){ UI.showApiError(e, 'Could not load your dashboard. Make sure the server is running.'); }
  })();
  }

  if (window.__PR_READY) init();
  else document.addEventListener('pr:ready', init, {once:true});
})();
