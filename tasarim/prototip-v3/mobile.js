/* Mobil için AYRI tasarım (web'in küçültülmüşü değil).
   Aynı veri ve aynı işlevler; düzen, gezinme ve etkileşim telefona göre yeniden tasarlandı:
   simgeli alt gezinme, tek ana eylem (FAB / tam genişlik düğme), gün şeridi + ajanda, filtre alt sayfası, iş kuyruğu. */
function MOB() { return window.innerWidth <= 700; }

/* ---------- simgeler ---------- */
var ICONS = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  ticket: '<path d="M4 8a2 2 0 0 0 0 8v2h16v-2a2 2 0 0 1 0-8V6H4z"/><path d="M12 7v10" stroke-dasharray="2 3"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 11h18"/>',
  bell: '<path d="M6 17v-6a6 6 0 0 1 12 0v6l2 2H4z"/><path d="M10 21h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c.7-3.5 3.3-5 7-5s6.3 1.5 7 5"/><circle cx="17" cy="9" r="2.5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  dot: '<circle cx="12" cy="12" r="3"/>'
};
function ico(n) { return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[n] || ICONS.dot) + '</svg>'; }
var PAGE_ICON = { ana: 'home', genel: 'home', 'ders-bul': 'search', randevular: 'cal', program: 'cal', bugun: 'cal', takvim: 'cal', paketler: 'ticket', odemeler: 'card', finans: 'card', bildirimler: 'bell', profil: 'user', gecmis: 'book', katilim: 'book', ogrenciler: 'users', dersler: 'list', destek: 'list', raporlar: 'book' };
var SHORT = { 'Ana Sayfam': 'Ana sayfa', 'Genel Bakış': 'Bugün', 'Ders Programım': 'Program', 'Bugünkü Derslerim': 'Bugün', 'Paketlerim ve Haklarım': 'Haklarım', 'Ders Programı': 'Program', 'Takvim ve Planlama': 'Takvim', 'Öğrencilerim': 'Öğrenci' };

/* alt gezinme: her rol için 4 ana sekme + Menü */
function bottomNav(p) {
  var keys = { admin: ['genel', 'takvim', 'randevular', 'finans'], teacher: ['ana', 'bugun', 'program', 'bildirimler'], student: ['ana', 'ders-bul', 'randevular', 'paketler'], parent: ['ana', 'program', 'odemeler', 'bildirimler'] }[p.role];
  if (p.role === 'admin') keys = keys.concat(['ogrenciler', 'destek', 'raporlar', 'bildirimler']);   /* yetkisiz menüler yerine yetkili olanlar öne çıkar */
  var items = keys.filter(function (k) { return allowed(p.role, k); }).map(function (k) { var l = menuLabel(p.role, k); return [k, SHORT[l] || l]; }).slice(0, 4);
  return '<nav class="bnav" aria-label="Alt gezinme">' + items.map(function (i) { return '<a class="' + (p.page === i[0] ? 'on' : '') + '" href="#' + p.role + '/' + i[0] + '">' + ico(PAGE_ICON[i[0]]) + '<span>' + i[1] + counter(p.role, i[0]) + '</span></a>'; }).join('') + '<a data-act="drawer">' + ico('menu') + '<span>Menü</span></a></nav>';
}

/* telefon/web geçişinde (pencere boyutu) ekran yeniden çizilir */
var _wasMob = MOB();
window.addEventListener('resize', function () { var m = MOB(); if (m !== _wasMob) { _wasMob = m; S._sc = false; render(); } });

/* ---------- ortak mobil bileşenler ---------- */
function dayName(d) { return DAYFULL[d] || ''; }
function mrow(s, o) {
  o = o || {};
  var full = s.count >= s.max, left = s.max - s.count;
  var sub = T(s.t).n + ' · ' + (s.type === 'grup' ? 'Grup' : 'Bireysel') + ' · ' + (s.type === 'grup' ? (full ? 'Dolu' : left + ' yer kaldı') : s.dur + ' dk');
  return '<div class="mrow' + (o.muted ? ' muted-row' : '') + '"' + da({ act: 'lessonDetail', id: s.id }) + '><div class="mt">' + hh(s.hour) + '<small>' + s.dur + ' dk</small></div><div class="mb"><b>' + s.course + '</b><span>' + sub + '</span>' + (s.type === 'grup' && s.count < s.min && !full ? '<em>' + s.min + ' kişi olunca kesinleşir</em>' : '') + '</div>' +
    (o.btn === false || full ? '' : '<button class="rbtn" aria-label="Randevu oluştur"' + da({ act: 'book', id: s.id }) + '>+</button>') + '</div>';
}
function filterCount() { return (S.br !== 'Tümü' ? 1 : 0) + (S.tp !== 'Tümü' ? 1 : 0) + ((S.dr || 'Tümü') !== 'Tümü' ? 1 : 0); }
function filterChips() {
  var a = []; if (S.br !== 'Tümü') a.push(['fbr', S.br]); if (S.tp !== 'Tümü') a.push(['ftp', S.tp]); if ((S.dr || 'Tümü') !== 'Tümü') a.push(['fdr', S.dr]);
  return a.length ? '<div class="mchips">' + a.map(function (x) { return '<button class="chip on" data-act="' + x[0] + '" data-v="Tümü">' + x[1] + ' ✕</button>'; }).join('') + '</div>' : '';
}
ACT.filterSheet = function () { openModal('mfilter'); };
MODALS.mfilter = function () {
  function grp(t, list, cur, act) { return '<h3>' + t + '</h3><div class="chips" style="flex-wrap:wrap">' + list.map(function (b) { return '<button class="chip ' + (cur === b ? 'on' : '') + '"' + da({ act: act, v: b }) + '>' + b + '</button>'; }).join('') + '</div>'; }
  return { html: '<div class="grab"></div><h2>Filtre</h2>' + grp('Branş', BRANCHES, S.br, 'fbr') + grp('Ders türü', ['Tümü', 'Grup', 'Bireysel'], S.tp, 'ftp') + grp('Tarih', ['Tümü', 'Bugün', 'Yakın günler'], S.dr || 'Tümü', 'fdr') + '<div class="row" style="margin-top:18px"><button class="btn soft" data-act="fclear">Temizle</button><button class="btn" data-act="close">Dersleri göster</button></div>' };
};

/* ================= ÖĞRENCİ: mobil tasarım ================= */
var _sAna = SV.ana, _sBul = SV['ders-bul'];
SV.ana = function () {
  if (!MOB()) return _sAna();
  var c = me(), up = upcoming(c.id), nx = up[0], hak = totalHak(c.id), mk = getW(c.id).mk.reduce(function (a, m) { return a + m.n; }, 0);
  var debt = PAYMENTS.filter(function (p) { return p.s === c.id && p.st === 'Ödeme bekleniyor'; })[0];
  var sug = SLOTS.filter(function (s) { return s.status === 'open' && until(s) > 0 && s.roster.indexOf(c.id) < 0 && s.count < s.max && c.br.indexOf(s.br) >= 0; }).slice(0, 4);
  var rest = up.slice(nx ? 1 : 0, 4);
  return '<div class="mhello"><small>Salı 10 Kasım</small><h1>Merhaba, ' + c.n.split(' ')[0] + '</h1></div>' +
    (c.st === 'Profil eksik' ? '<a class="mnote" href="#student/profil"><b>Profilini tamamla</b><span>Branş ve telefon bilgisi eksik ›</span></a>' : '') +
    (nx ? '<div class="hero-m"><small>Sıradaki ders · ' + untilText(nx) + '</small><div class="hh">' + nx.course + '</div><div class="hs">' + hh(nx.hour) + ' - ' + endTime(nx) + ' · ' + T(nx.t).n + '</div><button class="btn ghost block big"' + da({ act: 'enter', id: nx.id }) + '>Derse Katıl</button><a class="hlink" href="#student/randevular">Ders detayı ve iptal ›</a></div>'
      : '<div class="hero-m empty"><div class="hh">Henüz randevun yok</div><div class="hs">İlk dersini seç, saniyeler sürer.</div><a class="btn ghost block big" href="#student/ders-bul">Ders bul</a></div>') +
    '<div class="mstats"><a href="#student/paketler"><b>' + hak + '</b><span>kalan hak</span></a><a href="#student/randevular"><b>' + up.length + '</b><span>randevu</span></a><a href="#student/paketler"><b>' + mk + '</b><span>telafi</span></a>' + (debt ? '<a class="warn" href="#student/odemeler"><b>' + money(debt.amt) + '</b><span>ödeme bekliyor</span></a>' : '') + '</div>' +
    (rest.length ? '<div class="dhead">Yaklaşan derslerim</div>' + rest.map(function (s) { return mrow(s, { btn: false }); }).join('') : '') +
    (sug.length ? '<div class="dhead">Sana uygun dersler</div><div class="hscroll">' + sug.map(function (s) { return '<div class="sc"' + da({ act: 'lessonDetail', id: s.id }) + '><small>' + DAYS[s.day] + ' · ' + hh(s.hour) + '</small><b>' + s.course + '</b><span>' + T(s.t).n + '</span><button class="btn sm"' + da({ act: 'book', id: s.id }) + '>Randevu al</button></div>'; }).join('') + '</div>' : '') +
    '<a class="fab wide" href="#student/ders-bul">' + ico('search') + '<span>Ders bul</span></a>';
};
SV['ders-bul'] = function () {
  if (!MOB()) return _sBul();
  var c = me(), dr = S.dr || 'Tümü';
  var all = SLOTS.filter(function (s) { return s.status === 'open' && until(s) > 0 && s.roster.indexOf(c.id) < 0 && (S.br === 'Tümü' || s.br === S.br) && (S.tp === 'Tümü' || (S.tp === 'Grup' ? s.type === 'grup' : s.type === 'bireysel')) && (dr === 'Tümü' || (dr === 'Bugün' ? s.day === NOW.day : s.day <= 2)); }).sort(function (a, b) { return until(a) - until(b); });
  var avail = all.filter(function (s) { return s.count < s.max; }), full = all.filter(function (s) { return s.count >= s.max; }), days = {};
  avail.forEach(function (s) { (days[s.day] = days[s.day] || []).push(s); });
  var fc = filterCount();
  var h = '<div class="mhello"><h1>Ders Bul</h1></div><div class="mbar"><button class="btn soft" data-act="filterSheet">Filtre' + (fc ? ' (' + fc + ')' : '') + '</button><span class="muted small">' + avail.length + ' uygun ders</span></div>' + filterChips();
  Object.keys(days).sort(function (a, b) { return a - b; }).forEach(function (d) { h += '<div class="dhead sticky">' + dayName(+d) + ' · ' + days[d].length + ' ders</div>' + days[d].map(function (s) { return mrow(s); }).join(''); });
  if (!avail.length) h += empty('Bu filtreye uygun ders yok', 'Filtreyi değiştir ya da temizle.', '<button class="btn" data-act="fclear">Filtreyi temizle</button>');
  if (full.length) h += '<details class="mfull"><summary>Dolu dersler (' + full.length + ')</summary>' + full.map(function (s) { return mrow(s, { muted: true, btn: false }); }).join('') + '</details>';
  return h;
};

/* ================= YÖNETİM: mobil tasarım ================= */
var _aGenel = A.genel, _aTakvim = A.takvim;
A.genel = function () {
  if (!MOB()) return _aGenel();
  var role = S.staff, fin = role === 'Finans', plan = role === 'Planlama';
  var today = SLOTS.filter(function (s) { return s.day === NOW.day && s.status !== 'draft'; }).sort(function (a, b) { return a.hour - b.hour; });
  var live = today.filter(function (s) { return s.status !== 'cancelled'; });
  var pb = BOOKINGS.filter(function (b) { return b.st === 'Onay bekliyor'; }), pp = PAYMENTS.filter(function (p) { return p.st === 'Ödeme kontrol ediliyor'; });
  var over = 0; PAYMENTS.forEach(function (p) { if (p.overdue) over += p.amt - p.paid; });
  var q = '';
  if (!plan) pp.forEach(function (p) {
    q += '<div class="qitem"><div class="qh"><b>Ödeme onayı</b>' + tag(p.mismatch ? 'Kısmi ödeme' : 'Ödeme kontrol ediliyor') + '</div><div class="qb">' + p.payer + ' · ' + p.pkg + '<br><b>' + money(p.paid) + '</b>' + (p.mismatch ? ' · beklenen ' + money(p.amt) : '') + '</div><div class="qa">' + (p.mismatch || role === 'Destek' ? '' : '<button class="btn ok big"' + da({ act: 'payQuick', id: p.id }) + '>Onayla</button>') + '<button class="btn soft big"' + da({ act: 'payDetail', id: p.id }) + '>İncele</button></div></div>';
  });
  if (!fin) pb.forEach(function (b) { var s = SL(b.slot); q += '<div class="qitem"><div class="qh"><b>Randevu onayı</b>' + tag('Onay bekliyor') + '</div><div class="qb">' + ST(b.s).n + ' · ' + slotTitle(s) + '<br>' + slotWhen(s) + '</div><div class="qa"><button class="btn ok big"' + da({ act: 'bkOk', id: b.id }) + '>Onayla</button><button class="btn soft big"' + da({ act: 'bkNo', id: b.id }) + '>Reddet</button></div></div>'; });
  if (!fin) SLOTS.filter(minGap).forEach(function (s) { q += '<div class="qitem"><div class="qh"><b>Min katılımcı eksik</b>' + tag('Rezervasyona açık') + '</div><div class="qb">' + slotTitle(s) + ' · ' + slotWhen(s) + '<br>' + s.count + '/' + s.min + ' öğrenci</div><div class="qa"><button class="btn soft big"' + da({ act: 'slot', id: s.id }) + '>Aç</button></div></div>'; });
  NOTIFS.filter(function (n) { return n.st.indexOf('Başarısız') === 0; }).forEach(function (n) { q += '<div class="qitem"><div class="qh"><b>Bildirim gönderilemedi</b>' + tag('Başarısız') + '</div><div class="qb">' + n.to + ' · ' + n.ev + '</div><div class="qa"><button class="btn soft big" data-act="retry">Yeniden dene</button></div></div>'; });
  var load = TEACHERS.map(function (t) { var n = SLOTS.filter(function (s) { return s.t === t.id && s.status === 'open'; }).length; return '<div class="row"><span>' + t.n + '</span><b>' + n + ' ders</b></div><div class="bar"><i style="width:' + Math.min(100, n * 12) + '%"></i></div>'; }).join('');
  return '<div class="mhello"><small>Salı 10 Kasım</small><h1>Günaydın, ' + who('admin').split(' ')[0] + '</h1></div>' +
    '<div class="mpills">' + (fin ? '' : '<a href="#admin/takvim"><b>' + live.length + '</b> ders</a>') + (plan ? '' : '<a href="#admin/finans/bekleyen"><b>' + pp.length + '</b> dekont</a><a class="' + (over ? 'warn' : '') + '" href="#admin/finans/borclar"><b>' + money(over) + '</b> borç</a>') + (fin ? '' : '<a href="#admin/randevular"><b>' + pb.length + '</b> randevu</a>') + '</div>' +
    '<div class="dhead">Şimdi yapılacaklar' + (q ? ' · ' + (pp.length + pb.length) : '') + '</div>' + (q || '<div class="mnote ok"><b>Her şey yolunda</b><span>Bekleyen işlem yok.</span></div>') +
    (fin ? '' : '<div class="dhead">Bugünün programı</div>' + (today.length ? today.map(function (s) { return '<div class="mrow"' + da({ act: 'slot', id: s.id }) + '><div class="mt">' + hh(s.hour) + '<small>' + s.dur + ' dk</small></div><div class="mb"><b>' + s.course + '</b><span>' + T(s.t).n + ' · ' + s.count + '/' + s.max + '</span></div>' + tag(sessState(s)) + '</div>'; }).join('') : empty('Bugün planlanmış ders yok', '', '<button class="btn" data-act="newsession">Ders planla</button>'))) +
    '<details class="mfull"><summary>Daha fazla</summary><div class="tile" style="margin-top:10px"><h3>Öğretmen yoğunluğu</h3>' + load + '</div></details>' +
    (!fin && role !== 'Destek' ? '<button class="fab" data-act="newsession" aria-label="Yeni ders">+</button>' : '');
};
ACT.payQuick = function (d) { S.payRes = 'Onayla'; ACT.payApply({ id: d.id }); };

/* Takvim: gün şeridi + gün ajandası (mobilde ızgara yok) */
ACT.calWeek = function (d) { var na = (S.calD || TODAY_D) + 7 * (+d.n); if (na < 1 || na > 30) { toast('Demo: yalnızca Kasım 2026 verisi var.'); return; } S.calD = na; render(); };
ACT.calFilterSheet = function () { openModal('cfsheet'); };
MODALS.cfsheet = function () {
  function sel(key, label, list) { return '<div class="field"><label>' + label + '</label><select class="in" data-chg="cfSet" data-k="' + key + '"><option value="">Tümü</option>' + list.map(function (x) { return '<option value="' + x[0] + '"' + (S.cf[key] === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></div>'; }
  return { html: '<div class="grab"></div><h2>Filtre</h2>' + sel('t', 'Öğretmen', TEACHERS.map(function (t) { return [t.id, t.n]; })) + sel('br', 'Branş', BRANCHES.slice(1).map(function (b) { return [b, b]; })) + sel('type', 'Ders türü', [['grup', 'Grup'], ['bireysel', 'Bireysel']]) + sel('st', 'Durum', ['Kesinleşti', 'Rezervasyona açık', 'Kontenjan doldu', 'Tamamlandı', 'İptal edildi', 'Planlama değişti'].map(function (x) { return [x, x]; })) + '<div class="row"><button class="btn soft" data-act="cfClear">Temizle</button><button class="btn" data-act="close">Göster</button></div>' };
};
function calMobile(base, mode, title) {
  var v = tabOf('calv', 'Gün'); if (['Gün', 'Hafta', 'Ay'].indexOf(v) < 0) v = 'Gün';
  var d = S.calD || TODAY_D; if (wdOf(d) === 6) d += 1; var start = d - wdOf(d), f = calFilter(base);
  var fc = Object.keys(S.cf).filter(function (k) { return S.cf[k]; }).length, canNew = mode === 'admin' && S.staff !== 'Destek' && S.staff !== 'Finans';
  var strip = '<div class="dstrip"><button class="aro" data-act="calWeek" data-n="-1" aria-label="Önceki hafta">‹</button>';
  for (var i = 0; i < 6; i++) { var x = start + i, n = slotsOn(x, f).filter(function (s) { return s.status !== 'cancelled'; }).length; strip += '<button class="dpill' + (x === d ? ' on' : '') + (x === TODAY_D ? ' today' : '') + '"' + da({ act: 'calDay', d: x }) + '><small>' + WD[i] + '</small><b>' + dNum(x) + '</b><i>' + (n || '·') + '</i></button>'; }
  strip += '<button class="aro" data-act="calWeek" data-n="1" aria-label="Sonraki hafta">›</button></div>';
  var body, real = isReal(d), list = slotsOn(d, f);
  if (v === 'Gün') {
    body = '<div class="dhead">' + WDFULL[wdOf(d)] + ' ' + dNum(d) + ' ' + (dMon(d) === 'Ara' ? 'Aralık' : 'Kasım') + ' · ' + list.length + ' ders' + (real ? '' : ' (tekrarlı)') + '</div>' +
      (list.length ? list.map(function (s) {
        var o = evOpen(s, real, mode);
        return '<' + o.tag + ' class="mrow cal-' + evClass(s) + (real ? '' : ' pat') + '"' + o.attr + '><div class="mt">' + hh(s.hour) + '<small>' + endTime(s) + '</small></div><div class="mb"><b>' + stGlyph(s) + ' ' + s.course + (s.type === 'bireysel' ? ' · Bireysel' : '') + '</b><span>' + T(s.t).n + (real ? ' · ' + s.count + '/' + s.max : '') + '</span>' + (minGap(s) ? '<em>Min ' + s.min + ' eksik</em>' : '') + '</div>' + (real ? tag(sessState(s)) : '') + '</' + o.tag + '>';
      }).join('') : empty('Bu gün ders yok', fc ? 'Filtre açık, temizleyip tekrar dene.' : 'Yeni bir ders planlayabilirsin.', fc ? '<button class="btn" data-act="cfClear">Filtreyi temizle</button>' : (canNew ? '<button class="btn" data-act="newsession">Ders planla</button>' : '')));
  } else if (v === 'Hafta') body = '<div class="tile" style="padding:10px">' + calWeek(start, f, mode) + '</div>';
  else body = '<div class="tile" style="padding:10px">' + calMonth(f, mode) + '</div>';
  return '<div class="mhello"><h1>' + title + '</h1></div>' + strip + '<div class="mbar"><div class="seg2">' + ['Gün', 'Hafta', 'Ay'].map(function (t) { return '<button class="' + (t === v ? 'on' : '') + '"' + da({ act: 'tab', g: 'calv', v: t }) + '>' + t + '</button>'; }).join('') + '</div><button class="btn soft sm" data-act="calFilterSheet">Filtre' + (fc ? ' (' + fc + ')' : '') + '</button></div>' + body + (canNew ? '<button class="fab" data-act="newsession" aria-label="Yeni ders">+</button>' : '');
}
A.takvim = function () { return MOB() ? calMobile(null, 'admin', 'Takvim') : _aTakvim(); };
var _tProgram = TV.program;
TV.program = function () { return MOB() ? calMobile(function (s) { return s.t === TID && s.status !== 'draft'; }, 'teacher', 'Programım') : _tProgram(); };
