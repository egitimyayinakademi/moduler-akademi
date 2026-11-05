/* Yönetim B: Öğrenciler, Öğretmenler, Veliler, Kurslar, Paketler */
function stuNext(sid) { return SLOTS.filter(function (s) { return s.roster.indexOf(sid) >= 0 && s.status === 'open' && until(s) > 0; }).sort(function (a, b) { return until(a) - until(b); })[0]; }
function stuLast(sid) { return SLOTS.filter(function (s) { return s.roster.indexOf(sid) >= 0 && s.status === 'done'; }).sort(function (a, b) { return until(b) - until(a); })[0]; }
function stuPkgNames(sid) { var w = getW(sid); return w.pk.map(function (p) { return p.name; }).join(', ') || '—'; }
function stuDebt(sid) { var d = 0; PAYMENTS.forEach(function (p) { if (p.s === sid && p.st !== 'Başarısız' && p.st !== 'Reddedildi' && p.st !== 'Tam iade') d += Math.max(0, p.amt - p.paid); }); return d; }

/* ---------- Öğrenci listesi (7.6) ---------- */
A.ogrenciler = function (arg) {
  if (arg) return A.ogrenciDetay(arg);
  var q = (S.sq || '').toLowerCase(), f = S.sf || '';
  var list = STUDENTS.filter(function (s) { return (!q || s.n.toLowerCase().indexOf(q) >= 0) && (!f || s.st === f); });
  var rows = list.map(function (s) {
    var g = GD(s.g), nx = stuNext(s.id), ls = stuLast(s.id);
    return '<tr><td>' + stuLink(s.id) + '</td><td>' + (g ? g.n : '—') + (GD(s.g2) ? ' + ' + GD(s.g2).n : '') + '</td><td>' + s.br + '</td><td>' + stuPkgNames(s.id) + '</td><td>' + totalHak(s.id) + '</td><td>' + (ls ? slotWhen(ls) : '—') + '</td><td>' + (nx ? slotWhen(nx) : '—') + '</td><td>' + tag(s.st) + '</td></tr>';
  }).join('');
  return ph('Öğrenciler', list.length + ' öğrenci', S.staff === 'Finans' ? '' : '<button class="btn" data-act="newstudent">+ Yeni öğrenci ekle</button>') +
    '<div class="filters"><input class="in" id="sq" placeholder="Öğrenci ara…" value="' + (S.sq || '') + '" data-chg="sSearch" aria-label="Öğrenci ara"><select class="in" data-chg="sFilt" aria-label="Hesap durumu"><option value="">Hesap durumu: tümü</option>' + optList(['Aktif', 'Profil eksik', 'Pasif'], f) + '</select></div>' +
    (rows ? bulkBar('stu', [['announce', 'Duyuru gönder'], ['remindPay', 'Ödeme hatırlat'], ['export', 'CSV indir']].filter(function (a) { return S.staff !== 'Destek' || a[0] === 'export'; }), list.map(function (s) { return s.id; })) + withSel('<div class="tile tw"><table><tr><th>Öğrenci</th><th>Veli</th><th>Branş</th><th>Aktif paket</th><th>Kalan hak</th><th>Son ders</th><th>Sonraki ders</th><th>Hesap</th></tr>' + rows + '</table></div>', 'stu', list.map(function (s) { return s.id; })) : empty('Öğrenci bulunamadı', 'Arama veya filtreyi değiştir.', '<button class="btn" data-act="newstudent">Yeni öğrenci ekle</button>'));
};
ACT.sSearch = function (d, el) { S.sq = el.value; render(); };
ACT.sFilt = function (d, el) { S.sf = el.value; render(); };
ACT.newstudent = function () { openWiz('manual', { ms_year: 2008, ms_br: 'Matematik', ms_type: 'Grup', ms_pkg: 'p2', ms_disc: 0, ms_pay: 'Ödeme bekleniyor', ms_pm: 'Havale/EFT' }); };

/* ---------- Manuel kayıt ve satış sihirbazı (4.3) ---------- */
WIZ.manual = {
  title: 'Yeni öğrenci ve satış', done_label: 'Kaydı tamamla',
  steps: [
    { t: 'Adım 1 · Öğrenci bilgisi', ids: ['ms_name', 'ms_year', 'ms_tel', 'ms_mail', 'ms_guard'], check: function (d) {
      if (!d.ms_name) return 'Ad soyad zorunlu.'; var ex = STUDENTS.filter(function (s) { return s.n.toLowerCase() === d.ms_name.toLowerCase(); })[0]; if (ex) return 'Bu isimde kayıtlı öğrenci var (' + ex.n + '). Mevcut profili kullanmak için listeden ara.';
      if (2026 - +d.ms_year < 18 && !d.ms_guard) return '18 yaş altı öğrenci için veli adı zorunlu.'; },
      html: function (d) { return '<div class="g2" style="margin:0"><div class="field"><label>Ad soyad *</label><input class="in" id="ms_name" value="' + (d.ms_name || '') + '"></div><div class="field"><label>Doğum yılı *</label><input class="in" id="ms_year" type="number" value="' + d.ms_year + '"></div><div class="field"><label>Telefon (WhatsApp)</label><input class="in" id="ms_tel" value="' + (d.ms_tel || '') + '"></div><div class="field"><label>E-posta</label><input class="in" id="ms_mail" value="' + (d.ms_mail || '') + '"></div><div class="field" style="grid-column:span 2"><label>Veli adı (18 yaş altı için zorunlu)</label><input class="in" id="ms_guard" value="' + (d.ms_guard || '') + '"></div></div><div class="note">Mevcut öğrenci kontrolü bir sonraki adıma geçerken yapılır.</div>'; } },
    { t: 'Adım 2 · Eğitim tercihi', ids: ['ms_br', 'ms_type'], html: function (d) { return '<div class="g2" style="margin:0"><div class="field"><label>Branş</label><select class="in" id="ms_br">' + optList(BRANCHES.slice(1), d.ms_br) + '</select></div><div class="field"><label>Ders türü</label><select class="in" id="ms_type">' + optList(['Grup', 'Bireysel', 'Grup + Bireysel'], d.ms_type) + '</select></div></div>'; } },
    { t: 'Adım 3 · Paket ve satış', ids: ['ms_pkg', 'ms_disc'], html: function (d) { return '<div class="field"><label>Önerilen paket</label><select class="in" id="ms_pkg">' + optList(PACKAGES.filter(function (p) { return p.on; }), d.ms_pkg, function (p) { return [p.id, p.name + ' · ' + money(p.price)]; }) + '</select></div><div class="field"><label>İndirim (%)</label><input class="in" id="ms_disc" type="number" value="' + (d.ms_disc || 0) + '"></div><div class="small muted">Satış tutarı = paket fiyatı − indirim. İndirim kaydı finans geçmişinde görünür.</div>'; } },
    { t: 'Adım 4 · Ödeme durumu', ids: ['ms_pay', 'ms_pm'], html: function (d) { return '<div class="g2" style="margin:0"><div class="field"><label>Ödeme durumu</label><select class="in" id="ms_pay">' + optList(['Başarılı', 'Ödeme bekleniyor'], d.ms_pay, function (x) { return [x, x === 'Başarılı' ? 'Tahsilat alındı' : 'Ödeme bekleniyor (borç olarak izlenir)']; }) + '</select></div><div class="field"><label>Yöntem</label><select class="in" id="ms_pm">' + optList(['Havale/EFT', 'Nakit', 'iyzico'], d.ms_pm) + '</select></div></div>'; } }
  ],
  summary: function (d) { var p = PACKAGES.filter(function (x) { return x.id === d.ms_pkg; })[0], tot = Math.round(p.price * (1 - (+d.ms_disc || 0) / 100)); return '<b>Özet:</b> ' + d.ms_name + ' · ' + d.ms_br + ' · ' + p.name + ' · satış ' + money(tot) + (+d.ms_disc ? ' (%' + d.ms_disc + ' indirimli)' : '') + ' · ' + (d.ms_pay === 'Başarılı' ? 'tahsilat alındı' : 'ödeme bekleniyor'); },
  done: function (d) {
    var id = 's' + (STUDENTS.length + 1), age = 2026 - +d.ms_year, gid = null, p = PACKAGES.filter(function (x) { return x.id === d.ms_pkg; })[0], tot = Math.round(p.price * (1 - (+d.ms_disc || 0) / 100));
    if (age < 18) { gid = 'g' + (GUARDIANS.length + 1); GUARDIANS.push({ id: gid, n: d.ms_guard, kids: [id], wa: true, tel: '' }); }
    STUDENTS.push({ id: id, n: d.ms_name, age: age, g: gid, br: d.ms_br, joined: '10 Kas 2026', st: 'Aktif' });
    var paid = d.ms_pay === 'Başarılı'; PAYMENTS.unshift({ id: 'P-' + (320 + PAYMENTS.length), s: id, payer: age < 18 ? d.ms_guard + ' (Veli)' : d.ms_name, pkg: p.name, amt: tot, paid: paid ? tot : 0, m: d.ms_pm, st: paid ? 'Başarılı' : 'Ödeme bekleniyor', d: '10 Kas', disc: +d.ms_disc || 0 });
    if (paid) grantPackage(id, p.name);
    audit('Manuel kayıt ve satış: ' + d.ms_name); go('admin/ogrenciler/' + id); toast('Öğrenci oluşturuldu. Öğrenciye' + (gid ? ' ve veliye' : '') + ' bilgilendirme gönderildi.');
  }
};
function grantPackage(sid, name) {
  var pk = PACKAGES.filter(function (p) { return p.name === name; })[0]; if (!pk || !pk.lessons) return;
  getW(sid).pk.push({ name: pk.name, left: pk.lessons, total: pk.lessons, exp: '10 Mar 2027', unit: Math.round(pk.price / pk.lessons), from: '10 Kas 2026', st: 'Kullanımda' });
  (LEDGER[sid] = LEDGER[sid] || []).push({ d: '10 Kas', t: 'Hak verildi', desc: pk.name + ' (onaylı ödeme)', n: '+' + pk.lessons });
}

/* ---------- Öğrenci detayı: 8 sekme ---------- */
A.ogrenciDetay = function (sid) {
  var s = ST(sid); if (!s) return empty('Öğrenci bulunamadı', 'Listeye dön.', '<a class="btn" href="#admin/ogrenciler">Öğrenciler</a>');
  CRUMB = s.n;
  var tb = ['Genel Bakış', 'Ders Programı', 'Paketler ve Haklar', 'Ödemeler', 'Katılım Geçmişi', 'Veli Bilgileri', 'Notlar ve Destek', 'İşlem Geçmişi'], cur = tabOf('sd', 'Genel Bakış'), body = '', w = getW(sid), g = GD(s.g);
  var pays = PAYMENTS.filter(function (p) { return p.s === sid; });
  if (cur === 'Genel Bakış') {
    var nx = stuNext(sid), debt = stuDebt(sid);
    body = '<div class="g4"><div class="tile p1 stat"><div class="l">Kalan hak</div><div class="n">' + totalHak(sid) + '</div></div><div class="tile p2 stat"><div class="l">Yaklaşan ders</div><div style="font-weight:700;margin-top:6px">' + (nx ? nx.course + '<div class="small">' + slotWhen(nx) + '</div>' : '—') + '</div></div><div class="tile p3 stat"><div class="l">Bekleyen ödeme</div><div class="n">' + money(debt) + '</div></div><div class="tile soft stat"><div class="l">Hesap durumu</div><div style="margin-top:10px">' + tag(s.st) + '</div></div></div>' +
      '<div class="g2"><div class="tile"><h2>Profil özeti</h2><div class="kv"><span>Yaş</span><span>' + s.age + (s.age < 18 ? ' (18 yaş altı)' : '') + '</span></div><div class="kv"><span>Branş</span><span>' + s.br + '</span></div><div class="kv"><span>Kayıt tarihi</span><span>' + s.joined + '</span></div><div class="kv"><span>Veli</span><span>' + (g ? g.n : 'Yok (18 yaş ve üstü)') + '</span></div></div>' +
      '<div class="tile"><h2>Hızlı randevu oluştur</h2><div class="field"><select class="in" id="qb_l">' + optList(SLOTS.filter(function (x) { return x.status === 'open' && until(x) > 0 && x.count < x.max && x.roster.indexOf(sid) < 0; }), '', function (x) { return [x.id, slotTitle(x) + ' · ' + slotWhen(x)]; }) + '</select></div><button class="btn" data-act="quickBook"' + da({ sid: sid }) + '>Randevu oluştur</button><div class="small muted" style="margin-top:8px">Aynı saatte çakışan ders varsa uyarı verilir.</div></div></div>' +
      '<div class="tile"><h2>Son işlemler</h2>' + ((LEDGER[sid] || []).slice(-4).reverse().map(function (r) { return '<div class="li"><div><div class="t">' + r.t + '</div><div class="small muted">' + r.d + ' · ' + r.desc + '</div></div><b>' + r.n + '</b></div>'; }).join('') || '<div class="muted">Henüz işlem yok.</div>') + '</div>';
  } else if (cur === 'Ders Programı') {
    var up = SLOTS.filter(function (x) { return x.roster.indexOf(sid) >= 0; }).sort(function (a, b) { return (a.day * 24 + a.hour) - (b.day * 24 + b.hour); });
    body = '<div class="tile">' + (up.map(function (x) { return slotRow(x, tag(sessState(x)) + '<button class="btn sm soft"' + da({ act: 'slot', id: x.id }) + '>Detay</button>'); }).join('') || empty('Henüz ders yok', 'Hızlı randevu ile ders ekle.')) + '</div>';
  } else if (cur === 'Paketler ve Haklar') {
    var pk = w.pk.map(function (p) { var st = p.left <= 0 ? 'Hakları tükendi' : p.st; return '<div class="tile p1"><div class="row"><h3>' + p.name + '</h3>' + tag(st) + '</div>' + meter(p.total - p.left, p.total) + '<div class="small">Kalan <b>' + p.left + '</b> / ' + p.total + ' · başlangıç ' + p.from + ' · bitiş ' + p.exp + ' · ders başı ' + money(p.unit) + '</div></div>'; }).join('');
    var mk = w.mk.map(function (m) { return '<div class="tile p4"><div class="row"><h3>Telafi hakkı</h3><b>' + m.n + '</b></div><div class="small">' + m.why + ' · son kullanım ' + m.exp + '</div></div>'; }).join('');
    var led = (LEDGER[sid] || []).slice().reverse().map(function (r) { return '<tr><td>' + r.d + '</td><td>' + r.t + '</td><td>' + r.desc + '</td><td><b>' + r.n + '</b></td></tr>'; }).join('');
    body = '<div class="row" style="margin-bottom:12px"><h2 style="margin:0">Aktif paketler ve telafi</h2><button class="btn soft"' + da({ act: 'adjust', sid: sid }) + '>Hak düzelt</button></div><div class="g2">' + (pk + mk || empty('Aktif paket yok', 'Satış sihirbazı veya paket satın alma ile hak tanımlanır.')) + '</div><h2>Hak hareketleri</h2><div class="tile tw"><table><tr><th>Tarih</th><th>Tür</th><th>Açıklama</th><th>Hak</th></tr>' + led + '</table></div>';
  } else if (cur === 'Ödemeler') {
    var tot = 0, paid = 0, ref = 0; pays.forEach(function (p) { if (p.st !== 'Başarısız' && p.st !== 'Reddedildi') { tot += p.amt; paid += p.paid; } if (p.st === 'Tam iade' || p.st === 'Kısmi iade') ref += p.paid; });
    body = '<div class="g4"><div class="tile p1 stat"><div class="l">Toplam satış</div><div class="n">' + money(tot) + '</div></div><div class="tile p2 stat"><div class="l">Yapılan ödemeler</div><div class="n">' + money(paid) + '</div></div><div class="tile p3 stat"><div class="l">Kalan borç</div><div class="n">' + money(Math.max(0, tot - paid)) + '</div></div><div class="tile p4 stat"><div class="l">İade</div><div class="n">' + money(ref) + '</div></div></div><div class="note" style="margin-bottom:12px">Kalan borç = toplam satış − yapılan ödemeler. Başarısız ve reddedilen işlemler hesaba katılmaz.</div>' +
      '<div class="tile tw"><table><tr><th>No</th><th>Paket</th><th>Tutar</th><th>Ödenen</th><th>Yöntem</th><th>İndirim</th><th>Dekont</th><th>Durum</th></tr>' + pays.map(function (p) { return '<tr><td>' + p.id + '</td><td>' + p.pkg + '</td><td>' + money(p.amt) + '</td><td>' + money(p.paid) + '</td><td>' + p.m + '</td><td>' + (p.disc ? '%' + p.disc : '—') + '</td><td>' + (p.rec || '—') + '</td><td>' + tag(p.st) + '</td></tr>'; }).join('') + '</table></div>';
  } else if (cur === 'Katılım Geçmişi') {
    var hist = SLOTS.filter(function (x) { return x.roster.indexOf(sid) >= 0 && (x.status === 'done' || x.status === 'cancelled'); });
    body = '<div class="tile">' + (hist.map(function (x) { return slotRow(x, tag(x.status === 'done' ? 'Katıldı' : 'Akademi tarafından iptal edildi')); }).join('') || empty('Geçmiş ders yok', 'Katılım kayıtları ders tamamlandığında oluşur.')) + '</div>';
  } else if (cur === 'Veli Bilgileri') {
    var gs = [g, GD(s.g2)].filter(Boolean);
    body = gs.length ? gs.map(function (x, i) { return '<div class="tile" style="margin-bottom:12px"><div class="row"><h2>' + x.n + '</h2>' + bd(i ? 'İkinci veli' + (x.rel ? ' · ' + x.rel : '') : 'Birinci veli', 'info') + '</div><div class="kv"><span>Telefon</span><span>' + x.tel + '</span></div><div class="kv"><span>WhatsApp bildirim izni</span><span>' + (x.wa ? tag('Aktif') : tag('Pasif')) + '</span></div><div class="kv"><span>Bağlı öğrenciler</span><span>' + x.kids.map(function (k) { return stuLink(k); }).join(', ') + '</span></div></div>'; }).join('') +
      (gs.length < 2 && S.staff !== 'Finans' && S.staff !== 'Destek' ? '<div class="tile soft"><b>İkinci veli</b><div class="small muted" style="margin:4px 0 10px">Varsayılan tek veli. Ayrı yaşayan aile veya vasi gibi gerekli durumlarda yönetim ikinci veli ekleyebilir. Gerekçe zorunludur ve denetim kaydına yazılır; bildirimler iki veliye de gider.</div><button class="btn"' + da({ act: 'addGuardian', sid: sid }) + '>+ İkinci veli ekle</button></div>' : (gs.length === 2 ? '<div class="small muted">Bu öğrenci için en fazla 2 veli bağlanabilir.</div>' : ''))
      : empty('Veli bağlantısı yok', 'Öğrenci 18 yaş ve üstü olduğu için veli paneli açılmaz.');
  } else if (cur === 'Notlar ve Destek') {
    var tk = TICKETS.filter(function (t) { return t.who.indexOf(s.n.split(' ')[0]) === 0 || (g && t.who.indexOf(g.n) === 0); });
    body = '<div class="g2"><div class="tile"><h2>Not</h2><textarea class="in" id="sn" rows="4" placeholder="Danışman notu">' + (s.note || '') + '</textarea><button class="btn sm soft" style="margin-top:8px"' + da({ act: 'saveSNote', sid: sid }) + '>Notu kaydet</button></div><div class="tile"><h2>Destek talepleri</h2>' + (tk.map(function (t) { return '<div class="li"><div><div class="t">' + t.subj + '</div><div class="small muted">' + t.cat + ' · ' + t.d + '</div></div>' + tag(t.st) + '</div>'; }).join('') || '<div class="muted">Talep yok.</div>') + '</div></div>';
  } else {
    var lg = AUDIT.filter(function (a) { return a.what.indexOf(s.n) >= 0 || a.what.indexOf(s.n.split(' ')[0]) >= 0; });
    body = '<div class="tile">' + (lg.map(function (a) { return '<div class="li"><div><div class="t">' + a.what + '</div><div class="small muted">' + a.d + ' · ' + a.who + '</div></div></div>'; }).join('') || '<div class="muted">Bu öğrenciye ait yönetim işlemi kaydı henüz yok.</div>') + '</div>';
  }
  return ph(s.n, s.br + ' · ' + s.age + ' yaş', '<a class="btn ghost" href="#admin/ogrenciler">‹ Liste</a>' + (S.staff === 'Destek' || S.staff === 'Finans' ? '' : '<button class="btn" data-act="newbooking">+ Randevu</button>')) + '<div class="tabs">' + tb.map(function (v) { return '<button class="' + (v === cur ? 'on' : '') + '"' + da({ act: 'tab', g: 'sd', v: v }) + '>' + v + '</button>'; }).join('') + '</div>' + body;
};
ACT.addGuardian = function (d) { S.agSid = d.sid; openModal('addguardian'); };
MODALS.addguardian = function () {
  var s = ST(S.agSid);
  return { html: '<h2>İkinci veli ekle</h2><div class="small muted" style="margin-bottom:10px">Öğrenci: ' + s.n + ' (' + s.age + ' yaş)</div><div class="g2" style="margin:0"><div class="field"><label>Ad soyad *</label><input class="in" id="ag_n"></div><div class="field"><label>Telefon (WhatsApp) *</label><input class="in" id="ag_t"></div><div class="field"><label>Yakınlık</label><select class="in" id="ag_rel">' + optList(['Anne', 'Baba', 'Vasi', 'Diğer']) + '</select></div></div><div class="field"><label>Gerekçe (zorunlu)</label><textarea class="in" id="ag_r" rows="2" placeholder="Örn. Ayrı yaşayan aile, ikinci veliye bilgi verilmesi isteniyor"></textarea></div><div class="note">İkinci veli ayrı hesapla davet edilir. Aynı çocuğu görür, ödeme yapabilir, bildirimler iki veliye de gider.</div><div class="row" style="margin-top:14px"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="saveGuardian">Veliyi ekle ve davet gönder</button></div>' };
};
ACT.saveGuardian = function () {
  var s = ST(S.agSid); if (!val('ag_n') || !val('ag_t')) { toast('Ad soyad ve telefon zorunlu.'); return; } if (!val('ag_r')) { toast('Gerekçe zorunlu.'); return; }
  if (s.g2 || s.age >= 18) { toast('Bu öğrenciye ikinci veli eklenemez.'); return; }
  var id = 'g' + (GUARDIANS.length + 1); GUARDIANS.push({ id: id, n: val('ag_n'), kids: [s.id], wa: true, tel: val('ag_t'), rel: val('ag_rel'), second: true }); s.g2 = id;
  audit('İkinci veli eklendi: ' + s.n + ' ← ' + val('ag_n') + ' (' + val('ag_r') + ')'); closeModal(); toast(val('ag_n') + ' ikinci veli olarak eklendi, davet WhatsApp ile gönderildi.');
};
ACT.quickBook = function (d) {
  var sid = d.sid, s = SL(+val('qb_l')); if (!s) { toast('Uygun ders yok.'); return; }
  var clash = SLOTS.filter(function (x) { return x.roster.indexOf(sid) >= 0 && x.day === s.day && x.hour === s.hour && x.status !== 'cancelled'; })[0];
  if (clash) { toast('Çakışma: ' + ST(sid).n + ' bu saatte "' + clash.course + '" dersinde.'); return; }
  if (totalHak(sid) < 1) { toast('Öğrencinin kullanılabilir hakkı yok. Önce paket satın alınmalı.'); return; }
  var p = getW(sid).pk.filter(function (x) { return x.left > 0; })[0]; if (p) p.left--; else getW(sid).mk.shift();
  s.roster.push(sid); s.count++; BOOKINGS.push({ id: 1070 + BOOKINGS.length, s: sid, slot: s.id, src: 'Hak', st: 'Onaylandı' }); (LEDGER[sid] = LEDGER[sid] || []).push({ d: '10 Kas', t: 'Hak kullanıldı', desc: slotTitle(s) + ' · ' + slotWhen(s), n: '−1' });
  audit('Hızlı randevu: ' + ST(sid).n); render(); toast('Randevu oluşturuldu, 1 hak düşüldü.');
};
ACT.saveSNote = function (d) { var s = ST(d.sid), old = s.note; s.note = val('sn'); toastUndo('Not kaydedildi.', function () { s.note = old; }); };
ACT.adjust = function (d) { S.adjSid = d.sid; openModal('adjust'); };
MODALS.adjust = function () { return { html: '<h2>Hak düzeltme</h2><div class="note bad" style="margin-bottom:12px">Hassas işlem: gerekçe zorunlu, denetim kaydına yazılır. Yetki: Süper yönetici / Yönetici (onay).</div><div class="field"><label>Miktar (+ ekle, − düş)</label><input class="in" id="ad_n" type="number" value="1"></div><div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="adjustAsk">Devam</button></div>' }; };
ACT.adjustAsk = function () { var n = +val('ad_n'), s = ST(S.adjSid); S.adjN = n; confirmImpact({ title: 'Hak düzeltmesini onayla', impact: [s.n + ' · ' + (n > 0 ? '+' : '−') + Math.abs(n) + ' ders hakkı · mevcut ' + totalHak(s.id) + ' → ' + (totalHak(s.id) + n)], count: 1, danger: true, reason: true, okLabel: 'Düzeltmeyi uygula', act: 'adjustDo', d: { sid: s.id } }); };
ACT.adjustDo = function (d, a, b, reason) {
  var n = S.adjN, w = getW(d.sid); if (n > 0) w.mk.push({ n: n, exp: '8 Oca 2027', why: reason }); else if (w.pk[0]) w.pk[0].left = Math.max(0, w.pk[0].left + n);
  (LEDGER[d.sid] = LEDGER[d.sid] || []).push({ d: '10 Kas', t: 'Elle düzeltme', desc: reason, n: (n > 0 ? '+' : '−') + Math.abs(n) }); audit('Hak düzeltmesi: ' + ST(d.sid).n + ' (' + reason + ')'); render(); toast('Düzeltme uygulandı ve denetim kaydına yazıldı.');
};

/* ---------- Öğretmenler (7.7) ---------- */
A.ogretmenler = function (arg) {
  if (arg) return A.ogretmenDetay(arg);
  var rows = TEACHERS.map(function (t) {
    var act = SLOTS.filter(function (s) { return s.t === t.id && s.status === 'open'; }), td = act.filter(function (s) { return s.day === NOW.day; }).length, nx = act.filter(function (s) { return until(s) > 0; }).sort(function (a, b) { return until(a) - until(b); })[0];
    return '<tr><td><a class="lk" href="#admin/ogretmenler/' + t.id + '">' + t.n + '</a></td><td>' + t.br.join(', ') + '</td><td>' + act.length + '</td><td>' + td + '</td><td>' + (nx ? slotWhen(nx) : '—') + '</td><td>' + tag(t.st) + '</td></tr>';
  }).join('');
  return ph('Öğretmenler', TEACHERS.length + ' öğretmen', '<button class="btn" data-act="toast" data-msg="Yeni öğretmen ekleme (demo).">+ Öğretmen ekle</button>') + '<div class="tile tw"><table><tr><th>Öğretmen</th><th>Branş</th><th>Aktif ders</th><th>Bugünkü ders</th><th>Yaklaşan ders</th><th>Durum</th></tr>' + rows + '</table></div>';
};
A.ogretmenDetay = function (tid) {
  var t = T(tid); if (!t) return empty('Öğretmen bulunamadı', '', '<a class="btn" href="#admin/ogretmenler">Öğretmenler</a>');
  CRUMB = t.n;
  var tb = ['Genel Bakış', 'Ders Programı', 'Geçmiş Dersler', 'Branş ve Yetkinlikler', 'Profil Bilgileri', 'İşlem Geçmişi'], cur = tabOf('td', 'Genel Bakış'), body = '', mine = SLOTS.filter(function (s) { return s.t === tid; });
  if (cur === 'Genel Bakış') {
    var td = mine.filter(function (s) { return s.day === NOW.day && s.status !== 'cancelled'; }), wk = mine.filter(function (s) { return s.status === 'open'; }), warn = mine.filter(minGap);
    body = '<div class="g3"><div class="tile p1 stat"><div class="l">Bugünkü ders</div><div class="n">' + td.length + '</div></div><div class="tile p2 stat"><div class="l">Haftalık ders yoğunluğu</div><div class="n">' + wk.length + '</div><div class="bar"><i style="width:' + Math.min(100, wk.length * 14) + '%"></i></div></div><div class="tile p3 stat"><div class="l">Planlama uyarısı</div><div class="n">' + warn.length + '</div></div></div><div class="g2"><div class="tile"><h2>Bugünkü program</h2>' + (td.map(function (s) { return slotRow(s, tag(sessState(s))); }).join('') || '<div class="muted">Bugün ders yok.</div>') + '</div><div class="tile"><h2>Son tamamlanan dersler</h2>' + (mine.filter(function (s) { return s.status === 'done'; }).map(function (s) { return slotRow(s, tag('Tamamlandı')); }).join('') || '<div class="muted">Henüz yok.</div>') + '</div></div>';
  } else if (cur === 'Ders Programı') body = '<div class="tile" style="padding:14px">' + calWeek(9, function (s) { return s.t === tid; }, 'admin') + '</div>';
  else if (cur === 'Geçmiş Dersler') body = '<div class="tile">' + (mine.filter(function (s) { return s.status === 'done'; }).map(function (s) { return slotRow(s, tag('Tamamlandı'), s.count + ' öğrenci'); }).join('') || empty('Geçmiş ders yok', '')) + '</div>';
  else if (cur === 'Branş ve Yetkinlikler') body = '<div class="tile"><h2>Yetkin olduğu branşlar</h2><div class="chips">' + t.br.map(function (b) { return '<span class="chip on">' + b + '</span>'; }).join('') + '</div><div class="row start" style="gap:8px"><select class="in" id="tb_c" style="max-width:240px">' + optList(COURSES.filter(function (c) { return t.br.indexOf(c) < 0; })) + '</select><button class="btn"' + da({ act: 'addBr', id: tid }) + '>Branş ata</button></div><div class="small muted" style="margin-top:8px">Öğretmen branşı yalnızca yönetim tarafından atanır. Ders planlarken yetkinlik uyuşmazlığı uyarısı verilir.</div></div>';
  else if (cur === 'Profil Bilgileri') body = '<div class="tile"><div class="kv"><span>Ad</span><span>' + t.full + '</span></div><div class="kv"><span>Telefon</span><span>' + t.tel + '</span></div><div class="kv"><span>Sabit ders linki</span><span>' + t.room + '</span></div><div class="kv"><span>Müsaitlik</span><span>Yönetim tarafından girilir</span></div></div>';
  else body = '<div class="tile">' + (AUDIT.filter(function (a) { return a.what.indexOf(t.n) >= 0 || mine.some(function (s) { return a.what.indexOf(s.course) >= 0; }); }).map(function (a) { return '<div class="li"><div><div class="t">' + a.what + '</div><div class="small muted">' + a.d + ' · ' + a.who + '</div></div></div>'; }).join('') || '<div class="muted">Bu öğretmene ait işlem kaydı henüz yok.</div>') + '</div>';
  return ph(t.full, t.br.join(', '), '<a class="btn ghost" href="#admin/ogretmenler">‹ Liste</a>') + '<div class="tabs">' + tb.map(function (v) { return '<button class="' + (v === cur ? 'on' : '') + '"' + da({ act: 'tab', g: 'td', v: v }) + '>' + v + '</button>'; }).join('') + '</div>' + body;
};
ACT.addBr = function (d) { var c = val('tb_c'); T(d.id).br.push(c); audit('Branş atandı: ' + T(d.id).n + ' → ' + c); render(); toast(c + ' branşı atandı.'); };

/* ---------- Veliler ---------- */
A.veliler = function () {
  var rows = GUARDIANS.map(function (g) { return '<tr><td>' + g.n + '</td><td>' + g.kids.map(function (k) { return stuLink(k); }).join(', ') + '</td><td>' + g.tel + '</td><td>' + (g.wa ? tag('Aktif') : '<span class="badge b-warn">▲ Yok · e-posta yedek</span>') + '</td><td>' + money(g.kids.reduce(function (a, k) { return a + stuDebt(k); }, 0)) + '</td></tr>'; }).join('');
  return ph('Veliler', 'Veli yalnızca kendisiyle ilişkili öğrencileri görür') + '<div class="tile tw"><table><tr><th>Veli</th><th>Bağlı öğrenciler</th><th>Telefon</th><th>WhatsApp izni</th><th>Bekleyen ödeme</th></tr>' + rows + '</table></div>';
};

/* ---------- Kurslar ve branşlar ---------- */
A.kurslar = function () {
  var rows = COURSES.map(function (c) {
    var ts = TEACHERS.filter(function (t) { return t.br.indexOf(c) >= 0; }).map(function (t) { return '<span class="badge b-info">' + t.n + '</span>'; }).join(' '), n = SLOTS.filter(function (s) { return s.course === c && s.status === 'open'; }).length;
    return '<tr><td>' + c + '</td><td>' + (ts || '—') + '</td><td>' + n + '</td><td><button class="btn sm soft"' + da({ act: 'assignCourse', c: c }) + '>Öğretmen ata</button></td></tr>';
  }).join('');
  return ph('Kurslar ve Branşlar', 'Branş ataması yönetim tarafından yapılır') + '<div class="tile tw"><table><tr><th>Kurs</th><th>Yetkin öğretmenler</th><th>Açık ders</th><th></th></tr>' + rows + '</table></div>';
};
ACT.assignCourse = function (d) { S.asgC = d.c; openModal('assign'); };
MODALS.assign = function () { return { html: '<h2>' + S.asgC + ': öğretmen ata</h2><div class="field"><select class="in" id="as_t">' + optList(TEACHERS.filter(function (t) { return t.br.indexOf(S.asgC) < 0; }), '', function (t) { return [t.id, t.n]; }) + '</select></div><div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="assignDo">Ata</button></div>' }; };
ACT.assignDo = function () { var t = T(val('as_t')); if (!t) { closeModal(); return; } t.br.push(S.asgC); audit('Branş atandı: ' + t.n + ' → ' + S.asgC); closeModal(); toast(t.n + ' için ' + S.asgC + ' yetkinliği eklendi.'); };

/* ---------- Paketler ve ücretler (6.1) ---------- */
A.paketler = function () {
  var cards = PACKAGES.map(function (p) {
    return '<div class="tile' + (p.on ? '' : ' soft') + '"><div class="row"><span class="badge b-info">' + p.kind + '</span>' + sw('pk_' + p.id, p.on, 'pkgToggle', ' data-id="' + p.id + '"') + '</div><h2 style="margin-top:12px">' + p.name + '</h2><div style="font-size:30px;font-weight:700">' + money(p.price) + '</div>' +
      '<div class="small" style="margin-top:8px"><div class="kv"><span>Kapsam</span><span>' + p.course + ' · ' + p.type + '</span></div><div class="kv"><span>Ders hakkı</span><span>' + (p.lessons ? p.lessons + ' ders · ders başı ' + money(Math.round(p.price / p.lessons)) : 'Sınırsız') + '</span></div><div class="kv"><span>Ders süresi</span><span>' + p.dur + ' dk</span></div><div class="kv"><span>Geçerlilik</span><span>' + p.days + ' gün</span></div><div class="kv"><span>Koşul</span><span>' + p.rule + '</span></div></div></div>';
  }).join('');
  return ph('Paketler ve Ücretler', 'Satışa açık paketleri planla', S.staff === 'Finans' ? '' : '<button class="btn" data-act="newpkg">+ Yeni paket</button>') + '<div class="g3">' + cards + '</div>';
};
ACT.pkgToggle = function (d, el) { var pk = PACKAGES.filter(function (p) { return p.id === d.id; })[0], on = el.checked; pk.on = on; audit('Paket ' + (on ? 'satışa açıldı' : 'satıştan kaldırıldı')); render(); toastUndo(on ? 'Paket satışa açıldı.' : 'Paket satıştan kaldırıldı.', function () { pk.on = !on; }); };
ACT.newpkg = function () { openModal('newpkg'); };
MODALS.newpkg = function () {
  return { html: '<h2>Yeni paket</h2><div class="g2" style="margin:0"><div class="field"><label>Paket adı *</label><input class="in" id="np_n" placeholder="Örn. 10 derslik Fizik"></div><div class="field"><label>Tür</label><select class="in" id="np_k">' + optList(['Tek ders', 'Ders sayılı', 'Konu paketi', 'Aylık', 'Sezonluk']) + '</select></div><div class="field"><label>Ders sayısı (0 = sınırsız)</label><input class="in" id="np_l" type="number" value="10"></div><div class="field"><label>Ders süresi (dk)</label><input class="in" id="np_u" type="number" value="60"></div><div class="field"><label>Geçerlilik (gün)</label><input class="in" id="np_d" type="number" value="90"></div><div class="field"><label>Fiyat (₺)</label><input class="in" id="np_p" type="number" value="2000"></div><div class="field"><label>Ders tipi</label><select class="in" id="np_t">' + optList(['Grup', 'Bireysel', 'Grup + Bireysel']) + '</select></div><div class="field"><label>Geçerli kurs</label><select class="in" id="np_c"><option>Tüm branşlar</option>' + optList(COURSES) + '</select></div><div class="field" style="grid-column:span 2"><label>Kullanım koşulları / kampanya</label><input class="in" id="np_r"></div></div><div class="note">Ders başı değer = fiyat ÷ ders sayısı. İptal, iade ve fark ödemesi bu değerle hesaplanır.</div><div class="row" style="margin-top:14px"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="savePkg">Paketi kaydet</button></div>' };
};
ACT.savePkg = function () {
  if (!val('np_n')) { toast('Paket adı gerekli.'); return; }
  PACKAGES.push({ id: 'p' + (PACKAGES.length + 1), name: val('np_n'), kind: val('np_k'), lessons: +val('np_l'), dur: +val('np_u'), days: +val('np_d'), price: +val('np_p'), type: val('np_t'), course: val('np_c'), on: true, rule: val('np_r') || 'Standart koşullar.' });
  audit('Paket oluşturuldu: ' + val('np_n')); closeModal(); toast('Paket oluşturuldu ve satışa açıldı.');
};
