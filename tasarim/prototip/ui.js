/* Altyapı: durum, yönlendirme, ortak bileşenler, giriş ekranı */
var S = { role: null, uid: null, menu: false, modal: null, tab: {}, br: 'Tümü', tp: 'Tümü', ledgerSid: 's1', pay: { method: 'iyzico' } };
var VIEWS = { admin: {}, teacher: {}, student: {}, parent: {} };
var MODALS = {};
var ACT = {};
var ROLE_NAME = { admin: 'Yönetici', teacher: 'Öğretmen', student: 'Öğrenci', parent: 'Veli' };
var NAV = {
  admin: [['dashboard', 'Gösterge'], ['takvim', 'Takvim'], ['randevular', 'Randevular'], ['kullanicilar', 'Kullanıcılar'], ['paketler', 'Paketler'], ['odemeler', 'Ödemeler']],
  teacher: [['bugun', 'Bugün'], ['hafta', 'Program'], ['musaitlik', 'Müsaitlik'], ['profil', 'Profil']],
  student: [['ana', 'Ana sayfa'], ['ders-bul', 'Ders bul'], ['derslerim', 'Derslerim'], ['haklarim', 'Haklarım'], ['odemelerim', 'Ödemeler']],
  parent: [['cocuk', 'Çocuğum'], ['odemeler', 'Ödemeler'], ['bildirimler', 'Bildirimler']]
};
var MORE = [['hak-defteri', 'Hak defteri'], ['bildirimler', 'Bildirimler'], ['kurslar', 'Kurs ve branş'], ['ayarlar', 'Ayarlar'], ['roller', 'Roller ve yetkiler']];
var HOME = { admin: 'dashboard', teacher: 'bugun', student: 'ana', parent: 'cocuk' };

/* ---------- yardımcılar ---------- */
function da(o) { var s = ''; for (var k in o) s += ' data-' + k + '="' + o[k] + '"'; return s; }
function bd(t, k) { return '<span class="badge b-' + k + '">' + t + '</span>'; }
function ph(title, sub, acts) { return '<div class="ph"><div><h1>' + title + '</h1>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div><div class="acts">' + (acts || '') + '</div></div>'; }
function tabs(g, list, cur) { return '<div class="tabs">' + list.map(function (v) { return '<button class="' + (v === cur ? 'on' : '') + '"' + da({ act: 'tab', g: g, v: v }) + '>' + v + '</button>'; }).join('') + '</div>'; }
function tabOf(g, def) { return S.tab[g] || def; }
function meter(a, b) { return '<div class="meter"><i style="width:' + Math.min(100, Math.round(a / b * 100)) + '%"></i></div>'; }
function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }
function sw(id, on, act, extra) { return '<label class="sw"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + (act ? ' data-chg="' + act + '"' : '') + (extra || '') + '><i></i></label>'; }
function toast(msg) {
  var old = document.querySelector('.toast'); if (old) old.remove();
  var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  clearTimeout(window._tt); window._tt = setTimeout(function () { t.remove(); }, 3200);
}
function openModal(name, data) { S.modal = { name: name, data: data || {} }; render(); }
function closeModal() { S.modal = null; render(); }
function me() { return ST(S.uid); }
function stBadge(st) {
  var k = { 'Ödendi': 'ok', 'onaylı': 'ok', 'Dekont bekliyor': 'warn', 'bekliyor': 'warn', 'Vadesi geçti': 'bad', 'iptal': 'bad', 'İade istendi': 'info', 'Ödenmedi': 'warn', 'İade edildi': 'soft', 'Reddedildi': 'bad' }[st] || 'soft';
  return bd(st, k);
}
function slotRow(s, right, extra) {
  return '<div class="li"><div class="row start" style="gap:14px"><div class="time">' + hh(s.hour) + '</div><div><div class="t">' + s.course + ' · ' + (s.type === 'grup' ? 'Grup' : 'Bireysel') + '</div><div class="small muted">' + T(s.t).n + ' · ' + DAYS[s.day] + ' Kas' + (extra ? ' · ' + extra : '') + '</div></div></div><div class="row start" style="gap:8px">' + (right || '') + '</div></div>';
}

/* ---------- yönlendirme ---------- */
function route() {
  var p = location.hash.replace('#', '').split('/');
  var role = p[0];
  if (!NAV[role]) return { role: null };
  if (S.role !== role) { S.role = role; if (!S.uid) S.uid = role === 'student' ? 's1' : null; }
  var page = p[1] || HOME[role];
  return { role: role, page: page, arg: p[2] };
}
function render() {
  var p = route(), html;
  if (!p.role) html = loginView(); else html = shell(p);
  document.getElementById('app').innerHTML = html + (S.modal ? modalView() : '');
}
window.addEventListener('hashchange', function () { S.menu = false; S.modal = null; render(); window.scrollTo(0, 0); });

function shell(p) {
  var v = VIEWS[p.role][p.page];
  if (!v) { var allm = MORE.some(function (m) { return m[0] === p.page; }); if (!allm) { location.hash = '#' + p.role + '/' + HOME[p.role]; return ''; } }
  var body = v ? v(p.arg) : '<div class="tile">Bu ekran hazırlanıyor.</div>';
  return '<div class="shell">' + navHtml(p) + body + '</div>';
}
function userName(role) {
  if (role === 'admin') return 'Mehmet B.';
  if (role === 'teacher') return 'Ayşe H.';
  if (role === 'parent') return 'Selin A.';
  return me() ? me().n : 'Öğrenci';
}
function navHtml(p) {
  var items = NAV[p.role].map(function (i) { return '<a href="#' + p.role + '/' + i[0] + '" class="' + (p.page === i[0] ? 'on' : '') + '">' + i[1] + '</a>'; }).join('');
  if (p.role === 'admin') {
    var onMore = MORE.some(function (m) { return m[0] === p.page; });
    items += '<button class="lnk ' + (onMore ? 'on' : '') + '"' + da({ act: 'menu', m: 'more' }) + '>Daha fazla ▾</button>';
  }
  var menu = '';
  if (S.menu === 'more') menu = '<div class="menu">' + MORE.map(function (m) { return '<a href="#admin/' + m[0] + '">' + m[1] + '</a>'; }).join('') + '</div>';
  if (S.menu === 'user') menu = '<div class="menu right"><a href="#">Rol değiştir (demo)</a><hr><a href="#" data-act="logout">Çıkış</a></div>';
  return '<div class="navwrap"><nav class="nav"><span class="brand">Akademi<small>' + ROLE_NAME[p.role] + '</small></span><div class="links">' + items + '</div><span class="who"' + da({ act: 'menu', m: 'user' }) + '>' + userName(p.role) + ' ▾</span></nav>' + menu + '</div>';
}
function modalView() {
  var m = MODALS[S.modal.name]; if (!m) return '';
  var r = m(S.modal.data);
  return '<div class="ov" data-act="close"><div class="sheet' + (r.wide ? ' wide' : '') + '">' + r.html + '</div></div>';
}

/* ---------- ortak eylemler ---------- */
ACT.menu = function (d) { S.menu = S.menu === d.m ? false : d.m; render(); };
ACT.close = function (d, el, e) { if (el.classList.contains('ov') && e.target !== el) return; closeModal(); };
ACT.tab = function (d) { S.tab[d.g] = d.v; render(); };
ACT.logout = function () { S.role = null; S.uid = null; location.hash = ''; render(); };
ACT.login = function (d) {
  S.role = d.role; S.uid = d.uid || null; S.menu = false;
  var h = '#' + d.role + '/' + HOME[d.role];
  if (location.hash === h) render(); else location.hash = h;
};
ACT.toast = function (d) { toast(d.msg); };
ACT.otp = function () { toast('Doğrulama kodu WhatsApp ile gönderildi (demo: herhangi bir kod geçerli).'); };
ACT.loginfake = function () { toast('Demo: aşağıdaki hızlı girişlerden birini seç.'); };

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]');
  if (!el) { if (S.menu && !e.target.closest('.menu')) { S.menu = false; render(); } return; }
  var fn = ACT[el.getAttribute('data-act')];
  if (fn) { if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault(); fn(el.dataset, el, e); }
});
document.addEventListener('change', function (e) {
  var a = e.target.getAttribute && e.target.getAttribute('data-chg');
  if (a && ACT[a]) ACT[a](e.target.dataset, e.target, e);
});

/* ---------- giriş ---------- */
function loginView() {
  var cur = tabOf('login', 'E-posta ve şifre');
  var form = cur === 'E-posta ve şifre'
    ? '<div class="field"><label>E-posta</label><input class="in" placeholder="ornek@mail.com"></div><div class="field"><label>Şifre</label><input class="in" type="password" placeholder="••••••••"></div><button class="btn block" data-act="loginfake">Giriş yap</button><div class="small muted" style="margin-top:10px;text-align:center">Şifremi unuttum</div>'
    : '<div class="field"><label>Telefon</label><input class="in" placeholder="05xx xxx xx xx"></div><div class="row" style="gap:8px"><button class="btn block" data-act="otp">WhatsApp ile kod gönder</button><button class="btn soft block" data-act="otp">SMS ile gönder</button></div><div class="otp"><input class="in" maxlength="1"><input class="in" maxlength="1"><input class="in" maxlength="1"><input class="in" maxlength="1"><input class="in" maxlength="1"><input class="in" maxlength="1"></div><button class="btn block" data-act="loginfake">Kodu doğrula</button>';
  return '<div class="shell"><div class="login"><div class="box stack">' +
    '<div class="tile dark" style="text-align:center"><div style="font-size:30px;font-weight:700">Akademi</div><div class="muted">Online modüler eğitim platformu</div></div>' +
    '<div class="tile">' + tabs('login', ['E-posta ve şifre', 'Telefon ile kod'], cur) + form + '</div>' +
    '<div class="tile p2"><h3>Demo girişleri</h3><div class="small" style="margin-bottom:10px">Gerçek giriş yok, aşağıdan bir rol seç.</div><div class="demo">' +
    '<button class="btn" data-act="login" data-role="admin">Yönetici</button>' +
    '<button class="btn" data-act="login" data-role="teacher">Öğretmen (Ayşe H.)</button>' +
    '<button class="btn" data-act="login" data-role="student" data-uid="s1">Öğrenci (Elif, 20)</button>' +
    '<button class="btn" data-act="login" data-role="student" data-uid="s2">Öğrenci (Kerem, 15)</button>' +
    '<button class="btn ghost" data-act="login" data-role="parent" style="grid-column:span 2">Veli (Selin A.)</button></div></div>' +
    '</div></div></div>';
}
document.addEventListener('DOMContentLoaded', render);
