/* Yönetim A: Genel Bakış, Takvim ve Planlama, Dersler, Randevular */
var A = VIEWS.admin;
var AUDIT = [];
function audit(what, who) { AUDIT.unshift({ d: '10 Kas 09:3' + (AUDIT.length % 10), who: who || STAFF.filter(function (s) { return s.role === S.staff; })[0].n, what: what }); }

/* ---------- Genel Bakış (7.2) ---------- */
A.genel = function () {
  var role = S.staff, fin = role === 'Finans', plan = role === 'Planlama';
  var today = SLOTS.filter(function (s) { return s.day === NOW.day && s.status !== 'draft'; }).sort(function (a, b) { return a.hour - b.hour; });
  var live = today.filter(function (s) { return s.status !== 'cancelled'; });
  var pendB = BOOKINGS.filter(function (b) { return b.st === 'Onay bekliyor'; }).length;
  var pendP = PAYMENTS.filter(function (p) { return p.st === 'Ödeme kontrol ediliyor'; }).length;
  var cancelled = SLOTS.filter(function (s) { return s.status === 'cancelled'; }).length;
  var cards = [['p1', 'Bugünkü dersler', live.length, '#admin/takvim'], ['p2', 'Aktif öğrenciler', STUDENTS.filter(function (s) { return s.st === 'Aktif'; }).length, '#admin/ogrenciler'], ['p4', 'Bekleyen randevular', pendB, '#admin/randevular'], ['p3', 'Bekleyen ödemeler', pendP, '#admin/finans/bekleyen'], ['soft', 'Bugünkü iptaller', cancelled, '#admin/dersler']];
  if (fin) cards = cards.filter(function (c) { return c[1] !== 'Bugünkü iptaller' && c[1] !== 'Bekleyen randevular'; });
  if (plan) cards = cards.filter(function (c) { return c[1] !== 'Bekleyen ödemeler'; });
  var tiles = '<div class="g' + (cards.length > 4 ? 4 : cards.length) + '" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">' + cards.map(function (c) { return '<a class="tile ' + c[0] + ' stat" href="' + c[3] + '"><div class="l">' + c[1] + '</div><div class="n">' + c[2] + '</div><div class="small">Listeyi aç ›</div></a>'; }).join('') + '</div>';
  var prog = today.length ? today.map(function (s) { return slotRow(s, tag(sessState(s)) + '<button class="btn sm soft"' + da({ act: 'slot', id: s.id }) + '>Detay</button>', s.count + '/' + s.max); }).join('') : empty('Bugün planlanmış ders bulunmuyor', 'Takvime yeni bir ders ekleyebilirsin.', '<button class="btn" data-act="newsession">Ders planla</button>');
  var pend = '';
  if (!plan) PAYMENTS.filter(function (p) { return p.st === 'Ödeme kontrol ediliyor'; }).forEach(function (p) { pend += '<div class="li"><div><div class="t">Ödeme onayı · ' + p.payer + '</div><div class="small muted">' + p.pkg + ' · ' + money(p.paid) + (p.mismatch ? ' · tutar uyuşmuyor' : '') + '</div></div><button class="btn sm"' + da({ act: 'payDetail', id: p.id }) + '>İncele</button></div>'; });
  if (!fin) BOOKINGS.filter(function (b) { return b.st === 'Telafi bekliyor'; }).forEach(function (b) { pend += '<div class="li"><div><div class="t">Telafi bekliyor · ' + ST(b.s).n + '</div><div class="small muted">' + SL(b.slot).course + ' · ' + slotWhen(SL(b.slot)) + '</div></div><button class="btn sm soft"' + da({ act: 'toast', msg: 'Telafi planlama ekranı (demo).' }) + '>Planla</button></div>'; });
  SLOTS.filter(minGap).forEach(function (s) { if (!fin) pend += '<div class="li"><div><div class="t">▲ Min katılımcı eksik · ' + s.course + '</div><div class="small muted">' + slotWhen(s) + ' · ' + s.count + '/' + s.min + '. Kontrol: dersten ' + SETTINGS.minCheckH + ' saat önce</div></div><button class="btn sm soft"' + da({ act: 'slot', id: s.id }) + '>Aç</button></div>'; });
  NOTIFS.filter(function (n) { return n.st.indexOf('Başarısız') === 0; }).forEach(function (n) { pend += '<div class="li"><div><div class="t">✖ Bildirim gönderilemedi · ' + n.to + '</div><div class="small muted">' + n.ev + ' · ' + n.st + '</div></div><button class="btn sm soft" data-act="retry">Yeniden dene</button></div>'; });
  var recentSt = STUDENTS.slice().reverse().slice(0, 4).map(function (s) { return '<div class="li"><div><div class="t">' + stuLink(s.id) + '</div><div class="small muted">' + s.joined + ' · ' + s.br + '</div></div>' + tag(s.st) + '</div>'; }).join('');
  var recentPay = PAYMENTS.slice(0, 4).map(function (p) { return '<div class="li"><div><div class="t">' + p.payer + '</div><div class="small muted">' + p.pkg + ' · ' + p.d + '</div></div><div class="row start" style="gap:8px"><b>' + money(p.paid || p.amt) + '</b>' + tag(p.st) + '</div></div>'; }).join('');
  var load = TEACHERS.map(function (t) { var n = SLOTS.filter(function (s) { return s.t === t.id && s.status === 'open'; }).length; return '<div><div class="row"><span>' + t.n + '</span><b>' + n + ' ders</b></div><div class="bar"><i style="width:' + Math.min(100, n * 12) + '%"></i></div></div>'; }).join('');
  var hello = role === 'Finans' ? 'Günaydın, Zeynep' : (role === 'Planlama' ? 'Günaydın, Ahmet' : (role === 'Destek' ? 'Günaydın, Seda' : 'Günaydın, ' + who('admin').split(' ')[0]));
  var quick = (plan || role === 'Yönetici' || role === 'Süper yönetici' ? '<button class="btn" data-act="newsession">+ Ders planla</button>' : '') + (role !== 'Finans' ? '<button class="btn ghost" data-act="newstudent">+ Öğrenci ekle</button><button class="btn ghost" data-act="newbooking">+ Randevu oluştur</button>' : '<a class="btn ghost" href="#admin/finans/bekleyen">Bekleyen ödemeler</a>');
  return ph(hello, 'Salı 10 Kasım 2026', quick) + tiles +
    '<div class="g21">' + (fin ? '' : '<div class="tile"><h2>Bugünün ders programı</h2>' + prog + '</div>') + '<div class="tile"><h2>Bekleyen işlemler</h2>' + (pend || '<div class="muted">Bekleyen işlem yok.</div>') + '</div></div>' +
    '<div class="g3"><div class="tile"><h2>Son kayıt olan öğrenciler</h2>' + recentSt + '</div><div class="tile"><h2>Son finansal hareketler</h2>' + recentPay + '</div><div class="tile"><h2>Öğretmen yoğunluğu</h2>' + load + '</div></div>';
};
ACT.retry = function () { toast('Yedek kanal (e-posta) ile yeniden gönderildi.'); };

/* ---------- Takvim bileşeni (7.3) ---------- */
var WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'], WDFULL = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'], TODAY_D = 10;
S.cf = { t: '', br: '', type: '', st: '' };
function wdOf(d) { return (d + 5) % 7; }
function dNum(d) { return d > 30 ? d - 30 : d; }
function dMon(d) { return d > 30 ? 'Ara' : 'Kas'; }
function dLabel(d) { return WD[wdOf(d)] + ' ' + dNum(d) + ' ' + dMon(d); }
function isReal(d) { return d >= 9 && d <= 14; }
function calFilter(base) {
  return function (s) {
    var f = S.cf; if (base && !base(s)) return false;
    return (!f.t || s.t === f.t) && (!f.br || s.br === f.br) && (!f.type || s.type === f.type) && (!f.st || sessState(s) === f.st);
  };
}
function slotsOn(d, f) { return SLOTS.filter(function (s) { return s.day === wdOf(d) && s.status !== 'draft' || (s.day === wdOf(d) && S.staff !== 'Destek' && isReal(d)); }).filter(function (s) { return !f || f(s); }).sort(function (a, b) { return a.hour - b.hour; }); }
function evOpen(s, real, mode) {
  if (!real) return { tag: 'div', attr: ' title="Tekrarlı program (örnek)"' };
  if (mode === 'teacher') return { tag: 'a', attr: ' href="#teacher/ders/' + s.id + '"' };
  return { tag: 'div', attr: da({ act: 'slot', id: s.id }) };
}
function stGlyph(s) { return (TAGS[sessState(s)] || [0, '•'])[1]; }
function evHtml(s, real, mode) {
  var o = evOpen(s, real, mode);
  var x = !real ? 'Tekrarlı' : (minGap(s) ? 'Min ' + s.min + ' eksik' : sessState(s));
  return '<' + o.tag + ' class="ev ' + evClass(s) + (real ? '' : ' pat') + '" style="display:block"' + o.attr + '><b>' + stGlyph(s) + ' ' + s.course + (s.type === 'bireysel' ? ' · Bireysel' : '') + '</b>' + T(s.t).n + (real ? ' · ' + s.count + '/' + s.max : '') + '<br>' + x + '</' + o.tag + '>';
}
function dCard(s, real, mode) {
  var o = evOpen(s, real, mode);
  return '<' + o.tag + ' class="dcard ' + evClass(s) + (real ? '' : ' pat') + '"' + o.attr + '><div class="row"><b>' + s.course + (s.type === 'grup' ? ' · Grup' : ' · Bireysel') + '</b>' + (real ? tag(sessState(s)) : bd('Tekrarlı', 'soft')) + '</div><div class="small">' + T(s.t).n + ' · ' + hh(s.hour) + ' - ' + endTime(s) + '</div>' + (real && s.type === 'grup' ? meter(s.count, s.max) + '<div class="small">' + s.count + '/' + s.max + ' öğrenci' + (minGap(s) ? ' · min ' + s.min + ' eksik' : '') + '</div>' : '') + '</' + o.tag + '>';
}
/* hafta görünümü: ders süresi kadar uzayan bloklar, çakışanlar yan yana, "şimdi" çizgisi, boş saate tıkla */
var ROW_H = 56, DAY0 = 8;
function layoutDay(list) {
  var ev = list.map(function (s) { return { s: s, a: s.hour * 60, b: s.hour * 60 + (s.dur || 60) }; }).sort(function (x, y) { return x.a - y.a || x.b - y.b; }), out = [], cl = [], end = 0;
  function flush() { var lanes = []; cl.forEach(function (e) { var l = 0; while (lanes[l] > e.a) l++; lanes[l] = e.b; e.lane = l; }); cl.forEach(function (e) { e.n = lanes.length; out.push(e); }); cl = []; }
  ev.forEach(function (e) { if (cl.length && e.a >= end) flush(); end = cl.length ? Math.max(end, e.b) : e.b; cl.push(e); });
  flush(); return out;
}
function evBlock(e, real, mode) {
  var s = e.s, o = evOpen(s, real, mode), h = (e.b - e.a) / 60 * ROW_H - 3;
  var extra = !real ? 'Tekrarlı' : (minGap(s) ? 'Min ' + s.min + ' eksik' : sessState(s));
  return '<' + o.tag + ' class="evw ' + evClass(s) + (real ? '' : ' pat') + '" style="top:' + ((e.a / 60 - DAY0) * ROW_H) + 'px;height:' + h + 'px;left:' + (e.lane / e.n * 100) + '%;width:' + (100 / e.n) + '%"' + o.attr + ' title="' + slotTitle(s) + ' · ' + hh(s.hour) + ' - ' + endTime(s) + '"><b>' + stGlyph(s) + ' ' + s.course + (s.type === 'bireysel' ? ' · Bireysel' : '') + '</b>' + (h > 44 ? T(s.t).n + (real ? ' · ' + s.count + '/' + s.max : '') + '<br>' : '') + hh(s.hour).slice(0, 5) + '-' + endTime(s) + (h > 70 ? ' · ' + extra : '') + '</' + o.tag + '>';
}
function calWeek(start, f, mode) {
  var canNew = mode === 'admin' && S.staff !== 'Destek' && S.staff !== 'Finans';
  var h = '<div class="wgrid"><div class="wh"></div>';
  for (var i = 0; i < 6; i++) h += '<div class="wh' + (start + i === TODAY_D ? ' today' : '') + '">' + dLabel(start + i) + '</div>';
  h += '<div class="gut">' + HOURS.map(function (x) { return '<div class="gh" style="height:' + ROW_H + 'px">' + hh(x) + '</div>'; }).join('') + '</div>';
  for (var i = 0; i < 6; i++) {
    var d = start + i, real = isReal(d), evs = layoutDay(slotsOn(d, f)).map(function (e) { return evBlock(e, real, mode); }).join('');
    h += '<div class="dcw' + (d === TODAY_D ? ' today' : '') + (real && canNew ? ' click' : '') + '" style="height:' + HOURS.length * ROW_H + 'px"' + (real && canNew ? da({ act: 'calSlot', d: d }) + ' title="Boş saate tıkla: yeni ders"' : '') + '>' + evs + (d === TODAY_D ? '<i class="nowl" style="top:' + ((NOW.hour - DAY0) * ROW_H) + 'px" title="Şu an 09:30"></i>' : '') + '</div>';
  }
  var top = (start <= TODAY_D && TODAY_D <= start + 5) ? Math.max(0, (NOW.hour - DAY0 - 1) * ROW_H) : 0;
  return '<div class="calw" id="calscroll" data-top="' + top + '">' + h + '</div></div>' + (canNew ? '<div class="small muted" style="margin-top:8px">İpucu: boş bir saate tıklayınca o saat için yeni ders sihirbazı açılır.</div>' : '');
}
function nsInit(day, hour) { return { ns_course: 'Matematik', ns_t: 't1', ns_day: day, ns_hour: hour, ns_dur: 60, ns_type: 'grup', ns_min: 5, ns_max: 8, ns_pub: 'open', ns_lm: 'sabit', ns_close: 'Ders başlayana kadar', ns_rep: 'once' }; }
ACT.calSlot = function (d, el, e) {
  var y = e.clientY - el.getBoundingClientRect().top, hour = Math.min(23, DAY0 + Math.floor(y / ROW_H));
  openWiz('newsession', nsInit(+d.d - 9, hour)); toast('Ders sihirbazı ' + DAYS[+d.d - 9] + ' ' + hh(hour) + ' için hazır.');
};
function calDay(d, f, mode) {
  if (wdOf(d) === 6) return empty('Pazar günü ders yok', 'Başka bir günü seç.');
  var real = isReal(d), list = slotsOn(d, f), stu = 0, minE = 0;
  list.forEach(function (s) { if (s.status !== 'cancelled') stu += s.count; if (minGap(s)) minE++; });
  var rows = HOURS.map(function (hr) { var cs = list.filter(function (s) { return s.hour === hr; }); return '<div class="dayrow' + (cs.length ? '' : ' empty') + '"><div class="time small">' + hh(hr) + '</div><div class="dcol">' + cs.map(function (s) { return dCard(s, real, mode); }).join('') + '</div></div>'; }).join('');
  return '<div class="g3"><div class="tile p1 stat"><div class="l">Ders sayısı</div><div class="n">' + list.length + '</div></div><div class="tile p2 stat"><div class="l">' + (real ? 'Kayıtlı öğrenci' : 'Tekrarlı program') + '</div><div class="n">' + (real ? stu : '—') + '</div></div><div class="tile p3 stat"><div class="l">Min eksik ders</div><div class="n">' + (real ? minE : '—') + '</div></div></div>' +
    (list.length ? '' : empty('Bu filtreyle ders bulunamadı', 'Filtreleri temizleyip tekrar dene.', '<button class="btn" data-act="cfClear">Filtreleri temizle</button>')) + '<div class="tile" style="padding:14px"><div class="dayscroll">' + rows + '<div class="dayrow empty"><div class="time small">00:00</div><div class="dcol"></div></div></div></div>';
}
function calMonth(f, mode) {
  var h = '<div class="mgrid">' + WD.map(function (w) { return '<div class="mh">' + w + '</div>'; }).join('');
  for (var i = 0; i < 42; i++) {
    var n = i - 5, inM = n >= 1 && n <= 30, num = n < 1 ? n + 31 : (n > 30 ? n - 30 : n), list = inM ? slotsOn(n, f) : [], real = isReal(n);
    var chips = list.slice(0, 3).map(function (s) { return '<span class="mchip ' + evClass(s) + (real ? '' : ' pat') + '">' + stGlyph(s) + ' ' + hh(s.hour).slice(0, 5) + ' ' + s.course.split(' ')[0] + '</span>'; }).join('');
    h += '<div class="mcell' + (inM ? '' : ' out') + (n === TODAY_D ? ' today' : '') + '"' + (inM ? da({ act: 'calDay', d: n }) : '') + '><div class="mnum">' + num + '</div>' + chips + (list.length > 3 ? '<span class="small muted">+' + (list.length - 3) + ' daha</span>' : '') + '</div>';
  }
  return h + '</div><div class="small muted" style="margin-top:8px">9-14 Kasım gerçek haftadır; diğer günlerde tekrarlı program örnek gösterilir. Bir güne tıklayınca gün görünümü açılır.</div>';
}
function calByTeacher(d, f, mode) {
  var real = isReal(d);
  return '<div class="g4">' + TEACHERS.map(function (t) { var l = slotsOn(d, function (s) { return s.t === t.id && (!f || f(s)); }); return '<div class="tile"><div class="row"><h3>' + t.n + '</h3><span class="badge b-soft">' + l.length + ' ders</span></div><div class="small muted" style="margin-bottom:8px">' + t.br.join(', ') + '</div>' + (l.length ? l.map(function (s) { return dCard(s, real, mode); }).join('<div style="height:6px"></div>') : '<div class="muted small">Bu gün ders yok.</div>') + '</div>'; }).join('') + '</div>';
}
function calByType(d, f, mode) {
  var real = isReal(d);
  return '<div class="g2">' + [['grup', 'Grup dersleri'], ['bireysel', 'Bireysel dersler']].map(function (x) { var l = slotsOn(d, function (s) { return s.type === x[0] && (!f || f(s)); }); return '<div class="tile"><div class="row"><h3>' + x[1] + '</h3><span class="badge b-soft">' + l.length + '</span></div>' + (l.length ? l.map(function (s) { return dCard(s, real, mode); }).join('<div style="height:6px"></div>') : '<div class="muted small">Bu gün ders yok.</div>') + '</div>'; }).join('') + '</div>';
}
function calLegend() { return '<div class="legend"><span>✔ Kesinleşti</span><span>● Rezervasyona açık / ▲ min eksik</span><span>■ Kontenjan doldu</span><span>✖ İptal edildi</span><span>✔ Tamamlandı</span><span>↻ Planlama değişti</span><span>✎ Taslak</span><span class="muted">Durumlar renkle birlikte simge ve metinle de gösterilir.</span></div>'; }
function calendarPage(base, mode, title) {
  var views = mode === 'admin' ? ['Gün', 'Hafta', 'Ay', 'Öğretmene göre', 'Ders türüne göre'] : ['Gün', 'Hafta', 'Ay'];
  var v = tabOf('calv', window.innerWidth <= 700 ? 'Gün' : 'Hafta'); if (views.indexOf(v) < 0) v = 'Hafta';
  var d = S.calD || TODAY_D, start = d - wdOf(d), f = calFilter(base), mon = function (x) { return dMon(x) === 'Ara' ? 'Aralık' : 'Kasım'; }, sub;
  if (v === 'Hafta') sub = dNum(start) + ' ' + mon(start) + ' - ' + dNum(start + 5) + ' ' + mon(start + 5) + ' 2026 · 08:00 - 00:00'; else if (v === 'Ay') sub = 'Kasım 2026'; else sub = WDFULL[wdOf(d)] + ' ' + dNum(d) + ' ' + mon(d) + ' 2026';
  var acts = '<button class="btn ghost" data-act="calNav" data-n="-1">‹ Önceki</button><button class="btn ghost" data-act="calToday">Bugün</button><button class="btn ghost" data-act="calNav" data-n="1">Sonraki ›</button>' + (mode === 'admin' && allowed('admin', 'dersler') && S.staff !== 'Destek' ? '<button class="btn" data-act="newsession">+ Yeni ders</button>' : '');
  var sel = function (id, key, label, list) { return '<select class="in" id="' + id + '" data-chg="cfSet" data-k="' + key + '" aria-label="' + label + '"><option value="">' + label + ': tümü</option>' + list.map(function (x) { return '<option value="' + x[0] + '"' + (S.cf[key] === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>'; };
  var filters = '<div class="filters">' + (mode === 'admin' ? sel('cf_t', 't', 'Öğretmen', TEACHERS.map(function (t) { return [t.id, t.n]; })) : '') + sel('cf_br', 'br', 'Branş', BRANCHES.slice(1).map(function (b) { return [b, b]; })) + sel('cf_type', 'type', 'Ders türü', [['grup', 'Grup'], ['bireysel', 'Bireysel']]) + sel('cf_st', 'st', 'Durum', ['Kesinleşti', 'Rezervasyona açık', 'Kontenjan doldu', 'Tamamlandı', 'İptal edildi', 'Planlama değişti'].map(function (x) { return [x, x]; })) + '<button class="btn soft" data-act="cfClear">Temizle</button></div>';
  var body = v === 'Gün' ? calDay(d, f, mode) : v === 'Hafta' ? '<div class="tile" style="padding:14px">' + calWeek(start, f, mode) + '</div>' : v === 'Ay' ? '<div class="tile" style="padding:14px">' + calMonth(f, mode) + '</div>' : v === 'Öğretmene göre' ? calByTeacher(d, f, mode) : calByType(d, f, mode);
  return ph(title, sub, acts) + tabs('calv', views, v) + filters + body + calLegend();
}
ACT.cfSet = function (d, el) { S.cf[d.k] = el.value; render(); };
ACT.cfClear = function () { S.cf = { t: '', br: '', type: '', st: '' }; render(); };
ACT.calNav = function (d) {
  var v = tabOf('calv', 'Hafta'), n = +d.n, a = S.calD || TODAY_D;
  if (v === 'Ay') { toast('Demo: yalnızca Kasım 2026 verisi var.'); return; }
  var na = a + (v === 'Hafta' ? 7 * n : n); if (v !== 'Hafta' && wdOf(na) === 6) na += n;
  if (na < 1 || na > 30) { toast('Demo: yalnızca Kasım 2026 verisi var.'); return; }
  S.calD = na; render();
};
ACT.calToday = function () { S.calD = TODAY_D; render(); };
ACT.calDay = function (d) { S.calD = +d.d; S.tab.calv = 'Gün'; render(); };
A.takvim = function () { return calendarPage(null, 'admin', 'Takvim ve Planlama'); };

/* ---------- Ders detayı, iptal (etki özetiyle), planlama değişikliği ---------- */
ACT.slot = function (d) { openModal('slot', { id: +d.id }); };
MODALS.slot = function (d) {
  var s = SL(d.id), names = s.roster.map(function (id) { return stuLink(id); });
  if (s.count > s.roster.length) names.push('+' + (s.count - s.roster.length) + ' diğer');
  var link = s.lm === 'ozel' ? s.link + ' (derse özel)' : T(s.t).room + ' (öğretmenin sabit odası)';
  return { html: '<div class="row"><h2>' + slotTitle(s) + '</h2>' + tag(sessState(s)) + '</div><div class="stack">' +
    '<div class="kv"><span>Zaman</span><span>' + slotWhen(s) + '</span></div><div class="kv"><span>Öğretmen</span><span>' + T(s.t).n + '</span></div>' +
    '<div><div class="kv"><span>Kontenjan</span><span>' + s.count + ' / ' + s.max + ' (min ' + s.min + ')</span></div>' + meter(s.count, s.max) + '</div>' +
    '<div class="kv"><span>Öğrenciler</span><span>' + (names.join(', ') || '—') + '</span></div><div class="kv"><span>Ders linki</span><span>' + link + '</span></div></div>' +
    (minGap(s) ? '<div class="note" style="margin-top:12px">Dersten ' + SETTINGS.minCheckH + ' saat önce ' + s.min + ' öğrenciye ulaşılmazsa ders iptal edilir ve haklar telafi olarak korunur.</div>' : '') +
    '<div class="row" style="margin-top:18px;flex-wrap:wrap"><div class="acts">' + (s.status === 'open' || s.status === 'draft' ? '<button class="btn bad"' + da({ act: 'slotCancelAsk', id: s.id }) + '>Dersi iptal et</button><button class="btn soft"' + da({ act: 'moveSlot', id: s.id }) + '>Saati değiştir</button>' : '') + (s.status === 'draft' ? '<button class="btn ok"' + da({ act: 'publish', id: s.id }) + '>Yayınla</button>' : '') + '</div><button class="btn" data-act="close">Kapat</button></div>' };
};
ACT.slotCancelAsk = function (d) {
  var s = SL(+d.id), ims = s.roster.map(function (id) { return ST(id).n + ' · ' + (GD(ST(id).g) ? 'veliye de bildirim gider' : 'bildirim gider') + ' · hak telafi olarak korunur'; });
  if (s.count > s.roster.length) ims.push('+' + (s.count - s.roster.length) + ' öğrenci daha (aynı işlem)');
  if (s.series) ims.push('Seri dersi: "Bu ders ve sonraki tekrarlar" seçilirse sonraki ' + (s.series - 1) + ' tekrar da iptal edilir');
  confirmImpact({ title: 'Dersi iptal et', lead: slotTitle(s) + ' · ' + slotWhen(s) + '. Öğrenciler tek tek işlem yapmadan toplu olarak etkilenir.', impact: ims, count: s.count, danger: true, okLabel: 'Dersi iptal et', reason: true, scope: !!s.series, act: 'slotCancelDo', d: { id: s.id } });
};
ACT.slotCancelDo = function (d, a, b, reason, scope) {
  var s = SL(+d.id); s.status = 'cancelled'; if (scope === 'series') { s.seriesCancelled = true; reason += ' · seri (' + s.series + ' ders)'; }
  s.roster.forEach(function (id) { getW(id).mk.push({ n: 1, exp: '8 Oca 2027', why: 'Akademi iptali (' + s.course + ')' }); });
  BOOKINGS.forEach(function (bk) { if (bk.slot === s.id && bk.st !== 'Tamamlandı') bk.st = 'Telafi bekliyor'; });
  audit('Ders iptal edildi: ' + slotTitle(s) + ' (' + reason + ')'); render(); toast('Ders iptal edildi. ' + s.count + ' öğrenciye ve velilerine bildirim, telafi hakkı tanımlandı.');
};
ACT.moveSlot = function (d) { var s = SL(+d.id), oh = s.hour, om = s.moved; s.moved = true; s.hour = Math.min(22, s.hour + 1); audit('Ders saati değişti: ' + slotTitle(s)); closeModal(); toastUndo('Saat bir saat ileri alındı, öğrenciler bilgilendirildi.', function () { s.hour = oh; s.moved = om; }); };
ACT.publish = function (d) { var s = SL(+d.id); s.status = 'open'; audit('Ders yayınlandı'); closeModal(); toastUndo('Ders rezervasyona açıldı.', function () { s.status = 'draft'; }); };

/* ---------- Ders oluşturma sihirbazı (7.4) ---------- */
function optList(list, sel, fn) { return list.map(function (x) { var v = fn ? fn(x)[0] : x, l = fn ? fn(x)[1] : x; return '<option value="' + v + '"' + (String(sel) === String(v) ? ' selected' : '') + '>' + l + '</option>'; }).join(''); }
function clashOf(d) { var a = +d.ns_hour * 60, b = a + (+d.ns_dur); return SLOTS.filter(function (s) { return s.t === d.ns_t && s.day === +d.ns_day && s.status !== 'cancelled' && s.hour * 60 < b && s.hour * 60 + (s.dur || 60) > a; })[0]; }
WIZ.newsession = {
  title: 'Yeni ders oturumu', done_label: 'Dersi kaydet',
  steps: [
    { t: 'Adım 1 · Ders bilgisi', ids: ['ns_course', 'ns_desc'], html: function (d) { return '<div class="field"><label>Kurs / branş *</label><select class="in" id="ns_course">' + optList(COURSES, d.ns_course) + '</select></div><div class="field"><label>Ders açıklaması</label><textarea class="in" id="ns_desc" rows="3" placeholder="Örn. Üslü ifadelerde temel kurallar">' + (d.ns_desc || '') + '</textarea></div>'; } },
    { t: 'Adım 2 · Öğretmen ve zaman', ids: ['ns_t', 'ns_day', 'ns_hour', 'ns_dur'], check: function (d) { var c = clashOf(d); if (c) return 'Çakışma: ' + T(d.ns_t).n + ' bu saatte "' + c.course + '" dersinde (' + slotWhen(c) + ').'; if (T(d.ns_t).br.indexOf(d.ns_course) < 0 && d.ns_course !== 'Deneme Sınavı') return 'Uyarı: ' + T(d.ns_t).n + ' bu branşta yetkinlik listesinde değil. Branş atamasını Öğretmenler ekranından yap.'; },
      html: function (d) { return '<div class="g2" style="margin:0"><div class="field"><label>Öğretmen *</label><select class="in" id="ns_t">' + optList(TEACHERS, d.ns_t, function (t) { return [t.id, t.n + ' (' + t.br.join(', ') + ')']; }) + '</select></div><div class="field"><label>Tarih *</label><select class="in" id="ns_day">' + optList(DAYFULL, d.ns_day || 1, function (x, i) { return [DAYFULL.indexOf(x), x]; }) + '</select></div><div class="field"><label>Başlangıç saati *</label><select class="in" id="ns_hour">' + optList(HOURS, d.ns_hour || 14, function (x) { return [x, hh(x)]; }) + '</select></div><div class="field"><label>Süre</label><select class="in" id="ns_dur">' + optList([45, 60, 90], d.ns_dur || 60, function (x) { return [x, x + ' dk']; }) + '</select></div></div><div class="small muted">Bitiş saati, bir sonraki adımda özetle birlikte gösterilir.</div>'; } },
    { t: 'Adım 3 · Katılım ve kontenjan', ids: ['ns_type', 'ns_min', 'ns_max', 'ns_close', 'ns_rep'], check: function (d) { if (d.ns_type === 'grup' && +d.ns_min > +d.ns_max) return 'Minimum katılımcı, maksimumdan büyük olamaz.'; },
      html: function (d) { return '<div class="g2" style="margin:0"><div class="field"><label>Ders türü</label><select class="in" id="ns_type">' + optList(['grup', 'bireysel'], d.ns_type, function (x) { return [x, x === 'grup' ? 'Grup' : 'Bireysel']; }) + '</select></div><div class="field"><label>Rezervasyon kapanışı</label><select class="in" id="ns_close">' + optList(['Ders başlayana kadar', 'Dersten 1 saat önce', 'Dersten 24 saat önce'], d.ns_close) + '</select></div><div class="field"><label>Minimum katılımcı</label><input class="in" id="ns_min" type="number" value="' + (d.ns_min || 5) + '"></div><div class="field"><label>Maksimum katılımcı</label><input class="in" id="ns_max" type="number" value="' + (d.ns_max || 8) + '"></div><div class="field" style="grid-column:span 2"><label>Tekrar</label><select class="in" id="ns_rep">' + optList(['once', 'weekly'], d.ns_rep, function (x) { return [x, x === 'once' ? 'Tek seferlik' : 'Her hafta · 8 hafta (seri)']; }) + '</select></div></div><div class="small muted">Bireysel derste kontenjan otomatik 1 olur.</div>'; } },
    { t: 'Adım 4 · Yayın ve kontrol', ids: ['ns_pub', 'ns_lm', 'ns_link'], html: function (d) { return '<div class="g2" style="margin:0"><div class="field"><label>Yayın durumu</label><select class="in" id="ns_pub">' + optList(['open', 'draft'], d.ns_pub, function (x) { return [x, x === 'open' ? 'Öğrenci rezervasyonuna açık' : 'Taslak olarak kaydet']; }) + '</select></div><div class="field"><label>Ders bağlantısı</label><select class="in" id="ns_lm">' + optList(['sabit', 'ozel'], d.ns_lm, function (x) { return [x, x === 'sabit' ? 'Öğretmenin sabit linki' : 'Derse özel link']; }) + '</select></div><div class="field" style="grid-column:span 2"><label>Özel link (varsa)</label><input class="in" id="ns_link" value="' + (d.ns_link || '') + '" placeholder="meet.google.com/…"></div></div><div class="small muted">İptal koşulu: dersten ' + SETTINGS.cancelH + ' saat öncesine kadar ücretsiz iptal (Ayarlar).</div>'; } }
  ],
  summary: function (d) { var c = clashOf(d); return '<b>Özet:</b> ' + d.ns_course + ' · ' + T(d.ns_t).n + ' · ' + DAYFULL[+d.ns_day] + ' ' + hh(+d.ns_hour) + ' - ' + hh(+d.ns_hour + (+d.ns_dur / 60)) + ' · ' + (d.ns_type === 'grup' ? 'Grup, min ' + d.ns_min + ' / max ' + d.ns_max : 'Bireysel') + '<br>' + (c ? '✖ Çakışma var: ' + c.course + ' · ' + slotWhen(c) : '✔ Çakışma yok · ✔ ' + T(d.ns_t).n + ' bu saatte müsait'); },
  done: function (d) {
    var id = SLOTS.reduce(function (m, s) { return Math.max(m, s.id); }, 0) + 1, br = (d.ns_course === 'Üslü Sayılar' || d.ns_course === 'Deneme Sınavı') ? 'Matematik' : d.ns_course, bi = d.ns_type === 'bireysel';
    SLOTS.push({ id: id, course: d.ns_course, br: br, t: d.ns_t, day: +d.ns_day, hour: +d.ns_hour, type: d.ns_type, min: bi ? 1 : +d.ns_min, max: bi ? 1 : +d.ns_max, count: 0, roster: [], status: d.ns_pub || 'open', lm: d.ns_lm || 'sabit', link: d.ns_link, dur: +d.ns_dur || 60, series: d.ns_rep === 'weekly' ? 8 : 0 });
    audit('Ders oluşturuldu: ' + d.ns_course); render(); toast('Ders ' + (d.ns_pub === 'draft' ? 'taslak olarak kaydedildi.' : 'takvime eklendi ve öğrenci rezervasyonuna açıldı.'));
  }
};
ACT.newsession = function () { openWiz('newsession', nsInit(1, 18)); };

/* ---------- Dersler listesi ---------- */
A.dersler = function () {
  var cur = tabOf('ds', 'Tümü'), f = { 'Tümü': null, 'Rezervasyona açık': 'Rezervasyona açık', 'Kesinleşti': 'Kesinleşti', 'Taslak': 'Taslak', 'İptal edildi': 'İptal edildi', 'Tamamlandı': 'Tamamlandı' }[cur];
  var list = SLOTS.filter(function (s) { return !f || sessState(s) === f; }).sort(function (a, b) { return (a.day * 24 + a.hour) - (b.day * 24 + b.hour); });
  var rows = list.map(function (s) { return '<tr><td>' + slotTitle(s) + '</td><td>' + T(s.t).n + '</td><td>' + slotWhen(s) + '</td><td>' + s.count + '/' + s.max + (minGap(s) ? ' (min ' + s.min + ')' : '') + '</td><td>' + tag(sessState(s)) + '</td><td><button class="btn sm soft"' + da({ act: 'slot', id: s.id }) + '>Detay</button></td></tr>'; }).join('');
  return ph('Dersler', 'Tüm ders oturumları ve durumları', S.staff === 'Destek' ? '' : '<button class="btn" data-act="newsession">+ Yeni ders</button>') + tabs('ds', ['Tümü', 'Rezervasyona açık', 'Kesinleşti', 'Taslak', 'Tamamlandı', 'İptal edildi'], cur) +
    (rows ? (S.staff === 'Destek' ? '' : bulkBar('ses', [['publish', 'Yayınla'], ['notify', 'Hatırlatma gönder'], ['cancel', 'İptal et', 'bad']], list.map(function (s) { return String(s.id); }))) + withSel('<div class="tile tw"><table><tr><th>Ders</th><th>Öğretmen</th><th>Zaman</th><th>Doluluk</th><th>Durum</th><th></th></tr>' + rows + '</table></div>', 'ses', list.map(function (s) { return String(s.id); })) : empty('Bu durumda ders yok', 'Başka bir durum seç ya da yeni ders planla.'));
};

/* ---------- Randevular (7.5, 5.2) ---------- */
var BK_DESC = { 'Onay bekliyor': 'Rezervasyonun onaylanması bekleniyor.', 'Onaylandı': 'Randevu onaylandı.', 'İptal edildi': 'Bu randevu iptal edildi.', 'Tamamlandı': 'Ders tamamlandı.', 'Katılmadı': 'Katılım sağlanmadı.', 'Telafi bekliyor': 'Telafi planlaması bekleniyor.' };
function bk(id) { return BOOKINGS.filter(function (b) { return b.id === +id; })[0]; }
A.randevular = function () {
  var cur = tabOf('bk', 'Yaklaşan'), tf = S.bkT || '';
  var list = BOOKINGS.filter(function (b) {
    var s = SL(b.slot), u = until(s);
    var ok = cur === 'Bugün' ? s.day === NOW.day : cur === 'Yaklaşan' ? (u > 0 && b.st !== 'İptal edildi') : cur === 'Geçmiş' ? b.st === 'Tamamlandı' || b.st === 'Katılmadı' : cur === 'İptal edilen' ? b.st === 'İptal edildi' : b.st === 'Onay bekliyor';
    return ok && (!tf || s.t === tf);
  });
  var rows = list.map(function (b) {
    var s = SL(b.slot);
    return '<tr><td>#' + b.id + '</td><td>' + stuLink(b.s) + '</td><td>' + slotTitle(s) + '</td><td>' + T(s.t).n + '</td><td>' + slotWhen(s) + '</td><td>' + b.src + '</td><td>' + tag(b.st) + '</td><td>' + (b.st === 'Onay bekliyor' ? '<button class="btn sm ok"' + da({ act: 'bkOk', id: b.id }) + '>Onayla</button> <button class="btn sm soft"' + da({ act: 'bkNo', id: b.id }) + '>Reddet</button>' : '<button class="btn sm soft"' + da({ act: 'bkDetail', id: b.id }) + '>Detay</button>') + '</td></tr>';
  }).join('');
  return ph('Randevular', 'Onay modu: <b>' + SETTINGS.approval + '</b> (Ayarlar\'dan değiştirilir)', '<button class="btn" data-act="newbooking">+ Randevu oluştur</button>') + tabs('bk', ['Bugün', 'Yaklaşan', 'Geçmiş', 'İptal edilen', 'Onay bekleyen'], cur) +
    '<div class="filters"><select class="in" data-chg="bkT" aria-label="Öğretmen"><option value="">Öğretmen: tümü</option>' + optList(TEACHERS, tf, function (t) { return [t.id, t.n]; }) + '</select></div>' +
    (rows ? bulkBar('bk', [['approve', 'Onayla', 'ok'], ['reject', 'Reddet', 'bad'], ['remind', 'Hatırlat']], list.map(function (b) { return String(b.id); })) + withSel('<div class="tile tw"><table><tr><th>No</th><th>Öğrenci</th><th>Ders</th><th>Öğretmen</th><th>Zaman</th><th>Hak / kaynak</th><th>Durum</th><th>İşlem</th></tr>' + rows + '</table></div>', 'bk', list.map(function (b) { return String(b.id); })) : empty('Bu filtrede randevu yok', 'Başka bir sekme seç ya da yeni randevu oluştur.', '<button class="btn" data-act="newbooking">Randevu oluştur</button>'));
};
ACT.bkT = function (d, el) { S.bkT = el.value; render(); };
ACT.bkOk = function (d) { var b = bk(d.id); b.st = 'Onaylandı'; audit('Randevu onaylandı #' + d.id); render(); toastUndo('Randevu onaylandı. Öğrenciye ve öğretmene bildirim gitti.', function () { b.st = 'Onay bekliyor'; }); };
ACT.bkNo = function (d) { var b = bk(d.id), s = SL(b.slot); confirmImpact({ title: 'Randevuyu reddet', impact: [ST(b.s).n + ' · ' + slotTitle(s) + ' · hak/ödeme iade seçeneklerine yönlendirilir'], count: 1, danger: true, okLabel: 'Randevuyu reddet', act: 'bkNoDo', d: { id: d.id } }); };
ACT.bkNoDo = function (d) { var b = bk(d.id), s = SL(b.slot); b.st = 'İptal edildi'; s.count = Math.max(0, s.count - 1); s.roster = s.roster.filter(function (x) { return x !== b.s; }); render(); toast('Randevu reddedildi, kontenjan geri açıldı.'); };
ACT.bkDetail = function (d) { openModal('bkdetail', { id: +d.id }); };
MODALS.bkdetail = function (d) {
  var b = bk(d.id), s = SL(b.slot);
  return { html: '<div class="row"><h2>Randevu #' + b.id + '</h2>' + tag(b.st) + '</div><div class="small muted" style="margin-bottom:10px">' + BK_DESC[b.st] + '</div><div class="kv"><span>Öğrenci</span><span>' + stuLink(b.s) + '</span></div><div class="kv"><span>Ders</span><span>' + slotTitle(s) + '</span></div><div class="kv"><span>Öğretmen</span><span>' + T(s.t).n + '</span></div><div class="kv"><span>Zaman</span><span>' + slotWhen(s) + '</span></div><div class="kv"><span>Kullanılan hak / ödeme</span><span>' + b.src + '</span></div>' +
    '<div class="row" style="margin-top:16px"><button class="btn soft"' + da({ act: 'slot', id: s.id }) + '>Ders oturumuna git</button><button class="btn" data-act="close">Kapat</button></div>' };
};
ACT.newbooking = function () { openModal('newbooking'); };
MODALS.newbooking = function () {
  return { html: '<h2>Öğrenci adına randevu oluştur</h2><div class="field"><label>Öğrenci *</label><select class="in" id="nb_s">' + optList(STUDENTS, '', function (s) { return [s.id, s.n]; }) + '</select></div><div class="field"><label>Ders oturumu *</label><select class="in" id="nb_l">' + optList(SLOTS.filter(function (s) { return s.status === 'open' && until(s) > 0 && s.count < s.max; }), '', function (s) { return [s.id, slotTitle(s) + ' · ' + slotWhen(s) + ' (' + s.count + '/' + s.max + ')']; }) + '</select></div><div class="field"><label>Hak / ödeme kaynağı</label><select class="in" id="nb_src"><option>Hak</option><option>Havale</option><option>Nakit tahsilat</option></select></div><div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="saveBooking">Randevuyu oluştur</button></div>' };
};
ACT.saveBooking = function () {
  var sid = val('nb_s'), s = SL(+val('nb_l'));
  if (s.roster.indexOf(sid) >= 0) { toast('Bu öğrenci zaten bu derse kayıtlı.'); return; }
  var clash = SLOTS.filter(function (x) { return x.roster.indexOf(sid) >= 0 && x.day === s.day && x.hour === s.hour && x.status !== 'cancelled'; })[0];
  if (clash) { toast('Çakışma: ' + ST(sid).n + ' bu saatte "' + clash.course + '" dersinde.'); return; }
  s.roster.push(sid); s.count++; BOOKINGS.push({ id: 1060 + BOOKINGS.length, s: sid, slot: s.id, src: val('nb_src'), st: 'Onaylandı' });
  audit('Manuel randevu: ' + ST(sid).n); closeModal(); toast('Randevu oluşturuldu, öğrenciye bildirim gitti.');
};
