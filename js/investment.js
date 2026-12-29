// Investment Centre logic (real API)
(function(){
  const $ = UI.$;
  function init(){
  const grid = $('#businessGrid');
  const search = $('#invSearch');
  const cat = $('#invCategory');
  const sort = $('#invSort');
  const info = $('#invResultsInfo');
  if(!grid) return;

  function getBusinesses(){
    let items = [...PR.get().businesses].filter(b => b.status !== 'closed');
    const q = (search.value || '').trim().toLowerCase();
    const c = cat.value;
    if (q) items = items.filter(b => [b.name,b.summary,b.description,b.city,b.category,b.ownerName].join(' ').toLowerCase().includes(q));
    if (c && c !== 'all') items = items.filter(b => b.category === c);
    if (sort.value === 'funding') items.sort((a,b)=> (b.raised/b.goal) - (a.raised/a.goal));
    else if (sort.value === 'goal') items.sort((a,b)=> b.goal - a.goal);
    else items.sort((a,b)=> (b.createdAt||'').localeCompare(a.createdAt||''));
    return items;
  }
  function pct(b){ return Math.min(100, Math.round(((Number(b.raised)||0) / (Number(b.goal)||1)) * 100)); }

  function render(){
    const items = getBusinesses();
    info.textContent = `${items.length} opportunit${items.length === 1 ? 'y' : 'ies'} found`;
    if (!items.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;background:#fff;border:1px solid var(--line);border-radius:14px;">
        <i class="fa-solid fa-seedling"></i><h3>No businesses found</h3><p>Try a different search, or be the first to post a business idea.</p>
        <button class="btn btn-primary" id="emptyPostBiz">Post a Business</button></div>`;
      $('#emptyPostBiz')?.addEventListener('click', openPostModal);
      return;
    }
    grid.innerHTML = items.map(b => {
      const p = pct(b);
      const img = b.image || PR.placeholder(b.name);
      return `
        <article class="card">
          <div class="card-img">
            <img src="${PR.escapeHTML(img)}" alt="${PR.escapeHTML(b.name)}" loading="lazy" onerror="this.src='${PR.placeholder('Business')}'">
            <span class="card-badge">${PR.escapeHTML(b.category)}</span>
          </div>
          <div class="card-body">
            <div class="card-meta"><i class="fa-solid fa-location-dot"></i> ${PR.escapeHTML(b.city)} &middot; by ${PR.escapeHTML(b.ownerName)}</div>
            <h3>${PR.escapeHTML(b.name)}</h3>
            <p>${PR.escapeHTML(b.summary)}</p>
            <div class="progress-wrap">
              <div class="progress-labels"><span>${p}% funded</span><span>${PR.fmtPKR(b.raised)} raised</span></div>
              <div class="progress-bar"><div class="progress-fill" style="width:${p}%"></div></div>
            </div>
            <div class="funding-stats">
              <div class="stat"><strong>${PR.fmtPKR(b.goal)}</strong>Goal</div>
              <div class="stat"><strong>${PR.fmtPKR(b.minInvestment || 0)}</strong>Min. interest</div>
            </div>
            <div class="card-footer">
              <button class="btn btn-outline btn-sm" data-view-biz="${b.id}">View details</button>
              <button class="btn btn-primary btn-sm" data-interest-biz="${b.id}"><i class="fa-regular fa-handshake"></i> Express Interest</button>
            </div>
          </div>
        </article>`;
    }).join('');
    grid.querySelectorAll('[data-view-biz]').forEach(btn => btn.addEventListener('click', ()=> openDetail(btn.dataset.viewBiz)));
    grid.querySelectorAll('[data-interest-biz]').forEach(btn => btn.addEventListener('click', ()=> openInterest(btn.dataset.interestBiz)));
  }

  function openPostModal(){
    const user = UI.requireAuth('Please log in to post a business or idea.');
    if (!user) return;
    $('#bizFormError').className = 'inline-alert error'; $('#bizFormError').textContent = '';
    $('#businessForm').reset();
    if (user.city) $('#bizCity').value = user.city;
    UI.openModal('businessModal');
  }

  function openInterest(bizId){
    const user = UI.requireAuth('Please log in to express interest in a business.');
    if (!user) return;
    const b = PR.byId('businesses', bizId);
    if (!b) return;
    if (user.id === b.ownerId) { UI.showToast('This is your listing', 'You cannot express interest in your own business.', 'gold'); return; }
    $('#interestBizId').value = b.id;
    $('#interestBizName').textContent = b.name + ' — ' + b.city;
    $('#interestAmount').value = b.minInvestment || '';
    $('#interestMsg').value = '';
    $('#interestError').className = 'inline-alert error';
    UI.openModal('interestModal');
  }

  function openDetail(bizId){
    const b = PR.byId('businesses', bizId);
    if (!b) return;
    const p = pct(b);
    $('#detailBizName').textContent = b.name;
    $('#detailBizMeta').textContent = `${b.category} • ${b.city} • Posted by ${b.ownerName}`;
    const img = b.image || PR.placeholder(b.name);
    $('#bizDetailBody').innerHTML = `
      <img src="${PR.escapeHTML(img)}" alt="${PR.escapeHTML(b.name)}" style="width:100%;height:320px;object-fit:cover;border-radius:12px;margin-bottom:20px;" onerror="this.src='${PR.placeholder('Business')}'">
      <div class="tags" style="margin-bottom:14px;">
        <span class="tag">${PR.escapeHTML(b.category)}</span>
        <span class="tag"><i class="fa-solid fa-location-dot"></i> ${PR.escapeHTML(b.city)}</span>
        <span class="tag"><i class="fa-regular fa-calendar"></i> Posted ${UI.fmtDate(b.createdAt)}</span>
      </div>
      <p style="font-size:1rem; line-height:1.85; color:#3e4e48; margin:0 0 18px;">${PR.escapeHTML(b.description)}</p>
      <div style="background:#f6faf8;border:1px solid #dfeae5;border-radius:12px;padding:18px;margin-bottom:18px;">
        <h4 style="margin:0 0 8px;color:var(--green-dark);">How the investment will be used</h4>
        <p style="margin:0;color:#4a5a53;line-height:1.75;">${PR.escapeHTML(b.useOfFunds)}</p>
      </div>
      <div class="progress-wrap" style="margin-bottom:10px;">
        <div class="progress-labels"><span><strong>${p}% funded</strong></span><span>${PR.fmtPKR(b.raised)} of ${PR.fmtPKR(b.goal)}</span></div>
        <div class="progress-bar" style="height:12px;"><div class="progress-fill" style="width:${p}%"></div></div>
      </div>
      <div class="funding-stats" style="margin:14px 0 20px;">
        <div class="stat"><strong>${PR.fmtPKR(b.goal)}</strong>Funding goal</div>
        <div class="stat"><strong>${PR.fmtPKR(b.raised)}</strong>Raised so far</div>
        <div class="stat"><strong>${PR.fmtPKR(b.minInvestment||0)}</strong>Min. interest</div>
      </div>
      <div class="disclaimer" style="margin-top:0;margin-bottom:18px;"><strong><i class="fa-solid fa-circle-info"></i> Note:</strong> Pakistan Rise connects interested parties. It does not guarantee funding or returns. Discuss terms directly and do your own due diligence.</div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <button class="btn btn-primary" id="detailExpressBtn"><i class="fa-regular fa-handshake"></i> Express Interest</button>
        <a class="btn btn-outline" href="contact.html?subject=${encodeURIComponent('Enquiry about ' + b.name)}"><i class="fa-regular fa-envelope"></i> Contact Platform</a>
      </div>`;
    $('#detailExpressBtn').addEventListener('click', ()=>{ UI.closeModal('bizDetailModal'); openInterest(b.id); });
    UI.openModal('bizDetailModal');
  }

  $('#btnPostBusiness').addEventListener('click', openPostModal);
  [search, cat, sort].forEach(el => { el.addEventListener('input', render); el.addEventListener('change', render); });

  $('#businessForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = UI.requireAuth('Please log in to post a business.'); if (!user) return;
    const err = $('#bizFormError'); err.className='inline-alert error'; err.textContent='';
    const payload = {
      name: $('#bizName').value.trim(), category: $('#bizCategory').value, city: $('#bizCity').value.trim(),
      goal: Number($('#bizGoal').value), minInvestment: Number($('#bizMin').value) || 0,
      image: $('#bizImage').value.trim(), summary: $('#bizSummary').value.trim(),
      description: $('#bizDesc').value.trim(), useOfFunds: $('#bizUse').value.trim()
    };
    if (!payload.name || !payload.category || !payload.city || !payload.goal || !payload.summary || !payload.description || !payload.useOfFunds) {
      err.textContent = 'Please fill in all required fields.'; err.classList.add('show'); return;
    }
    if (payload.goal < 10000) { err.textContent = 'Funding goal should be at least PKR 10,000.'; err.classList.add('show'); return; }
    const btn = $('#businessForm button[type="submit"]');
    try {
      await UI.handleAsync(btn, async ()=>{ await PR.createBusiness(payload); });
      UI.closeModal('businessModal'); UI.showToast('Business posted', 'Your business listing is now live.'); render();
    } catch(ex) { err.textContent = ex.message || 'Could not post business.'; err.classList.add('show'); }
  });

  $('#interestForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = UI.requireAuth('Please log in to continue.'); if (!user) return;
    const err = $('#interestError'); err.className='inline-alert error';
    const businessId = $('#interestBizId').value;
    const b = PR.byId('businesses', businessId);
    const amount = Number($('#interestAmount').value);
    const message = $('#interestMsg').value.trim();
    if (!b) { err.textContent = 'Business not found.'; err.classList.add('show'); return; }
    if (!amount || amount < 1000) { err.textContent = 'Please enter a valid amount (minimum PKR 1,000).'; err.classList.add('show'); return; }
    if (!message) { err.textContent = 'Please write a short message.'; err.classList.add('show'); return; }
    const btn = $('#interestForm button[type="submit"]');
    try {
      await UI.handleAsync(btn, async ()=>{ await PR.createInterest({businessId, amount, message}); });
      UI.closeModal('interestModal'); UI.showToast('Interest sent', `Your interest in "${b.name}" was shared with the owner.`);
      const banner = $('#interestSuccessBanner');
      if(banner){
        banner.innerHTML = `<i class="fa-solid fa-circle-check"></i> <strong>Connection saved with ${PR.escapeHTML(b.ownerName||'the business owner')}.</strong> Your interest in "${PR.escapeHTML(b.name)}" is recorded in the database &mdash; <a href="dashboard.html?panel=requests" style="font-weight:700;text-decoration:underline;">View your investment connection trace <i class="fa-solid fa-arrow-right"></i></a>`;
        banner.classList.add('show'); banner.style.display='flex';
      }
    } catch(ex) { err.textContent = ex.message || 'Could not send interest.'; err.classList.add('show'); }
  });

  render();
  }
  document.addEventListener('pr:ready', init);
})();
