/* Yönetici paneli */
var A = VIEWS.admin;

/* ---------- Takvim bileşeni (gün / hafta / ay, 08:00 - 00:00) ---------- */
var WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
var WDFULL = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
var TODAY_D = 10;                                   // Kasım ayının günü (demo "bugün")
function wdOf(d) { return (d + 5) % 7; }            // 1 Kasım 2026 = Pazar
function dNum(d) { return d > 30 ? d - 30 : d; }
function dMon(d) { return d > 30 ? 'Ara' : 'Kas'; }
function dLabel(d) { return WD[wdOf(d)] + ' ' + dNum(d) + ' ' + dMon(d); }
function isReal(d) { return d >= 9 && d <= 14; }    // gerçek veri sadece bu hafta, diğer günler tekrarlı program
function slotsOn(d, f) { return SLOTS.filter(function (s) { return s.day === wdOf(d) && (!f || f(s)); }).sort(function (a, b) { return a.hour - b.hour; }); }
function evOpen(s, real, mode) {
  if (!real) return { tag: 'div', attr: ' title="Tekrarlı program (örnek)"' };
  if (mode === 'teacher') return { tag: 'a', attr: ' href="#teacher/ders/' + s.id + '"' };
  return { tag: 'div', attr: da({ act: 'slot', id: s.id }) };
}
function evHtml(s, real, mode) {
  var st = slotState(s), o = evOpen(s, real, mode);
  var extra = !real ? 'Tekrarlı' : (s.status === 'cancelled' ? 'İptal' : (s.type === 'grup' && s.status === 'open' && s.count < s.min ? 'Min ' + s.min + ' eksik' : ''));
  return '<' + o.tag + ' class="ev ' + st + (real ? '' : ' pat') + '" style="display:block"' + o.attr + '><b>' + s.course + (s.type === 'bireysel' ? ' · Bireysel' : '') + '</b>' + T(s.t).n + (real ? ' · ' + s.count + '/' + s.max : '') + (extra ? '<br>' + extra : '') + '</' + o.tag + '>';
}
function dCard(s, real, mode) {
  var st = slotState(s), o = evOpen(s, real, mode);
  var tag = s.status === 'cancelled' ? bd('İptal', 'bad') : s.status === 'done' ? bd('Yapıldı', 'soft') : (s.type === 'bireysel' ? bd('Bireysel', 'info') : (s.count >= s.min ? bd('Kesinleşti', 'ok') : bd('Min ' + s.min + ' eksik', 'warn')));
  return '<' + o.tag + ' class="dcard ' + st + (real ? '' : ' pat') + '"' + o.attr + '><div class="row"><b>' + s.course + (s.type === 'grup' ? ' · Grup' : ' · Bireysel') + '</b>' + (real ? tag : bd('Tekrarlı', 'soft')) + '</div><div class="small">' + T(s.t).n + ' · ' + hh(s.hour) + ' - ' + hh(s.hour + 1) + '</div>' +
    (real && s.type === 'grup' ? meter(s.count, s.max) + '<div class="small">' + s.count + '/' + s.max + ' öğrenci</div>' : '') + '</' + o.tag + '>';
}
function calWeek(start, f, mode) {
  var h = '<div class="cal"><div class="hd"></div>';
  for (var i = 0; i < 6; i++) h += '<div class="hd' + (start + i === TODAY_D ? ' today' : '') + '">' + dLabel(start + i) + '</div>';
  HOURS.forEach(function (hr) {
    h += '<div class="tm">' + hh(hr) + '</div>';
    for (var i = 0; i < 6; i++) {
      var d = start + i, real = isReal(d);
      h += '<div class="cc' + (d === TODAY_D ? ' today' : '') + '">' + slotsOn(d, function (s) { return s.hour === hr && (!f || f(s)); }).map(function (s) { return evHtml(s, real, mode); }).join('') + '</div>';
    }
  });
  return h + '<div class="tm">00:00</div></div>';
}
function calDay(d, f, mode) {
  if (wdOf(d) === 6) return '<div class="tile">Pazar günü ders yok.</div>';
  var real = isReal(d), list = slotsOn(d, f);
  var stu = 0, minE = 0; list.forEach(function (s) { if (s.status !== 'cancelled') stu += s.count; if (s.status === 'open' && s.type === 'grup' && s.count < s.min) minE++; });
  var rows = HOURS.map(function (hr) {
    var cs = list.filter(function (s) { return s.hour === hr; });
    return '<div class="dayrow' + (cs.length ? '' : ' empty') + '"><div class="time small">' + hh(hr) + '</div><div class="dcol">' + (cs.length ? cs.map(function (s) { return dCard(s, real, mode); }).join('') : '') + '</div></div>';
  }).join('');
  return '<div class="g3"><div class="tile p1 stat"><div class="l">Ders sayısı</div><div class="n">' + list.length + '</div></div>' +
    '<div class="tile p2 stat"><div class="l">' + (real ? 'Toplam kayıtlı öğrenci' : 'Tekrarlı program') + '</div><div class="n">' + (real ? stu : '—') + '</div></div>' +
    '<div class="tile p3 stat"><div class="l">Min eksik ders</div><div class="n">' + (real ? minE : '—') + '</div></div></div>' +
    '<div class="tile" style="padding:14px"><div class="dayscroll">' + rows + '<div class="dayrow empty"><div class="time small">00:00</div><div class="dcol"></div></div></div></div>';
}
function calMonth(f, mode) {
  var h = '<div class="mgrid">' + WD.map(function (w) { return '<div class="mh">' + w + '</div>'; }).join('');
  for (var i = 0; i < 42; i++) {
    var n = i - 5, inM = n >= 1 && n <= 30, num = n < 1 ? n + 31 : (n > 30 ? n - 30 : n);
    var list = inM ? slotsOn(n, f) : [], real = isReal(n);
    var chips = list.slice(0, 3).map(function (s) { return '<span class="mchip ' + slotState(s) + (real ? '' : ' pat') + '">' + hh(s.hour).slice(0, 5) + ' ' + s.course.split(' ')[0] + '</span>'; }).join('');
    var more = list.length > 3 ? '<span class="small muted">+' + (list.length - 3) + ' daha</span>' : '';
    h += '<div class="mcell' + (inM ? '' : ' out') + (n === TODAY_D ? ' today' : '') + '"' + (inM ? da({ act: 'calDay', d: n }) : '') + '><div class="mnum">' + num + '</div>' + chips + more + '</div>';
  }
  return h + '</div><div class="small muted" style="margin-top:8px">9-14 Kasım gerçek haftadır, diğer günlerde tekrarlı program örnek olarak gösterilir. Bir güne tıklayınca gün görünümü açılır.</div>';
}
function calLegend() {
  return '<div class="legend"><span><i class="dot-i" style="background:var(--okbg)"></i>Min sağlandı</span><span><i class="dot-i" style="background:var(--warnbg)"></i>Min eksik (kontrol dersten ' + SETTINGS.minCheckH + ' saat önce)</span><span><i class="dot-i" style="background:var(--p4)"></i>Bireysel</span><span><i class="dot-i" style="background:var(--badbg)"></i>İptal</span><span><i class="dot-i" style="background:#e3e0d8"></i>Yapıldı</span></div>';
}
function calendarPage(f, mode, title) {
  var v = tabOf('calv', 'Hafta'), d = S.calD || TODAY_D, start = d - wdOf(d), sub;
  if (v === 'Gün') sub = WDFULL[wdOf(d)] + ' ' + dNum(d) + ' ' + (dMon(d) === 'Ara' ? 'Aralık' : 'Kasım') + ' 2026 · 08:00 - 00:00';
  else if (v === 'Hafta') sub = dNum(start) + ' ' + (dMon(start) === 'Ara' ? 'Aralık' : 'Kasım') + ' - ' + dNum(start + 5) + ' ' + (dMon(start + 5) === 'Ara' ? 'Aralık' : 'Kasım') + ' 2026 · 08:00 - 00:00';
  else sub = 'Kasım 2026';
  var acts = '<button class="btn ghost" data-act="calNav" data-n="-1">‹ Önceki</button><button class="btn ghost" data-act="calToday">Bugün</button><button class="btn ghost" data-act="calNav" data-n="1">Sonraki ›</button>' + (mode === 'admin' ? '<button class="btn" data-act="newslot">+ Yeni ders</button>' : '');
  var body = v === 'Gün' ? calDay(d, f, mode) : (v === 'Hafta' ? '<div class="tile" style="padding:14px">' + calWeek(start, f, mode) + '</div>' : '<div class="tile" style="padding:14px">' + calMonth(f, mode) + '</div>');
  return ph(title, sub, acts) + tabs('calv', ['Gün', 'Hafta', 'Ay'], v) + body + calLegend();
}
ACT.calNav = function (d) {
  var v = tabOf('calv', 'Hafta'), n = +d.n, a = S.calD || TODAY_D;
  if (v === 'Ay') { toast('Demo: yalnızca Kasım 2026 verisi var.'); return; }
  var na = a + (v === 'Gün' ? n : 7 * n);
  if (v === 'Gün' && wdOf(na) === 6) na += n;
  if (na < 1 || na > 30) { toast('Demo: yalnızca Kasım 2026 verisi var.'); return; }
  S.calD = na; render();
};
ACT.calToday = function () { S.calD = TODAY_D; render(); };
ACT.calDay = function (d) { S.calD = +d.d; S.tab.calv = 'Gün'; render(); };

/* ---------- Gösterge ---------- */
A.dashboard = function () {
  var today = SLOTS.filter(function (s) { return s.day === NOW.day && s.status !== 'cancelled'; }).sort(function (a, b) { return a.hour - b.hour; });
  var pendB = BOOKINGS.filter(function (b) { return b.st === 'bekliyor'; }).length;
  var pendP = PAYMENTS.filter(function (p) { return p.st === 'Dekont bekliyor'; }).length;
  var over = 0; PAYMENTS.forEach(function (p) { if (p.st === 'Vadesi geçti') over += p.amt; });
  var warn = SLOTS.filter(function (s) { return s.status === 'open' && s.type === 'grup' && s.count < s.min; });
  var alerts = warn.map(function (s) {
    return '<div class="li"><div><div class="t">' + s.course + ' · ' + slotWhen(s) + '</div><div class="small muted">' + s.count + '/' + s.min + ' öğrenci, ' + (s.min - s.count) + ' kişi daha gerekli. Kontrol: dersten ' + SETTINGS.minCheckH + ' saat önce</div></div>' + '<button class="btn sm soft"' + da({ act: 'slot', id: s.id }) + '>Aç</button></div>';
  }).join('');
  PAYMENTS.filter(function (p) { return p.st === 'Vadesi geçti'; }).forEach(function (p) {
    alerts += '<div class="li"><div><div class="t">Vadesi geçen ödeme · ' + p.payer + '</div><div class="small muted">' + p.pkg + ' · ' + money(p.amt) + '</div></div><button class="btn sm soft"' + da({ act: 'remind', id: p.id }) + '>Hatırlat</button></div>';
  });
  NOTIFS.filter(function (n) { return n.st.indexOf('Başarısız') === 0; }).forEach(function (n) {
    alerts += '<div class="li"><div><div class="t">WhatsApp gönderilemedi · ' + n.to + '</div><div class="small muted">' + n.ev + ' · ' + n.st + '</div></div><button class="btn sm soft"' + da({ act: 'retry' }) + '>Yeniden dene</button></div>';
  });
  return ph('Merhaba, Mehmet', 'Salı 10 Kasım · bugünün özeti') +
    '<div class="g4"><div class="tile p1 stat"><div class="l">Bugünün dersleri</div><div class="n">' + today.length + '</div></div>' +
    '<div class="tile p2 stat"><div class="l">Onay bekleyen randevu</div><div class="n">' + pendB + '</div></div>' +
    '<div class="tile p4 stat"><div class="l">Onay bekleyen dekont</div><div class="n">' + pendP + '</div></div>' +
    '<div class="tile p3 stat"><div class="l">Vadesi geçen borç</div><div class="n">' + money(over) + '</div></div></div>' +
    '<div class="g2"><div class="tile"><h2>Bugünkü dersler</h2>' + today.map(function (s) { return slotRow(s, bd(s.count + '/' + s.max, s.count >= s.min ? 'ok' : 'warn') + '<button class="btn sm soft"' + da({ act: 'slot', id: s.id }) + '>Detay</button>'); }).join('') + '</div>' +
    '<div class="tile"><h2>Dikkat gerektirenler</h2>' + (alerts || '<div class="muted">Her şey yolunda.</div>') + '</div></div>';
};
ACT.remind = function () { toast('Ödeme hatırlatması WhatsApp ile gönderildi.'); };
ACT.retry = function () { toast('Yedek kanal (e-posta) ile yeniden gönderildi.'); };

/* ---------- Takvim ---------- */
A.takvim = function () {
  return calendarPage(null, 'admin', 'Ders planlama');
};
ACT.slot = function (d) { openModal('slot', { id: +d.id }); };
ACT.newslot = function () { openModal('newslot'); };
MODALS.slot = function (d) {
  var s = SL(d.id), names = s.roster.map(function (id) { return ST(id).n; });
  if (s.count > names.length) names.push('+' + (s.count - names.length) + ' diğer');
  var link = s.lm === 'ozel' ? s.link + ' (derse özel)' : T(s.t).room + ' (öğretmenin sabit odası)';
  var stBd = s.status === 'cancelled' ? bd('İptal', 'bad') : s.status === 'done' ? bd('Yapıldı', 'soft') : (s.count >= s.min ? bd('Kesinleşti', 'ok') : bd('Min eksik', 'warn'));
  return { html: '<div class="row"><h2>' + slotTitle(s) + '</h2>' + stBd + '</div>' +
    '<div class="stack"><div class="row"><span class="muted">Zaman</span><b>' + slotWhen(s) + '</b></div><div class="row"><span class="muted">Öğretmen</span><b>' + T(s.t).n + '</b></div>' +
    '<div><div class="row"><span class="muted">Kontenjan</span><b>' + s.count + ' / ' + s.max + ' (min ' + s.min + ')</b></div>' + meter(s.count, s.max) + '</div>' +
    '<div><div class="muted small">Öğrenciler</div><div>' + (names.join(', ') || '—') + '</div></div>' +
    '<div><div class="muted small">Ders linki</div><div>' + link + '</div></div></div>' +
    (s.status === 'open' && s.count < s.min && s.type === 'grup' ? '<div class="note" style="margin-top:12px">Dersten ' + SETTINGS.minCheckH + ' saat önce ' + s.min + ' öğrenciye ulaşılmazsa ders otomatik iptal edilir ve telafi hakkı verilir.</div>' : '') +
    '<div class="row" style="margin-top:18px"><div class="acts">' + (s.status === 'open' ? '<button class="btn bad"' + da({ act: 'cancelSlot', id: s.id }) + '>Dersi iptal et</button>' : '') + '<button class="btn soft"' + da({ act: 'toast', msg: 'Link düzenleme kaydedildi (demo).' }) + '>Linki düzenle</button></div><button class="btn" data-act="close">Kapat</button></div>' };
};
ACT.cancelSlot = function (d) {
  var s = SL(+d.id); s.status = 'cancelled';
  s.roster.forEach(function (id) { getW(id).mk.push({ n: 1, exp: '8 Oca 2027', why: 'Ders iptali (' + s.course + ')' }); });
  closeModal(); toast('Ders iptal edildi. ' + s.count + ' öğrenciye telafi hakkı ve WhatsApp bildirimi gönderildi.');
};
MODALS.newslot = function () {
  function opt(list, fn) { return list.map(function (x, i) { return '<option value="' + (fn ? fn(x, i)[0] : x) + '">' + (fn ? fn(x, i)[1] : x) + '</option>'; }).join(''); }
  return { html: '<h2>Yeni ders oluştur</h2><div class="g2" style="margin:0"><div class="field"><label>Kurs / Branş</label><select class="in" id="ns_course">' + opt(COURSES) + '</select></div>' +
    '<div class="field"><label>Öğretmen</label><select class="in" id="ns_t">' + opt(TEACHERS, function (t) { return [t.id, t.n]; }) + '</select></div>' +
    '<div class="field"><label>Tür</label><select class="in" id="ns_type"><option value="grup">Grup</option><option value="bireysel">Bireysel</option></select></div>' +
    '<div class="field"><label>Gün</label><select class="in" id="ns_day">' + opt(DAYFULL, function (x, i) { return [i, x]; }) + '</select></div>' +
    '<div class="field"><label>Saat</label><select class="in" id="ns_hour">' + opt(HOURS, function (x) { return [x, hh(x)]; }) + '</select></div>' +
    '<div class="field"><label>Tekrar</label><select class="in"><option>Tek seferlik</option><option>Her hafta · 8 hafta</option></select></div>' +
    '<div class="field"><label>Min öğrenci (grup)</label><input class="in" id="ns_min" type="number" value="5"></div><div class="field"><label>Max öğrenci (grup)</label><input class="in" id="ns_max" type="number" value="8"></div>' +
    '<div class="field"><label>Ders linki</label><select class="in" id="ns_lm"><option value="sabit">Öğretmenin sabit linki</option><option value="ozel">Derse özel link</option></select></div>' +
    '<div class="field"><label>Özel link (varsa)</label><input class="in" id="ns_link" placeholder="meet.google.com/..."></div></div>' +
    '<div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="saveSlot">Dersi oluştur</button></div>' };
};
ACT.saveSlot = function () {
  var t = val('ns_t'), day = +val('ns_day'), hour = +val('ns_hour'), course = val('ns_course'), type = val('ns_type');
  var clash = SLOTS.filter(function (s) { return s.t === t && s.day === day && s.hour === hour && s.status !== 'cancelled'; })[0];
  if (clash) { toast('Çakışma: ' + T(t).n + ' bu saatte "' + clash.course + '" dersinde.'); return; }
  var id = SLOTS.reduce(function (m, s) { return Math.max(m, s.id); }, 0) + 1;
  var br = (course === 'Üslü Sayılar' || course === 'Deneme Sınavı') ? 'Matematik' : course;
  var min = type === 'bireysel' ? 1 : +val('ns_min'), max = type === 'bireysel' ? 1 : +val('ns_max');
  SLOTS.push({ id: id, course: course, br: br, t: t, day: day, hour: hour, type: type, min: min, max: max, count: 0, roster: [], status: 'open', lm: val('ns_lm'), link: val('ns_link') });
  closeModal(); toast('Ders oluşturuldu. Çakışma yok, öğretmen müsait.');
};

/* ---------- Randevular ---------- */
A.randevular = function () {
  var cur = tabOf('bk', 'Tümü');
  var list = BOOKINGS.filter(function (b) { return cur === 'Tümü' || (cur === 'Bekleyen' && b.st === 'bekliyor') || (cur === 'Onaylı' && b.st === 'onaylı') || (cur === 'İptal' && b.st === 'iptal'); });
  var rows = list.map(function (b) {
    var s = SL(b.slot);
    return '<tr><td>#' + b.id + '</td><td>' + ST(b.s).n + '</td><td>' + slotTitle(s) + '</td><td>' + slotWhen(s) + '</td><td>' + b.src + '</td><td>' + stBadge(b.st) + '</td><td>' +
      (b.st === 'bekliyor' ? '<button class="btn sm ok"' + da({ act: 'bkOk', id: b.id }) + '>Onayla</button> <button class="btn sm soft"' + da({ act: 'bkNo', id: b.id }) + '>Reddet</button>' : '<button class="btn sm soft"' + da({ act: 'toast', msg: 'Randevu detayı (demo).' }) + '>Detay</button>') + '</td></tr>';
  }).join('');
  return ph('Randevular', 'Onay modu: <b>' + SETTINGS.approval + '</b> (Ayarlar\'dan değiştirilebilir)', '<button class="btn" data-act="toast" data-msg="Manuel randevu ekleme (demo).">+ Manuel randevu</button>') +
    tabs('bk', ['Tümü', 'Bekleyen', 'Onaylı', 'İptal'], cur) +
    '<div class="tile tw"><table><tr><th>No</th><th>Öğrenci</th><th>Ders</th><th>Zaman</th><th>Kaynak</th><th>Durum</th><th>İşlem</th></tr>' + rows + '</table></div>';
};
function bk(id) { return BOOKINGS.filter(function (b) { return b.id === +id; })[0]; }
ACT.bkOk = function (d) { bk(d.id).st = 'onaylı'; render(); toast('Randevu onaylandı. Öğrenciye ve öğretmene bildirim gitti.'); };
ACT.bkNo = function (d) {
  var b = bk(d.id), s = SL(b.slot); b.st = 'iptal'; s.count = Math.max(0, s.count - 1); s.roster = s.roster.filter(function (x) { return x !== b.s; });
  render(); toast('Randevu reddedildi, kontenjan geri açıldı.');
};

/* ---------- Kullanıcılar ---------- */
A.kullanicilar = function () {
  var cur = tabOf('usr', 'Öğrenciler'), rows = '', head = '';
  if (cur === 'Öğrenciler') {
    head = '<th>Ad</th><th>Yaş</th><th>Veli</th><th>Kalan hak</th><th>Durum</th><th></th>';
    rows = STUDENTS.map(function (s) {
      var g = GUARDIANS.filter(function (x) { return x.id === s.g; })[0];
      return '<tr><td>' + s.n + '</td><td>' + s.age + (s.age < 18 ? ' ' + bd('18 yaş altı', 'warn') : '') + '</td><td>' + (g ? g.n : '—') + '</td><td>' + totalHak(s.id) + '</td><td>' + bd('Aktif', 'ok') + '</td><td><button class="btn sm soft"' + da({ act: 'toast', msg: s.n + ' profili (demo).' }) + '>Profil</button></td></tr>';
    }).join('');
  } else if (cur === 'Öğretmenler') {
    head = '<th>Ad</th><th>Branşlar</th><th>Telefon</th><th>Bu hafta ders</th><th></th>';
    rows = TEACHERS.map(function (t) {
      var n = SLOTS.filter(function (s) { return s.t === t.id && s.status !== 'cancelled'; }).length;
      return '<tr><td>' + t.n + '</td><td>' + t.br.join(', ') + '</td><td>' + t.tel + '</td><td>' + n + '</td><td><button class="btn sm soft"' + da({ act: 'toast', msg: 'Branş atama kaydedildi (demo).' }) + '>Branş ata</button></td></tr>';
    }).join('');
  } else if (cur === 'Veliler') {
    head = '<th>Ad</th><th>Öğrenci</th><th>WhatsApp izni</th><th></th>';
    rows = GUARDIANS.map(function (g) { return '<tr><td>' + g.n + '</td><td>' + ST(g.child).n + '</td><td>' + (g.wa ? bd('Var', 'ok') : bd('Yok (e-posta yedek)', 'warn')) + '</td><td></td></tr>'; }).join('');
  } else {
    head = '<th>Ad</th><th>Rol</th><th></th>';
    rows = STAFF.map(function (p) { return '<tr><td>' + p.n + '</td><td>' + bd(p.role, 'b-dark'.replace('b-', '')) + '</td><td></td></tr>'; }).join('');
  }
  return ph('Kullanıcılar', 'Öğrenci, öğretmen, veli ve personel', '<button class="btn" data-act="newuser">+ Kullanıcı ekle</button>') +
    tabs('usr', ['Öğrenciler', 'Öğretmenler', 'Veliler', 'Personel'], cur) +
    '<div class="tile tw"><table><tr>' + head + '</tr>' + rows + '</table></div>';
};
ACT.newuser = function () { openModal('newuser'); };
MODALS.newuser = function () {
  return { html: '<h2>Kullanıcı ekle</h2><div class="g2" style="margin:0"><div class="field"><label>Ad soyad</label><input class="in" id="nu_n"></div>' +
    '<div class="field"><label>Rol</label><select class="in" id="nu_r"><option>Öğrenci</option><option>Öğretmen</option><option>Veli</option><option>Personel</option></select></div>' +
    '<div class="field"><label>E-posta</label><input class="in"></div><div class="field"><label>Telefon (WhatsApp)</label><input class="in"></div>' +
    '<div class="field"><label>Doğum yılı</label><input class="in" id="nu_y" type="number" value="2005"></div><div class="field"><label>Veli adı (18 yaş altı için zorunlu)</label><input class="in" id="nu_g"></div></div>' +
    '<div class="note">18 yaş altı öğrencilerde veli hesabı zorunludur; ödemeyi veli yapar. 18 ve üstünde veli paneli açılmaz.</div>' +
    '<div class="row" style="margin-top:16px"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="saveUser">Kaydet</button></div>' };
};
ACT.saveUser = function () {
  var n = val('nu_n'), r = val('nu_r'), age = 2026 - (+val('nu_y'));
  if (!n) { toast('Ad soyad gerekli.'); return; }
  if (r === 'Öğrenci' && age < 18 && !val('nu_g')) { toast('18 yaş altı öğrenci için veli adı zorunlu.'); return; }
  if (r === 'Öğrenci') { var id = 's' + (STUDENTS.length + 1), gid = null; if (age < 18) { gid = 'g' + (GUARDIANS.length + 1); GUARDIANS.push({ id: gid, n: val('nu_g'), child: id, wa: true }); } STUDENTS.push({ id: id, n: n, age: age, g: gid }); }
  else if (r === 'Öğretmen') TEACHERS.push({ id: 't' + (TEACHERS.length + 1), n: n, br: [], room: '—', tel: '' });
  else if (r === 'Personel') STAFF.push({ n: n, role: 'Destek' });
  closeModal(); toast(n + ' eklendi. Giriş bilgileri e-posta ile gönderildi.');
};

/* ---------- Paketler ---------- */
A.paketler = function () {
  var cards = PACKAGES.map(function (p) {
    return '<div class="tile' + (p.on ? '' : ' soft') + '"><div class="row"><span class="badge b-info">' + p.kind + '</span>' + sw('pk_' + p.id, p.on, 'pkgToggle', ' data-id="' + p.id + '"') + '</div>' +
      '<h2 style="margin-top:12px">' + p.name + '</h2><div style="font-size:30px;font-weight:700">' + money(p.price) + '</div>' +
      '<div class="small muted" style="margin-top:8px">' + (p.lessons ? p.lessons + ' ders · ders başı ' + money(Math.round(p.price / p.lessons)) : 'Sınırsız ders') + '<br>Geçerlilik: ' + p.days + ' gün<br>' + p.type + ' · ' + p.course + '</div></div>';
  }).join('');
  return ph('Paketler', 'Satışa açık paketleri planla', '<button class="btn" data-act="newpkg">+ Yeni paket</button>') + '<div class="g3">' + cards + '</div>';
};
ACT.pkgToggle = function (d, el) { PACKAGES.filter(function (p) { return p.id === d.id; })[0].on = el.checked; render(); toast(el.checked ? 'Paket satışa açıldı.' : 'Paket satıştan kaldırıldı.'); };
ACT.newpkg = function () { openModal('newpkg'); };
MODALS.newpkg = function () {
  return { html: '<h2>Yeni paket</h2><div class="g2" style="margin:0"><div class="field"><label>Paket adı</label><input class="in" id="np_n" placeholder="Örn. 10 derslik Fizik"></div>' +
    '<div class="field"><label>Tür</label><select class="in" id="np_k"><option>Tek ders</option><option>Ders sayılı</option><option>Konu paketi</option><option>Aylık</option><option>Sezonluk</option></select></div>' +
    '<div class="field"><label>Ders sayısı (0 = sınırsız)</label><input class="in" id="np_l" type="number" value="10"></div><div class="field"><label>Geçerlilik (gün)</label><input class="in" id="np_d" type="number" value="90"></div>' +
    '<div class="field"><label>Fiyat (₺)</label><input class="in" id="np_p" type="number" value="2000"></div><div class="field"><label>Ders tipi</label><select class="in" id="np_t"><option>Grup</option><option>Bireysel</option><option>Grup + Bireysel</option></select></div>' +
    '<div class="field"><label>Geçerli kurs</label><select class="in" id="np_c"><option>Tüm branşlar</option>' + COURSES.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select></div></div>' +
    '<div class="note">Ders başı değer = fiyat ÷ ders sayısı. İptal ve fark ödemesi hesapları bu değerle yapılır.</div>' +
    '<div class="row" style="margin-top:16px"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="savePkg">Paketi kaydet</button></div>' };
};
ACT.savePkg = function () {
  if (!val('np_n')) { toast('Paket adı gerekli.'); return; }
  PACKAGES.push({ id: 'p' + (PACKAGES.length + 1), name: val('np_n'), kind: val('np_k'), lessons: +val('np_l'), days: +val('np_d'), price: +val('np_p'), type: val('np_t'), course: val('np_c'), on: true });
  closeModal(); toast('Paket oluşturuldu ve satışa açıldı.');
};

/* ---------- Ödemeler ---------- */
A.odemeler = function () {
  var cur = tabOf('pay', 'Tümü');
  var list = PAYMENTS.filter(function (p) { return cur === 'Tümü' || (cur === 'Dekont bekleyen' && p.st === 'Dekont bekliyor') || (cur === 'Vadesi geçen' && p.st === 'Vadesi geçti') || (cur === 'İade' && (p.st === 'İade istendi' || p.st === 'İade edildi')); });
  var paid = 0, over = 0; PAYMENTS.forEach(function (p) { if (p.st === 'Ödendi') paid += p.amt; if (p.st === 'Vadesi geçti') over += p.amt; });
  var rows = list.map(function (p) {
    var act = '<button class="btn sm soft"' + da({ act: 'toast', msg: 'Ödeme detayı (demo).' }) + '>Detay</button>';
    if (p.st === 'Dekont bekliyor') act = '<button class="btn sm ok"' + da({ act: 'payOk', id: p.id }) + '>Onayla</button> <button class="btn sm soft"' + da({ act: 'payNo', id: p.id }) + '>Reddet</button>';
    if (p.st === 'İade istendi') act = '<button class="btn sm"' + da({ act: 'refundOk', id: p.id }) + '>İadeyi onayla</button>';
    if (p.st === 'Vadesi geçti' || p.st === 'Ödenmedi') act = '<button class="btn sm soft"' + da({ act: 'remind', id: p.id }) + '>Hatırlat</button>';
    return '<tr><td>' + p.id + '</td><td>' + p.payer + '</td><td>' + p.pkg + '</td><td>' + money(p.amt) + '</td><td>' + p.m + '</td><td>' + p.d + '</td><td>' + stBadge(p.st) + '</td><td>' + act + '</td></tr>';
  }).join('');
  return ph('Ödemeler', 'Online (iyzico) ve manuel ödemeler', '<button class="btn" data-act="toast" data-msg="Manuel ödeme kaydı (demo).">+ Manuel ödeme</button>') +
    '<div class="g4"><div class="tile p1 stat"><div class="l">Bu ay tahsilat</div><div class="n">' + money(paid) + '</div></div><div class="tile p2 stat"><div class="l">Onay bekleyen dekont</div><div class="n">' + PAYMENTS.filter(function (p) { return p.st === 'Dekont bekliyor'; }).length + '</div></div>' +
    '<div class="tile p3 stat"><div class="l">Vadesi geçen borç</div><div class="n">' + money(over) + '</div></div><div class="tile p4 stat"><div class="l">Bekleyen iade</div><div class="n">' + PAYMENTS.filter(function (p) { return p.st === 'İade istendi'; }).length + '</div></div></div>' +
    tabs('pay', ['Tümü', 'Dekont bekleyen', 'Vadesi geçen', 'İade'], cur) +
    '<div class="tile tw"><table><tr><th>No</th><th>Ödeyen</th><th>Paket</th><th>Tutar</th><th>Yöntem</th><th>Tarih</th><th>Durum</th><th>İşlem</th></tr>' + rows + '</table></div>' +
    '<div class="small muted" style="margin-top:10px">18 yaş altı öğrencilerde ödeme velinin adına yapılır; "Ödeyen" sütununda (Veli) olarak görünür.</div>';
};
function pay(id) { return PAYMENTS.filter(function (p) { return p.id === id; })[0]; }
function grantPackage(sid, name) {
  var pk = PACKAGES.filter(function (p) { return p.name === name; })[0]; if (!pk || !pk.lessons) return;
  getW(sid).pk.push({ name: pk.name, left: pk.lessons, total: pk.lessons, exp: '10 Mar 2027', unit: Math.round(pk.price / pk.lessons) });
  (LEDGER[sid] = LEDGER[sid] || []).push({ d: '10 Kas', t: 'Hak verildi', desc: pk.name + ' (onaylı ödeme)', n: '+' + pk.lessons });
}
ACT.payOk = function (d) { var p = pay(d.id); p.st = 'Ödendi'; grantPackage(p.s, p.pkg); render(); toast('Ödeme onaylandı, hak tanımlandı ve öğrenciye bildirim gitti.'); };
ACT.payNo = function (d) { pay(d.id).st = 'Reddedildi'; render(); toast('Dekont reddedildi, öğrenciye gerekçe iletildi.'); };
ACT.refundOk = function (d) { pay(d.id).st = 'İade edildi'; render(); toast('İade iyzico üzerinden başlatıldı, hak defterine işlendi.'); };

/* ---------- Hak defteri ---------- */
A['hak-defteri'] = function () {
  var sid = S.ledgerSid, w = getW(sid), rows = (LEDGER[sid] || []).slice().reverse().map(function (r) {
    return '<tr><td>' + r.d + '</td><td>' + bd(r.t, r.n.charAt(0) === '+' ? 'ok' : 'soft') + '</td><td>' + r.desc + '</td><td><b>' + r.n + '</b></td></tr>';
  }).join('');
  var pk = w.pk.map(function (p) { return '<div class="li"><div><div class="t">' + p.name + '</div><div class="small muted">Bitiş: ' + p.exp + ' · ders başı ' + money(p.unit) + '</div></div><b>' + p.left + '/' + p.total + '</b></div>'; }).join('');
  return ph('Hak defteri', 'Her hak hareketi kayıt altında tutulur', '<button class="btn" data-act="adjust">Elle düzelt</button>') +
    '<div class="field" style="max-width:280px"><label>Öğrenci</label><select class="in" data-chg="ledgerSel" id="ls">' + STUDENTS.map(function (s) { return '<option value="' + s.id + '"' + (s.id === sid ? ' selected' : '') + '>' + s.n + '</option>'; }).join('') + '</select></div>' +
    '<div class="g21"><div class="tile tw"><h2>Hareketler</h2>' + (rows ? '<table><tr><th>Tarih</th><th>Tür</th><th>Açıklama</th><th>Hak</th></tr>' + rows + '</table>' : '<div class="muted">Hareket yok.</div>') + '</div>' +
    '<div class="stack"><div class="tile p1 stat"><div class="l">Kalan hak</div><div class="n">' + totalHak(sid) + '</div></div><div class="tile"><h2>Paketler</h2>' + (pk || '<div class="muted">Aktif paket yok.</div>') + '<div class="small muted" style="margin-top:8px">Telafi hakları: ' + w.mk.reduce(function (a, m) { return a + m.n; }, 0) + ' (60 gün geçerli)</div></div></div></div>';
};
ACT.ledgerSel = function (d, el) { S.ledgerSid = el.value; render(); };
ACT.adjust = function () { openModal('adjust'); };
MODALS.adjust = function () {
  return { html: '<h2>Hak defterini elle düzelt</h2><div class="note bad" style="margin-bottom:12px">Hassas işlem: gerekçe zorunludur ve denetim kaydına yazılır. Yetki: Süper yönetici / Yönetici (onay).</div>' +
    '<div class="field"><label>Miktar (+ ekle, − düş)</label><input class="in" id="ad_n" type="number" value="1"></div><div class="field"><label>Gerekçe</label><textarea class="in" id="ad_r" rows="3"></textarea></div>' +
    '<div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="saveAdjust">Kaydet</button></div>' };
};
ACT.saveAdjust = function () {
  var n = +val('ad_n'), r = val('ad_r'); if (!r) { toast('Gerekçe zorunlu.'); return; }
  var sid = S.ledgerSid, w = getW(sid);
  if (n > 0) w.mk.push({ n: n, exp: '8 Oca 2027', why: r }); else if (w.pk[0]) w.pk[0].left = Math.max(0, w.pk[0].left + n);
  (LEDGER[sid] = LEDGER[sid] || []).push({ d: '10 Kas', t: 'Elle düzeltme', desc: r, n: (n > 0 ? '+' : '−') + Math.abs(n) });
  closeModal(); toast('Düzeltme kaydedildi ve denetim kaydına yazıldı.');
};

/* ---------- Bildirimler ---------- */
A.bildirimler = function () {
  var cur = tabOf('nt', 'Şablonlar'), body;
  if (cur === 'Şablonlar') {
    body = '<div class="g2">' + TEMPLATES.map(function (t) {
      return '<div class="tile"><div class="row"><h3>' + t.name + '</h3>' + sw('tp_' + t.id, t.on, 'tplToggle', ' data-id="' + t.id + '"') + '</div><div style="margin:6px 0 10px">' + bd('WhatsApp: ' + t.meta, t.meta === 'Onaylı' ? 'ok' : 'warn') + '</div><div class="wa">' + t.text + '</div></div>';
    }).join('') + '</div>';
  } else {
    body = '<div class="tile tw"><table><tr><th>Zaman</th><th>Alıcı</th><th>Olay</th><th>Kanal</th><th>Durum</th><th></th></tr>' + NOTIFS.map(function (n) {
      var k = n.st === 'Gönderildi' ? 'ok' : (n.st.indexOf('Başarısız') === 0 ? 'bad' : 'warn');
      return '<tr><td>' + n.d + '</td><td>' + n.to + '</td><td>' + n.ev + '</td><td>' + n.ch + '</td><td>' + bd(n.st, k) + '</td><td>' + (k === 'bad' ? '<button class="btn sm soft" data-act="retry">Yeniden dene</button>' : '') + '</td></tr>';
    }).join('') + '</table></div>';
  }
  return ph('Bildirimler', 'Ana kanal WhatsApp, yedek kanallar: e-posta ve uygulama içi bildirim') + tabs('nt', ['Şablonlar', 'Geçmiş'], cur) + body;
};
ACT.tplToggle = function (d, el) { TEMPLATES.filter(function (t) { return t.id === d.id; })[0].on = el.checked; toast(el.checked ? 'Şablon açıldı.' : 'Şablon kapatıldı.'); };

/* ---------- Kurslar ---------- */
A.kurslar = function () {
  var rows = COURSES.map(function (c) {
    var ts = TEACHERS.filter(function (t) { return t.br.indexOf(c) >= 0; }).map(function (t) { return bd(t.n, 'info'); }).join(' ');
    var n = SLOTS.filter(function (s) { return s.course === c && s.status === 'open'; }).length;
    return '<tr><td>' + c + '</td><td>' + (ts || '—') + '</td><td>' + n + '</td><td><button class="btn sm soft"' + da({ act: 'toast', msg: 'Öğretmen atama kaydedildi (demo).' }) + '>Öğretmen ata</button></td></tr>';
  }).join('');
  return ph('Kurs ve branş', 'Branş atamalarını yönetici yapar', '<button class="btn" data-act="toast" data-msg="Yeni kurs ekleme (demo).">+ Yeni kurs</button>') + '<div class="tile tw"><table><tr><th>Kurs</th><th>Öğretmenler</th><th>Açık ders</th><th></th></tr>' + rows + '</table></div>';
};

/* ---------- Ayarlar ---------- */
A.ayarlar = function () {
  var mods = Object.keys(SETTINGS.mods).map(function (k, i) { return '<div class="li"><span>' + k + '</span>' + sw('mod' + i, SETTINGS.mods[k], 'modToggle', ' data-k="' + k + '"') + '</div>'; }).join('');
  return ph('Ayarlar', 'Değişiklikler denetim kaydına yazılır', '<button class="btn" data-act="saveSettings">Kaydet</button>') +
    '<div class="g2"><div class="tile"><h2>İptal ve telafi</h2><div class="field"><label>Ücretsiz iptal süresi: dersten kaç saat öncesine kadar</label><input class="in" id="st_c" type="number" value="' + SETTINGS.cancelH + '"></div>' +
    '<div class="field"><label>Telafi hakkı geçerlilik süresi (gün)</label><input class="in" id="st_m" type="number" value="' + SETTINGS.makeupD + '"></div></div>' +
    '<div class="tile"><h2>Grup dersi kuralı</h2><div class="field"><label>Min öğrenci kontrolü: dersten kaç saat önce</label><input class="in" id="st_k" type="number" value="' + SETTINGS.minCheckH + '"></div><div class="note">Bu süre, öğrencinin iptal süresinden uzun olmalı.</div></div></div>' +
    '<div class="g2"><div class="tile"><h2>Randevu onay modu</h2><div class="opt' + (SETTINGS.approval === 'otomatik' ? ' on' : '') + '"' + da({ act: 'setApproval', v: 'otomatik' }) + '><span class="dot"></span><div><b>Otomatik</b><div class="small muted">Hak veya başarılı ödeme varsa randevu kendiliğinden onaylanır.</div></div></div>' +
    '<div class="opt' + (SETTINGS.approval === 'manuel' ? ' on' : '') + '"' + da({ act: 'setApproval', v: 'manuel' }) + '><span class="dot"></span><div><b>Manuel</b><div class="small muted">Her randevuyu yönetici onaylar.</div></div></div></div>' +
    '<div class="tile"><h2>Hatırlatmalar</h2><div class="li"><span>Ders: 24 saat önce</span>' + sw('r24', SETTINGS.rem24, 'remToggle', ' data-k="rem24"') + '</div><div class="li"><span>Ders: 1 saat önce</span>' + sw('r1', SETTINGS.rem1, 'remToggle', ' data-k="rem1"') + '</div><div class="li"><span>Ödeme hatırlatma</span>' + sw('rp', SETTINGS.remPay, 'remToggle', ' data-k="remPay"') + '</div></div></div>' +
    '<div class="tile"><h2>Modüller</h2><div class="small muted" style="margin-bottom:6px">Kurum ihtiyacına göre aç/kapa</div>' + mods + '</div>';
};
ACT.setApproval = function (d) { SETTINGS.approval = d.v; render(); };
ACT.modToggle = function (d, el) { SETTINGS.mods[d.k] = el.checked; };
ACT.remToggle = function (d, el) { SETTINGS[d.k] = el.checked; };
ACT.saveSettings = function () {
  var c = +val('st_c'), k = +val('st_k');
  if (k <= c) { toast('Min kontrol süresi, iptal süresinden uzun olmalı.'); return; }
  SETTINGS.cancelH = c; SETTINGS.minCheckH = k; SETTINGS.makeupD = +val('st_m');
  toast('Ayarlar kaydedildi.');
};

/* ---------- Roller ve yetkiler ---------- */
A.roller = function () {
  var head = '<tr><th>Alan</th>' + ROLE_COLS.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr>';
  var rows = ROLE_ROWS.map(function (r, i) {
    return '<tr><td>' + r[0] + '</td>' + r[1].map(function (lv, j) {
      var k = { 'yok': 'soft', 'görüntüle': 'info', 'düzenle': 'warn', 'tam': 'ok' }[lv];
      return '<td class="cell"' + (j === 0 ? '' : da({ act: 'cycle', r: i, c: j })) + '>' + bd(lv, k) + '</td>';
    }).join('') + '</tr>';
  }).join('');
  return ph('Roller ve yetkiler', 'Hücreye tıklayarak yetki seviyesini değiştir', '<button class="btn" data-act="toast" data-msg="Özel rol oluşturma (demo).">+ Özel rol</button>') +
    '<div class="tile tw matrix"><table>' + head + rows + '</table></div>' +
    '<div class="g2" style="margin-top:14px"><div class="note">Süper yönetici yetkileri sabittir. İade, hak defteri düzeltme ve silme işlemleri her zaman denetim kaydına yazılır.</div><div class="note">Seviyeler: yok → görüntüle → düzenle → tam. Kimse kendi yetkisini yükseltemez.</div></div>';
};
ACT.cycle = function (d) { var r = ROLE_ROWS[+d.r][1], i = LEVELS.indexOf(r[+d.c]); r[+d.c] = LEVELS[(i + 1) % LEVELS.length]; render(); };
