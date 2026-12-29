// Pakistan Rise - API Client (Real backend)
// Real REST API client backed by SQLite on the Flask server.
const PR = (() => {
  const API_BASE = (window.PR_API_BASE || '').replace(/\/$/, '');
  const TOKEN_KEY = 'pakistanRise_token';

  const uid = (p='id') => p + '_' + Math.random().toString(36).slice(2,10) + Date.now().toString(36).slice(-4); // fallback only
  const today = () => new Date().toISOString().slice(0,10);
  const nowISO = () => new Date().toISOString();
  const fmtPKR = (n) => 'PKR ' + Number(n).toLocaleString('en-PK');
  const escapeHTML = (s='') => String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const placeholder = (text) => {
    const label = encodeURIComponent(String(text || 'Pakistan Rise').slice(0, 40));
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='800' height='600'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#0a3d2e'/><stop offset='100%' stop-color='#1a6b52'/></linearGradient></defs><rect fill='url(#g)' width='800' height='600'/><rect x='352' y='202' width='96' height='96' rx='20' fill='none' stroke='#d4a017' stroke-width='2' opacity='.8'/><path d='M372 268 L392 246 L408 258 L432 226' fill='none' stroke='#d4a017' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/><circle cx='432' cy='226' r='5' fill='#d4a017'/><text x='400' y='380' font-family='Georgia,serif' font-size='28' fill='#f6f4ee' text-anchor='middle'>${label.replace(/%20/g,' ')}</text><text x='400' y='422' font-family='Arial,sans-serif' font-size='16' fill='#d4a017' text-anchor='middle'>Pakistan Rise</text></svg>`;
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  };
  const avatarFor = (name) => { const parts = String(name||'U').trim().split(/\s+/); return ((parts[0]||'U')[0] + (parts[1]||'')[0]).toUpperCase(); };

  const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
  const setToken = (t) => { if(t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); };

  async function api(path, opts={}){
    const headers = Object.assign({'Content-Type':'application/json'}, opts.headers||{});
    const token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const res = await fetch(API_BASE + path, { ...opts, headers });
    let data = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) data = await res.json();
    else { const txt = await res.text(); try { data = JSON.parse(txt); } catch { data = {ok: res.ok, raw: txt}; } }
    if (!res.ok) {
      const err = (data && data.error) || ('Request failed ('+res.status+')');
      const e = new Error(err); e.status = res.status; e.data = data; throw e;
    }
    return data;
  }

  // Local cache (keeps existing sync page code working)
  const cache = {
    users: [],
    session: null, // {userId}
    currentUser: null,
    businesses: [],
    investmentInterests: [],
    products: [],
    reviews: [],
    orders: [],
    cart: [], // {userId,productId,qty,product,lineTotal}
    cooks: [],
    foodItems: [],
    foodOrders: [],
    skills: [],
    skillRequests: [],
    contactMessages: []
  };

  function normalizeUser(u){
    if(!u) return null;
    return {...u, roles: Array.isArray(u.roles) ? u.roles : (typeof u.roles === 'string' ? JSON.parse(u.roles||'[]') : [])};
  }

  function setSessionUser(user){
    cache.currentUser = normalizeUser(user);
    cache.session = cache.currentUser ? {userId: cache.currentUser.id} : null;
  }

  async function bootstrap(){
    // load public data
    const [biz, prod, cooks, foods, skills, reviews] = await Promise.all([
      api('/api/businesses'),
      api('/api/products'),
      api('/api/cooks'),
      api('/api/food-items'),
      api('/api/skills'),
      api('/api/reviews')
    ]);
    cache.businesses = (biz.items||[]).map(normalizeBiz);
    cache.products = (prod.items||[]).map(normalizeProduct);
    cache.cooks = (cooks.items||[]).map(normalizeCook);
    cache.foodItems = (foods.items||[]).map(normalizeFood);
    cache.skills = (skills.items||[]).map(normalizeSkill);
    cache.reviews = (reviews.items||[]).map(normalizeReview);

    // restore session
    const token = getToken();
    if (token) {
      try {
        const me = await api('/api/auth/me');
        setSessionUser(me.user);
        if (cache.currentUser) await refreshUserScoped();
      } catch (e) {
        setToken(''); setSessionUser(null);
      }
    } else {
      setSessionUser(null);
    }
    return cache;
  }

  async function refreshUserScoped(){
    if (!cache.currentUser) { cache.cart=[]; cache.orders=[]; cache.investmentInterests=[]; cache.foodOrders=[]; cache.skillRequests=[]; return; }
    try {
      const [cart, orders, myFoodOrders, mySkillReqs, interests, dash] = await Promise.all([
        api('/api/cart').catch(()=>({items:[]})),
        api('/api/orders/my').catch(()=>({items:[]})),
        api('/api/food-orders/my').catch(()=>({items:[]})),
        api('/api/skill-requests/my').catch(()=>({items:[]})),
        api('/api/investments/interests').catch(()=>({items:[]})),
        api('/api/dashboard').catch(()=>null)
      ]);
      cache.cart = (cart.items||[]).map(c => ({userId: cache.currentUser.id, productId: c.productId, qty: c.qty, product: normalizeProduct(c.product), lineTotal: c.lineTotal}));
      cache.orders = (orders.items||[]).map(normalizeOrder);
      cache.foodOrders = (myFoodOrders.items||[]);
      cache.skillRequests = (mySkillReqs.items||[]);
      cache.investmentInterests = (interests.items||[]).map(normalizeInterest);
      if (dash && dash.ok) {
        cache._dashboard = normalizeDashboard(dash);
        // keep user in sync
        if (dash.user) setSessionUser(dash.user);
      }
    } catch(e) { console.warn('refreshUserScoped error', e); }
  }

  async function refreshPublic(){
    const [biz, prod, cooks, foods, skills, reviews] = await Promise.all([
      api('/api/businesses'), api('/api/products'), api('/api/cooks'), api('/api/food-items'), api('/api/skills'), api('/api/reviews')
    ]);
    cache.businesses = (biz.items||[]).map(normalizeBiz);
    cache.products = (prod.items||[]).map(normalizeProduct);
    cache.cooks = (cooks.items||[]).map(normalizeCook);
    cache.foodItems = (foods.items||[]).map(normalizeFood);
    cache.skills = (skills.items||[]).map(normalizeSkill);
    cache.reviews = (reviews.items||[]).map(normalizeReview);
  }

  function normalizeBiz(b){ return {...b, ownerId:b.owner_id||b.ownerId, ownerName:b.owner_name||b.ownerName, minInvestment:b.min_investment ?? b.minInvestment ?? 0, useOfFunds:b.use_of_funds||b.useOfFunds||'', createdAt:b.created_at||b.createdAt}; }
  function normalizeProduct(p){ return {...p, sellerId:p.seller_id||p.sellerId, sellerName:p.seller_name||p.sellerName, reviewsCount:p.reviews_count ?? p.reviewsCount ?? 0, createdAt:p.created_at||p.createdAt}; }
  function normalizeCook(c){ return {...c, userId:c.user_id||c.userId, kitchenName:c.kitchen_name||c.kitchenName, reviewsCount:c.reviews_count ?? c.reviewsCount ?? 0, specialties: Array.isArray(c.specialties)?c.specialties:parseJSON(c.specialties,[])}; }
  function normalizeFood(f){ return {...f, cookId:f.cook_id||f.cookId, cookName:f.cook_name||f.cookName, kitchenName:f.kitchen_name||f.kitchenName, available: !!f.available}; }
  function normalizeSkill(s){ return {...s, sellerId:s.seller_id||s.sellerId, sellerName:s.seller_name||s.sellerName, deliveryTime:s.delivery_time||s.deliveryTime, reviewsCount:s.reviews_count ?? s.reviewsCount ?? 0, includes:Array.isArray(s.includes)?s.includes:parseJSON(s.includes,[])}; }
  function normalizeReview(r){ return {...r, targetId:r.target_id||r.targetId, userId:r.user_id||r.userId, userName:r.user_name||r.userName}; }
  function normalizeOrder(o){
    const ord = {...o, userId:o.userId||o.user_id, customerName:o.customerName||o.customer_name, paymentMethod:o.paymentMethod||o.payment_method, paymentStatus:o.paymentStatus||o.payment_status};
    ord.items = (ord.items||[]).map(it => ({...it, productId:it.productId||it.product_id, sellerId:it.sellerId||it.seller_id, sellerName:it.sellerName||it.seller_name}));
    return ord;
  }
  function normalizeInterest(i){ return {...i, businessId:i.business_id||i.businessId, businessName:i.business_name||i.businessName, investorId:i.investor_id||i.investorId, investorName:i.investor_name||i.investorName}; }
  function normalizeDashboard(d){
    return {
      ...d,
      myBusinesses: (d.myBusinesses||[]).map(normalizeBiz),
      myProducts: (d.myProducts||[]).map(normalizeProduct),
      myOrders: (d.myOrders||[]).map(normalizeOrder),
      incomingOrders: (d.incomingOrders||[]).map(normalizeOrder),
      mySkills: (d.mySkills||[]).map(normalizeSkill),
      myCook: d.myCook ? normalizeCook(d.myCook) : null,
      myFoodItems: (d.myFoodItems||[]).map(normalizeFood),
      interestsIn: (d.interestsIn||[]).map(normalizeInterest),
      interestsOut: (d.interestsOut||[]).map(normalizeInterest),
      skillRequestsIn: (d.skillRequestsIn||[]),
      skillRequestsOut: (d.skillRequestsOut||[]),
      foodOrdersIn: (d.foodOrdersIn||[]),
      foodOrdersOut: (d.foodOrdersOut||[])
    };
  }
  function parseJSON(v, fallback){ if(Array.isArray(v)) return v; try{return JSON.parse(v||'');}catch(e){return fallback;} }

  // --------- compatibility API (sync reads over cache) ---------
  const get = () => cache;
  const set = (next) => { Object.assign(cache, next); }; // local only (avoid using)
  const save = () => {}; // no-op (server persists)

  const currentUser = () => cache.currentUser;
  const login = async (email, password) => {
    try {
      const res = await api('/api/auth/login', {method:'POST', body: JSON.stringify({email, password})});
      setToken(res.token); setSessionUser(res.user); await refreshUserScoped(); return {ok:true, user:cache.currentUser};
    } catch(e) { return {ok:false, error:e.message}; }
  };
  const logout = async () => {
    try { await api('/api/auth/logout', {method:'POST'}); } catch(e) {}
    setToken(''); setSessionUser(null); cache.cart=[]; cache.orders=[]; cache.investmentInterests=[]; cache.foodOrders=[]; cache.skillRequests=[]; cache._dashboard=null;
  };
  const register = async (payload) => {
    try {
      const res = await api('/api/auth/register', {method:'POST', body: JSON.stringify(payload)});
      setToken(res.token); setSessionUser(res.user); await refreshUserScoped(); return {ok:true, user:cache.currentUser};
    } catch(e) { return {ok:false, error:e.message}; }
  };
  const updateUser = async (userId, patch) => {
    try {
      const res = await api('/api/auth/profile', {method:'PUT', body: JSON.stringify(patch)});
      setSessionUser(res.user); await refreshUserScoped(); return cache.currentUser;
    } catch(e) { throw e; }
  };

  const byId = (arr, id) => (cache[arr]||[]).find(x=>x.id===id);
  const add = async (arr, item) => {
    // generic fallback - prefer specific methods below
    cache[arr].unshift(item); return item;
  };
  const remove = async (arr, id) => {
    // map to endpoints
    const map = {businesses:'/api/businesses/', products:'/api/products/', foodItems:'/api/food-items/', skills:'/api/skills/'};
    if (map[arr]) {
      await api(map[arr] + id, {method:'DELETE'});
      cache[arr] = cache[arr].filter(x=>x.id!==id);
    } else {
      cache[arr] = cache[arr].filter(x=>x.id!==id);
    }
  };
  const update = async (arr, id, patch) => {
    if (arr === 'foodItems' && Object.prototype.hasOwnProperty.call(patch,'available')) {
      await api('/api/food-items/' + id, {method:'PUT', body: JSON.stringify({available: patch.available})});
      const it = byId(arr,id); if(it) Object.assign(it, patch);
      return it;
    }
    if (arr === 'foodOrders' && patch.status) {
      await api('/api/food-orders/' + id, {method:'PUT', body: JSON.stringify({status: patch.status})});
      const it = (cache.foodOrders||[]).find(x=>x.id===id); if(it) Object.assign(it, patch);
      await refreshUserScoped(); return it;
    }
    if (arr === 'skillRequests' && patch.status) {
      await api('/api/skill-requests/' + id, {method:'PUT', body: JSON.stringify({status: patch.status})});
      await refreshUserScoped(); return (cache.skillRequests||[]).find(x=>x.id===id);
    }
    if (arr === 'contactMessages' && patch.status) {
      await api('/api/admin/messages/' + id, {method:'PUT', body: JSON.stringify({status: patch.status})});
      return null;
    }
    const it = byId(arr,id); if(it) Object.assign(it, patch); return it;
  };

  // Cart
  const getCart = (userId) => {
    if (!cache.currentUser || cache.currentUser.id !== userId) return [];
    return cache.cart || [];
  };
  const addToCart = async (userId, productId, qty=1) => {
    await api('/api/cart', {method:'POST', body: JSON.stringify({productId, qty})});
    await refreshUserScoped();
  };
  const setCartQty = async (userId, productId, qty) => {
    await api('/api/cart/' + encodeURIComponent(productId), {method:'PUT', body: JSON.stringify({qty})});
    await refreshUserScoped();
  };
  const clearCart = async (userId) => {
    await api('/api/cart', {method:'DELETE'});
    await refreshUserScoped();
  };

  const avgRating = (type, targetId) => {
    const rs = (cache.reviews||[]).filter(r=>r.type===type && (r.targetId===targetId));
    if(!rs.length) return null;
    return (rs.reduce((a,b)=>a+Number(b.rating||0),0)/rs.length);
  };

  // --------- Specific API actions (used by updated pages) ---------
  async function createBusiness(payload){
    const res = await api('/api/businesses', {method:'POST', body: JSON.stringify(payload)});
    await refreshPublic(); await refreshUserScoped();
    return res.item;
  }
  async function createInterest(payload){
    const res = await api('/api/investments/interests', {method:'POST', body: JSON.stringify(payload)});
    await refreshUserScoped();
    return res.item;
  }
  async function createProduct(payload){
    const res = await api('/api/products', {method:'POST', body: JSON.stringify(payload)});
    await refreshPublic(); await refreshUserScoped();
    return res.item;
  }
  async function placeOrder(payload){
    const res = await api('/api/orders', {method:'POST', body: JSON.stringify(payload)});
    await refreshPublic(); await refreshUserScoped();
    return res;
  }
  async function createReview(payload){
    const res = await api('/api/reviews', {method:'POST', body: JSON.stringify(payload)});
    await refreshPublic();
    return res.item;
  }
  async function createCook(payload){
    const res = await api('/api/cooks', {method:'POST', body: JSON.stringify(payload)});
    await refreshPublic(); await refreshUserScoped();
    return res.item;
  }
  async function createFoodItem(payload){
    const res = await api('/api/food-items', {method:'POST', body: JSON.stringify(payload)});
    await refreshPublic(); await refreshUserScoped();
    return res.item;
  }
  async function createFoodOrder(payload){
    const res = await api('/api/food-orders', {method:'POST', body: JSON.stringify(payload)});
    await refreshUserScoped();
    return res;
  }
  async function createSkill(payload){
    const res = await api('/api/skills', {method:'POST', body: JSON.stringify(payload)});
    await refreshPublic(); await refreshUserScoped();
    return res.item;
  }
  async function createSkillRequest(payload){
    const res = await api('/api/skill-requests', {method:'POST', body: JSON.stringify(payload)});
    await refreshUserScoped();
    return res;
  }
  async function submitContact(payload){
    const res = await api('/api/contact', {method:'POST', body: JSON.stringify(payload)});
    return res;
  }
  async function fetchOrderTracking(){
    const d = await api('/api/orders/tracking');
    return (d.items||[]).map(normalizeOrder);
  }
  async function updateOrderStatus(orderId, status, note=''){
    return await api(`/api/orders/${encodeURIComponent(orderId)}/status`, {method:'PUT', body: JSON.stringify({status, note})});
  }
  async function fetchInterests(){
    const d = await api('/api/investments/interests');
    return (d.items||[]).map(normalizeInterest);
  }
  async function updateInterestStatus(interestId, status, note=''){
    return await api(`/api/investments/interests/${encodeURIComponent(interestId)}/status`, {method:'PUT', body: JSON.stringify({status, note})});
  }
  async function fetchDashboard(){
    const d = await api('/api/dashboard');
    cache._dashboard = normalizeDashboard(d);
    if (d.user) setSessionUser(d.user);
    return cache._dashboard;
  }
  async function fetchAdmin(){
    const d = await api('/api/admin/overview');
    // normalize shapes a bit
    d.businesses = (d.businesses||[]).map(normalizeBiz);
    d.products = (d.products||[]).map(normalizeProduct);
    d.skills = (d.skills||[]).map(normalizeSkill);
    d.foodItems = (d.foodItems||[]).map(normalizeFood);
    d.messages = (d.messages||[]);
    d.users = (d.users||[]).map(normalizeUser);
    return d;
  }
  async function adminDeleteUser(id){ await api('/api/admin/users/'+id, {method:'DELETE'}); }
  async function adminDeleteListing(kind, id){ await api(`/api/admin/listings/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, {method:'DELETE'}); }
  async function adminResolveMessage(id){ await api('/api/admin/messages/'+id, {method:'PUT', body: JSON.stringify({status:'resolved'})}); }

  return { // compat
    get,set,save,uid,today,nowISO,fmtPKR,escapeHTML,placeholder,avatarFor,
    currentUser,login,logout,register,updateUser,
    byId,add,remove,update,
    getCart,addToCart,setCartQty,clearCart,avgRating,
    // real
    api, bootstrap, refreshPublic, refreshUserScoped, fetchDashboard, fetchAdmin,
    fetchOrderTracking, updateOrderStatus, fetchInterests, updateInterestStatus,
    createBusiness, createInterest, createProduct, placeOrder, createReview,
    createCook, createFoodItem, createFoodOrder, createSkill, createSkillRequest,
    submitContact, adminDeleteUser, adminDeleteListing, adminResolveMessage,
    getToken, _cache: cache
  };
})();
