// Live Kitchen logic (real API)
(function(){
  const $ = UI.$;
  function init(){
  const foodGrid = $('#foodGrid');
  const cookGrid = $('#cookGrid');
  const search = $('#foodSearch');
  const areaSel = $('#foodArea');
  const catSel = $('#foodCategory');
  const info = $('#foodResultsInfo');
  if(!foodGrid) return;

  function populateAreas(){
    const areas = [...new Set(PR.get().cooks.map(c => c.area || (c.neighbourhood + ', ' + c.city)))].filter(Boolean).sort();
    areaSel.innerHTML = '<option value="all">All areas</option>' + areas.map(a=>`<option value="${PR.escapeHTML(a)}">${PR.escapeHTML(a)}</option>`).join('');
  }
  function getFoods(){
    let items = [...PR.get().foodItems];
    const q = (search.value||'').trim().toLowerCase();
    const a = areaSel.value; const c = catSel.value;
    if(q) items = items.filter(f => [f.name,f.description,f.category,f.area,f.kitchenName,f.cookName].join(' ').toLowerCase().includes(q));
    if(a && a !== 'all') items = items.filter(f => f.area === a);
    if(c && c !== 'all') items = items.filter(f => f.category === c);
    return items;
  }
  function renderFoods(){
    const items = getFoods();
    info.textContent = `${items.length} dish${items.length===1?'':'es'} available`;
    if(!items.length){
      foodGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;background:#fff;border:1px solid var(--line);border-radius:14px;"><i class="fa-solid fa-bowl-food"></i><h3>No dishes found</h3><p>Try another area or category, or register as a home cook.</p></div>`;
      return;
    }
    foodGrid.innerHTML = items.map(f => `
      <article class="card">
        <div class="card-img">
          <img src="${PR.escapeHTML(f.image || PR.placeholder(f.name,'7a4a28'))}" alt="${PR.escapeHTML(f.name)}" loading="lazy" onerror="this.src='${PR.placeholder('Food','7a4a28')}'">
          <span class="card-badge ${f.available ? 'green' : ''}" style="${!f.available?'background:#f3f4f4;color:#666;':''}">${f.available ? 'Available' : 'Unavailable'}</span>
        </div>
        <div class="card-body">
          <div class="card-meta"><i class="fa-solid fa-location-dot"></i> ${PR.escapeHTML(f.area)} &middot; ${PR.escapeHTML(f.kitchenName)}</div>
          <h3>${PR.escapeHTML(f.name)}</h3>
          <p>${PR.escapeHTML(f.description)}</p>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:auto;">
            <div class="price">${PR.fmtPKR(f.price)} <small>${PR.escapeHTML(f.serves||'')}</small></div>
            <span class="tag">${PR.escapeHTML(f.category)}</span>
          </div>
          <div class="card-footer">
            <span class="text-muted" style="font-size:.84rem;"><i class="fa-solid fa-user"></i> ${PR.escapeHTML(f.cookName)}</span>
            <button class="btn btn-primary btn-sm" data-order-food="${f.id}" ${!f.available?'disabled style="opacity:.55;cursor:not-allowed;"':''}><i class="fa-solid fa-bag-shopping"></i> Order</button>
          </div>
        </div>
      </article>`).join('');
    foodGrid.querySelectorAll('[data-order-food]').forEach(b=>b.addEventListener('click',()=>openOrder(b.dataset.orderFood)));
  }
  function renderCooks(){
    const cooks = PR.get().cooks;
    cookGrid.innerHTML = cooks.map(c => {
      const r = c.rating || 4.8;
      const count = PR.get().foodItems.filter(f=>f.cookId===c.id).length;
      return `
      <article class="card">
        <div class="card-img">
          <img src="${PR.escapeHTML(c.image || PR.placeholder(c.kitchenName,'7a4a28'))}" alt="${PR.escapeHTML(c.kitchenName)}" loading="lazy" onerror="this.src='${PR.placeholder('Kitchen','7a4a28')}'">
          <span class="card-badge gold"><i class="fa-solid fa-star"></i> ${Number(r).toFixed(1)}</span>
        </div>
        <div class="card-body">
          <div class="card-meta"><i class="fa-solid fa-location-dot"></i> ${PR.escapeHTML(c.area)}</div>
          <h3>${PR.escapeHTML(c.kitchenName)}</h3>
          <p>${PR.escapeHTML(c.bio)}</p>
          <div class="tags" style="margin-top:auto;">${(c.specialties||[]).map(s=>`<span class="tag">${PR.escapeHTML(s)}</span>`).join('')}</div>
          <div style="font-size:.84rem;color:var(--muted);margin-top:8px;">
            <div><i class="fa-solid fa-bowl-rice" style="color:var(--green);width:16px;"></i> ${count} dish${count===1?'':'es'} listed</div>
            <div style="margin-top:4px;"><i class="fa-solid fa-clock" style="color:var(--green);width:16px;"></i> ${PR.escapeHTML(c.pickup)}</div>
          </div>
          <div class="card-footer">
            <span class="rating">${UI.stars(r)} <span>(${c.reviewsCount||0})</span></span>
            <button class="btn btn-outline btn-sm" data-filter-cook="${PR.escapeHTML(c.area)}">View dishes</button>
          </div>
        </div>
      </article>`;
    }).join('');
    cookGrid.querySelectorAll('[data-filter-cook]').forEach(b=>b.addEventListener('click',()=>{
      areaSel.value = b.dataset.filterCook; renderFoods();
      window.scrollTo({top: foodGrid.getBoundingClientRect().top + window.scrollY - 120, behavior:'smooth'});
    }));
  }

  function openBecomeCook(){
    const user = UI.requireAuth('Please log in to register as a home cook.'); if(!user) return;
    const existing = PR.get().cooks.find(c=>c.userId===user.id);
    if(existing){ UI.showToast('Kitchen already registered', 'You can add dishes to your kitchen.'); openAddFood(); return; }
    $('#cookFormError').className='inline-alert error'; $('#cookForm').reset();
    if(user.city) $('#cookCity').value = user.city;
    if(user.neighbourhood) $('#cookNeighbourhood').value = user.neighbourhood;
    UI.openModal('cookModal');
  }
  function openAddFood(){
    const user = UI.requireAuth('Please log in to add a dish.'); if(!user) return;
    const cook = PR.get().cooks.find(c=>c.userId===user.id);
    if(!cook){ UI.showToast('Register your kitchen first', 'Please register as a home cook before adding dishes.', 'gold'); openBecomeCook(); return; }
    $('#foodFormError').className='inline-alert error'; $('#foodForm').reset();
    UI.openModal('foodModal');
  }
  function openOrder(foodId){
    const user = UI.requireAuth('Please log in to place a food order.'); if(!user) return;
    const f = PR.byId('foodItems', foodId); if(!f) return;
    if(!f.available){ UI.showToast('Not available', 'This dish is not available right now.', 'gold'); return; }
    $('#foodOrderId').value = f.id;
    $('#foodOrderDish').textContent = `${f.name} — ${f.kitchenName} (${PR.fmtPKR(f.price)})`;
    $('#foodOrderQty').value = 1; $('#foodOrderNote').value = ''; $('#foodOrderError').className='inline-alert error';
    UI.openModal('foodOrderModal');
  }

  $('#btnBecomeCook').addEventListener('click', openBecomeCook);
  [search, areaSel, catSel].forEach(el=>{ el.addEventListener('input', renderFoods); el.addEventListener('change', renderFoods); });

  $('#cookForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const user = UI.requireAuth(); if(!user) return;
    const err = $('#cookFormError'); err.className='inline-alert error';
    const payload = { kitchenName:$('#cookKitchen').value.trim(), city:$('#cookCity').value.trim(), neighbourhood:$('#cookNeighbourhood').value.trim(), image:$('#cookImage').value.trim(), bio:$('#cookBio').value.trim(), pickup:$('#cookPickup').value.trim() };
    if(!payload.kitchenName||!payload.city||!payload.neighbourhood||!payload.bio||!payload.pickup){ err.textContent='Please fill in all required fields.'; err.classList.add('show'); return; }
    try {
      await UI.handleAsync($('#cookForm button[type="submit"]'), async ()=>{ await PR.createCook(payload); });
      UI.closeModal('cookModal'); populateAreas(); renderCooks();
      UI.showToast('Kitchen registered', 'Your kitchen is live! You can now add dishes.');
      setTimeout(openAddFood, 500);
    } catch(ex){ err.textContent=ex.message||'Could not register kitchen.'; err.classList.add('show'); }
  });

  $('#foodForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const user = UI.requireAuth(); if(!user) return;
    const err = $('#foodFormError'); err.className='inline-alert error';
    const payload = { name:$('#foodName').value.trim(), category:$('#foodCat').value, price:Number($('#foodPrice').value), serves:$('#foodServes').value.trim(), available: $('#foodAvail').value === 'true', image:$('#foodImage').value.trim(), description:$('#foodDesc').value.trim() };
    if(!payload.name||!payload.category||!payload.price||!payload.description){ err.textContent='Please fill in all required fields.'; err.classList.add('show'); return; }
    try {
      await UI.handleAsync($('#foodForm button[type="submit"]'), async ()=>{ await PR.createFoodItem(payload); });
      UI.closeModal('foodModal'); UI.showToast('Dish added', `${payload.name} is now listed on Live Kitchen.`); renderFoods(); renderCooks();
    } catch(ex){ err.textContent=ex.message||'Could not add dish.'; err.classList.add('show'); }
  });

  $('#foodOrderForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const user = UI.requireAuth(); if(!user) return;
    const err = $('#foodOrderError'); err.className='inline-alert error';
    const foodId = $('#foodOrderId').value;
    const qty = Math.max(1, Number($('#foodOrderQty').value)||1);
    const fulfilment = $('#foodOrderFulfil').value;
    const note = $('#foodOrderNote').value.trim();
    try {
      await UI.handleAsync($('#foodOrderForm button[type="submit"]'), async ()=>{ await PR.createFoodOrder({foodId, qty, fulfilment, note}); });
      UI.closeModal('foodOrderModal'); UI.showToast('Order placed', 'Your food order was placed and sent to the cook.');
    } catch(ex){ err.textContent=ex.message||'Could not place order.'; err.classList.add('show'); }
  });

  populateAreas(); renderFoods(); renderCooks();
  }
  document.addEventListener('pr:ready', init);
})();
