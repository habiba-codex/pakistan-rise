// Pakistan Marketplace logic (real API)
(function(){
  const $ = UI.$;
  function init(){
  const grid = $('#productGrid');
  const search = $('#mktSearch');
  const cat = $('#mktCategory');
  const sort = $('#mktSort');
  const info = $('#mktResultsInfo');
  if(!grid) return;

  function getProducts(){
    let items = [...PR.get().products];
    const q = (search.value||'').trim().toLowerCase();
    const c = cat.value;
    if (q) items = items.filter(p => [p.name,p.description,p.category,p.city,p.sellerName].join(' ').toLowerCase().includes(q));
    if (c && c !== 'all') items = items.filter(p => p.category === c);
    if (sort.value === 'price-low') items.sort((a,b)=>a.price-b.price);
    else if (sort.value === 'price-high') items.sort((a,b)=>b.price-a.price);
    else if (sort.value === 'rating') items.sort((a,b)=>(b.rating||0)-(a.rating||0));
    else items.sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    return items;
  }
  function ratingFor(p){ const avg = PR.avgRating('product', p.id); return avg ? avg : (p.rating || 0); }
  function reviewCountFor(p){ const n = PR.get().reviews.filter(r=>r.type==='product' && r.targetId===p.id).length; return Math.max(n, p.reviewsCount || 0); }

  function render(){
    const items = getProducts();
    info.textContent = `${items.length} product${items.length===1?'':'s'} found`;
    if(!items.length){
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;background:#fff;border:1px solid var(--line);border-radius:14px;">
        <i class="fa-solid fa-box-open"></i><h3>No products found</h3><p>Try a different search or list your own product.</p>
        <button class="btn btn-primary" id="emptySell">Sell a Product</button></div>`;
      $('#emptySell')?.addEventListener('click', openSellModal);
      return;
    }
    grid.innerHTML = items.map(p => {
      const r = ratingFor(p); const rc = reviewCountFor(p); const img = p.image || PR.placeholder(p.name);
      return `
      <article class="card">
        <div class="card-img">
          <img src="${PR.escapeHTML(img)}" alt="${PR.escapeHTML(p.name)}" loading="lazy" onerror="this.src='${PR.placeholder('Product')}'">
          <span class="card-badge">${PR.escapeHTML(p.category)}</span>
        </div>
        <div class="card-body">
          <div class="card-meta"><i class="fa-solid fa-location-dot"></i> ${PR.escapeHTML(p.city)} &middot; ${PR.escapeHTML(p.sellerName)}</div>
          <h3>${PR.escapeHTML(p.name)}</h3>
          <p>${PR.escapeHTML(p.description).slice(0,110)}${p.description.length>110?'...':''}</p>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:auto;">
            <div class="price">${PR.fmtPKR(p.price)}</div>
            <div class="rating" title="${r.toFixed(1)} out of 5">${UI.stars(r)} <span>(${rc})</span></div>
          </div>
          <div class="card-footer">
            <button class="btn btn-outline btn-sm" data-view-prod="${p.id}">View</button>
            <button class="btn btn-primary btn-sm" data-add-cart="${p.id}"><i class="fa-solid fa-cart-plus"></i> Add to Cart</button>
          </div>
        </div>
      </article>`;
    }).join('');
    grid.querySelectorAll('[data-view-prod]').forEach(b=>b.addEventListener('click',()=>openProduct(b.dataset.viewProd)));
    grid.querySelectorAll('[data-add-cart]').forEach(b=>b.addEventListener('click',()=>addToCart(b.dataset.addCart)));
  }

  function updateCartCount(){
    const user = PR.currentUser();
    const count = user ? PR.getCart(user.id).reduce((a,c)=>a+c.qty,0) : 0;
    const el = $('#cartCount'); if(el) el.textContent = count;
  }

  function openSellModal(){
    const user = UI.requireAuth('Please log in to list a product.'); if(!user) return;
    $('#prodFormError').className='inline-alert error'; $('#prodFormError').textContent='';
    $('#productForm').reset();
    if(user.city) $('#prodCity').value = user.city;
    UI.openModal('productModal');
  }

  async function addToCart(productId){
    const user = UI.requireAuth('Please log in to add items to your cart.'); if(!user) return;
    const p = PR.byId('products', productId); if(!p) return;
    if(p.stock <= 0){ UI.showToast('Out of stock', 'This product is currently unavailable.', 'error'); return; }
    try {
      await PR.addToCart(user.id, productId, 1);
      updateCartCount();
      UI.showToast('Added to cart', `${p.name} was added to your cart.`);
    } catch(e){ UI.showApiError(e, 'Could not add to cart.'); }
  }

  function openProduct(id){
    const p = PR.byId('products', id); if(!p) return;
    const r = ratingFor(p); const rc = reviewCountFor(p);
    const img = p.image || PR.placeholder(p.name);
    const reviews = PR.get().reviews.filter(rv=>rv.type==='product' && rv.targetId===p.id).slice(0,5);
    $('#pdName').textContent = p.name;
    $('#pdMeta').textContent = `${p.category} • ${p.city} • Sold by ${p.sellerName}`;
    $('#pdBody').innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start;">
        <img src="${PR.escapeHTML(img)}" alt="${PR.escapeHTML(p.name)}" style="width:100%;height:340px;object-fit:cover;border-radius:12px;background:#eef3f1;" onerror="this.src='${PR.placeholder('Product')}'">
        <div>
          <div class="tags" style="margin-bottom:12px;"><span class="tag">${PR.escapeHTML(p.category)}</span><span class="tag"><i class="fa-solid fa-location-dot"></i> ${PR.escapeHTML(p.city)}</span></div>
          <div class="rating" style="margin-bottom:10px;">${UI.stars(r)} <span>${r.toFixed(1)} (${rc} reviews)</span></div>
          <div class="price" style="font-size:1.8rem;margin-bottom:14px;">${PR.fmtPKR(p.price)}</div>
          <p style="color:#4a5a53;line-height:1.8;margin:0 0 14px;">${PR.escapeHTML(p.description)}</p>
          <p style="font-size:.9rem;color:var(--muted);margin:0 0 6px;"><strong>Seller:</strong> ${PR.escapeHTML(p.sellerName)}</p>
          <p style="font-size:.9rem;color:var(--muted);margin:0 0 18px;"><strong>Availability:</strong> ${p.stock > 0 ? `<span style="color:#1f7a55;font-weight:700;">In stock (${p.stock} available)</span>` : '<span style="color:#c0392b;font-weight:700;">Out of stock</span>'}</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-primary" id="pdAddCart"><i class="fa-solid fa-cart-plus"></i> Add to Cart</button>
            <a class="btn btn-outline" href="contact.html?subject=${encodeURIComponent('Question about ' + p.name)}">Contact Seller Support</a>
          </div>
        </div>
      </div>
      <div class="divider"></div>
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
          <h3 style="margin:0;font-family:'Playfair Display',Georgia,serif;color:var(--green-dark);">Customer Reviews</h3>
          <button class="btn btn-outline btn-sm" id="pdWriteReview"><i class="fa-regular fa-star"></i> Write a review</button>
        </div>
        <div id="pdReviewFormWrap" style="display:none;margin-bottom:16px;"></div>
        <div id="pdReviews">
          ${reviews.length ? reviews.map(rv => `
            <div style="padding:14px 0;border-bottom:1px solid var(--line);">
              <div style="display:flex;justify-content:space-between;gap:10px;"><strong style="color:var(--green-dark);">${PR.escapeHTML(rv.userName)}</strong><span class="rating">${UI.stars(rv.rating)}</span></div>
              <p style="margin:6px 0 0;color:#55665f;font-size:.92rem;">${PR.escapeHTML(rv.comment)}</p>
            </div>`).join('') : '<p class="text-muted">No reviews yet. Be the first to review this product.</p>'}
        </div>
      </div>`;
    const gridEl = $('#pdBody > div');
    if (window.innerWidth < 700 && gridEl) gridEl.style.gridTemplateColumns = '1fr';
    $('#pdAddCart').addEventListener('click', ()=>{ addToCart(p.id); });
    $('#pdWriteReview').addEventListener('click', ()=> toggleReviewForm(p.id));
    UI.openModal('productDetailModal');
  }

  function toggleReviewForm(productId){
    const wrap = $('#pdReviewFormWrap');
    if(wrap.style.display === 'block'){ wrap.style.display='none'; wrap.innerHTML=''; return; }
    const user = PR.currentUser();
    if(!user){ UI.showToast('Please sign in', 'Log in to write a review.', 'gold'); return; }
    wrap.style.display='block';
    wrap.innerHTML = `
      <div style="background:#f7faf8;border:1px solid #e3ece8;border-radius:12px;padding:16px;">
        <div class="field" style="margin-bottom:10px;"><label>Your rating</label>
          <select id="rvRating"><option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Average</option><option value="2">2 - Poor</option><option value="1">1 - Very poor</option></select>
        </div>
        <div class="field" style="margin-bottom:10px;"><label>Your review</label><textarea id="rvComment" placeholder="Share your experience..." style="min-height:80px;"></textarea></div>
        <button class="btn btn-primary btn-sm" id="rvSubmit">Submit review</button>
      </div>`;
    $('#rvSubmit').addEventListener('click', async ()=>{
      const rating = Number($('#rvRating').value);
      const comment = $('#rvComment').value.trim();
      if(!comment){ UI.showToast('Review needed', 'Please write a short review.', 'error'); return; }
      try {
        await UI.handleAsync($('#rvSubmit'), async ()=>{ await PR.createReview({type:'product', targetId:productId, rating, comment}); });
        UI.showToast('Review submitted', 'Thank you for your feedback!');
        UI.closeModal('productDetailModal'); render(); openProduct(productId);
      } catch(e){ UI.showApiError(e); }
    });
  }

  async function openCart(){
    const user = UI.requireAuth('Please log in to view your cart.'); if(!user) return;
    try { await PR.refreshUserScoped(); } catch(e) {}
    renderCart(); UI.openModal('cartModal');
  }

  function renderCart(){
    const user = PR.currentUser(); if(!user) return;
    const items = PR.getCart(user.id);
    const total = items.reduce((a,c)=>a+c.lineTotal,0);
    if(!items.length){
      $('#cartBody').innerHTML = `<div class="empty-state"><i class="fa-solid fa-cart-shopping"></i><h3>Your cart is empty</h3><p>Browse the marketplace and add products you love.</p><button class="btn btn-primary" data-close-modal="cartModal">Continue shopping</button></div>`;
      return;
    }
    $('#cartBody').innerHTML = `
      <div>
        ${items.map(c => `
          <div class="cart-item">
            <img src="${PR.escapeHTML(c.product.image || PR.placeholder(c.product.name))}" alt="${PR.escapeHTML(c.product.name)}" onerror="this.src='${PR.placeholder('Product')}'">
            <div class="cart-item-info">
              <h4>${PR.escapeHTML(c.product.name)}</h4>
              <p>${PR.escapeHTML(c.product.sellerName)} &middot; ${PR.fmtPKR(c.product.price)}</p>
            </div>
            <div class="cart-qty">
              <button class="qty-btn" data-qty-dec="${c.productId}">-</button>
              <span style="min-width:20px;text-align:center;font-weight:700;">${c.qty}</span>
              <button class="qty-btn" data-qty-inc="${c.productId}">+</button>
            </div>
            <div style="font-weight:800;color:var(--green-dark);min-width:90px;text-align:right;">${PR.fmtPKR(c.lineTotal)}</div>
          </div>`).join('')}
      </div>
      <div class="divider"></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;">
        <div>
          <div class="text-muted" style="font-size:.88rem;">Subtotal</div>
          <div style="font-size:1.5rem;font-weight:800;color:var(--green-dark);font-family:'Playfair Display',Georgia,serif;">${PR.fmtPKR(total)}</div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-outline" id="clearCartBtn">Clear cart</button>
          <button class="btn btn-primary" id="toCheckoutBtn">Proceed to Checkout</button>
        </div>
      </div>`;
    $('#cartBody').querySelectorAll('[data-qty-dec]').forEach(b=>b.addEventListener('click',async ()=>{
      const item = PR.getCart(user.id).find(x=>x.productId===b.dataset.qtyDec); await PR.setCartQty(user.id, b.dataset.qtyDec, (item?.qty||1)-1); renderCart(); updateCartCount();
    }));
    $('#cartBody').querySelectorAll('[data-qty-inc]').forEach(b=>b.addEventListener('click',async ()=>{
      const item = PR.getCart(user.id).find(x=>x.productId===b.dataset.qtyInc); await PR.setCartQty(user.id, b.dataset.qtyInc, (item?.qty||0)+1); renderCart(); updateCartCount();
    }));
    $('#clearCartBtn').addEventListener('click', async ()=>{ await PR.clearCart(user.id); renderCart(); updateCartCount(); });
    $('#toCheckoutBtn').addEventListener('click', ()=>{ UI.closeModal('cartModal'); openCheckout(); });
  }

  function openCheckout(){
    const user = UI.requireAuth(); if(!user) return;
    const items = PR.getCart(user.id);
    if(!items.length){ UI.showToast('Cart is empty', 'Add some products first.', 'gold'); return; }
    const total = items.reduce((a,c)=>a+c.lineTotal,0);
    $('#chkName').value = user.name || '';
    $('#chkPhone').value = user.phone || '';
    $('#chkAddress').value = '';
    $('#chkNote').value = '';
    $('#checkoutError').className='inline-alert error';
    $('#checkoutSummary').innerHTML = `
      <div style="background:#f7faf8;border:1px solid #e3ece8;border-radius:12px;padding:16px;">
        <div style="font-weight:700;color:var(--green-dark);margin-bottom:10px;">Order summary</div>
        ${items.map(c=>`<div style="display:flex;justify-content:space-between;font-size:.9rem;padding:5px 0;color:#4a5a53;"><span>${PR.escapeHTML(c.product.name)} x ${c.qty}</span><span>${PR.fmtPKR(c.lineTotal)}</span></div>`).join('')}
        <div style="display:flex;justify-content:space-between;font-weight:800;color:var(--green-dark);padding-top:10px;margin-top:8px;border-top:1px solid #dbe7e1;"><span>Total</span><span>${PR.fmtPKR(total)}</span></div>
      </div>`;
    UI.openModal('checkoutModal');
  }

  // Events
  $('#btnSellProduct').addEventListener('click', openSellModal);
  $('#btnViewCart').addEventListener('click', openCart);
  [search,cat,sort].forEach(el=>{ el.addEventListener('input', render); el.addEventListener('change', render); });

  $('#productForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const user = UI.requireAuth('Please log in to list a product.'); if(!user) return;
    const err = $('#prodFormError'); err.className='inline-alert error';
    const payload = {
      name: $('#prodName').value.trim(), category: $('#prodCategory').value, city: $('#prodCity').value.trim(),
      price: Number($('#prodPrice').value), stock: Number($('#prodStock').value),
      image: $('#prodImage').value.trim(), description: $('#prodDesc').value.trim()
    };
    if(!payload.name||!payload.category||!payload.city||!payload.price||payload.stock<0||!payload.description){ err.textContent='Please fill in all required fields.'; err.classList.add('show'); return; }
    try {
      await UI.handleAsync($('#productForm button[type="submit"]'), async ()=>{ await PR.createProduct(payload); });
      UI.closeModal('productModal'); UI.showToast('Product listed', 'Your product is now live in the marketplace.'); render();
    } catch(ex){ err.textContent=ex.message||'Could not list product.'; err.classList.add('show'); }
  });

  $('#checkoutForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const user = UI.requireAuth(); if(!user) return;
    const err = $('#checkoutError'); err.className='inline-alert error';
    const payload = {
      customerName: $('#chkName').value.trim(),
      phone: $('#chkPhone').value.trim(),
      address: $('#chkAddress').value.trim(),
      note: $('#chkNote').value.trim(),
      paymentMethod: ($('#chkPayment') ? $('#chkPayment').value : 'Cash on Delivery')
    };
    if(!payload.customerName||!payload.phone||!payload.address){ err.textContent='Please fill in all required delivery fields.'; err.classList.add('show'); return; }
    try {
      const res = await UI.handleAsync($('#checkoutForm button[type="submit"]'), async ()=> PR.placeOrder(payload));
      UI.closeModal('checkoutModal');
      UI.showToast('Order placed!', `Order ${res.orderId} was placed successfully. Total: ${PR.fmtPKR(res.total)}.`);
      const banner = $('#orderSuccessBanner');
      if(banner){
        banner.innerHTML = `<i class="fa-solid fa-circle-check"></i> <strong>Order ${PR.escapeHTML(res.orderId)} confirmed.</strong> Total ${PR.fmtPKR(res.total)}. Your order is saved in the database &mdash; <a href="dashboard.html?panel=orders" style="font-weight:700;text-decoration:underline;">Track your order &amp; status timeline <i class="fa-solid fa-arrow-right"></i></a>`;
        banner.classList.add('show'); banner.style.display='flex';
      }
      render(); updateCartCount();
    } catch(ex){ err.textContent=ex.message||'Could not place order.'; err.classList.add('show'); }
  });

  render();
  updateCartCount();
  }
  document.addEventListener('pr:ready', init);
})();
