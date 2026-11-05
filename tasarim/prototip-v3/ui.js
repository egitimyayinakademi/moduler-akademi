/* v3 altyapı: kabuk (kenar çubuğu, üst bar, alt gezinme), yönlendirme, ortak bileşenler, sihirbaz */
var S = { role: null, uid: null, staff: 'Süper yönetici', menu: false, modal: null, tab: {}, wiz: {}, br: 'Tümü', tp: 'Tümü', pay: { method: 'iyzico' }, calD: 10 };
var VIEWS = { admin: {}, teacher: {}, student: {}, parent: {} };
var MODALS = {}, ACT = {}, WIZ = {}, CRUMB = '';
var ROLE_NAME = { admin: 'Yönetim', teacher: 'Öğretmen', student: 'Öğrenci', parent: 'Veli' };
var HOME = { admin: 'genel', teacher: 'ana', student: 'ana', parent: 'ana' };

var MENUS = {
  admin: [
    { g: 'Genel', items: [['genel', 'Genel Bakış']] },
    { g: 'Günlük işler', items: [['takvim', 'Takvim ve Planlama'], ['dersler', 'Dersler'], ['randevular', 'Randevular']] },
    { g: 'Kayıt ve yönetim', items: [['ogrenciler', 'Öğrenciler'], ['ogretmenler', 'Öğretmenler'], ['veliler', 'Veliler'], ['kurslar', 'Kurslar ve Branşlar'], ['paketler', 'Paketler ve Ücretler'], ['finans', 'Finans'], ['destek', 'Destek Talepleri']] },
    { g: 'İletişim ve raporlar', items: [['bildirimler', 'Bildirimler'], ['raporlar', 'Raporlar']] },
    { g: 'Sistem', items: [['personel', 'Personel ve Yetkiler'], ['ayarlar', 'Ayarlar']] }
  ],
  teacher: [{ g: '', items: [['ana', 'Ana Sayfam'], ['program', 'Ders Programım'], ['bugun', 'Bugünkü Derslerim'], ['gecmis', 'Geçmiş Derslerim'], ['bildirimler', 'Bildirimler'], ['profil', 'Profilim']] }],
  student: [{ g: '', items: [['ana', 'Ana Sayfam'], ['ders-bul', 'Ders Bul'], ['randevular', 'Randevularım'], ['paketler', 'Paketlerim ve Haklarım'], ['odemeler', 'Ödemelerim'], ['gecmis', 'Ders Geçmişim'], ['bildirimler', 'Bildirimler'], ['profil', 'Profilim']] }],
  parent: [{ g: '', items: [['ana', 'Genel Bakış'], ['ogrenciler', 'Öğrencilerim'], ['program', 'Ders Programı'], ['katilim', 'Katılım ve Ders Geçmişi'], ['paketler', 'Paket ve Haklar'], ['odemeler', 'Ödemeler'], ['bildirimler', 'Bildirimler'], ['profil', 'Profil ve İzinler']] }]
};
var ACCESS = {
  'Süper yönetici': null,
  'Yönetici': ['genel', 'takvim', 'dersler', 'randevular', 'ogrenciler', 'ogretmenler', 'veliler', 'kurslar', 'paketler', 'finans', 'destek', 'bildirimler', 'raporlar', 'ayarlar'],
  'Finans': ['genel', 'ogrenciler', 'paketler', 'finans', 'destek', 'bildirimler', 'raporlar'],
  'Planlama': ['genel', 'takvim', 'dersler', 'randevular', 'ogrenciler', 'ogretmenler', 'kurslar'],
  'Destek': ['genel', 'ogrenciler', 'veliler', 'randevular', 'destek', 'bildirimler']
};
function allowed(role, page) { if (role !== 'admin') return true; var a = ACCESS[S.staff]; return !a || a.indexOf(page) >= 0; }

/* ---------- ortak bileşenler ---------- */
function da(o) { var s = ''; for (var k in o) s += ' data-' + k + '="' + o[k] + '"'; return s; }
function bd(t, k) { return '<span class="badge b-' + k + '">' + t + '</span>'; }
function ph(title, sub, acts) { return '<div class="ph"><div><h1>' + title + '</h1>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div><div class="acts">' + (acts || '') + '</div></div>'; }
function tabs(g, list, cur) { return '<div class="tabs">' + list.map(function (v) { return '<button class="' + (v === cur ? 'on' : '') + '"' + da({ act: 'tab', g: g, v: v }) + '>' + v + '</button>'; }).join('') + '</div>'; }
function tabOf(g, def) { return S.tab[g] || def; }
function meter(a, b) { return '<div class="meter"><i style="width:' + Math.min(100, Math.round(a / b * 100)) + '%"></i></div>'; }
function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }
function sw(id, on, act, extra) { return '<label class="sw"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + (act ? ' data-chg="' + act + '"' : '') + (extra || '') + '><i></i></label>'; }
function me() { return S.role === 'parent' ? ST(S.kid) : ST(S.uid); }   /* veli panelinde "ben" = seçili çocuk (13 yaş altı çocuk adına işlem) */
function money2(n) { return money(n); }
function toast(msg) {
  var old = document.querySelector('.toast'); if (old) old.remove();
  var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.appendChild(t);
  clearTimeout(window._tt); window._tt = setTimeout(function () { t.remove(); }, 3400);
}
/* düşük riskli işlemlerde onay yerine 6 saniyelik "Geri al" */
function toastUndo(msg, fn) {
  var old = document.querySelector('.toast'); if (old) old.remove();
  var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  t.innerHTML = '<span></span><button data-act="undo">Geri al</button>'; t.firstChild.textContent = msg; document.body.appendChild(t);
  window._undoFn = fn; clearTimeout(window._tt); window._tt = setTimeout(function () { t.remove(); window._undoFn = null; }, 6000);
}
function openModal(name, data) { S.modal = { name: name, data: data || {} }; render(); }
function closeModal() { S.modal = null; render(); }
function go(h) { if (location.hash === '#' + h) render(); else location.hash = h; }
function empty(title, desc, act) { return '<div class="tile empty-st"><h3>' + title + '</h3><div class="muted">' + desc + '</div>' + (act ? '<div style="margin-top:12px">' + act + '</div>' : '') + '</div>'; }
function errBox(title, desc, act) { return '<div class="note bad"><b>' + title + '</b><div>' + desc + '</div>' + (act ? '<div style="margin-top:10px">' + act + '</div>' : '') + '</div>'; }
function skel(n) { var h = ''; for (var i = 0; i < (n || 3); i++) h += '<div class="skel"></div>'; return '<div class="tile" aria-busy="true">' + h + '</div>'; }
function slotRow(s, right, extra) {
  return '<div class="li"><div class="row start" style="gap:14px"><div class="time">' + hh(s.hour) + '</div><div><div class="t">' + slotTitle(s) + '</div><div class="small muted">' + T(s.t).n + ' · ' + DAYS[s.day] + ' Kas' + (extra ? ' · ' + extra : '') + '</div></div></div><div class="row start" style="gap:8px;flex-wrap:wrap;justify-content:flex-end">' + (right || '') + '</div></div>';
}
function pay(id) { return PAYMENTS.filter(function (p) { return p.id === id; })[0]; }
function stuLink(sid) { return '<a class="lk" href="#admin/ogrenciler/' + sid + '">' + ST(sid).n + '</a>'; }

/* kritik işlem onayı: etkilenen kişi/kayıt sayısı gösterilir (Master Plan 11.3) */
function confirmImpact(o) { openModal('confirm', o); }
MODALS.confirm = function (o) {
  return { html: '<h2>' + o.title + '</h2><div class="note' + (o.danger ? ' bad' : '') + '" style="margin-bottom:12px">' + (o.lead || 'Bu işlemi onaylamadan önce etkilenecek kayıtları kontrol et.') + '</div>' +
    '<div class="small muted">Etkilenecek kayıt: <b>' + (o.count != null ? o.count : o.impact.length) + '</b></div><div class="stack" style="margin:8px 0 14px">' + o.impact.map(function (x) { return '<div class="li" style="padding:7px 0">' + x + '</div>'; }).join('') + '</div>' +
    (o.scope ? '<div class="field"><label>Kapsam</label><select class="in" id="cf_scope"><option value="one">Sadece bu ders</option><option value="series">Bu ders ve sonraki tekrarlar (seri)</option></select></div>' : '') +
    (o.reason ? '<div class="field"><label>Gerekçe (zorunlu)</label><textarea class="in" id="cf_reason" rows="2"></textarea></div>' : '') +
    '<div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn ' + (o.danger ? 'bad' : '') + '" data-act="confirmOk">' + (o.okLabel || 'Onayla') + '</button></div>' };
};
ACT.confirmOk = function () {
  var o = S.modal.data; if (o.reason && !val('cf_reason')) { toast('Gerekçe girmeden devam edilemez.'); return; }
  var reason = val('cf_reason'), scope = val('cf_scope'); closeModal(); if (ACT[o.act]) ACT[o.act](o.d || {}, null, null, reason, scope);
};

/* adım adım sihirbaz (Master Plan 4.3, 7.4) */
function openWiz(key, init) { S.wiz[key] = { i: 0, d: init || {} }; openModal('wiz', { key: key }); }
MODALS.wiz = function (o) {
  var w = WIZ[o.key], st = S.wiz[o.key], step = w.steps[st.i], last = st.i === w.steps.length - 1;
  var head = '<div class="stepper">' + w.steps.map(function (s, i) { return '<span class="step ' + (i === st.i ? 'on' : (i < st.i ? 'done' : '')) + '"><i>' + (i < st.i ? '✔' : i + 1) + '</i>' + s.t + '</span>'; }).join('') + '</div>';
  var ctx = last && w.summary ? '<div class="note" style="margin-bottom:12px">' + w.summary(st.d) + '</div>' : '';
  return { wide: true, html: '<div class="row"><h2>' + w.title + '</h2><button class="btn sm soft" data-act="close">✕ Kapat</button></div>' + head + '<h3>' + step.t + '</h3>' + ctx + '<div id="wizbody">' + step.html(st.d) + '</div>' +
    '<div class="row wizfoot" style="margin-top:16px"><button class="btn soft"' + (st.i === 0 ? ' disabled' : '') + ' data-act="wizBack">‹ Geri</button><button class="btn" data-act="wizNext">' + (last ? (w.done_label || 'Kaydı tamamla') : 'İleri ›') + '</button></div>' };
};
function wizCollect(key) { var w = WIZ[key], st = S.wiz[key], step = w.steps[st.i]; (step.ids || []).forEach(function (id) { var e = document.getElementById(id); if (e) st.d[id] = e.type === 'checkbox' ? e.checked : e.value; }); }
ACT.wizBack = function () { var k = S.modal.data.key; wizCollect(k); S.wiz[k].i--; render(); };
ACT.wizNext = function () {
  var k = S.modal.data.key, w = WIZ[k], st = S.wiz[k], step = w.steps[st.i]; wizCollect(k);
  var err = step.check && step.check(st.d); if (err) { toast(err); return; }
  if (st.i === w.steps.length - 1) { closeModal(); w.done(st.d); } else { st.i++; render(); }
};

/* ---------- yönlendirme ---------- */
function route() {
  var p = location.hash.replace('#', '').split('/'), role = p[0];
  if (!MENUS[role]) return { role: null };
  if (S.role !== role) { S.role = role; if (!S.uid && role === 'student') S.uid = 's1'; }
  return { role: role, page: p[1] || HOME[role], arg: p[2], arg2: p[3] };
}
function menuLabel(role, page) { var l = ''; MENUS[role].forEach(function (g) { g.items.forEach(function (i) { if (i[0] === page) l = i[1]; }); }); return l; }
function counter(role, page) {
  var n = 0;
  if (role === 'admin') {
    if (page === 'randevular') n = BOOKINGS.filter(function (b) { return b.st === 'Onay bekliyor'; }).length;
    if (page === 'finans') n = PAYMENTS.filter(function (p) { return p.st === 'Ödeme kontrol ediliyor'; }).length;
    if (page === 'destek') n = TICKETS.filter(function (t) { return t.st !== 'Çözüldü'; }).length;
  } else if (page === 'bildirimler') n = (INBOX[role] || []).filter(function (x) { return !x.read; }).length;
  return n ? '<span class="cnt">' + n + '</span>' : '';
}
function render() {
  var p = route(), html;
  if (!p.role) html = loginView(); else html = shell(p);
  document.getElementById('app').innerHTML = html + (S.modal ? modalView() : '');
  labelTables(); autoScroll(); persist();
}
/* mobilde tablo satırları kart olur: hücrelere sütun başlığı etiketi yazılır */
function labelTables() {
  [].forEach.call(document.querySelectorAll('#app table'), function (t) {
    var rows = t.querySelectorAll('tr'); if (!rows.length) return;
    var hs = [].map.call(rows[0].children, function (c) { return c.textContent; }); rows[0].classList.add('thr');
    for (var i = 1; i < rows.length; i++) [].forEach.call(rows[i].children, function (c, j) { c.setAttribute('data-label', hs[j] || ''); });
  });
}
function autoScroll() { var cs = document.getElementById('calscroll'); if (cs && !S._sc) { cs.scrollTop = +cs.getAttribute('data-top') || 0; S._sc = true; } }
window.addEventListener('hashchange', function () { S.menu = false; S.modal = null; S._sc = false; render(); window.scrollTo(0, 0); });

function who(role) {
  if (role === 'admin') return STAFF.filter(function (s) { return s.role === S.staff; })[0].n;
  if (role === 'teacher') return 'Ayşe H.';
  if (role === 'parent') return 'Selin A.';
  return me() ? me().n : 'Öğrenci';
}
function sidebar(p, drawer) {
  var groups = MENUS[p.role].map(function (g) {
    var items = g.items.filter(function (i) { return allowed(p.role, i[0]); });
    if (!items.length) return '';
    return (g.g ? '<div class="mg">' + g.g + '</div>' : '') + items.map(function (i) { return '<a class="mi' + (p.page === i[0] ? ' on' : '') + '" href="#' + p.role + '/' + i[0] + '">' + i[1] + counter(p.role, i[0]) + '</a>'; }).join('');
  }).join('');
  return '<div class="brandrow"><span class="logo">A</span><div><b>Akademi</b><small>' + ROLE_NAME[p.role] + (p.role === 'admin' ? ' · ' + S.staff : '') + '</small></div></div><nav aria-label="Ana menü">' + groups + '</nav>' +
    '<div class="sbfoot"><a class="mi" href="#" data-act="help">Yardım</a><div class="userchip"><span class="av">' + who(p.role).charAt(0) + '</span><div><b>' + who(p.role) + '</b><small>' + (p.role === 'admin' ? S.staff : ROLE_NAME[p.role]) + '</small></div></div></div>';
}
function shell(p) {
  CRUMB = '';
  var body;
  if (!allowed(p.role, p.page)) body = ph('Bu bölüme erişimin yok', 'Rolün (' + S.staff + ') bu sayfayı görüntüleme yetkisi içermiyor.') + empty('Yetki gerekli', 'Bu alan başka bir rolün sorumluluğunda. Gerekirse yöneticiden yetki iste.', '<a class="btn" href="#admin/genel">Genel bakışa dön</a>');
  else { var v = VIEWS[p.role][p.page]; body = v ? v(p.arg, p.arg2) : ph(menuLabel(p.role, p.page) || 'Sayfa') + empty('Bu ekran hazırlanıyor', 'Bu bölümün tasarımı sonraki aşamada eklenecek.'); }
  var label = menuLabel(p.role, p.page), crumb = '<span class="crumb">' + (label || '') + (CRUMB ? ' › <b>' + CRUMB + '</b>' : '') + '</span>';
  var unread = (INBOX[p.role] || []).filter(function (x) { return !x.read; }).length + (p.role === 'admin' ? NOTIFS.filter(function (n) { return n.st.indexOf('Başarısız') === 0; }).length : 0);
  var top = '<header class="topbar"><button class="iconbtn mob" data-act="drawer" aria-label="Menü">☰</button>' + crumb +
    (p.role === 'admin' ? '<button class="btnsearch" data-act="palette" aria-label="Genel arama"><span class="si">🔍</span><span class="st">Öğrenci, öğretmen, ders veya ödeme ara…</span><kbd>Ctrl K</kbd></button>' : '<span class="spacer"></span>') +
    '<a class="iconbtn" href="#' + p.role + '/bildirimler" aria-label="Bildirimler">🔔' + (unread ? '<span class="dotc">' + unread + '</span>' : '') + '</a>' +
    '<button class="chipbtn" data-act="menu" data-m="profile" aria-label="Profil"><span class="nm">' + who(p.role) + ' ▾</span><span class="avm">' + who(p.role).charAt(0) + '</span></button></header>';
  var pm = S.menu === 'profile' ? '<div class="menu right"><div class="small muted" style="padding:6px 12px">' + who(p.role) + ' · ' + (p.role === 'admin' ? S.staff : ROLE_NAME[p.role]) + '</div>' + themeRow() + '<a href="#" data-act="logout">Rol değiştir (demo)</a><a href="#" data-act="resetDemo">Demo verisini sıfırla</a><a href="#" data-act="logout">Çıkış</a></div>' : '';
  var drawer = S.menu === 'drawer' ? '<div class="drawer-ov" data-act="drawerClose"><aside class="drawer" data-stop="1">' + sidebar(p, true) + '</aside></div>' : '';
  var bn = bottomNav(p);
  return '<div class="layout"><aside class="sidebar">' + sidebar(p) + '</aside><div class="content">' + top + pm + '<main id="main">' + body + '</main></div></div>' + drawer + bn;
}
function modalView() {
  var m = MODALS[S.modal.name]; if (!m) return '';
  var r = m(S.modal.data);
  return '<div class="ov" data-act="close"><div class="sheet' + (r.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' + r.html + '</div></div>';
}

/* ---------- ortak eylemler ---------- */
ACT.menu = function (d) { if (d.m === 'profile' && window.innerWidth <= 700) { S.menu = false; openModal('profilesheet'); return; } S.menu = S.menu === d.m ? false : d.m; render(); };
/* tema: otomatik (telefon/bilgisayar ayarı), açık, koyu. Cihaza özeldir, demo sıfırlamasından etkilenmez. */
function themePref() { try { return localStorage.getItem('akademi_theme') || 'auto'; } catch (e) { return 'auto'; } }
function applyTheme() {
  var p = themePref(), dark = p === 'dark' || (p === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', dark ? '#15120e' : '#1a1a1a');
}
function themeSeg() { var p = themePref(); return '<div class="seg2" role="group" aria-label="Tema">' + [['auto', 'Otomatik'], ['light', 'Açık'], ['dark', 'Koyu']].map(function (x) { return '<button class="' + (p === x[0] ? 'on' : '') + '" aria-pressed="' + (p === x[0]) + '"' + da({ act: 'setTheme', v: x[0] }) + '>' + x[1] + '</button>'; }).join('') + '</div>'; }
function themeRow() { return '<div class="themerow"><b>Görünüm</b>' + themeSeg() + '</div>'; }
ACT.setTheme = function (d) { try { localStorage.setItem('akademi_theme', d.v); } catch (e) { } applyTheme(); render(); };
if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { applyTheme(); });
window.addEventListener('storage', function (e) { if (e.key === 'akademi_theme') { applyTheme(); render(); } });
MODALS.profilesheet = function () {
  var r = S.role;
  return { html: '<div class="row start" style="gap:12px;margin-bottom:6px"><span class="av big">' + who(r).charAt(0) + '</span><div><b>' + who(r) + '</b><div class="small muted">' + (r === 'admin' ? S.staff : ROLE_NAME[r]) + '</div></div></div>' + themeRow() +
    '<button class="btn soft big block" data-act="logout" style="margin-top:6px">Rol değiştir (demo)</button><button class="btn soft big block" data-act="resetDemo" style="margin-top:8px">Demo verisini sıfırla</button><button class="btn soft big block" data-act="logout" style="margin-top:8px">Çıkış yap</button>' };
};
ACT.drawer = function () { S.menu = 'drawer'; render(); };
ACT.drawerClose = function (d, el, e) { if (e.target.closest('.mi')) { S.menu = false; return; } if (e.target === el) { S.menu = false; render(); } };
ACT.close = function (d, el, e) { if (el.classList.contains('ov') && e.target !== el) return; closeModal(); };
ACT.tab = function (d) { S.tab[d.g] = d.v; S.sel = {}; if (d.g === 'calv') S._sc = false; render(); };
ACT.undo = function () { var f = window._undoFn; window._undoFn = null; var t = document.querySelector('.toast'); if (t) t.remove(); if (f) { f(); render(); toast('İşlem geri alındı.'); } };
ACT.logout = function () { S.role = null; S.uid = null; S.menu = false; location.hash = ''; render(); };
ACT.login = function (d) { S.role = d.role; S.uid = d.uid || null; S.staff = d.staff || 'Süper yönetici'; S.menu = false; go(d.role + '/' + HOME[d.role]); };
ACT.toast = function (d) { toast(d.msg); };
ACT.help = function () { toast('Yardım merkezi (demo). Destek talebi açabilirsin.'); };
ACT.gsearch = function (d, el) {
  var q = el.value.trim().toLowerCase(); if (!q) return;
  var s = STUDENTS.filter(function (x) { return x.n.toLowerCase().indexOf(q) >= 0; })[0];
  if (s) { go('admin/ogrenciler/' + s.id); return; }
  var t = TEACHERS.filter(function (x) { return x.n.toLowerCase().indexOf(q) >= 0; })[0];
  if (t) { go('admin/ogretmenler/' + t.id); return; }
  var p = PAYMENTS.filter(function (x) { return x.id.toLowerCase() === q; })[0];
  if (p) { go('admin/finans/odemeler'); return; }
  toast('"' + el.value + '" için sonuç bulunamadı.');
};
ACT.markRead = function (d) { var l = INBOX[S.role]; if (l && l[+d.i]) { l[+d.i].read = true; go(S.role + '/' + (l[+d.i].go || 'bildirimler')); } };
ACT.readAll = function () { (INBOX[S.role] || []).forEach(function (x) { x.read = true; }); render(); toast('Tüm bildirimler okundu olarak işaretlendi.'); };

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]');
  if (!el) { if (S.menu === 'profile' && !e.target.closest('.menu')) { S.menu = false; render(); } return; }
  var fn = ACT[el.getAttribute('data-act')];
  if (fn) { if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault(); fn(el.dataset, el, e); }
});
document.addEventListener('change', function (e) {
  var a = e.target.getAttribute && e.target.getAttribute('data-chg');
  if (a && ACT[a]) ACT[a](e.target.dataset, e.target, e);
});

/* bildirim merkezi (öğrenci / veli / öğretmen) */
function notifCenter(role) {
  var l = INBOX[role] || [], cur = tabOf('nc', 'Tümü');
  var list = l.map(function (x, i) { return { x: x, i: i }; }).filter(function (o) { return cur === 'Tümü' || (cur === 'Okunmamış' && !o.x.read); });
  return ph('Bildirimler', (l.filter(function (x) { return !x.read; }).length) + ' okunmamış bildirim', '<button class="btn soft" data-act="readAll">Tümünü okundu yap</button>') + tabs('nc', ['Tümü', 'Okunmamış'], cur) +
    (list.length ? '<div class="tile">' + list.map(function (o) { return '<div class="li ' + (o.x.read ? '' : 'unread') + '"><div><div class="t">' + (o.x.read ? '' : '<span class="udot"></span>') + o.x.t + ' ' + bd(o.x.k, 'soft') + '</div><div class="small">' + o.x.m + '</div><div class="small muted">' + o.x.d + '</div></div><button class="btn sm soft"' + da({ act: 'markRead', i: o.i }) + '>İlgili sayfaya git</button></div>'; }).join('') + '</div>' : empty('Okunmamış bildirimin yok', 'Yeni bir gelişme olduğunda burada görünür.'));
}

/* ---------- giriş ve kayıt ---------- */
function loginView() {
  var cur = tabOf('login', 'E-posta ve şifre');
  var form = cur === 'E-posta ve şifre'
    ? '<div class="field"><label>E-posta</label><input class="in" placeholder="ornek@mail.com"></div><div class="field"><label>Şifre</label><input class="in" type="password" placeholder="••••••••"></div><button class="btn block" data-act="toast" data-msg="Demo: aşağıdan rol seç.">Giriş yap</button><div class="small muted" style="margin-top:10px;text-align:center">Şifremi unuttum</div>'
    : '<div class="field"><label>Telefon</label><input class="in" placeholder="05xx xxx xx xx"></div><div class="row" style="gap:8px"><button class="btn block" data-act="toast" data-msg="Kod WhatsApp ile gönderildi (demo).">WhatsApp ile kod</button><button class="btn soft block" data-act="toast" data-msg="Kod SMS ile gönderildi (demo).">SMS ile kod</button></div>';
  function dbtn(l, a) { return '<button class="btn" data-act="login"' + a + '>' + l + '</button>'; }
  return '<div class="login"><div class="box stack"><div class="tile dark" style="text-align:center"><div style="font-size:30px;font-weight:700">Akademi</div><div class="muted">Online modüler eğitim platformu</div></div>' +
    '<div class="tile">' + tabs('login', ['E-posta ve şifre', 'Telefon ile kod'], cur) + form + '<div style="margin-top:14px;text-align:center" class="small">Hesabın yok mu? <a class="lk" href="#" data-act="register">Kayıt ol</a> · <a class="lk" href="#" data-act="resetDemo">Demo verisini sıfırla</a></div>' + themeRow() + '</div>' +
    '<div class="tile p2"><h3>Demo girişleri</h3><div class="small" style="margin-bottom:10px">Gerçek giriş yok. Yönetim rolleri menüyü yetkiye göre değiştirir.</div><div class="demo">' +
    dbtn('Akademi sahibi', ' data-role="admin" data-staff="Süper yönetici"') + dbtn('Yönetici', ' data-role="admin" data-staff="Yönetici"') + dbtn('Finans', ' data-role="admin" data-staff="Finans"') + dbtn('Planlama', ' data-role="admin" data-staff="Planlama"') + dbtn('Destek', ' data-role="admin" data-staff="Destek"') + dbtn('Öğretmen (Ayşe H.)', ' data-role="teacher"') +
    dbtn('Öğrenci (Elif, 20)', ' data-role="student" data-uid="s1"') + dbtn('Öğrenci (Kerem, 15)', ' data-role="student" data-uid="s2"') + '<button class="btn ghost" data-act="login" data-role="parent" style="grid-column:span 2">Veli (Selin A.)</button></div></div></div></div>';
}
document.addEventListener('DOMContentLoaded', function () {
  var restored = restore(); render();
  if (restored && S.modal && S.modal.name === 'wiz') toast('Yarım kalan sihirbaz taslağın geri yüklendi.');
  else if (restored && S.role) toast('Kaldığın yerden devam ediyorsun. Demo verisini profil menüsünden sıfırlayabilirsin.');
});

/* ---------- Ctrl+K komut ve arama paleti ---------- */
function paletteItems(q) {
  q = (q || '').toLowerCase().trim(); var out = [];
  function has(s) { return !q || String(s).toLowerCase().indexOf(q) >= 0; }
  MENUS.admin.forEach(function (g) { g.items.forEach(function (i) { if (allowed('admin', i[0]) && has(i[1])) out.push(['Sayfalar', i[1], 'Git', { href: '#admin/' + i[0] }]); }); });
  if (q) {
    STUDENTS.forEach(function (s) { if (has(s.n)) out.push(['Öğrenciler', s.n, s.br + ' · ' + s.age + ' yaş', { href: '#admin/ogrenciler/' + s.id }]); });
    TEACHERS.forEach(function (t) { if (has(t.n) || has(t.full)) out.push(['Öğretmenler', t.full, t.br.join(', '), { href: '#admin/ogretmenler/' + t.id }]); });
    PAYMENTS.forEach(function (p) { if (has(p.id) || has(p.payer) || has(p.pkg)) out.push(['Ödemeler', p.id + ' · ' + p.payer, p.pkg + ' · ' + money(p.amt), { act: 'payDetail', id: p.id }]); });
    SLOTS.forEach(function (s) { if (has(s.course) || has(T(s.t).n)) out.push(['Dersler', slotTitle(s), T(s.t).n + ' · ' + slotWhen(s), { act: 'slot', id: s.id }]); });
  } else { out.push(['Hızlı işlemler', 'Yeni ders planla', 'Sihirbaz', { act: 'newsession' }], ['Hızlı işlemler', 'Yeni öğrenci ekle', 'Sihirbaz', { act: 'newstudent' }], ['Hızlı işlemler', 'Bekleyen ödemeleri aç', 'Finans', { href: '#admin/finans/bekleyen' }]); }
  return out.slice(0, 14);
}
function paletteHtml(q) {
  var items = paletteItems(q); if (!items.length) return '<div class="muted" style="padding:16px">"' + q + '" için sonuç bulunamadı. Başka bir isim, ödeme no veya ders adı dene.</div>';
  var last = '', h = '', first = true;
  items.forEach(function (it) {
    if (it[0] !== last) { h += '<div class="pgrp">' + it[0] + '</div>'; last = it[0]; }
    var o = it[3], attr = o.href ? ' href="' + o.href + '" data-act="pClose"' : ' data-act="pRun" data-run="' + o.act + '"' + (o.id ? ' data-id="' + o.id + '"' : '');
    h += '<a class="pi' + (first ? ' first' : '') + '"' + attr + '><span>' + it[1] + '</span><small>' + it[2] + '</small></a>'; first = false;
  });
  return h;
}
ACT.palette = function () { openModal('palette'); setTimeout(function () { var i = document.getElementById('pq'); if (i) i.focus(); }, 30); };
MODALS.palette = function () { return { html: '<div class="pal"><input class="in" id="pq" placeholder="Öğrenci, öğretmen, ders, ödeme no veya sayfa adı…" data-inp="pInput" autocomplete="off" aria-label="Ara"><div class="pres" id="pres">' + paletteHtml('') + '</div><div class="small muted" style="margin-top:8px">Enter: ilk sonuç · Esc: kapat</div></div>' }; };
ACT.pInput = function (d, el) { var r = document.getElementById('pres'); if (r) r.innerHTML = paletteHtml(el.value); };
ACT.pClose = function () { S.modal = null; render(); };
ACT.pRun = function (d) { var run = d.run, id = d.id; S.modal = null; if (ACT[run]) { ACT[run](id ? { id: id } : {}); } render(); };
document.addEventListener('input', function (e) { var a = e.target.getAttribute && e.target.getAttribute('data-inp'); if (a && ACT[a]) ACT[a](e.target.dataset, e.target, e); });
document.addEventListener('keydown', function (e) {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K') && S.role === 'admin') { e.preventDefault(); ACT.palette(); return; }
  if (e.key === 'Escape' && S.modal) { closeModal(); return; }
  if (e.key === 'Enter' && S.modal && S.modal.name === 'palette') { var f = document.querySelector('.pres .pi'); if (f) f.click(); }
});
