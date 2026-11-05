/* Mobil tasarım, 3. tur: yönetim ekranları (listeler, detaylar, finans, destek, bildirim, rapor, personel, ayarlar) */
var _a3 = { ders: A.dersler, rnd: A.randevular, ogr: A.ogrenciler, ogrt: A.ogretmenler, vel: A.veliler, kur: A.kurslar, pak: A.paketler, fin: A.finans, des: A.destek, bil: A.bildirimler, rap: A.raporlar, per: A.personel, ayr: A.ayarlar };
function idsOf(l, f) { return l.map(function (x) { return String(f ? f(x) : x.id); }); }

/* Dersler */
A.dersler = function () {
  if (!MOB()) return _a3.ders();
  var cur = tabOf('ds', 'Tümü'), f = { 'Tümü': null, 'Rezervasyona açık': 'Rezervasyona açık', 'Kesinleşti': 'Kesinleşti', 'Taslak': 'Taslak', 'İptal edildi': 'İptal edildi', 'Tamamlandı': 'Tamamlandı' }[cur];
  var list = SLOTS.filter(function (s) { return !f || sessState(s) === f; }).sort(function (a, b) { return (a.day * 24 + a.hour) - (b.day * 24 + b.hour); }), can = S.staff !== 'Destek';
  return mpage('Dersler', list.length + ' ders', can ? selToggle('ses') : '') + tabs('ds', ['Tümü', 'Rezervasyona açık', 'Kesinleşti', 'Taslak', 'Tamamlandı', 'İptal edildi'], cur) +
    (S.selMode.ses && can ? bulkBar('ses', [['publish', 'Yayınla'], ['notify', 'Hatırlat'], ['cancel', 'İptal et', 'bad']], idsOf(list)) : '') +
    (list.length ? list.map(function (s) { return mrow2({ lead: hh(s.hour) + '<small>' + WD[s.day] + ' ' + (9 + s.day) + '</small>', title: slotTitle(s), sub: T(s.t).n + ' · ' + s.count + '/' + s.max + (minGap(s) ? ' · min ' + s.min : ''), trail: tag(sessState(s)), act: { act: 'slot', id: s.id }, sel: { t: 'ses', id: String(s.id) }, go: 1 }); }).join('') : empty('Bu durumda ders yok', 'Başka bir durum seç ya da yeni ders planla.')) +
    (can ? '<button class="fab" data-act="newsession" aria-label="Yeni ders">+</button>' : '');
};
/* Randevular */
A.randevular = function () {
  if (!MOB()) return _a3.rnd();
  var cur = tabOf('bk', 'Yaklaşan'), tf = S.bkT || '';
  var list = BOOKINGS.filter(function (b) { var s = SL(b.slot), u = until(s); var ok = cur === 'Bugün' ? s.day === NOW.day : cur === 'Yaklaşan' ? (u > 0 && b.st !== 'İptal edildi') : cur === 'Geçmiş' ? b.st === 'Tamamlandı' || b.st === 'Katılmadı' : cur === 'İptal edilen' ? b.st === 'İptal edildi' : b.st === 'Onay bekliyor'; return ok && (!tf || s.t === tf); });
  return mpage('Randevular', 'Onay modu: ' + SETTINGS.approval, selToggle('bk')) + tabs('bk', ['Bugün', 'Yaklaşan', 'Geçmiş', 'İptal edilen', 'Onay bekleyen'], cur) +
    '<div class="filters"><select class="in" data-chg="bkT" aria-label="Öğretmen"><option value="">Öğretmen: tümü</option>' + optList(TEACHERS, tf, function (t) { return [t.id, t.n]; }) + '</select></div>' +
    (S.selMode.bk ? bulkBar('bk', [['approve', 'Onayla', 'ok'], ['reject', 'Reddet', 'bad'], ['remind', 'Hatırlat']], idsOf(list)) : '') +
    (list.length ? list.map(function (b) { var s = SL(b.slot); return mrow2({ lead: dateLead(s), title: ST(b.s).n, sub: slotTitle(s) + ' · ' + hh(s.hour) + ' · ' + b.src, trail: (b.st === 'Onay bekliyor' && !S.selMode.bk ? '<button class="btn sm ok" data-act="bkOk" data-id="' + b.id + '">Onayla</button>' : '') + tag(b.st), act: { act: 'bkDetail', id: b.id }, sel: { t: 'bk', id: String(b.id) }, go: 1 }); }).join('') : empty('Bu filtrede randevu yok', 'Başka bir sekme seç.', '<button class="btn" data-act="newbooking">Randevu oluştur</button>')) +
    '<button class="fab" data-act="newbooking" aria-label="Randevu oluştur">+</button>';
};
/* Öğrenciler: liste + detay */
A.ogrenciler = function (arg) {
  if (!MOB()) return _a3.ogr(arg);
  if (arg) return ogrDetayM(arg);
  var q = (S.sq || '').toLowerCase(), f = S.sf || '', list = STUDENTS.filter(function (s) { return (!q || s.n.toLowerCase().indexOf(q) >= 0) && (!f || s.st === f); });
  return mpage('Öğrenciler', list.length + ' öğrenci', selToggle('stu')) + '<div class="filters"><input class="in" id="sq" placeholder="Öğrenci ara…" value="' + (S.sq || '') + '" data-chg="sSearch" aria-label="Öğrenci ara"><select class="in" data-chg="sFilt" aria-label="Durum"><option value="">Durum: tümü</option>' + optList(['Aktif', 'Profil eksik', 'Pasif'], f) + '</select></div>' +
    (S.selMode.stu ? bulkBar('stu', [['announce', 'Duyuru'], ['remindPay', 'Ödeme hatırlat'], ['export', 'CSV']].filter(function (a) { return S.staff !== 'Destek' || a[0] === 'export'; }), idsOf(list)) : '') +
    (list.length ? list.map(function (s) { var d = stuDebt(s.id); return mrow2({ lead: avatar(s.n), title: s.n, sub: s.br + ' · ' + totalHak(s.id) + ' hak' + (GD(s.g) ? ' · veli ' + GD(s.g).n : ''), trail: (d ? '<span class="badge b-warn">' + money(d) + '</span>' : '') + (s.st !== 'Aktif' ? tag(s.st) : ''), href: '#admin/ogrenciler/' + s.id, sel: { t: 'stu', id: s.id }, go: 1 }); }).join('') : empty('Öğrenci bulunamadı', 'Arama veya filtreyi değiştir.')) +
    (S.staff === 'Finans' ? '' : '<button class="fab" data-act="newstudent" aria-label="Yeni öğrenci">+</button>');
};
function ogrDetayM(sid) {
  var s = ST(sid); if (!s) return empty('Öğrenci bulunamadı', '', '<a class="btn" href="#admin/ogrenciler">Öğrenciler</a>');
  CRUMB = s.n; var cur = tabOf('sd', 'Genel Bakış'), w = getW(sid), g = GD(s.g), pays = PAYMENTS.filter(function (p) { return p.s === sid; }), debt = stuDebt(sid), up = SLOTS.filter(function (x) { return x.roster.indexOf(sid) >= 0 && x.status === 'open' && until(x) > 0; });
  var tb = ['Genel Bakış', 'Ders Programı', 'Paketler ve Haklar', 'Ödemeler', 'Katılım Geçmişi', 'Veli Bilgileri', 'Notlar ve Destek', 'İşlem Geçmişi'], body = '';
  if (cur === 'Genel Bakış') {
    var nx = stuNext(sid), avs = SLOTS.filter(function (x) { return x.status === 'open' && until(x) > 0 && x.count < x.max && x.roster.indexOf(sid) < 0; });
    body = (nx ? '<div class="dhead">Yaklaşan ders</div>' + mrow(nx, { btn: false }) : '') + '<div class="dhead">Hızlı randevu</div><div class="tile"><select class="in" id="qb_l">' + optList(avs, '', function (x) { return [x.id, slotTitle(x) + ' · ' + slotWhen(x)]; }) + '</select><button class="btn big block" style="margin-top:10px" data-act="quickBook" data-sid="' + sid + '">Randevu oluştur</button></div>' +
      '<div class="dhead">Son işlemler</div>' + ((LEDGER[sid] || []).slice(-4).reverse().map(function (r) { return mrow2({ lead: r.d, title: r.t, sub: r.desc, trail: '<b>' + r.n + '</b>' }); }).join('') || '<div class="muted small" style="padding:6px 4px">Henüz işlem yok.</div>');
  } else if (cur === 'Ders Programı') { var sl = SLOTS.filter(function (x) { return x.roster.indexOf(sid) >= 0; }).sort(function (a, b) { return (a.day * 24 + a.hour) - (b.day * 24 + b.hour); }); body = sl.length ? sl.map(function (x) { return mrow2({ lead: dateLead(x), title: slotTitle(x), sub: T(x.t).n + ' · ' + hh(x.hour), trail: tag(sessState(x)), act: { act: 'slot', id: x.id }, go: 1 }); }).join('') : empty('Henüz ders yok', 'Hızlı randevu ile ders ekle.');
  } else if (cur === 'Paketler ve Haklar') {
    body = '<div class="row" style="margin:6px 4px"><b>Aktif paketler</b><button class="btn soft sm" data-act="adjust" data-sid="' + sid + '">Hak düzelt</button></div>' + (w.pk.map(function (p) { return '<div class="pkc"><div class="row"><b>' + p.name + '</b>' + tag(p.left > 0 ? p.st : 'Hakları tükendi') + '</div>' + meter(p.total - p.left, p.total) + '<div class="small muted">Kalan ' + p.left + '/' + p.total + ' · bitiş ' + p.exp + ' · ders başı ' + money(p.unit) + '</div></div>'; }).join('') + w.mk.map(function (m) { return '<div class="pkc tl"><div class="row"><b>Telafi</b><b>' + m.n + '</b></div><div class="small">' + m.why + ' · ' + m.exp + '</div></div>'; }).join('') || '<div class="mnote"><b>Aktif paket yok</b></div>') +
      '<div class="dhead">Hak hareketleri</div>' + (LEDGER[sid] || []).slice().reverse().map(function (r) { return mrow2({ lead: r.d, title: r.t, sub: r.desc, trail: '<b>' + r.n + '</b>' }); }).join('');
  } else if (cur === 'Ödemeler') {
    var tot = 0, pd = 0; pays.forEach(function (p) { if (p.st !== 'Başarısız' && p.st !== 'Reddedildi') { tot += p.amt; pd += p.paid; } });
    body = pills([[money(tot), 'satış'], [money(pd), 'ödenen'], [money(Math.max(0, tot - pd)), 'borç', tot - pd > 0 ? 'warn' : '']]) + '<div class="small muted" style="padding:2px 4px 8px">Kalan borç = satış − ödenen. Başarısız ve reddedilenler hesaba katılmaz.</div>' + (pays.map(function (p) { return mrow2({ lead: p.d, title: p.pkg, sub: p.m + ' · ' + p.id + (p.rec ? ' · ' + p.rec : ''), trail: '<b>' + money(p.amt) + '</b><br>' + tag(p.st), act: { act: 'payDetail', id: p.id }, go: 1 }); }).join('') || empty('Ödeme kaydı yok', ''));
  } else if (cur === 'Katılım Geçmişi') { var hs = SLOTS.filter(function (x) { return x.roster.indexOf(sid) >= 0 && (x.status === 'done' || x.status === 'cancelled'); }); body = hs.length ? hs.map(function (x) { return mrow2({ lead: dateLead(x), title: slotTitle(x), trail: tag(x.status === 'done' ? 'Katıldı' : 'Akademi tarafından iptal edildi') }); }).join('') : empty('Geçmiş ders yok', 'Katılım kayıtları ders tamamlanınca oluşur.');
  } else if (cur === 'Veli Bilgileri') {
    var gs = [g, GD(s.g2)].filter(Boolean);
    body = (gs.length ? gs.map(function (x, i) { return '<div class="pcard">' + avatar(x.n, 1) + '<div><b>' + x.n + '</b><span>' + x.tel + (x.rel ? ' · ' + x.rel : '') + '</span></div>' + bd(i ? 'İkinci veli' : 'Birinci veli', 'info') + '<div class="pgrid"><div><b>' + (x.wa ? '✔' : '—') + '</b><small>WhatsApp</small></div><div><b>' + x.kids.length + '</b><small>öğrenci</small></div></div></div>'; }).join('') + (gs.length < 2 && s.age < 18 && S.staff !== 'Finans' && S.staff !== 'Destek' ? '<div class="mnote"><b>İkinci veli</b><span>Ayrı yaşayan aile veya vasi gibi durumlarda yönetim ikinci veli ekleyebilir. Gerekçe zorunlu, denetim kaydına yazılır.</span></div><button class="btn big block" data-act="addGuardian" data-sid="' + sid + '">+ İkinci veli ekle</button>' : '') : empty('Veli bağlantısı yok', 'Öğrenci 18 yaş ve üstü olduğu için veli paneli açılmaz.'));
  } else if (cur === 'Notlar ve Destek') {
    var tk = TICKETS.filter(function (t) { return t.who.indexOf(s.n.split(' ')[0]) === 0 || (g && t.who.indexOf(g.n) === 0); });
    body = '<div class="tile"><b>Not</b><textarea class="in" id="sn" rows="4" placeholder="Danışman notu" style="margin-top:8px">' + (s.note || '') + '</textarea><button class="btn soft block" style="margin-top:8px" data-act="saveSNote" data-sid="' + sid + '">Notu kaydet</button></div><div class="dhead">Destek talepleri</div>' + (tk.map(function (t) { return mrow2({ title: t.subj, sub: t.cat + ' · ' + t.d, trail: tag(t.st) }); }).join('') || '<div class="muted small" style="padding:6px 4px">Talep yok.</div>');
  } else { var lg = AUDIT.filter(function (a) { return a.what.indexOf(s.n) >= 0 || a.what.indexOf(s.n.split(' ')[0]) >= 0; }); body = lg.length ? lg.map(function (a) { return mrow2({ title: a.what, sub: a.d + ' · ' + a.who }); }).join('') : '<div class="muted small" style="padding:6px 4px">Bu öğrenciye ait işlem kaydı yok.</div>'; }
  return mback('#admin/ogrenciler', 'Öğrenciler') + '<div class="pcard">' + avatar(s.n, 1) + '<div><b>' + s.n + '</b><span>' + s.age + ' yaş · ' + s.br + '</span></div>' + tag(s.st) + '</div>' + pills([[totalHak(sid), 'hak'], [money(debt), 'borç', debt ? 'warn' : ''], [up.length, 'yaklaşan']]) + tabs('sd', tb, cur) + body;
}
/* Öğretmenler */
A.ogretmenler = function (arg) {
  if (!MOB()) return _a3.ogrt(arg);
  if (arg) return ogrtDetayM(arg);
  return mpage('Öğretmenler', TEACHERS.length + ' öğretmen') + TEACHERS.map(function (t) { var act = SLOTS.filter(function (s) { return s.t === t.id && s.status === 'open'; }); return mrow2({ lead: avatar(t.n), title: t.n, sub: t.br.join(', ') + ' · ' + act.length + ' ders', trail: tag(t.st), href: '#admin/ogretmenler/' + t.id, go: 1 }); }).join('');
};
function ogrtDetayM(tid) {
  var t = T(tid); if (!t) return empty('Öğretmen bulunamadı', '', '<a class="btn" href="#admin/ogretmenler">Öğretmenler</a>');
  CRUMB = t.n; var tb = ['Genel Bakış', 'Ders Programı', 'Geçmiş Dersler', 'Branş ve Yetkinlikler', 'Profil Bilgileri', 'İşlem Geçmişi'], cur = tabOf('td', 'Genel Bakış'), mine = SLOTS.filter(function (s) { return s.t === tid; }), body = '';
  if (cur === 'Genel Bakış') { var td = mine.filter(function (s) { return s.day === NOW.day && s.status !== 'cancelled'; }), wk = mine.filter(function (s) { return s.status === 'open'; }); body = pills([[td.length, 'bugün'], [wk.length, 'bu hafta'], [mine.filter(minGap).length, 'uyarı', mine.filter(minGap).length ? 'warn' : '']]) + '<div class="dhead">Bugünkü program</div>' + (td.map(function (s) { return mrow2({ lead: hh(s.hour), title: slotTitle(s), trail: tag(sessState(s)), act: { act: 'slot', id: s.id } }); }).join('') || '<div class="muted small" style="padding:6px 4px">Bugün ders yok.</div>');
  } else if (cur === 'Ders Programı') body = calMobile(function (s) { return s.t === tid && s.status !== 'draft'; }, 'admin', 'Program');
  else if (cur === 'Geçmiş Dersler') body = mine.filter(function (s) { return s.status === 'done'; }).map(function (s) { return mrow2({ lead: dateLead(s), title: slotTitle(s), sub: s.count + ' öğrenci', trail: tag('Tamamlandı') }); }).join('') || empty('Geçmiş ders yok', '');
  else if (cur === 'Branş ve Yetkinlikler') body = '<div class="tile"><b>Yetkin olduğu branşlar</b><div class="chips" style="margin-top:10px;flex-wrap:wrap">' + t.br.map(function (b) { return '<span class="chip on">' + b + '</span>'; }).join('') + '</div><select class="in" id="tb_c">' + optList(COURSES.filter(function (c) { return t.br.indexOf(c) < 0; })) + '</select><button class="btn big block" style="margin-top:10px" data-act="addBr" data-id="' + tid + '">Branş ata</button><div class="small muted" style="margin-top:8px">Branş yalnızca yönetim tarafından atanır.</div></div>';
  else if (cur === 'Profil Bilgileri') body = mkvList([['Ad', t.full], ['Telefon', t.tel], ['Sabit ders linki', t.room], ['Müsaitlik', 'Yönetim girer']]);
  else body = AUDIT.filter(function (a) { return a.what.indexOf(t.n) >= 0 || mine.some(function (s) { return a.what.indexOf(s.course) >= 0; }); }).map(function (a) { return mrow2({ title: a.what, sub: a.d + ' · ' + a.who }); }).join('') || '<div class="muted small" style="padding:6px 4px">İşlem kaydı yok.</div>';
  return mback('#admin/ogretmenler', 'Öğretmenler') + '<div class="pcard">' + avatar(t.n, 1) + '<div><b>' + t.full + '</b><span>' + t.br.join(', ') + '</span></div>' + tag(t.st) + '</div>' + tabs('td', tb, cur) + body;
}
A.veliler = function () {
  if (!MOB()) return _a3.vel();
  return mpage('Veliler', 'Yalnızca kendi öğrencilerini görürler') + GUARDIANS.map(function (g) { return mrow2({ lead: avatar(g.n), title: g.n + (g.second ? ' (2. veli)' : ''), sub: g.kids.map(function (k) { return ST(k).n; }).join(', ') + ' · ' + g.tel, trail: g.wa ? tag('Aktif') : '<span class="badge b-warn">▲ WhatsApp yok</span>' }); }).join('');
};
A.kurslar = function () {
  if (!MOB()) return _a3.kur();
  return mpage('Kurslar ve Branşlar') + COURSES.map(function (c) { var ts = TEACHERS.filter(function (t) { return t.br.indexOf(c) >= 0; }).map(function (t) { return t.n; }).join(', '), n = SLOTS.filter(function (s) { return s.course === c && s.status === 'open'; }).length; return mrow2({ title: c, sub: (ts || 'Öğretmen atanmamış') + ' · ' + n + ' açık ders', trail: '<button class="btn sm soft" data-act="assignCourse" data-c="' + c + '">Ata</button>' }); }).join('');
};
A.paketler = function () {
  if (!MOB()) return _a3.pak();
  return mpage('Paketler ve Ücretler') + PACKAGES.map(function (p) { return '<div class="pkc' + (p.on ? '' : ' off') + '"><div class="row"><span class="badge b-info">' + p.kind + '</span>' + sw('pk_' + p.id, p.on, 'pkgToggle', ' data-id="' + p.id + '"') + '</div><b style="font-size:17px">' + p.name + '</b><div style="font-size:26px;font-weight:700">' + money(p.price) + '</div><div class="small muted">' + (p.lessons ? p.lessons + ' ders · ders başı ' + money(Math.round(p.price / p.lessons)) : 'Sınırsız') + ' · ' + p.dur + ' dk · ' + p.days + ' gün<br>' + p.course + ' · ' + p.type + '<br>' + p.rule + '</div></div>'; }).join('') + (S.staff === 'Finans' ? '' : '<button class="fab" data-act="newpkg" aria-label="Yeni paket">+</button>');
};
/* Finans */
function reportM(i) {
  var d = reportData(i);
  return pills(d.m.map(function (m) { return [m[1], m[0]]; })) + (d.r.length ? d.r.map(function (r) { return mrow2({ title: r[0], sub: r.slice(1).join(' · ') }); }).join('') : empty('Bu rapor için kayıt yok', 'Tarih aralığını genişlet.')) + '<div class="small muted" style="padding:10px 4px">Son güncelleme: 10 Kasım 2026 09:30 · İptal edilen dersler tamamlananlara eklenmez.</div>';
}
A.finans = function (sub) {
  if (!MOB()) return _a3.fin(sub);
  sub = sub || 'genel'; CRUMB = (FIN_SUB.filter(function (x) { return x[0] === sub; })[0] || FIN_SUB[0])[1];
  var head = mpage('Finans') + finNav(sub), body = '', payRow = function (p, selT) { return mrow2({ lead: p.d, title: p.payer, sub: p.pkg + ' · ' + p.m, em: '', trail: '<b>' + money(p.paid || p.amt) + '</b>', act: { act: 'payDetail', id: p.id }, sel: selT ? { t: selT, id: p.id } : null, go: 1, tagRow: tag(p.st) }); };
  if (sub === 'genel') {
    var today = sumPaid(function (p) { return p.st === 'Başarılı' && p.d === '10 Kas'; }), month = sumPaid(function (p) { return p.st === 'Başarılı'; }), over = PAYMENTS.filter(function (p) { return p.overdue; }).reduce(function (a, p) { return a + (p.amt - p.paid); }, 0), meth = {};
    PAYMENTS.forEach(function (p) { if (p.st === 'Başarılı' && p.paid) meth[p.m] = (meth[p.m] || 0) + p.paid; });
    body = pills([[money(today), 'bugün'], [money(month), 'bu ay'], [PAYMENTS.filter(function (p) { return p.st === 'Ödeme kontrol ediliyor'; }).length, 'dekont', '', '#admin/finans/bekleyen'], [money(over), 'vadesi geçen', over ? 'warn' : '', '#admin/finans/borclar']]) + '<div class="dhead">Son hareketler</div>' + PAYMENTS.slice(0, 5).map(function (p) { return payRow(p); }).join('') +
      '<div class="dhead">İade talepleri</div>' + (PAYMENTS.filter(function (p) { return p.st === 'İade bekliyor'; }).map(function (p) { return mrow2({ title: p.payer, sub: p.pkg, trail: '<a class="btn sm" href="#admin/finans/iadeler">İncele</a>' }); }).join('') || '<div class="muted small" style="padding:6px 4px">Bekleyen iade yok.</div>') + '<div class="dhead">Ödeme yöntemi dağılımı</div><div class="tile">' + Object.keys(meth).map(function (k) { return '<div class="row"><span>' + k + '</span><b>' + money(meth[k]) + '</b></div><div class="bar"><i style="width:' + Math.round(meth[k] / (month || 1) * 100) + '%"></i></div>'; }).join('') + '</div>';
  } else if (sub === 'odemeler') {
    var f = S.pf || '', list = PAYMENTS.filter(function (p) { return !f || p.st === f; }), acts = [['remind', 'Hatırlat'], ['export', 'CSV']]; if (S.staff !== 'Destek') acts.unshift(['approve', 'Onayla', 'ok']);
    body = '<div class="mbar"><select class="in" data-chg="payFilt" aria-label="Durum" style="flex:1"><option value="">Durum: tümü</option>' + optList(['Başarılı', 'Ödeme bekleniyor', 'Ödeme kontrol ediliyor', 'Başarısız', 'Kısmi ödeme', 'İade bekliyor', 'Reddedildi', 'Tam iade'], f) + '</select>' + selToggle('pay') + '</div>' + (S.selMode.pay ? bulkBar('pay', acts, idsOf(list)) : '') + (list.length ? list.map(function (p) { return payRow(p, 'pay'); }).join('') : empty('Bu durumda ödeme yok', 'Filtreyi değiştir.'));
  } else if (sub === 'bekleyen') {
    var pl = PAYMENTS.filter(function (p) { return p.st === 'Ödeme kontrol ediliyor'; });
    body = pl.length ? pl.map(function (p) { return '<div class="qitem"><div class="qh"><b>' + p.payer + '</b>' + tag(p.st) + '</div><div class="qb">' + p.pkg + ' · ' + p.m + '<br><b style="font-size:20px">' + money(p.paid) + '</b>' + (p.mismatch ? ' · beklenen ' + money(p.amt) : '') + '<br><span class="muted small">' + (p.rec || 'Dekont yok') + '</span></div><div class="qa">' + (p.mismatch || S.staff === 'Destek' ? '' : '<button class="btn ok big" data-act="payQuick" data-id="' + p.id + '">Onayla</button>') + '<button class="btn soft big" data-act="payDetail" data-id="' + p.id + '">İncele</button></div></div>'; }).join('') : empty('Bekleyen ödeme yok', 'Yeni dekont bildirimleri burada listelenir.');
  } else if (sub === 'borclar') {
    var dl = PAYMENTS.filter(function (p) { return p.st === 'Ödeme bekleniyor' || p.st === 'Kısmi ödeme'; });
    body = '<div class="mbar"><span class="muted small">' + dl.length + ' açık borç</span>' + selToggle('debt') + '</div>' + (S.selMode.debt ? bulkBar('debt', [['remind', 'Hatırlat']], idsOf(dl)) : '') + (dl.length ? dl.map(function (p) { return mrow2({ lead: p.overdue ? '<span class="badge b-bad">▲</span>' : p.d, title: p.payer, sub: p.pkg + ' · ödenen ' + money(p.paid), trail: '<b>' + money(p.amt - p.paid) + '</b>' + (S.selMode.debt ? '' : '<br><button class="btn sm soft" data-act="remind" data-id="' + p.id + '">Hatırlat</button>'), sel: { t: 'debt', id: p.id } }); }).join('') : empty('Açık borç yok', 'Tüm ödemeler tamam.'));
  } else if (sub === 'iadeler') {
    var rl = PAYMENTS.filter(function (p) { return p.st === 'İade bekliyor' || p.st === 'Tam iade' || p.st === 'Kısmi iade'; });
    body = rl.length ? rl.map(function (p) { return mrow2({ title: p.payer, sub: p.pkg + ' · ' + money(p.paid), trail: p.st === 'İade bekliyor' ? '<button class="btn sm" data-act="refundAsk" data-id="' + p.id + '">İade onayı</button>' : tag(p.st) }); }).join('') + '<div class="mnote"><b>İade nasıl hesaplanır?</b><span>Kalan hak × ders başı değer. Paket ve hak durumu birlikte güncellenir.</span></div>' : empty('İade kaydı yok', '');
  } else if (sub === 'hesaplar') {
    body = STUDENTS.map(function (s) { var t = 0, pd = 0; PAYMENTS.forEach(function (p) { if (p.s === s.id && p.st !== 'Başarısız' && p.st !== 'Reddedildi') { t += p.amt; pd += p.paid; } }); return mrow2({ lead: avatar(s.n), title: s.n, sub: 'Satış ' + money(t) + ' · ödenen ' + money(pd), trail: '<b>' + money(Math.max(0, t - pd)) + '</b>', act: { act: 'finStu', sid: s.id }, go: 1 }); }).join('');
  } else body = reportM(8);
  return head + body;
};
/* Destek, bildirimler, raporlar */
A.destek = function () {
  if (!MOB()) return _a3.des();
  var cur = tabOf('tk', 'Açık talepler'), list = TICKETS.filter(function (t) { return cur === 'Tümü' || (cur === 'Açık talepler' ? t.st !== 'Çözüldü' : t.st === 'Çözüldü'); });
  return mpage('Destek Talepleri') + tabs('tk', ['Açık talepler', 'Çözülenler', 'Tümü'], cur) + (list.length ? list.map(function (t) { return mrow2({ lead: t.id, title: t.subj, sub: t.who + ' · ' + t.cat + ' · ' + t.owner, trail: tag(t.st), act: { act: 'ticket', id: t.id }, go: 1 }); }).join('') : empty('Bu listede talep yok', 'Yeni talepler öğrenci ve veli panelinden gelir.'));
};
A.bildirimler = function () {
  if (!MOB()) return _a3.bil();
  var cur = tabOf('nt', 'Şablonlar'), body;
  if (cur === 'Şablonlar') body = TEMPLATES.map(function (t) { return '<div class="pkc"><div class="row"><b>' + t.name + '</b>' + sw('tp_' + t.id, t.on, 'tplToggle', ' data-id="' + t.id + '"') + '</div><div style="margin:6px 0">' + (t.meta === 'Onaylı' ? '<span class="badge b-ok">✔ WhatsApp onaylı</span>' : '<span class="badge b-warn">◔ Meta onayında</span>') + '</div><div class="wa">' + t.text + '</div></div>'; }).join('');
  else if (cur === 'Geçmiş') body = NOTIFS.map(function (n) { var k = n.st === 'Gönderildi' ? 'ok' : (n.st.indexOf('Başarısız') === 0 ? 'bad' : 'warn'); return mrow2({ lead: n.d.split(' ')[0] + ' ' + n.d.split(' ')[1], title: n.to + ' · ' + n.ev, sub: n.ch, trail: '<span class="badge b-' + k + '">' + (k === 'ok' ? '✔' : k === 'bad' ? '✖' : '◔') + ' ' + n.st.split(' (')[0] + '</span>' + (k === 'bad' ? '<br><button class="btn sm soft" data-act="retry">Yeniden dene</button>' : '') }); }).join('');
  else body = NOTIF_RULES.map(function (r) { return mrow2({ title: r[0], sub: 'Öğrenci: ' + r[1] + ' · Veli: ' + r[2] + ' · Öğretmen: ' + r[3] + ' · Yönetim: ' + r[4] }); }).join('') + '<div class="mnote"><b>Hatırlatma</b><span>Dersten 1 gün ve 1 saat önce (Ayarlar). Aynı olay tekrar gönderilmez.</span></div>';
  return mpage('Bildirimler', 'Ana kanal WhatsApp') + tabs('nt', ['Şablonlar', 'Geçmiş', 'Kurallar'], cur) + body;
};
A.raporlar = function (arg) {
  if (!MOB()) return _a3.rap(arg);
  if (arg !== undefined && REPORTS[+arg]) { CRUMB = REPORTS[+arg][0]; return mback('#admin/raporlar', 'Raporlar') + mpage(REPORTS[+arg][0], REPORTS[+arg][1]) + '<div class="filters"><select class="in" aria-label="Tarih aralığı"><option>Bu hafta (9-14 Kasım)</option><option>Bu ay (Kasım 2026)</option><option>Son 30 gün</option></select><button class="btn soft" data-act="toast" data-msg="Dışa aktarma (demo).">Dışa aktar</button></div>' + reportM(+arg); }
  return mpage('Raporlar') + REPORTS.map(function (r, i) { return mrow2({ title: r[0], sub: r[1], href: '#admin/raporlar/' + i, go: 1 }); }).join('');
};
/* Personel ve yetkiler, ayarlar */
A.personel = function () {
  if (!MOB()) return _a3.per();
  var cur = tabOf('pr', 'Personel'), body;
  if (cur === 'Personel') body = STAFF.map(function (p) { var a = ACCESS[p.role]; return mrow2({ lead: avatar(p.n), title: p.n, sub: a ? a.length + ' menü' : 'Tüm menüler', trail: bd(p.role, 'dark') }); }).join('');
  else if (cur === 'Yetki matrisi') body = ROLE_COLS.map(function (rc, j) { return '<details class="mfull"' + (j === 1 ? ' open' : '') + '><summary>' + rc + '</summary>' + ROLE_ROWS.map(function (r, i) { var lv = r[1][j], k = { 'yok': 'soft', 'görüntüle': 'info', 'düzenle': 'warn', 'tam': 'ok' }[lv]; return '<div class="mrow"' + (j === 0 ? '' : da({ act: 'cycle', r: i, c: j })) + '><div class="mb"><b>' + r[0] + '</b></div>' + bd(lv, k) + '</div>'; }).join('') + '</details>'; }).join('') + '<div class="mnote"><b>Yetki değişikliği kritik işlemdir</b><span>Dokununca onay özeti çıkar ve denetim kaydına yazılır.</span></div>';
  else body = AUDIT.length ? AUDIT.map(function (a) { return mrow2({ title: a.what, sub: a.d + ' · ' + a.who }); }).join('') : empty('Henüz kayıt yok', 'Hassas işlemler burada listelenir.');
  return mpage('Personel ve Yetkiler') + tabs('pr', ['Personel', 'Yetki matrisi', 'Denetim kaydı'], cur) + body;
};
A.ayarlar = function () {
  if (!MOB()) return _a3.ayr();
  var cur = tabOf('ay', 'Genel kurallar');
  if (cur === 'Genel kurallar' || cur === 'Durum örnekleri') return _a3.ayr();
  var body;
  if (cur === 'Modüller') body = Object.keys(SETTINGS.mods).map(function (k, i) { return '<div class="mrow"><div class="mb"><b>' + k + '</b></div>' + sw('mod' + i, SETTINGS.mods[k], 'modToggle', ' data-k="' + k + '"') + '</div>'; }).join('');
  else if (cur === 'Ürün kararları') body = DECISIONS.map(function (d) { return mrow2({ title: d[1], sub: d[2], em: d[0], trail: tag(d[3]) }); }).join('');
  else body = Object.keys(DICT).map(function (k) { return '<details class="mfull"><summary>' + k + ' durumları</summary>' + DICT[k].map(function (r) { return mrow2({ title: tag(r[0]), sub: r[1] + ' · ' + r[2] }); }).join('') + '</details>'; }).join('');
  return mpage('Ayarlar', 'Değişiklikler denetim kaydına yazılır') + tabs('ay', ['Genel kurallar', 'Modüller', 'Ürün kararları', 'Durum sözlüğü', 'Durum örnekleri'], cur) + body;
};
