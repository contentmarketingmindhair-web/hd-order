(() => {
'use strict';
const $ = id => document.getElementById(id);
const fmt = n => Number(n).toLocaleString('th-TH');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state = { admin:'', channel:'', qty:{}, editId:'' };
let CFG = { admins:[], channels:[], products:[] };
let lastResults = [];
const PIN_KEY = 'hd_me_pin';
// ย้าย PIN ค่าคอมเดิม (ถ้ามี) มาเป็น PIN เข้าระบบ
if (!localStorage.getItem(PIN_KEY) && localStorage.getItem('hd_comm_pin')) localStorage.setItem(PIN_KEY, localStorage.getItem('hd_comm_pin'));
localStorage.removeItem('hd_comm_pin');
let ME = null;
// ---------- แคชในเครื่อง (ให้เปิดเว็บ/ค้นหาได้ทันที) ----------
const CKEY = 'hd_cfg', OKEY = 'hd_orders';
function clearLocal(){ localStorage.removeItem(CKEY); localStorage.removeItem(OKEY); localStorage.removeItem('hd_comm_cache'); localStorage.removeItem('hd_hist'); ORDERS = null; HIST = null; COMM = {}; }
let ORDERS = null;
try { const c = JSON.parse(localStorage.getItem(OKEY) || 'null'); if (Array.isArray(c)) ORDERS = c; } catch(e) {}
function saveOrdersLocal(){ try { localStorage.setItem(OKEY, JSON.stringify(ORDERS)); } catch(e) {} }
let ordersLoading = null;
function refreshOrders(){
  if (ordersLoading) return ordersLoading;
  ordersLoading = api('allOrders')
    .then(list => { ORDERS = list; saveOrdersLocal(); onOrdersUpdated(); return list; })
    .catch(() => null)
    .finally(() => { ordersLoading = null; });
  return ordersLoading;
}
function localSearch(q){
  q = q.trim().toLowerCase();
  const qd = q.replace(/\D/g,''), qt = q.toUpperCase().replace(/[^0-9A-Z\-]/g,'');
  return ORDERS.filter(o => String(o.name).toLowerCase().indexOf(q) >= 0
    || (qd.length >= 3 && String(o.phone).replace(/\D/g,'').indexOf(qd) >= 0)
    || (qt.length >= 4 && o.tracking && String(o.tracking).toUpperCase().indexOf(qt) >= 0)).slice(0, 50);
}
function findOrders(q){ return ORDERS ? Promise.resolve(localSearch(q)) : api('searchOrders', q); }
function onOrdersUpdated(){
  if (!$('ordersView').classList.contains('hide')) renderOrders();
  if (!$('dashView').classList.contains('hide')) renderDash();
  if (sheetOrder && ORDERS) { const n = ORDERS.find(x => x.id === sheetOrder.id); if (n && JSON.stringify(n) !== JSON.stringify(sheetOrder)) { const st = $('sheetBody').scrollTop; openSheet(n); $('sheetBody').scrollTop = st; } }
  // ถ้ากำลังดูผลค้นหาอยู่ ให้แสดงข้อมูลล่าสุดเอง
  if (!$('searchView').classList.contains('hide') && $('results').dataset.q && $('results').dataset.q === $('q').value.trim()) doSearch(true);
}
function upsertLocal(o){
  if (!ORDERS) return;
  const i = ORDERS.findIndex(x => x.id === o.id);
  if (i >= 0) ORDERS[i] = Object.assign({}, ORDERS[i], o); else ORDERS.unshift(o);
  saveOrdersLocal();
}

// ---------- API ----------
async function api(action, ...args){
  const res = await fetch(window.HD_API_URL, {
    method:'POST',
    headers:{'Content-Type':'text/plain;charset=utf-8'}, // ไม่ให้เกิด CORS preflight
    body: JSON.stringify({ action, args, pin: localStorage.getItem(PIN_KEY) || '' })
  });
  const out = await res.json();
  if (!out.ok) {
    if (/PIN/i.test(out.error || '')) showGate(out.error);
    throw new Error(out.error || 'เกิดข้อผิดพลาด');
  }
  return out.data;
}

// ---------- PIN gate ----------
function showGate(msg){
  $('gate').classList.remove('hide');
  if (msg) { $('pinErr').textContent = /ทีม|หลายครั้ง/.test(msg) ? msg : 'รหัส PIN ไม่ถูกต้อง'; $('pinErr').style.display='block'; }
  setTimeout(()=>$('pin').focus(), 50);
}
async function submitPin(){
  const p = $('pin').value.trim(); if (!p) return;
  clearLocal(); localStorage.setItem(PIN_KEY, p); $('pin').value = '';
  $('pinBtn').disabled = true; $('pinBtn').textContent = 'กำลังตรวจสอบ...';
  try { await boot(); $('gate').classList.add('hide'); $('pinErr').style.display='none'; }
  catch(e){ /* showGate handles message */ }
  finally { $('pinBtn').disabled = false; $('pinBtn').textContent = 'เข้าใช้งาน'; }
}

// ---------- Toast ----------
function toast(msg, kind){
  const t = $('toast'); t.textContent = msg; t.className = 'toast show ' + (kind || '');
  clearTimeout(t._h); t._h = setTimeout(() => t.className = 'toast', 2800);
}

// ---------- Chips ----------
const ICON = {
  Facebook:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4h-3V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>',
  LINE:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.5 2 2 5.6 2 10.1c0 4 3.6 7.4 8.4 8 .3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5s5.9-3.5 8-6c1.5-1.6 2.2-3.2 2.2-4.9C22 5.6 17.5 2 12 2z"/></svg>'
};
function buildChips(boxId, list, key, cls, inner){
  const box = $(boxId); box.innerHTML = '';
  list.forEach(v => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip ' + (cls ? cls(v) : '');
    b.innerHTML = inner ? inner(v) : esc(v); b.dataset.v = v;
    b.onclick = () => { if (key === 'admin' && ME && ME.role === 'admin') return; state[key] = v; refreshChips(boxId, key); if (key === 'admin') { localStorage.setItem('hd_admin', v); hello(); } };
    box.appendChild(b);
  });
}
const AV = v => '<span class="av">'+esc(v.replace(/^[เแโใไ]/,'').charAt(0))+'</span>'+esc(v);
// แอดมิน: เห็นแค่ชื่อเดียว (ชื่อตัวเองตอนสร้าง / ชื่อเจ้าของออเดอร์ตอนแก้ไข) ; เจ้าของ/HR เลือกได้ทุกชื่อ
function setAdminChips(name){
  const own = ME && ME.role === 'admin';
  buildChips('admins', own ? [name || ME.who] : CFG.admins, 'admin', null, AV);
  if (own) state.admin = name || ME.who;
  refreshChips('admins','admin');
}
function refreshChips(boxId, key){ [...$(boxId).children].forEach(b => b.classList.toggle('on', b.dataset.v === state[key])); }
function hello(){
  if (!ME) { $('hello').textContent = ''; return; }
  $('hello').textContent = ME.role === 'admin' ? 'แอดมิน' + ME.who : ME.who + ' · ดูได้ทุกคน';
}

// ---------- Thai calendar (พ.ศ.) ----------
const TH_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const TH_D = ['อา','จ','อ','พ','พฤ','ศ','ส'];
const TH_DAY = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
const pad2 = n => String(n).padStart(2,'0');
const todayStr = () => { const d = new Date(); return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate()); };
let calY, calM;
function setDate(v){
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) v = todayStr();
  $('date').value = v;
  const [y,m,d] = v.split('-').map(Number);
  $('dateText').textContent = 'วัน' + TH_DAY[new Date(y,m-1,d).getDay()] + 'ที่ ' + d + ' ' + TH_M[m-1] + ' ' + (y+543);
}
function openCal(e){
  e.stopPropagation();
  const c = $('cal');
  if (!c.classList.contains('hide')) { c.classList.add('hide'); return; }
  const [y,m] = $('date').value.split('-').map(Number); calY = y; calM = m-1; renderCal(); c.classList.remove('hide');
}
function renderCal(){
  const sel = $('date').value, today = todayStr();
  const first = new Date(calY,calM,1).getDay(), days = new Date(calY,calM+1,0).getDate();
  let h = '<div class="cal-h"><button type="button" data-nav="-1">‹</button><b>'+TH_M[calM]+' '+(calY+543)+'</b><button type="button" data-nav="1">›</button></div><div class="cal-g">';
  h += TH_D.map(d => '<span class="cal-w">'+d+'</span>').join('');
  for (let i=0;i<first;i++) h += '<span></span>';
  for (let d=1; d<=days; d++){
    const v = calY+'-'+pad2(calM+1)+'-'+pad2(d);
    h += '<button type="button" class="cal-d'+(v===sel?' on':'')+(v===today?' today':'')+'" data-v="'+v+'">'+d+'</button>';
  }
  h += '</div><div class="cal-f"><button type="button" data-v="'+today+'">วันนี้</button></div>';
  $('cal').innerHTML = h;
}
$('cal').addEventListener('click', e => {
  e.stopPropagation();
  const nav = e.target.closest('[data-nav]');
  if (nav) { calM += +nav.dataset.nav; if (calM<0){calM=11;calY--;} if (calM>11){calM=0;calY++;} renderCal(); return; }
  const b = e.target.closest('[data-v]'); if (b) { setDate(b.dataset.v); $('cal').classList.add('hide'); }
});

// ---------- Products ----------
function bottleCls(n){ return n.includes('เขียว') ? 'g' : n.includes('ชมพู') ? 'p' : 'y'; }
function sizeLabel(n){ const m = n.match(/\d+/); let s = m ? m[0]+'L' : ''; if (n.includes('ลัง')) s += '<br>ลัง'; return s; }
function buildProducts(){
  const box = $('products'); box.innerHTML = '';
  CFG.products.forEach(p => {
    state.qty[p.id] = 0;
    const row = document.createElement('div'); row.className = 'prod'; row.id = 'row_'+p.id;
    row.innerHTML =
      '<input type="checkbox" class="ck" id="ck_'+p.id+'">'+
      '<label class="bottle '+bottleCls(p.name)+'" for="ck_'+p.id+'">'+sizeLabel(p.name)+'</label>'+
      '<label class="info" for="ck_'+p.id+'"><div class="nm">'+esc(p.name)+'</div>'+
        '<div class="pr">'+fmt(p.price)+' บาท <span class="sub" id="sub_'+p.id+'"></span></div></label>'+
      '<div class="step"><button type="button" aria-label="ลด">−</button>'+
        '<input type="number" inputmode="numeric" min="0" value="0" id="q_'+p.id+'">'+
        '<button type="button" class="plus" aria-label="เพิ่ม">+</button></div>';
    box.appendChild(row);
    const ck = row.querySelector('.ck'), inp = row.querySelector('input[type=number]');
    const [minus, plus] = row.querySelectorAll('.step button');
    ck.onchange = () => setQty(p.id, ck.checked ? Math.max(1, state.qty[p.id]) : 0);
    minus.onclick = () => setQty(p.id, state.qty[p.id]-1);
    plus.onclick = () => setQty(p.id, state.qty[p.id]+1);
    inp.oninput = () => setQty(p.id, inp.value, true);
    inp.onfocus = () => inp.select();
    inp.onblur = () => { inp.value = state.qty[p.id]; };
  });
}
function setQty(id, v, typing){
  let n = Math.floor(Number(v)); if (!isFinite(n) || n < 0) n = 0; if (n > 99999) n = 99999;
  state.qty[id] = n;
  if (!typing) $('q_'+id).value = n;
  $('ck_'+id).checked = n > 0;
  $('row_'+id).classList.toggle('sel', n > 0);
  const p = CFG.products.find(x => x.id === id);
  $('sub_'+id).textContent = n > 0 ? '· รวม '+fmt(n*p.price)+' บาท' : '';
  updateTotal();
}
function discVal(){ return Number($('discount').value.replace(/\D/g,'')) || 0; }
function updateTotal(){
  let t = 0, items = 0, kinds = 0;
  CFG.products.forEach(p => { const q = state.qty[p.id] || 0; t += q*p.price; items += q; if (q) kinds++; });
  const d = discVal(), over = d > t && t > 0, net = Math.max(0, t - d);
  $('subTotal').textContent = fmt(t) + ' บาท';
  $('netTotal').textContent = fmt(net) + ' บาท';
  $('discErr').style.display = over ? 'block' : 'none';
  const b = $('total'); if (b.textContent !== fmt(net)) { b.classList.add('bump'); setTimeout(()=>b.classList.remove('bump'), 180); }
  b.textContent = fmt(net);
  $('count').textContent = items ? kinds+' รายการ · '+fmt(items)+' ชิ้น' + (d ? ' · ลด '+fmt(d)+' ฿' : '') : 'ยังไม่ได้เลือกสินค้า';
}
$('discount').addEventListener('input', e => { const v = e.target.value.replace(/\D/g,'').replace(/^0+(?=\d)/,''); if (v !== e.target.value) e.target.value = v; updateTotal(); });
$('discount').addEventListener('keydown', e => { if (e.key.length === 1 && !/\d/.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault(); });

// ---------- Form ----------
const cleanPhone = () => $('phone').value.replace(/\D/g,'');
function resetForm(){
  setDate(todayStr());
  $('name').value = ''; $('phone').value = ''; $('address').value = ''; $('phoneErr').style.display = 'none';
  state.channel = ''; refreshChips('channels','channel');
  $('discount').value = '';
  CFG.products.forEach(p => setQty(p.id, 0));
  if (ME && ME.role === 'admin') setAdminChips(ME.who);
  state.editId = ''; state.editOrder = null; $('editBanner').classList.remove('show'); $('ordX').classList.add('hide'); $('cxCard').classList.add('hide');
  $('saveBtn').textContent = 'บันทึก';
}
async function save(){
  const ph = cleanPhone();
  const data = { by: ME ? ME.who : state.admin, id: state.editId, date: $('date').value, admin: state.admin, name: $('name').value.trim(),
    phone: ph, address: $('address').value.trim(), channel: state.channel, qty: state.qty, discount: discVal() };
  if (!data.admin) return toast('กรุณาเลือกชื่อแอดมิน','bad');
  if (!data.date) return toast('กรุณาเลือกวันที่รับออเดอร์','bad');
  if (!data.name){ $('name').focus(); return toast('กรุณากรอกชื่อลูกค้า','bad'); }
  if (!/^0\d{8,9}$/.test(ph)){ $('phoneErr').style.display='block'; $('phone').focus(); return toast('เบอร์โทรไม่ถูกต้อง','bad'); }
  if (!data.channel) return toast('กรุณาเลือกช่องทาง Facebook หรือ LINE','bad');
  if (!Object.values(state.qty).some(q => q > 0)) return toast('กรุณาเลือกสินค้าอย่างน้อย 1 รายการ','bad');
  if ($('discErr').style.display === 'block'){ $('discount').focus(); return toast('ส่วนลดต้องไม่เกินยอดรวมสินค้า','bad'); }

  const btn = $('saveBtn'); btn.disabled = true; btn.textContent = 'กำลังบันทึก...';
  try {
    const r = await api('saveOrder', data);
    const prev = (ORDERS || []).find(x => x.id === r.id) || {};
    upsertLocal({ id: r.id, date: data.date, dateText: data.date.split('-').reverse().join('/'), admin: data.admin, name: data.name,
      phone: data.phone, address: data.address, channel: data.channel, qty: Object.assign({}, data.qty),
      items: CFG.products.filter(p => data.qty[p.id] > 0).map(p => p.name + ' x' + data.qty[p.id]).join(', '),
      discount: data.discount, total: r.total, tracking: prev.tracking || '', status: prev.status || 'รอจัดส่ง',
      shipDate: prev.shipDate || '', returnDate: prev.returnDate || '', returnNote: prev.returnNote || '' });
    refreshOrders(); fetchHistory().catch(() => {});
    toast((r.updated ? 'แก้ไขแล้ว ' : 'บันทึกแล้ว ') + r.id + ' · ' + fmt(r.total) + ' บาท', 'ok');
    resetForm(); window.scrollTo({ top:0, behavior:'smooth' });
    if (r.updated && $('q').value.trim()) { showTab('search'); doSearch(); }
  } catch(e) {
    btn.textContent = state.editId ? 'บันทึกการแก้ไข' : 'บันทึก';
    toast(e.message || 'บันทึกไม่สำเร็จ', 'bad');
  } finally { btn.disabled = false; }
}

// ---------- Search ----------
function hl(text, q){
  const s = String(text == null ? '' : text); const i = q ? s.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return esc(s);
  return esc(s.slice(0,i)) + '<mark>' + esc(s.slice(i,i+q.length)) + '</mark>' + esc(s.slice(i+q.length));
}
// ---------- คัดลอกเลขพัสดุส่งลูกค้า ----------
function trackText(o){ const t = String(o.tracking||'').split(',').filter(Boolean); return t.length ? 'เลขพัสดุคือ\n' + t.join('\n') : ''; }
function copyBtn(o){ return o.tracking ? '<button type="button" class="cpy" data-cpy="'+esc(o.id)+'">📋 คัดลอกเลขพัสดุส่งลูกค้า</button>' : ''; }
async function copyText(txt){
  try { await navigator.clipboard.writeText(txt); }
  catch(e) { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  toast('คัดลอกแล้ว วางในแชทลูกค้าได้เลย', 'ok');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cpy]'); if (!b) return;
  e.stopPropagation();
  const o = lastResults.find(x => x.id === b.dataset.cpy) || (state.editOrder && state.editOrder.id === b.dataset.cpy ? state.editOrder : null);
  if (o) copyText(trackText(o));
}, true);
function statusTag(o){
  if (!o.status) return '';
  const cls = o.status === 'จัดส่งแล้ว' ? 'st-ship' : o.status === 'ตีกลับ' ? 'st-ret' : o.status === 'ยกเลิก' ? 'st-cx' : 'st-wait';
  return '<span class="tag '+cls+'">'+esc(o.status)+'</span>'+(o.tracking ? '<span class="tag trk">📦 '+esc(o.tracking.split(',').join(' · '))+(o.tracking.indexOf(',')>0 ? ' ('+o.tracking.split(',').length+' กล่อง)' : '')+'</span>' : '');
}
async function doSearch(silent){
  const q = $('q').value.trim();
  if (!q) { if (silent !== true) toast('พิมพ์ชื่อหรือเบอร์โทรก่อนค้นหา','bad'); return; }
  if (silent !== true) { closeSugg(); if (!ORDERS) $('results').innerHTML = '<div class="empty">กำลังค้นหา...</div>'; }
  $('results').dataset.q = q;
  try {
    const list = await findOrders(q); lastResults = list;
    if (!list.length) { $('results').innerHTML = '<div class="empty">ไม่พบออเดอร์ที่ตรงกับ "'+esc(q)+'"</div>'; return; }
    $('results').innerHTML = '<div class="hint">พบ '+list.length+' รายการ (ล่าสุดอยู่บน) · แตะเพื่อแก้ไข</div>' + list.map((o,i) =>
      '<div class="res'+(o.status==='ยกเลิก'?' cx':'')+'" data-i="'+i+'">'+
        '<div class="top"><div class="nm">'+esc(o.name)+'</div><div class="amt">'+fmt(o.total)+' ฿</div></div>'+
        '<div class="meta"><span class="tag">📞 '+esc(o.phone)+'</span><span class="tag">📅 '+esc(o.dateText)+'</span>'+
          '<span class="tag '+(o.channel==='Facebook'?'fb':'line')+'">'+esc(o.channel)+'</span><span class="tag">แอดมิน '+esc(o.admin)+'</span>'+statusTag(o)+'</div>'+
        (o.address ? '<div class="it">📍 '+esc(o.address)+'</div>' : '')+
        '<div class="it">'+esc(o.items)+'</div>'+copyBtn(o)+
        '<div class="edit"><span>'+esc(o.id)+'</span><b>แก้ไข ›</b></div>'+
      '</div>').join('');
  } catch(e) { $('results').innerHTML = '<div class="empty">ค้นหาไม่สำเร็จ: '+esc(e.message)+'</div>'; }
}
$('results').addEventListener('click', e => { const r = e.target.closest('.res'); if (r) loadForEdit(+r.dataset.i); });

let sugT = 0, sugSeq = 0;
function closeSugg(){ clearTimeout(sugT); sugSeq++; $('sugg').classList.add('hide'); }
async function suggest(){
  const q = $('q').value.trim(), box = $('sugg'), qd = q.replace(/\D/g,'');
  if (!q || (/^[\d\s-]+$/.test(q) && qd.length < 3)) { closeSugg(); return; }
  const my = ++sugSeq;
  if (!ORDERS) box.innerHTML = '<div class="sugg-e">กำลังค้นหา...</div>'; box.classList.remove('hide');
  try {
    const list = await findOrders(q);
    if (my !== sugSeq) return;
    lastResults = list;
    if (!list.length) { box.innerHTML = '<div class="sugg-e">ไม่พบรายการที่ใกล้เคียง</div>'; return; }
    box.innerHTML = list.slice(0,20).map((o,i) =>
      '<div class="sugg-i" data-i="'+i+'"><b>'+hl(o.name,q)+'</b> · '+(qd.length>=3 ? hl(o.phone,qd) : esc(o.phone))+
      '<small>'+esc(o.dateText)+' · '+esc(o.items)+' · '+fmt(o.total)+' ฿</small></div>').join('');
  } catch(e) { if (my === sugSeq) box.classList.add('hide'); }
}
$('q').addEventListener('input', () => { clearTimeout(sugT); sugT = setTimeout(suggest, ORDERS ? 80 : 300); });
$('q').addEventListener('click', e => e.stopPropagation());
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
$('sugg').addEventListener('click', e => { e.stopPropagation(); const it = e.target.closest('.sugg-i'); if (it) { closeSugg(); loadForEdit(+it.dataset.i); } });

function loadForEdit(i){
  const o = lastResults[i]; if (!o) return;
  state.editId = o.id; setDate(o.date);
  state.admin = o.admin; setAdminChips(o.admin);
  $('name').value = o.name; $('phone').value = o.phone; $('address').value = o.address || ''; $('phoneErr').style.display = 'none';
  state.channel = o.channel; refreshChips('channels','channel');
  $('discount').value = o.discount ? String(o.discount) : '';
  CFG.products.forEach(p => setQty(p.id, (o.qty || {})[p.id] || 0));
  $('editId').textContent = o.id + (ME && ME.who !== o.admin ? ' (ออเดอร์ของแอดมิน' + o.admin + ' · การแก้ไขจะถูกบันทึกในประวัติ)' : ''); $('editBanner').classList.add('show');
  $('saveBtn').textContent = 'บันทึกการแก้ไข';
  state.editOrder = o; renderOrdX(); loadOrdHist(o.id);
  showTab('form'); window.scrollTo({ top:0 });
}

// ---------- ยกเลิก / กู้คืนออเดอร์ ----------
function renderOrdX(){
  const o = state.editOrder; if (!o) return;
  const cx = o.status === 'ยกเลิก';
  $('ordX').classList.remove('hide');
  $('ordXSt').innerHTML = 'สถานะ: ' + statusTag(o) + (cx && o.returnNote ? ' <small>(' + esc(o.returnNote) + ')</small>' : '') + copyBtn(o);
  $('cxCard').classList.remove('hide');
  $('cxBtn').classList.toggle('hide', cx || o.status === 'จัดส่งแล้ว');
  $('rsBtn').classList.toggle('hide', !cx);
  $('cxCard').querySelector('b').textContent = cx ? 'ออเดอร์นี้ถูกยกเลิกแล้ว' : o.status === 'จัดส่งแล้ว' ? 'ออเดอร์นี้จัดส่งแล้ว' : 'ลูกค้ายกเลิกออเดอร์นี้?';
  $('cxCardTxt').textContent = cx ? ('เหตุผล: ' + (o.returnNote || '-') + ' · กดกู้คืนถ้ายกเลิกผิด')
    : o.status === 'จัดส่งแล้ว' ? 'ยกเลิกไม่ได้ ถ้าลูกค้าไม่รับของ ให้ฝ่ายโลจิสบันทึกเป็น "ตีกลับ"'
    : 'กดปุ่มนี้ แล้วใส่เหตุผลได้ถ้ามี ออเดอร์จะไม่ถูกส่งของและไม่นับค่าคอม (กู้คืนได้ภายหลัง)';
}
function histRow(h, withName){
  const k = h.action === 'สร้าง' ? 'a-new' : h.action === 'แก้ไข' ? 'a-edit' : h.action === 'ยกเลิก' ? 'a-cx' : 'a-rs';
  return '<div class="hi"><span class="ac '+k+'">'+esc(h.action)+'</span><div class="bd">'+
    (withName ? '<b>'+esc(h.name)+'</b> · '+fmt(h.total)+' ฿ · ' : '')+'โดย '+esc(h.by || '-')+
    '<small>'+(withName ? esc(h.id)+(h.detail ? ' · ' : '') : '')+esc(h.detail)+'</small></div><span class="tm">'+esc(h.time)+'</span></div>';
}
async function loadOrdHist(id){
  $('ordHist').innerHTML = '';
  try {
    const list = await api('listHistory', 20, id);
    if (state.editId !== id) return;
    $('ordHist').innerHTML = list.length ? list.map(h => histRow(h, false)).join('') : '<div class="hint">ออเดอร์นี้ยังไม่เคยถูกแก้ไขหรือยกเลิก</div>';
  } catch(e) {}
}
let HIST = null;
try { HIST = JSON.parse(localStorage.getItem('hd_hist') || 'null'); } catch(e) {}
function renderHistory(){
  if (!HIST) return;
  $('histList').innerHTML = HIST.length ? HIST.map(h => histRow(h, true)).join('') : '<div class="empty">ยังไม่มีการแก้ไขหรือยกเลิกออเดอร์</div>';
}
function fetchHistory(){
  return api('listHistory', 50).then(list => {
    HIST = list; try { localStorage.setItem('hd_hist', JSON.stringify(list)); } catch(e) {}
    if (!$('searchView').classList.contains('hide')) renderHistory();
    return list;
  });
}
async function loadHistory(){
  if (HIST) renderHistory(); else $('histList').innerHTML = '<div class="empty">กำลังโหลด...</div>';
  try { await fetchHistory(); renderHistory(); }
  catch(e) { if (!HIST) $('histList').innerHTML = '<div class="empty">โหลดประวัติไม่สำเร็จ: '+esc(e.message)+'</div>'; }
}
$('histRef').onclick = () => loadHistory();
$('cxQuick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('cxReason').value = b.textContent; $('cxErr').style.display = 'none'; } });
$('cxReason').addEventListener('input', () => { $('cxErr').style.display = 'none'; });
$('cxBtn').onclick = () => { $('cxId').textContent = state.editId; $('cxReason').value = ''; $('cxErr').style.display = 'none'; $('cxModal').classList.remove('hide'); setTimeout(() => $('cxReason').focus(), 50); };
$('cxNo').onclick = () => $('cxModal').classList.add('hide');
$('cxModal').addEventListener('click', e => { if (e.target === $('cxModal')) $('cxModal').classList.add('hide'); });
$('cxYes').onclick = async () => {
  const reason = $('cxReason').value.trim();
  const b = $('cxYes'), id = state.editId; b.disabled = true; b.textContent = 'กำลังยกเลิก...';
  try {
    await api('cancelOrder', id, ME ? ME.who : '', $('cxReason').value.trim());
    state.editOrder.status = 'ยกเลิก'; state.editOrder.returnNote = $('cxReason').value.trim(); upsertLocal({ id: id, status: 'ยกเลิก', returnNote: state.editOrder.returnNote }); refreshOrders(); fetchHistory().catch(() => {});
    $('cxModal').classList.add('hide'); renderOrdX(); loadOrdHist(id);
    toast('ยกเลิกออเดอร์ ' + id + ' แล้ว', 'ok');
  } catch(e) { toast(e.message, 'bad'); }
  finally { b.disabled = false; b.textContent = 'ยืนยันยกเลิกออเดอร์'; }
};
$('rsBtn').onclick = async () => {
  const b = $('rsBtn'), id = state.editId; b.disabled = true;
  try {
    await api('restoreOrder', id, ME ? ME.who : '');
    state.editOrder.status = 'รอจัดส่ง'; state.editOrder.returnNote = ''; upsertLocal({ id: id, status: 'รอจัดส่ง', returnNote: '' }); refreshOrders(); fetchHistory().catch(() => {});
    renderOrdX(); loadOrdHist(id); toast('กู้คืนออเดอร์ ' + id + ' แล้ว', 'ok');
  } catch(e) { toast(e.message, 'bad'); }
  finally { b.disabled = false; }
};

// ---------- Tabs ----------
const VIEWS = { form: 'formView', orders: 'ordersView', search: 'searchView', comm: 'commView', dash: 'dashView' };
function placePill(){
  const tabs = [...document.querySelectorAll('.tabs .tab')].filter(b => !b.classList.contains('hide'));
  const i = Math.max(0, tabs.findIndex(b => b.classList.contains('on')));
  $('pill').style.width = 'calc((100% - 8px) / ' + tabs.length + ')';
  $('pill').style.transform = 'translateX(' + (i * 100) + '%)';
}
function showTab(t){
  if ($('tab_' + t) && $('tab_' + t).classList.contains('hide')) t = 'form';
  Object.keys(VIEWS).forEach(k => { $(VIEWS[k]).classList.toggle('hide', k !== t); });
  document.querySelectorAll('.tabs .tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $('bar').classList.toggle('hide', t !== 'form');
  placePill();
  if (t === 'search') { setTimeout(() => $('q').focus(), 50); loadHistory(); }
  if (t === 'comm') commOpen();
  if (t === 'orders') ordersOpen();
  if (t === 'dash') dashOpen();
}

// ---------- แดชบอร์ด (เฉพาะเจ้าของ / หัวหน้าฝ่าย) ----------
const DASH_WHO = ['เจ้าของ', 'Head ฝ่าย'];
const canDash = () => !!(ME && ME.role !== 'admin' && DASH_WHO.indexOf(ME.who) >= 0);
const DB = { y: new Date().getFullYear(), m: new Date().getMonth() };
const RATE = 0.04;
function dashStats(y, m){
  const month = y + '-' + String(m + 1).padStart(2, '0');
  const all = (ORDERS || []).filter(o => String(o.date).slice(0, 7) === month);
  const live = all.filter(o => o.status !== 'ยกเลิก');
  const S = { month, all, live, n: live.length, sales: 0, ship: 0, shipN: 0, ret: 0, retN: 0, wait: 0, waitN: 0, cx: all.length - live.length, disc: 0 };
  live.forEach(o => {
    const t = Number(o.total) || 0; S.sales += t; S.disc += Number(o.discount) || 0;
    if (o.status === 'จัดส่งแล้ว') { S.ship += t; S.shipN++; }
    else if (o.status === 'ตีกลับ') { S.ret += t; S.retN++; }
    else { S.wait += t; S.waitN++; }
  });
  S.aov = S.n ? S.sales / S.n : 0;
  S.retRate = (S.shipN + S.retN) ? S.retN / (S.shipN + S.retN) : 0;
  S.com = S.ship * RATE;
  const ph = {}; live.forEach(o => { const p = String(o.phone).replace(/\D/g, ''); ph[p] = (ph[p] || 0) + 1; });
  S.cust = Object.keys(ph).length;
  return S;
}
function delta(cur, prev, invert, pct){
  if (!prev) return '';
  const d = pct ? (cur - prev) * 100 : (cur - prev) / prev * 100;
  if (!isFinite(d) || Math.abs(d) < 0.05) return '<span class="dl eq">เท่าเดิม</span>';
  const up = d > 0, good = invert ? !up : up;
  return '<span class="dl ' + (good ? 'up' : 'dn') + '">' + (up ? '▲' : '▼') + ' ' + Math.abs(d).toFixed(pct ? 1 : 0) + (pct ? ' จุด' : '%') + '</span>';
}
function dashOpen(){ renderDash(); if (!ORDERS) refreshOrders(); }
function renderDash(){
  $('dbLabel').textContent = TH_MF[DB.m] + ' ' + (DB.y + 543);
  if (!ORDERS) { $('dashBody').innerHTML = '<div class="empty">กำลังโหลดข้อมูล...</div>'; return; }
  const S = dashStats(DB.y, DB.m), pv = new Date(DB.y, DB.m - 1, 1), P = dashStats(pv.getFullYear(), pv.getMonth());
  const pct = x => (x * 100).toFixed(1) + '%';
  const vsTxt = 'เทียบ ' + TH_MF[pv.getMonth()];
  if (!S.all.length) { $('dashBody').innerHTML = '<div class="empty">ยังไม่มีออเดอร์ในเดือนนี้</div>'; return; }
  // ยอดรายวัน
  const days = new Date(DB.y, DB.m + 1, 0).getDate(), daily = Array(days).fill(0), dailyN = Array(days).fill(0);
  S.live.forEach(o => { const d = Number(String(o.date).slice(8, 10)) - 1; if (d >= 0 && d < days) { daily[d] += Number(o.total) || 0; dailyN[d]++; } });
  const mx = Math.max(1, ...daily), W = 100 / days;
  const today = new Date(); const isCur = today.getFullYear() === DB.y && today.getMonth() === DB.m;
  const bars = daily.map((v, i) => '<div class="db-col' + (isCur && i === today.getDate() - 1 ? ' today' : '') + '" data-tip="' + (i + 1) + ' ' + TH_MF[DB.m].slice(0, 3) + '. · ' + fmt(v) + ' บาท · ' + dailyN[i] + ' ออเดอร์">' +
    '<i style="height:' + (v ? Math.max(3, v / mx * 100) : 0) + '%"></i></div>').join('');
  const best = daily.indexOf(Math.max(...daily));
  // แยกตามแอดมิน
  const byA = {}; CFG.admins.forEach(a => byA[a] = { a, n: 0, sales: 0, ship: 0, shipN: 0, retN: 0 });
  S.live.forEach(o => { const r = byA[o.admin] || (byA[o.admin] = { a: o.admin, n: 0, sales: 0, ship: 0, shipN: 0, retN: 0 });
    r.n++; r.sales += Number(o.total) || 0; if (o.status === 'จัดส่งแล้ว') { r.shipN++; r.ship += Number(o.total) || 0; } if (o.status === 'ตีกลับ') r.retN++; });
  const adm = Object.values(byA).filter(r => r.n).sort((a, b) => b.sales - a.sales), amx = Math.max(1, ...adm.map(r => r.sales));
  // ช่องทาง
  const ch = { Facebook: { n: 0, v: 0 }, LINE: { n: 0, v: 0 } };
  S.live.forEach(o => { const c = ch[o.channel] || (ch[o.channel] = { n: 0, v: 0 }); c.n++; c.v += Number(o.total) || 0; });
  const fbP = S.sales ? ch.Facebook.v / S.sales * 100 : 0, lnP = S.sales ? ch.LINE.v / S.sales * 100 : 0;
  // สินค้า
  const prod = CFG.products.map(p => { let q = 0; S.live.forEach(o => q += (o.qty || {})[p.id] || 0); return { name: p.name, q, v: q * p.price }; })
    .filter(x => x.q).sort((a, b) => b.v - a.v);
  const pmx = Math.max(1, ...prod.map(x => x.v));

  $('dashBody').innerHTML =
    '<div class="db-hero"><span>ยอดขายเดือนนี้</span><b>' + fmt(S.sales) + '<small> บาท</small></b>' +
      '<div class="db-hero-s">' + fmt(S.n) + ' ออเดอร์ ' + delta(S.sales, P.sales) + ' <em>' + vsTxt + ' (' + fmt(P.sales) + ' บาท)</em></div></div>' +
    '<div class="db-tiles">' +
      tile('รายได้ที่จัดส่งแล้ว', fmt(S.ship) + ' ฿', S.shipN + ' ออเดอร์ · ' + (S.sales ? Math.round(S.ship / S.sales * 100) : 0) + '% ของยอดขาย', delta(S.ship, P.ship)) +
      tile('รายได้ต่อออเดอร์', fmt(Math.round(S.aov)) + ' ฿', 'เฉลี่ยต่อ 1 ออเดอร์', delta(S.aov, P.aov)) +
      tile('ตีกลับ', fmt(S.ret) + ' ฿', S.retN + ' ออเดอร์ · อัตราตีกลับ ' + pct(S.retRate), delta(S.retRate, P.retRate, true, true), 'warn') +
      tile('รอจัดส่ง', fmt(S.wait) + ' ฿', S.waitN + ' ออเดอร์', '') +
      tile('ส่วนลดที่ให้ไป', fmt(S.disc) + ' ฿', S.sales ? 'คิดเป็น ' + (S.disc / (S.sales + S.disc) * 100).toFixed(1) + '% ของราคาเต็ม' : '', '') +
      tile('ค่าคอมแอดมิน (4%)', fmt(Math.round(S.com)) + ' ฿', 'จากยอดที่จัดส่งแล้ว', '') +
      tile('ลูกค้า', fmt(S.cust) + ' คน', S.n > S.cust ? 'สั่งซ้ำ ' + (S.n - S.cust) + ' ออเดอร์' : 'ไม่มีการสั่งซ้ำ', delta(S.cust, P.cust)) +
      tile('ยกเลิก', fmt(S.cx) + ' ออเดอร์', 'ไม่นับในยอดขาย', '') +
    '</div>' +
    '<div class="card db-card"><div class="db-h"><b>ยอดขายรายวัน</b><small>' + (daily[best] ? 'สูงสุดวันที่ ' + (best + 1) + ' · ' + fmt(daily[best]) + ' บาท' : '') + '</small></div>' +
      '<div class="db-chart"><div class="db-max">' + fmt(mx) + '</div><div class="db-bars" style="--w:' + W + '%">' + bars + '</div></div>' +
      '<div class="db-x"><span>1</span><span>' + Math.ceil(days / 2) + '</span><span>' + days + '</span></div></div>' +
    '<div class="card db-card"><div class="db-h"><b>แยกตามแอดมิน</b><small>เรียงตามยอดขาย</small></div>' +
      adm.map(r => '<div class="db-row"><div class="db-rl"><b>' + esc(r.a) + '</b><small>' + r.n + ' ออเดอร์' + (r.retN ? ' · ตีกลับ ' + r.retN : '') + '</small></div>' +
        '<div class="db-rb"><i style="width:' + (r.sales / amx * 100) + '%"></i></div><div class="db-rv">' + fmt(r.sales) + '</div></div>').join('') + '</div>' +
    '<div class="card db-card"><div class="db-h"><b>ช่องทางการขาย</b><small>สัดส่วนยอดขาย</small></div>' +
      '<div class="db-split"><i class="db-fb" style="width:' + fbP + '%"></i><i class="db-ln" style="width:' + lnP + '%"></i></div>' +
      '<div class="db-leg"><span><i class="db-fb"></i>Facebook <b>' + Math.round(fbP) + '%</b> · ' + fmt(ch.Facebook.v) + ' ฿ · ' + ch.Facebook.n + ' ออเดอร์</span>' +
      '<span><i class="db-ln"></i>LINE <b>' + Math.round(lnP) + '%</b> · ' + fmt(ch.LINE.v) + ' ฿ · ' + ch.LINE.n + ' ออเดอร์</span></div></div>' +
    '<div class="card db-card"><div class="db-h"><b>สินค้าขายดี</b><small>ตามยอดขาย (ราคาเต็มก่อนส่วนลด)</small></div>' +
      prod.map(x => '<div class="db-row"><div class="db-rl"><b>' + esc(x.name) + '</b><small>' + fmt(x.q) + ' ชิ้น</small></div>' +
        '<div class="db-rb"><i style="width:' + (x.v / pmx * 100) + '%"></i></div><div class="db-rv">' + fmt(x.v) + '</div></div>').join('') + '</div>' +
    '<p class="cm-sub">นับตามวันที่รับออเดอร์ · ยอดขาย = ทุกออเดอร์ยกเว้นที่ยกเลิก · อัตราตีกลับ = ตีกลับ ÷ (จัดส่งแล้ว + ตีกลับ) · ลูกค้านับจากเบอร์โทรไม่ซ้ำ</p>';
}
function tile(k, v, sub, d, cls){ return '<div class="card db-t' + (cls ? ' ' + cls : '') + '"><span>' + k + '</span><b>' + v + '</b><small>' + sub + '</small>' + (d ? '<div>' + d + '</div>' : '') + '</div>'; }
$('dbPrev').onclick = () => { DB.m--; if (DB.m < 0) { DB.m = 11; DB.y--; } renderDash(); };
$('dbNext').onclick = () => { DB.m++; if (DB.m > 11) { DB.m = 0; DB.y++; } renderDash(); };
// ทูลทิปกราฟรายวัน (เมาส์ / แตะ)
(() => {
  const tip = document.createElement('div'); tip.className = 'db-tip hide'; document.body.appendChild(tip);
  const show = (el, x, y) => { tip.textContent = el.dataset.tip; tip.classList.remove('hide');
    const w = tip.offsetWidth; tip.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2)) + 'px'; tip.style.top = (y - 44) + 'px';
    document.querySelectorAll('.db-col.on').forEach(c => c.classList.remove('on')); el.classList.add('on'); };
  const hide = () => { tip.classList.add('hide'); document.querySelectorAll('.db-col.on').forEach(c => c.classList.remove('on')); };
  $('dashBody').addEventListener('mousemove', e => { const c = e.target.closest('.db-col'); if (c) show(c, e.clientX, e.clientY); else hide(); });
  $('dashBody').addEventListener('mouseleave', hide);
  $('dashBody').addEventListener('click', e => { const c = e.target.closest('.db-col'); if (c) { const r = c.getBoundingClientRect(); show(c, r.left + r.width / 2, r.top + 20); } else hide(); });
  window.addEventListener('scroll', hide, { passive: true });
})();

// ---------- ออเดอร์ของฉัน (แอดมินเห็นของตัวเอง / เจ้าของเห็นทุกคน) ----------
const OV = { y: new Date().getFullYear(), m: new Date().getMonth(), admin: '', status: '', view: 'grid' };
const OV_ST = [['', 'ทั้งหมด'], ['รอจัดส่ง', 'รอจัดส่ง'], ['จัดส่งแล้ว', 'จัดส่งแล้ว'], ['ตีกลับ', 'ตีกลับ'], ['ยกเลิก', 'ยกเลิก']];
function ovChips(box, list, cur, on){
  $(box).innerHTML = list.map(([v, t]) => '<button type="button" class="oc' + (v === cur ? ' on' : '') + '" data-v="' + esc(v) + '">' + esc(t) + '</button>').join('');
  $(box).onclick = e => { const b = e.target.closest('.oc'); if (b) on(b.dataset.v); };
}
function ordersOpen(){
  const owner = ME && ME.role !== 'admin';
  $('ovAdmins').classList.toggle('hide', !owner);
  if (owner) ovChips('ovAdmins', [['', 'ทุกคน']].concat(CFG.admins.map(a => [a, a])), OV.admin, v => { OV.admin = v; ordersOpen(); });
  ovChips('ovStatus', OV_ST, OV.status, v => { OV.status = v; ordersOpen(); });
  renderOrders();
  if (!ORDERS) refreshOrders();
}
function renderOrders(){
  $('ovLabel').textContent = TH_MF[OV.m] + ' ' + (OV.y + 543);
  if (!ORDERS) { $('ovSum').textContent = ''; $('ovList').innerHTML = '<div class="empty">กำลังโหลดออเดอร์...</div>'; return; }
  const owner = ME && ME.role !== 'admin';
  const month = OV.y + '-' + String(OV.m + 1).padStart(2, '0');
  const list = ORDERS.filter(o => String(o.date).slice(0, 7) === month
      && (owner ? (!OV.admin || o.admin === OV.admin) : o.admin === (ME && ME.who))
      && (!OV.status || (o.status || 'รอจัดส่ง') === OV.status))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
  lastResults = list;
  const live = list.filter(o => o.status !== 'ยกเลิก');
  const sum = live.reduce((t, o) => t + (Number(o.total) || 0), 0);
  $('ovSum').innerHTML = '<b>' + fmt(list.length) + '</b> ออเดอร์' + (live.length ? ' · ยอดรวม <b>' + fmt(sum) + '</b> บาท' : '') +
    (list.length !== live.length ? ' <small>(ไม่นับที่ยกเลิก)</small>' : '');
  if (!list.length) { $('ovList').innerHTML = '<div class="empty">ไม่มีออเดอร์ในเดือนนี้' + (OV.status ? ' ที่สถานะ "' + esc(OV.status) + '"' : '') + '</div>'; return; }
  const st = o => statusTag(Object.assign({}, o, { tracking: '' }));
  {
    $('ovList').innerHTML = '<div class="ov-grid">' + list.map((o, i) =>
      '<div class="res ov-card' + (o.status === 'ยกเลิก' ? ' cx' : '') + '" data-i="' + i + '">' +
        '<div class="top"><div class="nm">' + esc(o.name) + '</div><div class="amt">' + fmt(o.total) + ' ฿</div></div>' +
        '<div class="meta"><span class="tag">📅 ' + esc(o.dateText) + '</span><span class="tag">📞 ' + esc(o.phone) + '</span>' +
          '<span class="tag ' + (o.channel === 'Facebook' ? 'fb' : 'line') + '">' + esc(o.channel) + '</span>' +
          (owner ? '<span class="tag">แอดมิน ' + esc(o.admin) + '</span>' : '') + st(o) + '</div>' +
        '<div class="it">' + esc(o.items) + (o.discount ? ' · <b>ส่วนลด ' + fmt(o.discount) + ' ฿</b>' : '') + '</div>' +
        (o.tracking ? '<div class="it mono">📦 ' + esc(String(o.tracking).split(',').join(' · ')) + '</div>' : '') +
      '</div>').join('') + '</div>';
  }
}
$('ovList').addEventListener('click', e => { const r = e.target.closest('[data-i]'); if (r) openSheet(lastResults[+r.dataset.i]); });
$('ovPrev').onclick = () => { OV.m--; if (OV.m < 0) { OV.m = 11; OV.y--; } renderOrders(); };
$('ovNext').onclick = () => { OV.m++; if (OV.m > 11) { OV.m = 0; OV.y++; } renderOrders(); };

// ---------- รายละเอียดออเดอร์: แผ่นเด้งจากด้านล่าง ----------
let sheetOrder = null;
function dRow(k, v){ return v === '' || v == null ? '' : '<div class="dr"><span>' + k + '</span><b>' + v + '</b></div>'; }
const thD = s => { const p = String(s || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + (Number(p[0]) + 543) : esc(s); };
function openSheet(o){
  if (!o) return; sheetOrder = o;
  const lines = CFG.products.filter(p => (o.qty || {})[p.id] > 0).map(p => { const q = o.qty[p.id];
    return '<div class="li"><span>' + esc(p.name) + ' <em>× ' + fmt(q) + '</em></span><b>' + fmt(q * p.price) + ' ฿</b></div>'; });
  const sub = CFG.products.reduce((t, p) => t + ((o.qty || {})[p.id] || 0) * p.price, 0);
  const trk = String(o.tracking || '').split(',').filter(Boolean);
  const tel = String(o.phone || '').replace(/\D/g, '');
  $('sheetBody').innerHTML =
    '<div class="sh-head"><div><h3 id="shName">' + esc(o.name) + '</h3><div class="sh-tags">' + statusTag(Object.assign({}, o, { tracking: '' })) +
      '<span class="tag ' + (o.channel === 'Facebook' ? 'fb' : 'line') + '">' + esc(o.channel) + '</span></div></div>' +
      '<div class="sh-amt">' + fmt(o.total) + '<small>บาท</small></div></div>' +
    '<div class="sh-sec">' +
      dRow('รหัสออเดอร์', '<span class="mono">' + esc(o.id) + '</span>') +
      dRow('วันที่รับออเดอร์', esc(o.dateText)) +
      dRow('แอดมิน', esc(o.admin)) +
      dRow('เบอร์โทร', tel ? '<a href="tel:' + tel + '">' + esc(o.phone) + ' 📞</a>' : '') +
      (o.address ? '<div class="dr col"><span>ที่อยู่</span><b>' + esc(o.address) + '</b></div>' : '') +
    '</div>' +
    '<div class="sh-sec"><div class="sh-t">สินค้า</div>' + (lines.join('') || '<div class="li"><span>' + esc(o.items) + '</span></div>') +
      '<div class="li sum"><span>ยอดรวมสินค้า</span><b>' + fmt(sub || o.total) + ' ฿</b></div>' +
      (o.discount ? '<div class="li sum"><span>ส่วนลด</span><b>− ' + fmt(o.discount) + ' ฿</b></div>' : '') +
      '<div class="li net"><span>ยอดสุทธิ</span><b>' + fmt(o.total) + ' ฿</b></div></div>' +
    '<div class="sh-sec"><div class="sh-t">การจัดส่ง</div>' +
      dRow('สถานะ', esc(o.status || 'รอจัดส่ง')) +
      (trk.length ? '<div class="dr col"><span>เลขพัสดุ' + (trk.length > 1 ? ' (' + trk.length + ' กล่อง)' : '') + '</span><b class="mono">' + trk.map(esc).join('<br>') + '</b></div>' : dRow('เลขพัสดุ', '<span class="mute">ยังไม่มี</span>')) +
      dRow('วันที่จัดส่ง', o.shipDate ? thD(o.shipDate) : '') +
      dRow('วันที่ตีกลับ', o.returnDate ? thD(o.returnDate) : '') +
      dRow(o.status === 'ยกเลิก' ? 'เหตุผลที่ยกเลิก' : 'หมายเหตุ', o.returnNote ? esc(o.returnNote) : '') +
    '</div>' +
    '<div class="sh-act">' + (trk.length ? '<button type="button" class="btn ghost sm" id="shCopy">📋 คัดลอกเลขพัสดุ</button>' : '') +
      '<button type="button" class="btn sm" id="shEdit">แก้ไขออเดอร์</button></div>';
  if ($('shCopy')) $('shCopy').onclick = () => copyText(trackText(o));
  $('shEdit').onclick = () => { const i = lastResults.indexOf(o); closeSheet(true); if (i >= 0) loadForEdit(i); };
  const w = $('sheet'), sh = w.querySelector('.sheet');
  sh.style.transition = 'none'; sh.style.transform = ''; $('sheetBody').scrollTop = 0;
  w.classList.add('open'); w.setAttribute('aria-hidden', 'false'); document.body.classList.add('noscroll');
  requestAnimationFrame(() => { sh.style.transition = ''; });
}
function closeSheet(instant){
  const w = $('sheet'), sh = w.querySelector('.sheet');
  if (instant === true) sh.style.transition = 'none';
  sh.style.transform = '';
  w.classList.remove('open'); w.setAttribute('aria-hidden', 'true'); document.body.classList.remove('noscroll');
  if (instant === true) requestAnimationFrame(() => { sh.style.transition = ''; });
  sheetOrder = null;
}
$('sheetBg').onclick = closeSheet;
$('sheetX').onclick = closeSheet;
$('sheetTop').addEventListener('click', e => { if (!e.target.closest('.sheet-x')) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOrder) closeSheet(); });
// ปัดลงเพื่อปิด (จับได้ทั้งแถบด้านบน และเนื้อหาเมื่อเลื่อนอยู่บนสุด)
(() => {
  const sh = document.querySelector('#sheet .sheet'), body = $('sheetBody');
  let y0 = null, dy = 0, t0 = 0, drag = false;
  sh.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const inBody = body.contains(e.target);
    if (inBody && body.scrollTop > 0) { y0 = null; return; }
    y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; drag = false;
  }, { passive: true });
  sh.addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (!drag) { if (dy > 6) { drag = true; sh.style.transition = 'none'; } else if (dy < -6) { y0 = null; return; } else return; }
    if (e.cancelable) e.preventDefault();
    sh.style.transform = 'translateY(' + Math.max(0, dy) + 'px)';
  }, { passive: false });
  const end = () => {
    if (y0 == null) return; y0 = null;
    if (!drag) return; drag = false; sh.style.transition = '';
    const fast = dy > 40 && Date.now() - t0 < 250;
    if (dy > sh.offsetHeight * 0.25 || fast) closeSheet(); else sh.style.transform = '';
  };
  sh.addEventListener('touchend', end); sh.addEventListener('touchcancel', end);
})();

// ---------- ค่าคอมของฉัน (PIN ส่วนตัว แยกจาก PIN ทีม) ----------
const COMM_KEY = 'hd_comm_pin';
const TH_MF = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
let cmY = new Date().getFullYear(), cmM = new Date().getMonth();
const fmt2 = n => Number(n).toLocaleString('th-TH', { minimumFractionDigits:2, maximumFractionDigits:2 });
async function commApi(month, pin){
  const res = await fetch(window.HD_API_URL, { method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'},
    body: JSON.stringify({ action:'commission', args:[month, pin] }) });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error || 'เกิดข้อผิดพลาด');
  return out.data;
}
function commGate(msg){
  $('commBody').classList.add('hide'); $('commGate').classList.remove('hide');
  $('commErr').textContent = msg || ''; $('commErr').style.display = msg ? 'block' : 'none';
}
function commOpen(){ commLoad(); }
// จำค่าคอมแต่ละเดือนไว้ในเครื่อง สลับเดือนแล้วขึ้นทันที แล้วค่อยอัปเดตเบื้องหลัง
let COMM = {};
try { COMM = JSON.parse(localStorage.getItem('hd_comm_cache') || '{}') || {}; } catch(e) {}
const commMonth = (y, m) => y + '-' + String(m + 1).padStart(2,'0');
const commInflight = {};
function commFetch(month){
  if (commInflight[month]) return commInflight[month];
  const pin = localStorage.getItem(PIN_KEY) || '';
  return commInflight[month] = commApi(month, pin).then(r => {
    COMM[month] = r; try { localStorage.setItem('hd_comm_cache', JSON.stringify(COMM)); } catch(e) {}
    return r;
  }).finally(() => { delete commInflight[month]; });
}
function commRender(r){
  $('commGate').classList.add('hide'); $('commBody').classList.remove('hide');
  const T = r.rows.reduce((t, x) => { ['n','ship','shipN','wait','waitN','ret','retN','com'].forEach(k => t[k] += x[k]); return t; },
    { n:0, ship:0, shipN:0, wait:0, waitN:0, ret:0, retN:0, com:0 });
  $('cmWho').textContent = r.owner ? 'ค่าคอมรวมแอดมินทุกคน (' + r.who + ')' : 'ค่าคอมของ ' + r.who;
  $('cmCom').textContent = fmt2(T.com);
  $('cmShip').textContent = fmt(T.ship) + ' ฿'; $('cmShipN').textContent = T.shipN + ' ออเดอร์';
  $('cmWait').textContent = fmt(T.wait) + ' ฿'; $('cmWaitN').textContent = T.waitN + ' ออเดอร์';
  $('cmRet').textContent = fmt(T.ret) + ' ฿'; $('cmRetN').textContent = T.retN + ' ออเดอร์';
  $('cmAll').classList.toggle('hide', !r.owner);
  if (r.owner) $('cmAll').innerHTML = '<table class="cm-tbl"><thead><tr><th>แอดมิน</th><th>จัดส่งแล้ว</th><th>รอจัดส่ง</th><th>ตีกลับ</th><th>ค่าคอม</th></tr></thead><tbody>' +
    r.rows.slice().sort((a,b) => b.com - a.com).map(x => '<tr><td>' + esc(x.admin) + '</td><td>' + fmt(x.ship) + '</td><td>' + fmt(x.wait) + '</td><td>' + fmt(x.ret) + '</td><td><b>' + fmt2(x.com) + '</b></td></tr>').join('') +
    '</tbody></table>';
}
async function commLoad(){
  const month = commMonth(cmY, cmM);
  $('cmLabel').textContent = TH_MF[cmM] + ' ' + (cmY + 543);
  if (COMM[month]) commRender(COMM[month]); else $('cmCom').textContent = '…';
  try {
    const r = await commFetch(month);
    if (month === commMonth(cmY, cmM)) commRender(r);
    // โหลดเดือนก่อนหน้า/ถัดไปเตรียมไว้
    [-1, 1].forEach(d => { const dt = new Date(cmY, cmM + d, 1), m = commMonth(dt.getFullYear(), dt.getMonth()); if (!COMM[m] && dt <= new Date()) commFetch(m).catch(() => {}); });
  } catch (e) {
    if (month !== commMonth(cmY, cmM)) return;
    if (/PIN|ครั้ง/.test(e.message)) commGate(e.message);
    else if (!COMM[month]) toast(e.message, 'bad');
  }
}
$('commPinBtn').onclick = () => { const p = $('commPin').value.trim(); if (!p) return; $('commPin').value = ''; commApi('2000-01', p).then(() => { localStorage.setItem(PIN_KEY, p); location.reload(); }).catch(e => commGate(e.message)); };
$('commPin').addEventListener('keydown', e => { if (e.key === 'Enter') $('commPinBtn').click(); });
$('cmPrev').onclick = () => { cmM--; if (cmM < 0) { cmM = 11; cmY--; } commLoad(); };
$('cmNext').onclick = () => { cmM++; if (cmM > 11) { cmM = 0; cmY++; } commLoad(); };
$('logout').onclick = () => { clearLocal(); localStorage.removeItem(PIN_KEY); localStorage.removeItem('hd_admin'); location.reload(); };

// ---------- Boot ----------
function applyCfg(c){
  if (!c || !c.me || c.me.role === 'team') {
    clearLocal(); localStorage.removeItem(PIN_KEY); ME = null;
    showGate('PIN นี้เป็น PIN ทีมโลจิสติกส์ กรุณาใส่ PIN ส่วนตัวของคุณ');
    throw new Error('PIN');
  }
  CFG = c; ME = c.me;
  $('logout').classList.remove('hide');
  const own = ME.role === 'admin';
  $('admins').classList.toggle('me-lock', own);
  setAdminChips(own ? ME.who : '');
  buildChips('channels', CFG.channels, 'channel', v => v === 'Facebook' ? 'fb' : 'line', v => (ICON[v] || '') + esc(v));
  buildProducts(); updateTotal();
  const a = own ? ME.who : localStorage.getItem('hd_admin');
  if (a && CFG.admins.includes(a)) { state.admin = a; refreshChips('admins','admin'); }
  hello();
  $('tabOrdersL').textContent = own ? 'ออเดอร์ของฉัน' : 'ออเดอร์ทั้งหมด';
  $('tab_dash').classList.toggle('hide', !canDash());
  if ($('tab_dash').classList.contains('hide') && !$('dashView').classList.contains('hide')) showTab('form'); else placePill();
}
// ---------- โหลดข้อมูลทั้งหมดเตรียมไว้ (ออเดอร์ / ประวัติ / ค่าคอมเดือนนี้+เดือนก่อน) ----------
function preloadAll(onStep){
  const now = new Date(), pv = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const cur = commMonth(now.getFullYear(), now.getMonth()), prev = commMonth(pv.getFullYear(), pv.getMonth());
  const step = (k, p) => p.then(v => { if (v === null) throw 0; onStep && onStep(k, 'ok'); }).catch(() => { onStep && onStep(k, 'bad'); });
  return Promise.all([
    step('orders', refreshOrders()),
    step('hist', fetchHistory()),
    step('comm', Promise.all([commFetch(cur), commFetch(prev)]))
  ]);
}
async function loadingGate(){
  $('gate').classList.remove('hide'); $('gate').classList.add('loading'); $('gateForm').classList.add('hide'); $('gateLoad').classList.remove('hide');
  const items = [...document.querySelectorAll('#gateLoad li')]; items.forEach(li => li.className = '');
  let done = 0; $('gateBar').style.width = '8%';
  await preloadAll((k, st) => {
    const li = document.querySelector('#gateLoad li[data-k="' + k + '"]'); if (li) li.className = st;
    done++; $('gateBar').style.width = Math.round(8 + 92 * done / items.length) + '%';
  });
  await new Promise(r => setTimeout(r, 350));
  $('gate').classList.add('hide'); $('gate').classList.remove('loading'); $('gateForm').classList.remove('hide'); $('gateLoad').classList.add('hide');
}
const formPristine = () => !state.editId && !state.channel && !$('name').value && !$('phone').value && !Object.values(state.qty).some(q => q > 0);
async function boot(){
  if (!localStorage.getItem(PIN_KEY)) { showGate(); throw new Error('PIN'); }
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CKEY) || 'null'); } catch(e) {}
  if (cached && cached.me && cached.me.role !== 'team') {
    applyCfg(cached);                       // แสดงทันทีจากข้อมูลที่จำไว้
    lastRefresh = Date.now(); preloadAll();  // อัปเดตทุกส่วนเบื้องหลัง
    api('config').then(c => {               // แล้วอัปเดตเบื้องหลัง
      const changed = JSON.stringify(c) !== JSON.stringify(cached);
      localStorage.setItem(CKEY, JSON.stringify(c));
      if (changed && (formPristine() || !c.me || c.me.role === 'team')) applyCfg(c);
    }).catch(() => {});
    return;
  }
  const c = await api('config');
  applyCfg(c);
  localStorage.setItem(CKEY, JSON.stringify(c));
  await loadingGate();                      // เข้าระบบครั้งแรก: รอโหลดข้อมูลให้ครบก่อน
}

// ---------- รีเฟรชทั้งหมด (ดึงหน้าลง / เปิดแอปกลับมา) ----------
let lastRefresh = 0, refreshing = null;
function refreshAll(){
  if (!ME) return Promise.resolve();
  if (refreshing) return refreshing;
  lastRefresh = Date.now();
  let failed = false;
  const cfg = api('config').then(c => {
    const changed = JSON.stringify(c) !== JSON.stringify(CFG);
    localStorage.setItem(CKEY, JSON.stringify(c));
    if (changed && formPristine()) applyCfg(c);
  }).catch(() => { failed = true; });
  const tasks = [cfg, preloadAll((k, st) => { if (st === 'bad') failed = true; })];
  if (!$('commView').classList.contains('hide')) {
    const m = commMonth(cmY, cmM);
    tasks.push(commFetch(m).then(r => { if (m === commMonth(cmY, cmM)) commRender(r); }).catch(() => { failed = true; }));
  }
  refreshing = Promise.all(tasks).then(() => {
    if (!$('searchView').classList.contains('hide')) renderHistory();
    if (failed) throw new Error('บางส่วนโหลดไม่สำเร็จ');
  }).finally(() => { refreshing = null; });
  return refreshing;
}
// เปิดแอปขึ้นมาใหม่ / สลับกลับมาที่แอป → รีเฟรชเอง (PIN เดิมยังจำไว้ ไม่ต้องใส่ใหม่)
document.addEventListener('visibilitychange', () => { if (!document.hidden && ME && Date.now() - lastRefresh > 15000) refreshAll().catch(() => {}); });
window.addEventListener('pageshow', e => { if (e.persisted && ME) refreshAll().catch(() => {}); });
// ดึงหน้าลงเพื่อรีเฟรช ได้ทุกเมนู
if (window.initPullToRefresh) initPullToRefresh(() => refreshAll(), { blocked: () => !ME || !$('gate').classList.contains('hide') || !!sheetOrder });
setInterval(() => { if (!document.hidden && ME) refreshOrders(); }, 60000);

document.querySelectorAll('.tab').forEach(b => b.onclick = () => showTab(b.dataset.tab));
$('dateBtn').addEventListener('click', openCal);
$('cancelEdit').onclick = () => { resetForm(); toast('ปิดการแก้ไขแล้ว'); };
$('saveBtn').onclick = save;
$('searchBtn').onclick = () => doSearch();
$('phone').addEventListener('input', () => { $('phoneErr').style.display = 'none'; });
$('pinBtn').onclick = submitPin;
$('pin').addEventListener('keydown', e => { if (e.key === 'Enter') submitPin(); });
document.addEventListener('click', () => { $('cal').classList.add('hide'); $('sugg').classList.add('hide'); });

setDate(todayStr());
boot().catch(e => { if (!/PIN/i.test(e.message)) toast('โหลดข้อมูลไม่สำเร็จ: ' + e.message, 'bad'); });
})();
