// Skill Exchange logic (real API)
(function(){
  const $ = UI.$;
  function init(){
  const grid = $('#skillGrid');
  const search = $('#skillSearch');
  const cat = $('#skillCategory');
  const sort = $('#skillSort');
  const info = $('#skillResultsInfo');
  if(!grid) return;

  function getSkills(){
    let items = [...PR.get().skills];
    const q = (search.value||'').trim().toLowerCase();
    const c = cat.value;
    if(q) items = items.filter(s => [s.title,s.description,s.category,s.city,s.sellerName,(s.includes||[]).join(' ')].join(' ').toLowerCase().includes(q));
    if(c && c !== 'all') items = items.filter(s => s.category === c);
    if(sort.value === 'price-low') items.sort((a,b)=>a.price-b.price);
    else if(sort.value === 'price-high') items.sort((a,b)=>b.price-a.price);
    else if(sort.value === 'newest') items.sort((a,b)=>(b.createdAt||b.id||'').localeCompare(a.createdAt||a.id||''));
    else items.sort((a,b)=>(b.rating||0)-(a.rating||0) || (b.reviewsCount||0)-(a.reviewsCount||0));
    return items;
  }

  function render(){
    const items = getSkills();
    info.textContent = `${items.length} service${items.length===1?'':'s'} available`;
    if(!items.length){
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;background:#fff;border:1px solid var(--line);border-radius:14px;"><i class="fa-solid fa-briefcase"></i><h3>No services found</h3><p>Try a different search, or offer your own skill.</p><button class="btn btn-primary" id="emptyOffer">Offer a Service</button></div>`;
      $('#emptyOffer')?.addEventListener('click', openOffer);
      return;
    }
    grid.innerHTML = items.map(s => {
      const img = s.image || PR.placeholder(s.title, '1a5276');
      return `
      <article class="card">
        <div class="card-img">
          <img src="${PR.escapeHTML(img)}" alt="${PR.escapeHTML(s.title)}" loading="lazy" onerror="this.src='${PR.placeholder('Service','1a5276')}'">
          <span class="card-badge" style="background:#eef6fb;color:#1a5276;">${PR.escapeHTML(s.category)}</span>
        </div>
        <div class="card-body">
          <div class="card-meta"><i class="fa-solid fa-user"></i> ${PR.escapeHTML(s.sellerName)} &middot; ${PR.escapeHTML(s.city)}</div>
          <h3>${PR.escapeHTML(s.title)}</h3>
          <p>${PR.escapeHTML(s.description).slice(0,120)}${s.description.length>120?'...':''}</p>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:auto;">
            <div class="rating">${UI.stars(s.rating||5)} <span>(${s.reviewsCount||0})</span></div>
            <span class="tag"><i class="fa-regular fa-clock"></i> ${PR.escapeHTML(s.deliveryTime)}</span>
          </div>
          <div class="card-footer">
            <div class="price">${PR.fmtPKR(s.price)} <small>starting</small></div>
            <button class="btn btn-primary btn-sm" data-view-skill="${s.id}">View Service</button>
          </div>
        </div>
      </article>`;
    }).join('');
    grid.querySelectorAll('[data-view-skill]').forEach(b=>b.addEventListener('click',()=>openDetail(b.dataset.viewSkill)));
  }

  function openOffer(){
    const user = UI.requireAuth('Please log in to offer a service.'); if(!user) return;
    $('#skillFormError').className='inline-alert error'; $('#skillForm').reset();
    if(user.city) $('#skCity').value = user.city;
    UI.openModal('skillModal');
  }

  function openDetail(id){
    const s = PR.byId('skills', id); if(!s) return;
    const img = s.image || PR.placeholder(s.title,'1a5276');
    const includes = s.includes || [];
    $('#sdTitle').textContent = s.title;
    $('#sdMeta').textContent = `${s.category} • ${s.city} • By ${s.sellerName}`;
    $('#sdBody').innerHTML = `
      <img src="${PR.escapeHTML(img)}" alt="${PR.escapeHTML(s.title)}" style="width:100%;height:300px;object-fit:cover;border-radius:12px;margin-bottom:20px;" onerror="this.src='${PR.placeholder('Service','1a5276')}'">
      <div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start;margin-bottom:16px;">
        <div>
          <div class="tags" style="margin-bottom:10px;">
            <span class="tag" style="background:#eef6fb;color:#1a5276;">${PR.escapeHTML(s.category)}</span>
            <span class="tag"><i class="fa-solid fa-location-dot"></i> ${PR.escapeHTML(s.city)}</span>
            <span class="tag"><i class="fa-regular fa-clock"></i> ${PR.escapeHTML(s.deliveryTime)} delivery</span>
            ${s.level ? `<span class="tag" style="background:#fbf3dd;color:#9a7522;">${PR.escapeHTML(s.level)}</span>` : ''}
          </div>
          <div class="rating">${UI.stars(s.rating||5)} <span>${(s.rating||5).toFixed(1)} (${s.reviewsCount||0} reviews)</span></div>
        </div>
        <div style="text-align:right;">
          <div class="text-muted" style="font-size:.82rem;">Starting from</div>
          <div class="price" style="font-size:1.8rem;">${PR.fmtPKR(s.price)}</div>
        </div>
      </div>
      <p style="color:#42545e;line-height:1.85;margin:0 0 20px;">${PR.escapeHTML(s.description)}</p>
      <div style="background:#f6fafc;border:1px solid #dbe8ef;border-radius:12px;padding:18px;margin-bottom:20px;">
        <h4 style="margin:0 0 10px;color:#1a3f57;font-family:'Playfair Display',Georgia,serif;">What's included</h4>
        <ul style="margin:0;padding-left:18px;color:#4a5a63;line-height:1.9;">${includes.map(i=>`<li>${PR.escapeHTML(i)}</li>`).join('')}</ul>
      </div>
      <div style="display:flex;gap:16px;align-items:center;padding:16px;background:#fff;border:1px solid var(--line);border-radius:12px;margin-bottom:18px;">
        <div class="avatar" style="width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,#1a5276,#2e86a8);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;">${PR.escapeHTML(PR.avatarFor(s.sellerName))}</div>
        <div>
          <div style="font-weight:700;color:var(--green-dark);">${PR.escapeHTML(s.sellerName)}</div>
          <div style="font-size:.86rem;color:var(--muted);">${PR.escapeHTML(s.category)} specialist &middot; ${PR.escapeHTML(s.city)}</div>
        </div>
      </div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <button class="btn btn-primary" id="sdRequestBtn"><i class="fa-regular fa-paper-plane"></i> Request Service</button>
        <a class="btn btn-outline" href="contact.html?subject=${encodeURIComponent('Enquiry about: ' + s.title)}">Ask a Question</a>
      </div>`;
    $('#sdRequestBtn').addEventListener('click', ()=>{ UI.closeModal('skillDetailModal'); openRequest(s.id); });
    UI.openModal('skillDetailModal');
  }

  function openRequest(skillId){
    const user = UI.requireAuth('Please log in to request a service.'); if(!user) return;
    const s = PR.byId('skills', skillId); if(!s) return;
    if(user.id === s.sellerId){ UI.showToast('This is your service', 'You cannot request your own service.', 'gold'); return; }
    $('#reqSkillId').value = s.id;
    $('#reqServiceName').textContent = `${s.title} — by ${s.sellerName}`;
    $('#reqBudget').value = s.price; $('#reqMessage').value = ''; $('#reqError').className='inline-alert error';
    UI.openModal('requestModal');
  }

  $('#btnOfferSkill').addEventListener('click', openOffer);
  [search,cat,sort].forEach(el=>{ el.addEventListener('input', render); el.addEventListener('change', render); });

  $('#skillForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const user = UI.requireAuth(); if(!user) return;
    const err = $('#skillFormError'); err.className='inline-alert error';
    const payload = {
      title: $('#skTitle').value.trim(), category: $('#skCategory').value, city: $('#skCity').value.trim(),
      price: Number($('#skPrice').value), deliveryTime: $('#skDelivery').value.trim(), image: $('#skImage').value.trim(),
      description: $('#skDesc').value.trim(), includes: $('#skIncludes').value.split('\n').map(s=>s.trim()).filter(Boolean)
    };
    if(!payload.title||!payload.category||!payload.city||!payload.price||!payload.deliveryTime||!payload.description||!payload.includes.length){ err.textContent='Please fill in all required fields.'; err.classList.add('show'); return; }
    try {
      await UI.handleAsync($('#skillForm button[type="submit"]'), async ()=>{ await PR.createSkill(payload); });
      UI.closeModal('skillModal'); UI.showToast('Service published', 'Your service is now live on Skill Exchange.'); render();
    } catch(ex){ err.textContent=ex.message||'Could not publish service.'; err.classList.add('show'); }
  });

  $('#requestForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const user = UI.requireAuth(); if(!user) return;
    const err = $('#reqError'); err.className='inline-alert error';
    const skillId = $('#reqSkillId').value; const budget = Number($('#reqBudget').value); const message = $('#reqMessage').value.trim();
    if(!budget || !message){ err.textContent='Please fill in all fields.'; err.classList.add('show'); return; }
    try {
      await UI.handleAsync($('#requestForm button[type="submit"]'), async ()=>{ await PR.createSkillRequest({skillId, budget, message}); });
      UI.closeModal('requestModal'); UI.showToast('Request sent', 'Your service request was sent.');
    } catch(ex){ err.textContent=ex.message||'Could not send request.'; err.classList.add('show'); }
  });

  render();
  }
  document.addEventListener('pr:ready', init);
})();
