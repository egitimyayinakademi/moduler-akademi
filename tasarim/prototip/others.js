/* Öğretmen, öğrenci ve veli panelleri */
var TV = VIEWS.teacher, SV = VIEWS.student, PV = VIEWS.parent;
var TID = 't1';
function child() { return S.role === 'parent' ? ST('s2') : me(); }
function isMinor(sid) { return ST(sid).age < 18; }
function payerName() { return S.role === 'parent' ? 'Selin A. (Veli)' : me().n; }
function upcoming(sid) {
  return SLOTS.filter(function (s) { return s.roster.indexOf(sid) >= 0 && s.status === 'open' && until(s) > -1; })
    .sort(function (a, b) { return (a.day * 24 + a.hour) - (b.day * 24 + b.hour); });
}
function untilText(s) { var u = until(s); if (u <= 0) return 'Şimdi'; var h = Math.floor(u), m = Math.round((u - h) * 60); return h + ' sa ' + (m ? m + ' dk' : '') + ' sonra'; }

/* ================= ÖĞRETMEN ================= */
TV.bugun = function () {
  var today = SLOTS.filter(function (s) { return s.t === TID && s.day === NOW.day && s.status !== 'cancelled'; }).sort(function (a, b) { return a.hour - b.hour; });
  var week = SLOTS.filter(function (s) { return s.t === TID && s.status !== 'cancelled'; }).length;
  var rows = today.map(function (s) {
    var b = s.status === 'done' ? bd('Yapıldı', 'soft') : (s.type === 'grup' && s.count < s.min ? bd('Min eksik', 'warn') : bd('Onaylı', 'ok'));
    var inf = lessonInfo(s);
    return slotRow(s, b + '<a class="btn sm soft" href="#teacher/ders/' + s.id + '">Detay</a><button class="btn sm"' + da({ act: 'enter', id: s.id }) + '>Derse gir</button>', inf.dur + ' dk · ' + inf.topic + ' · ' + inf.mats.length + ' materyal');
  }).join('');
  return ph('Merhaba, Ayşe', 'Salı 10 Kasım · bugünkü programın') +
    '<div class="g3"><div class="tile p1 stat"><div class="l">Bugünkü ders</div><div class="n">' + today.length + '</div></div><div class="tile p2 stat"><div class="l">Bu hafta toplam ders</div><div class="n">' + week + '</div></div>' +
    '<div class="tile soft stat"><div class="l">Hakediş</div><div class="small muted" style="margin-top:8px">Yapılan derslerden otomatik hesaplanır. Sonraki sürümde.</div></div></div>' +
    '<div class="tile"><h2>Bugün</h2>' + rows + '</div>';
};
ACT.enter = function (d) { var s = SL(+d.id); toast('Ders linki açılıyor: ' + (s.lm === 'ozel' ? s.link : T(s.t).room)); };
TV.ders = function (id) {
  var s = SL(+id); if (!s) return '<div class="tile">Ders bulunamadı.</div>';
  s.att = s.att || {};
  var rows = s.roster.map(function (sid) {
    var cur = s.att[sid];
    return '<div class="li"><div class="t">' + ST(sid).n + '</div><div class="row start" style="gap:6px">' + ['Katıldı', 'Geç kaldı', 'Gelmedi'].map(function (v) {
      return '<button class="btn sm ' + (cur === v ? '' : 'soft') + '"' + (s.status === 'done' ? ' disabled' : '') + da({ act: 'att', id: s.id, sid: sid, v: v }) + '>' + v + '</button>';
    }).join('') + '</div></div>';
  }).join('');
  var info = lessonInfo(s);
  function kv(k, v) { return '<div class="li"><span class="muted">' + k + '</span><span style="text-align:right;max-width:65%">' + v + '</span></div>'; }
  var more = s.count > s.roster.length ? '<div class="small muted" style="margin-top:6px">+' + (s.count - s.roster.length) + ' öğrenci daha (demo listesi kısaltıldı)</div>' : '';
  var banner = s.type === 'grup' && s.count < s.min && s.status === 'open' ? '<div class="note" style="margin-bottom:12px">Min ' + s.min + ' öğrenci sağlanamazsa dersten ' + SETTINGS.minCheckH + ' saat önce ders otomatik iptal olur. Şu an ' + s.count + ' kişi var.</div>' : '';
  return ph(slotTitle(s), slotWhen(s), '<a class="btn ghost" href="#teacher/bugun">‹ Geri</a><button class="btn"' + da({ act: 'enter', id: s.id }) + '>Derse gir</button>') + banner +
    '<div class="g2"><div class="tile"><h2>Ders bilgileri</h2>' +
    kv('Süre', info.dur + ' dk · ' + hh(s.hour) + ' - ' + hh(s.hour + info.dur / 60)) + kv('Konu', info.topic) + kv('Kazanım / hedef', info.goal) + kv('Seviye', info.level) +
    kv('Ders türü', s.type === 'grup' ? 'Grup · ' + s.count + '/' + s.max + ' öğrenci (min ' + s.min + ')' : 'Bireysel') +
    kv('Ders linki', s.lm === 'ozel' ? s.link + ' (derse özel)' : T(s.t).room + ' (sabit oda)') + '</div>' +
    '<div class="tile"><div class="row"><h2>Ders içeriği</h2><span class="badge b-soft">' + info.mats.length + ' materyal</span></div>' +
    info.mats.map(function (m) { return '<div class="li"><div><div class="t">' + m.t + '</div><div class="small muted">' + m.src + '</div></div>' + bd(m.k, 'info') + '</div>'; }).join('') +
    '<div class="row start" style="margin-top:10px;gap:6px"><button class="btn sm soft" data-act="poolMat"' + da({ id: s.id }) + '>+ Havuzdan ekle</button><button class="btn sm soft" data-act="addMat"' + da({ id: s.id }) + '>+ Dosya yükle</button></div>' +
    '<div class="note" style="margin-top:12px"><b>Ödev:</b> ' + info.hw + '</div><div class="small muted" style="margin-top:8px">' + info.prev + '</div></div></div>' +
    '<div class="g21"><div class="stack"><div class="tile"><h2>Yoklama</h2>' + (rows || '<div class="muted">Kayıtlı öğrenci yok.</div>') + more + '</div>' +
    '<div class="tile"><h3>Ders notum</h3><textarea class="in" id="tn" rows="3" placeholder="Bu ders için notların (sadece sen ve yönetici görür)">' + (s.note || '') + '</textarea><button class="btn sm soft" style="margin-top:8px" data-act="saveNote"' + da({ id: s.id }) + '>Notu kaydet</button></div></div>' +
    '<div class="stack"><div class="tile"><h3>Kontenjan</h3><b>' + s.count + ' / ' + s.max + '</b>' + meter(s.count, s.max) + '</div>' +
    '<div class="tile p1"><h3>Dersi tamamla</h3><div class="small" style="margin-bottom:10px">"Yapıldı" işaretleyince devamsızlar için veliye WhatsApp bildirimi gider.</div>' +
    (s.status === 'done' ? bd('Ders yapıldı', 'ok') : '<button class="btn block"' + da({ act: 'finish', id: s.id }) + '>Dersi yapıldı olarak işaretle</button>') + '</div></div></div>';
};
ACT.poolMat = function (d) { var s = SL(+d.id); (s.extraMats = s.extraMats || []).push({ t: 'Havuzdan: Karma soru seti', k: 'Soru seti', src: 'Ortak havuz' }); render(); toast('Materyal derse eklendi. Öğrenciler dersten sonra görebilir.'); };
ACT.addMat = function (d) { var s = SL(+d.id); (s.extraMats = s.extraMats || []).push({ t: 'Ek materyal.pdf', k: 'PDF', src: 'Öğretmen yükledi' }); render(); toast('Dosya yüklendi ve derse eklendi (demo).'); };
ACT.saveNote = function (d) { SL(+d.id).note = val('tn'); toast('Not kaydedildi.'); };
ACT.att = function (d) { var s = SL(+d.id); s.att[d.sid] = d.v; render(); };
ACT.finish = function (d) {
  var s = SL(+d.id), abs = s.roster.filter(function (x) { return s.att && s.att[x] === 'Gelmedi'; });
  s.status = 'done'; render();
  toast('Ders yapıldı olarak kaydedildi.' + (abs.length ? ' ' + abs.length + ' devamsızlık için veli bildirimi gönderildi.' : ''));
};
TV.hafta = function () {
  return calendarPage(function (s) { return s.t === TID; }, 'teacher', 'Programım');
};
TV.musaitlik = function () {
  var av = { 0: [9, 10, 11, 14, 15, 18, 19], 1: [12, 13, 14, 16, 17, 18], 2: [10, 11, 14, 15, 18, 19, 20], 3: [12, 13, 16, 17, 20], 4: [10, 11, 16, 17, 18], 5: [10, 11, 14, 15] };
  var h = '<div class="cal"><div></div>' + DAYS.map(function (d) { return '<div class="hd">' + d + '</div>'; }).join('');
  HOURS.forEach(function (hr) { h += '<div class="tm">' + hh(hr) + '</div>'; for (var d = 0; d < 6; d++) { var on = av[d].indexOf(hr) >= 0; h += '<div class="cc" style="min-height:52px;display:grid;place-items:center">' + (on ? bd('Müsait', 'ok') : '<span class="muted">—</span>') + '</div>'; } });
  return ph('Müsaitlik', 'Saatlerini yönetici düzenler', '<button class="btn" data-act="toast" data-msg="Değişiklik talebin yöneticiye iletildi.">Değişiklik talep et</button>') + '<div class="tile" style="padding:14px">' + h + '</div></div>' +
    '<div class="note" style="margin-top:14px">Müsaitlik saatlerini sadece yönetici girer. Değişiklik gerekirse talep gönderebilirsin.</div>';
};
TV.profil = function () {
  return ph('Profil') + '<div class="g2"><div class="tile"><h2>Ayşe H.</h2><div class="li"><span class="muted">Branşlar (yönetici atar)</span><span>' + bd('Matematik', 'info') + ' ' + bd('Üslü Sayılar', 'info') + '</span></div><div class="li"><span class="muted">Telefon</span><span>0532 111 00 01</span></div><div class="li"><span class="muted">Sabit ders linki</span><span>' + T(TID).room + '</span></div></div>' +
    '<div class="tile"><h2>Güvenlik</h2><button class="btn soft" data-act="toast" data-msg="Parola değiştirme (demo).">Parolayı değiştir</button> <button class="btn soft" data-act="toast" data-msg="WhatsApp ile kod doğrulaması açık.">WhatsApp kodu: açık</button></div></div>';
};

/* ================= ÖĞRENCİ ================= */
function useHak(sid, desc) {
  var w = getW(sid), src = 'Hak', p = w.pk.filter(function (x) { return x.left > 0; })[0];
  if (p) p.left--; else if (w.mk[0]) { w.mk[0].n--; if (w.mk[0].n <= 0) w.mk.shift(); src = 'Telafi hakkı'; }
  (LEDGER[sid] = LEDGER[sid] || []).push({ d: '10 Kas', t: 'Hak kullanıldı', desc: desc, n: '−1' });
  return src;
}
function doBook(sid, slotId, via) {
  var s = SL(slotId); s.roster.push(sid); s.count++;
  var st = SETTINGS.approval === 'otomatik' ? 'onaylı' : 'bekliyor';
  BOOKINGS.push({ id: 1050 + BOOKINGS.length, s: sid, slot: slotId, src: via, st: st });
  return st;
}
SV.ana = function () {
  var c = me(), up = upcoming(c.id), next = up[0], hak = totalHak(c.id), mk = getW(c.id).mk.reduce(function (a, m) { return a + m.n; }, 0);
  var minor = c.age < 18;
  return ph('Merhaba, ' + c.n.split(' ')[0], 'Salı 10 Kasım') +
    (minor ? '<div class="note" style="margin-bottom:14px">18 yaş altı olduğun için ödemeleri velin yapar. Paket almak istersen velinle birlikte ilerle.</div>' : '') +
    '<div class="g4"><div class="tile p1 stat"><div class="l">Kalan hakkın</div><div class="n">' + hak + '</div></div>' +
    '<div class="tile p2 stat"><div class="l">Sıradaki ders</div><div style="font-weight:700;font-size:18px;margin-top:6px">' + (next ? next.course : '—') + '</div><div class="small">' + (next ? slotWhen(next) + '<br>' + untilText(next) : '') + '</div></div>' +
    '<div class="tile p4 stat"><div class="l">Telafi hakkı</div><div class="n">' + mk + '</div><div class="small">60 gün içinde kullan</div></div>' +
    '<div class="tile p3 stat"><div class="l">Ücretsiz iptal</div><div class="n">' + SETTINGS.cancelH + ' sa</div><div class="small">dersten önce</div></div></div>' +
    '<div class="g21"><div class="tile"><h2>Yaklaşan derslerim</h2>' + (up.map(function (s) { return slotRow(s, '<span class="small muted">' + untilText(s) + '</span><button class="btn sm"' + da({ act: 'enter', id: s.id }) + '>Derse gir</button>'); }).join('') || '<div class="muted">Yaklaşan dersin yok.</div>') + '</div>' +
    '<div class="tile dark"><h2>Yeni ders</h2><div class="small" style="color:#b9b3aa;margin-bottom:14px">Uygun saatleri gör ve randevu al.</div><a class="btn ghost block" href="#student/ders-bul">Ders bul</a></div></div>';
};
SV.derslerimStub = null;
SV['ders-bul'] = function () {
  var c = me();
  var chipsB = '<div class="chips">' + BRANCHES.map(function (b) { return '<button class="chip ' + (S.br === b ? 'on' : '') + '"' + da({ act: 'fbr', v: b }) + '>' + b + '</button>'; }).join('') + '</div>';
  var chipsT = '<div class="chips">' + ['Tümü', 'Grup', 'Bireysel'].map(function (b) { return '<button class="chip ' + (S.tp === b ? 'on' : '') + '"' + da({ act: 'ftp', v: b }) + '>' + b + '</button>'; }).join('') + '</div>';
  var list = SLOTS.filter(function (s) { return s.status === 'open' && until(s) > 0 && s.roster.indexOf(c.id) < 0 && (S.br === 'Tümü' || s.br === S.br) && (S.tp === 'Tümü' || (S.tp === 'Grup' ? s.type === 'grup' : s.type === 'bireysel')); })
    .sort(function (a, b) { return (a.day * 24 + a.hour) - (b.day * 24 + b.hour); });
  var cards = list.map(function (s) {
    var full = s.count >= s.max, tag = full ? bd('Dolu', 'bad') : (s.type === 'bireysel' ? bd('Bireysel', 'info') : (s.count >= s.min ? bd('Kesinleşti', 'ok') : bd('Min ' + s.min + ' gerekli', 'warn')));
    return '<div class="tile"><div class="row"><h3>' + s.course + '</h3>' + tag + '</div><div class="small muted">' + T(s.t).n + ' · ' + slotWhen(s) + '</div>' +
      (s.type === 'grup' ? meter(s.count, s.max) + '<div class="small muted">' + s.count + '/' + s.max + ' kişi' + (s.count < s.min ? ' · ' + s.min + ' kişi olunca kesinleşir' : '') + '</div>' : '<div style="height:18px"></div>') +
      '<div class="row" style="margin-top:12px"><span class="small muted">1 hak</span><button class="btn sm"' + (full ? ' disabled' : '') + da({ act: 'book', id: s.id }) + '>Randevu al</button></div></div>';
  }).join('');
  return ph('Ders bul', 'Uygun dersi seç ve randevu al') + chipsB + chipsT + '<div class="g3">' + (cards || '<div class="tile muted">Bu filtreye uygun ders yok.</div>') + '</div>';
};
ACT.fbr = function (d) { S.br = d.v; render(); };
ACT.ftp = function (d) { S.tp = d.v; render(); };
ACT.book = function (d) { var c = child(); S.bookSrc = totalHak(c.id) > 0 ? 'hak' : 'paket'; openModal('book', { id: +d.id }); };
MODALS.book = function (d) {
  var s = SL(d.id), c = me(), hak = totalHak(c.id), minor = c.age < 18;
  var o1 = '<div class="opt' + (S.bookSrc === 'hak' ? ' on' : '') + '"' + (hak > 0 ? da({ act: 'bookSrc', v: 'hak' }) : '') + ' style="' + (hak > 0 ? '' : 'opacity:.5') + '"><span class="dot"></span><div><b>Hakımdan düş (1 hak)</b><div class="small muted">Kalan hakkın: ' + hak + '</div></div></div>';
  var o2 = '<div class="opt' + (S.bookSrc === 'paket' ? ' on' : '') + '"' + da({ act: 'bookSrc', v: 'paket' }) + '><span class="dot"></span><div><b>Yeni paket satın al</b><div class="small muted">' + (minor ? 'Ödemeyi velin yapar, ona talep gönderilir.' : 'iyzico ile kart veya havale/EFT') + '</div></div></div>';
  return { html: '<h2>' + s.course + '</h2><div class="stack"><div class="row"><span class="muted">Öğretmen</span><b>' + T(s.t).n + '</b></div><div class="row"><span class="muted">Zaman</span><b>' + slotWhen(s) + '</b></div><div class="row"><span class="muted">Tür</span><b>' + (s.type === 'grup' ? 'Grup (' + s.count + '/' + s.max + ')' : 'Bireysel') + '</b></div></div>' +
    '<h3 style="margin-top:16px">Ödeme yöntemi</h3>' + o1 + o2 + '<div class="small muted" style="margin:6px 0 16px">Ücretsiz iptal: dersten ' + SETTINGS.cancelH + ' saat öncesine kadar. ' + (s.type === 'grup' && s.count < s.min ? 'Ders ' + s.min + ' kişiye ulaşmazsa dersten ' + SETTINGS.minCheckH + ' saat önce iptal olur.' : '') + '</div>' +
    '<div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="bookGo"' + da({ id: s.id }) + '>' + (S.bookSrc === 'hak' ? 'Randevuyu onayla' : (minor ? 'Veline talep gönder' : 'Pakete geç')) + '</button></div>' };
};
ACT.bookSrc = function (d) { S.bookSrc = d.v; render(); };
ACT.bookGo = function (d) {
  var c = me(), s = SL(+d.id);
  if (S.bookSrc === 'hak') {
    var src = useHak(c.id, s.course + ' · ' + slotWhen(s)), st = doBook(c.id, s.id, src);
    closeModal(); toast(st === 'onaylı' ? 'Randevun onaylandı. WhatsApp onayı gönderildi.' : 'Randevu talebin alındı, yönetici onayı bekleniyor.');
  } else if (c.age < 18) { closeModal(); toast('Velin Selin A.\'ya ödeme talebi WhatsApp ile gönderildi.'); }
  else openModal('checkout', { after: s.id });
};
SV.derslerim = function () {
  var c = me(), cur = tabOf('dl', 'Yaklaşan');
  var body = '';
  if (cur === 'Yaklaşan') {
    body = '<div class="tile">' + (upcoming(c.id).map(function (s) {
      var late = until(s) < SETTINGS.cancelH;
      return slotRow(s, '<span class="small muted">' + untilText(s) + '</span>' + (late ? '<button class="btn sm soft" disabled title="Son iptal saati geçti">İptal edilemez</button>' : '<button class="btn sm soft"' + da({ act: 'cancelAsk', id: s.id }) + '>İptal et</button>') + '<button class="btn sm"' + da({ act: 'enter', id: s.id }) + '>Derse gir</button>');
    }).join('') || '<div class="muted">Yaklaşan dersin yok.</div>') + '</div><div class="small muted" style="margin-top:10px">Dersten ' + SETTINGS.cancelH + ' saat öncesinden sonra iptal yapılamaz.</div>';
  } else if (cur === 'Geçmiş') {
    body = '<div class="tile">' + (SLOTS.filter(function (s) { return s.roster.indexOf(c.id) >= 0 && s.status === 'done'; }).map(function (s) { return slotRow(s, bd('Katıldın', 'ok')); }).join('') || '<div class="muted">Geçmiş ders yok.</div>') + '</div>';
  } else {
    body = '<div class="tile">' + (BOOKINGS.filter(function (b) { return b.s === c.id && b.st === 'iptal'; }).map(function (b) { return slotRow(SL(b.slot), bd('İptal', 'bad')); }).join('') || '<div class="muted">İptal edilen ders yok.</div>') + '</div>';
  }
  return ph('Derslerim') + tabs('dl', ['Yaklaşan', 'Geçmiş', 'İptal'], cur) + body;
};
ACT.cancelAsk = function (d) { S.cancelOpt = 'iade'; openModal('cancel', { id: +d.id }); };
MODALS.cancel = function (d) {
  var s = SL(d.id), c = me(), unit = s.type === 'bireysel' ? 400 : 200, minor = c.age < 18;
  function opt(v, t, sub) { return '<div class="opt' + (S.cancelOpt === v ? ' on' : '') + '"' + da({ act: 'cancelOpt', v: v }) + '><span class="dot"></span><div><b>' + t + '</b><div class="small muted">' + sub + '</div></div></div>'; }
  return { html: '<h2>Dersi iptal et</h2><div class="small muted" style="margin-bottom:12px">' + slotTitle(s) + ' · ' + slotWhen(s) + '</div><h3>Karşılığını nasıl kullanmak istersin?</h3>' +
    opt('iade', 'İade al', 'Ders başı ' + money(unit) + ' ödeme yöntemine iade edilir' + (minor ? ' (veline)' : '') + ' (1-3 iş günü).') +
    opt('aktar', 'Başka derse aktar', 'Hakkın telafi olarak kalır, ' + SETTINGS.makeupD + ' gün içinde istediğin derse kullanırsın.') +
    opt('fark', 'Fark ödeyerek başka derse geç', 'Daha pahalı bir derse geçersen sadece farkı ödersin.') +
    '<div class="row" style="margin-top:14px"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn bad"' + da({ act: 'cancelDo', id: s.id }) + '>İptali onayla</button></div>' };
};
ACT.cancelOpt = function (d) { S.cancelOpt = d.v; render(); };
ACT.cancelDo = function (d) {
  var c = me(), s = SL(+d.id), unit = s.type === 'bireysel' ? 400 : 200;
  s.roster = s.roster.filter(function (x) { return x !== c.id; }); s.count = Math.max(0, s.count - 1);
  BOOKINGS.forEach(function (b) { if (b.s === c.id && b.slot === s.id) b.st = 'iptal'; });
  var L = (LEDGER[c.id] = LEDGER[c.id] || []);
  if (S.cancelOpt === 'iade') { L.push({ d: '10 Kas', t: 'İade', desc: s.course + ' iptali, ' + money(unit) + ' iade talebi', n: '0' }); closeModal(); toast('İptal edildi. ' + money(unit) + ' iade talebin alındı.'); }
  else if (S.cancelOpt === 'aktar') { getW(c.id).mk.push({ n: 1, exp: '9 Oca 2027', why: 'İptal (' + s.course + ')' }); L.push({ d: '10 Kas', t: 'Telafi', desc: s.course + ' iptali, telafi olarak aktarıldı', n: '+1' }); closeModal(); toast('İptal edildi. Telafi hakkın tanımlandı (60 gün geçerli).'); }
  else { getW(c.id).mk.push({ n: 1, exp: '9 Oca 2027', why: 'Fark ödemeli geçiş' }); closeModal(); location.hash = '#student/ders-bul'; toast('İptal edildi. Yeni ders seç, fark tutarı randevuda hesaplanır.'); }
};
SV.haklarim = function () {
  var c = me(), w = getW(c.id), minor = c.age < 18;
  var pk = w.pk.map(function (p) { return '<div class="tile p1"><div class="row"><h3>' + p.name + '</h3><b>' + p.left + '/' + p.total + '</b></div>' + meter(p.total - p.left, p.total) + '<div class="small muted">Bitiş: ' + p.exp + ' · ders başı ' + money(p.unit) + '</div></div>'; }).join('');
  var mk = w.mk.map(function (m) { return '<div class="tile p4"><div class="row"><h3>Telafi hakkı</h3><b>' + m.n + '</b></div><div class="small">' + m.why + '<br>Son kullanım: ' + m.exp + '</div></div>'; }).join('');
  var shop = PACKAGES.filter(function (p) { return p.on; }).map(function (p) {
    return '<div class="tile"><span class="badge b-info">' + p.kind + '</span><h3 style="margin-top:10px">' + p.name + '</h3><div style="font-size:26px;font-weight:700">' + money(p.price) + '</div><div class="small muted" style="margin:6px 0 12px">' + (p.lessons ? p.lessons + ' ders · ders başı ' + money(Math.round(p.price / p.lessons)) : 'Sınırsız') + ' · ' + p.days + ' gün</div>' +
      '<button class="btn sm block"' + da({ act: 'buy', id: p.id }) + '>' + (minor ? 'Veline talep gönder' : 'Satın al') + '</button></div>';
  }).join('');
  var rows = (LEDGER[c.id] || []).slice().reverse().map(function (r) { return '<tr><td>' + r.d + '</td><td>' + bd(r.t, r.n.charAt(0) === '+' ? 'ok' : 'soft') + '</td><td>' + r.desc + '</td><td><b>' + r.n + '</b></td></tr>'; }).join('');
  return ph('Haklarım', 'Kalan toplam hak: ' + totalHak(c.id)) + '<div class="g3">' + (pk + mk || '<div class="tile muted">Aktif hakkın yok.</div>') + '</div>' +
    '<h2 style="margin-top:20px">Paket satın al</h2><div class="g3">' + shop + '</div>' +
    '<h2 style="margin-top:10px">Hareketlerim</h2><div class="tile tw"><table><tr><th>Tarih</th><th>Tür</th><th>Açıklama</th><th>Hak</th></tr>' + rows + '</table></div>';
};
ACT.buy = function (d) { if (S.role === 'student' && me().age < 18) { toast('Veline ödeme talebi WhatsApp ile gönderildi.'); return; } S.pay = { method: 'iyzico' }; openModal('checkout', { pkg: d.id }); };
SV.odemelerim = function () {
  var c = me(), list = PAYMENTS.filter(function (p) { return p.s === c.id; });
  var rows = list.map(function (p) {
    var act = '';
    if (p.st === 'Ödenmedi') act = c.age < 18 ? bd('Velin öder', 'warn') : '<button class="btn sm"' + da({ act: 'payNow', id: p.id }) + '>Öde</button>';
    return '<tr><td>' + p.id + '</td><td>' + p.pkg + '</td><td>' + money(p.amt) + '</td><td>' + p.m + '</td><td>' + p.d + '</td><td>' + stBadge(p.st) + '</td><td>' + act + '</td></tr>';
  }).join('');
  return ph('Ödemelerim') + (c.age < 18 ? '<div class="note" style="margin-bottom:14px">18 yaş altı öğrencilerde ödeme veli tarafından yapılır.</div>' : '') +
    '<div class="tile tw"><table><tr><th>No</th><th>Paket</th><th>Tutar</th><th>Yöntem</th><th>Tarih</th><th>Durum</th><th></th></tr>' + (rows || '<tr><td colspan="7">Ödeme kaydı yok.</td></tr>') + '</table></div>';
};
ACT.payNow = function (d) { S.pay = { method: 'iyzico' }; openModal('checkout', { payId: d.id }); };

/* ---- ödeme penceresi (öğrenci ve veli ortak) ---- */
MODALS.checkout = function (d) {
  var item = null, amt = 0, name = '';
  if (d.payId) { var p = pay(d.payId); amt = p.amt; name = p.pkg; item = true; }
  else if (d.pkg) { var pk = PACKAGES.filter(function (x) { return x.id === d.pkg; })[0]; amt = pk.price; name = pk.name; item = true; }
  if (!item) {
    return { html: '<h2>Paket seç</h2>' + PACKAGES.filter(function (p) { return p.on; }).map(function (p) { return '<div class="li"><div><div class="t">' + p.name + '</div><div class="small muted">' + (p.lessons || 'Sınırsız') + ' ders · ' + p.days + ' gün</div></div><button class="btn sm"' + da({ act: 'pickPkg', id: p.id }) + '>' + money(p.price) + '</button></div>'; }).join('') + '<div class="row" style="margin-top:14px"><span></span><button class="btn soft" data-act="close">Vazgeç</button></div>' };
  }
  var m = S.pay.method;
  var form = m === 'iyzico'
    ? '<div class="field"><label>Kart üzerindeki ad</label><input class="in" placeholder="Ad Soyad"></div><div class="field"><label>Kart numarası</label><input class="in" placeholder="Demo: ödeme sayfası iyzico\'da açılır"></div><div class="small muted">Gerçek sistemde kart bilgisi iyzico\'nun güvenli sayfasına girilir, sistemimizde tutulmaz.</div>'
    : '<div class="note">Havale/EFT: <b>TR00 0000 0000 0000 0000 0000 00</b><br>Açıklama: ' + payerName() + ' / ' + name + '</div><div class="field" style="margin-top:12px"><label>Dekont yükle</label><div class="in muted">dekont.pdf (demo)</div></div>';
  return { html: '<h2>Ödeme</h2><div class="tile soft" style="margin-bottom:12px"><div class="row"><b>' + name + '</b><b style="font-size:20px">' + money(amt) + '</b></div><div class="small muted">Ödeyen: ' + payerName() + '</div></div>' +
    '<div class="opt' + (m === 'iyzico' ? ' on' : '') + '"' + da({ act: 'payMethod', v: 'iyzico' }) + '><span class="dot"></span><div><b>Kart ile öde (iyzico)</b><div class="small muted">Anında onay, haklar hemen tanımlanır</div></div></div>' +
    '<div class="opt' + (m === 'havale' ? ' on' : '') + '"' + da({ act: 'payMethod', v: 'havale' }) + '><span class="dot"></span><div><b>Havale / EFT</b><div class="small muted">Dekont yönetici tarafından onaylanır</div></div></div><div style="margin-top:12px">' + form + '</div>' +
    '<div class="row" style="margin-top:16px"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn"' + da({ act: 'payDo', pkg: d.pkg || '', payid: d.payId || '', after: d.after || '' }) + '>' + (m === 'iyzico' ? money(amt) + ' öde' : 'Dekontu gönder') + '</button></div>' };
};
ACT.payMethod = function (d) { S.pay.method = d.v; render(); };
ACT.pickPkg = function (d) { S.pay = { method: 'iyzico' }; openModal('checkout', { pkg: d.id }); };
ACT.payDo = function (d) {
  var sid = S.role === 'parent' ? 's2' : me().id, iy = S.pay.method === 'iyzico', p;
  if (d.payid) { p = pay(d.payid); p.m = iy ? 'iyzico' : 'Havale/EFT'; p.st = iy ? 'Ödendi' : 'Dekont bekliyor'; p.d = '10 Kas'; }
  else { var pk = PACKAGES.filter(function (x) { return x.id === d.pkg; })[0]; p = { id: 'P-' + (310 + PAYMENTS.length), s: sid, payer: payerName(), pkg: pk.name, amt: pk.price, m: iy ? 'iyzico' : 'Havale/EFT', st: iy ? 'Ödendi' : 'Dekont bekliyor', d: '10 Kas' }; PAYMENTS.push(p); }
  if (iy) grantPackage(sid, p.pkg);
  closeModal();
  if (iy && d.after) { var st = doBook(sid, +d.after, 'iyzico'); useHak(sid, SL(+d.after).course); toast('Ödeme alındı, randevun ' + (st === 'onaylı' ? 'onaylandı.' : 'onay bekliyor.')); }
  else toast(iy ? 'Ödeme alındı. Haklarının tanımlanması için WhatsApp onayı gönderildi.' : 'Dekont gönderildi. Yönetici onayından sonra haklar tanımlanacak.');
};

/* ================= VELİ ================= */
PV.cocuk = function () {
  var c = ST('s2'), up = upcoming(c.id), hist = [['8 Kas', 'Üslü Sayılar', 'Katıldı'], ['5 Kas', 'Matematik Bireysel', 'Katıldı'], ['3 Kas', 'Üslü Sayılar', 'Gelmedi'], ['1 Kas', 'Matematik Grup', 'Katıldı']];
  var att = hist.filter(function (h) { return h[2] === 'Katıldı'; }).length;
  return ph(c.n + ' (' + c.age + ')', 'Veli paneli · Selin A.') +
    '<div class="g3"><div class="tile p1 stat"><div class="l">Kalan hak</div><div class="n">' + totalHak(c.id) + '</div></div><div class="tile p2 stat"><div class="l">Son 4 ders katılım</div><div class="n">%' + Math.round(att / hist.length * 100) + '</div></div>' +
    '<div class="tile p3 stat"><div class="l">Bekleyen ödeme</div><div class="n">' + money(3200) + '</div><a class="btn sm ghost" style="margin-top:8px;display:inline-block" href="#parent/odemeler">Ödemeye git</a></div></div>' +
    '<div class="g2"><div class="tile"><h2>Yaklaşan dersler</h2>' + (up.map(function (s) { return slotRow(s, '<span class="small muted">' + untilText(s) + '</span>'); }).join('') || '<div class="muted">Yaklaşan ders yok.</div>') + '</div>' +
    '<div class="tile"><h2>Son derslere katılım</h2>' + hist.map(function (h) { return '<div class="li"><div><div class="t">' + h[1] + '</div><div class="small muted">' + h[0] + '</div></div>' + bd(h[2], h[2] === 'Katıldı' ? 'ok' : 'bad') + '</div>'; }).join('') + '</div></div>';
};
PV.odemeler = function () {
  var list = PAYMENTS.filter(function (p) { return p.s === 's2'; });
  var pend = list.filter(function (p) { return p.st === 'Ödenmedi'; });
  var rows = list.map(function (p) { return '<tr><td>' + p.id + '</td><td>' + p.pkg + '</td><td>' + money(p.amt) + '</td><td>' + p.d + '</td><td>' + stBadge(p.st) + '</td></tr>'; }).join('');
  return ph('Ödemeler', 'Kerem\'in ödemeleri veli tarafından yapılır') +
    (pend.map(function (p) { return '<div class="tile p2" style="margin-bottom:14px"><div class="row"><div><h2>' + p.pkg + '</h2><div>' + money(p.amt) + ' · ' + p.d + '</div></div><button class="btn"' + da({ act: 'payNow', id: p.id }) + '>Öde</button></div></div>'; }).join('') || '<div class="note ok" style="margin-bottom:14px">Bekleyen ödeme yok.</div>') +
    '<div class="tile tw"><table><tr><th>No</th><th>Paket</th><th>Tutar</th><th>Tarih</th><th>Durum</th></tr>' + rows + '</table></div>';
};
PV.bildirimler = function () {
  return ph('Bildirimler', 'Kerem ile ilgili bildirim tercihlerin') +
    '<div class="g2"><div class="tile"><h2>Tercihler</h2><div class="li"><div><div class="t">WhatsApp</div><div class="small muted">KVKK onayı: 1 Kas 2026</div></div>' + sw('pw', true, 'prefToggle', ' data-k="WhatsApp"') + '</div>' +
    '<div class="li"><div class="t">SMS</div>' + sw('ps', false, 'prefToggle', ' data-k="SMS"') + '</div><div class="li"><div class="t">E-posta (yedek)</div>' + sw('pe', true, 'prefToggle', ' data-k="E-posta"') + '</div></div>' +
    '<div class="tile"><h2>Son mesajlar</h2><div class="stack"><div class="wa">Merhaba Selin Hanım, Kerem için Üslü Sayılar dersi Salı 12:00 saatine onaylandı.</div><div class="wa">Hatırlatma: Kerem\'in Matematik dersi yarın 14:00\'te.</div><div class="wa">Bilgilendirme: Kerem 3 Kas Üslü Sayılar dersine katılmadı. Telafi için akademiyle iletişime geçebilirsiniz.</div></div></div></div>';
};
ACT.prefToggle = function (d, el) { toast(d.k + ' bildirimi ' + (el.checked ? 'açıldı' : 'kapatıldı') + '.'); };
