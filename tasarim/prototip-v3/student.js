/* Öğrenci paneli (3.4, 7.10, 4.2, 4.5, 4.8, 4.13) ve kayıt sihirbazı (4.1) */
var SV = VIEWS.student;
function upcoming(sid) { return SLOTS.filter(function (s) { return s.roster.indexOf(sid) >= 0 && s.status === 'open' && until(s) > -1; }).sort(function (a, b) { return until(a) - until(b); }); }
function myBk(sid) { return BOOKINGS.filter(function (b) { return b.s === sid; }); }
function hakOptions(sid) {
  var w = getW(sid), o = w.pk.filter(function (p) { return p.left > 0; }).sort(function (a, b) { return 0; }).map(function (p) { return { k: 'pk', name: p.name, left: p.left, exp: p.exp }; }), mk = w.mk.reduce(function (a, m) { return a + m.n; }, 0);
  if (mk) o.push({ k: 'mk', name: 'Telafi hakkı', left: mk, exp: w.mk[0].exp });
  return o;
}
function useHak(sid, desc, idx) {
  var w = getW(sid), o = hakOptions(sid)[idx || 0], src = 'Hak';
  if (o.k === 'pk') { w.pk.filter(function (p) { return p.name === o.name && p.left > 0; })[0].left--; src = o.name; } else { w.mk[0].n--; if (w.mk[0].n <= 0) w.mk.shift(); src = 'Telafi hakkı'; }
  (LEDGER[sid] = LEDGER[sid] || []).push({ d: '10 Kas', t: 'Hak kullanıldı', desc: desc, n: '−1' }); return src;
}
function doBook(sid, slotId, via) { var s = SL(slotId); s.roster.push(sid); s.count++; var st = SETTINGS.approval === 'otomatik' ? 'Onaylandı' : 'Onay bekliyor'; BOOKINGS.push({ id: 1080 + BOOKINGS.length, s: sid, slot: slotId, src: via, st: st }); return st; }
function clashFor(sid, s) { return SLOTS.filter(function (x) { return x.roster.indexOf(sid) >= 0 && x.day === s.day && x.hour === s.hour && x.status !== 'cancelled'; })[0]; }
function payerName() { return S.role === 'parent' ? 'Selin A. (Veli)' : me().n; }
function whoPays(sid) { return ST(sid).age < 18 && S.role === 'student'; }

SV.ana = function () {
  var c = me(), up = upcoming(c.id), nx = up[0], hak = totalHak(c.id), w = getW(c.id), debt = PAYMENTS.filter(function (p) { return p.s === c.id && p.st === 'Ödeme bekleniyor'; });
  var sug = SLOTS.filter(function (s) { return s.status === 'open' && until(s) > 0 && s.roster.indexOf(c.id) < 0 && s.count < s.max && c.br.indexOf(s.br) >= 0; }).slice(0, 2);
  var last = SLOTS.filter(function (s) { return s.roster.indexOf(c.id) >= 0 && s.status === 'done'; });
  return ph('Hoş geldin, ' + c.n.split(' ')[0], 'Salı 10 Kasım', '<a class="btn" href="#student/ders-bul">Ders Bul</a>') +
    (c.st === 'Profil eksik' ? '<div class="note" style="margin-bottom:14px"><b>Profilini tamamla.</b> Branş tercihlerini ve iletişim bilgilerini ekleyerek devam et. <a class="lk" href="#student/profil">Profilime git</a></div>' : '') + (c.age < 18 ? '<div class="note" style="margin-bottom:14px">18 yaş altı olduğun için ödemeleri velin yapar.</div>' : '') +
    (nx ? '<div class="tile dark" style="margin-bottom:14px"><div class="small" style="color:var(--chrome-muted)">Bir sonraki ders · ' + untilText(nx) + '</div><div style="font-size:26px;font-weight:700;margin:4px 0">' + nx.course + '</div><div style="color:var(--chrome-soft)">' + slotWhen(nx) + ' · ' + T(nx.t).n + '</div><div class="acts" style="margin-top:12px"><button class="btn ghost"' + da({ act: 'enter', id: nx.id }) + '>Derse Katıl</button><a class="btn soft" href="#student/randevular">Ders Detayı</a></div></div>' : '') +
    '<div class="g4"><div class="tile p1 stat"><div class="l">Aktif paket</div><div style="font-weight:700;margin-top:6px">' + (w.pk.filter(function (p) { return p.left > 0; })[0] || { name: '—' }).name + '</div></div><div class="tile p2 stat"><div class="l">Kalan ders hakkı</div><div class="n">' + hak + '</div></div><div class="tile p4 stat"><div class="l">Yaklaşan randevu</div><div class="n">' + up.length + '</div></div>' + (debt.length ? '<div class="tile p3 stat"><div class="l">Bekleyen ödeme</div><div class="n">' + money(debt[0].amt) + '</div></div>' : '<div class="tile soft stat"><div class="l">Ücretsiz iptal</div><div class="n">' + SETTINGS.cancelH + ' sa</div></div>') + '</div>' +
    '<div class="g21"><div class="tile"><h2>Yaklaşan dersler</h2>' + (up.map(function (s) { return slotRow(s, '<span class="small muted">' + untilText(s) + '</span><button class="btn sm"' + da({ act: 'enter', id: s.id }) + '>Derse katıl</button>'); }).join('') || empty('Henüz randevun yok', 'Uygun bir ders bulup ilk randevunu oluştur.', '<a class="btn" href="#student/ders-bul">Ders bul</a>')) + '</div><div class="stack"><div class="tile"><h2>Önerilen uygun dersler</h2>' + (sug.map(function (s) { return slotRow(s, '<button class="btn sm"' + da({ act: 'lessonDetail', id: s.id }) + '>İncele</button>', s.count + '/' + s.max); }).join('') || '<div class="muted">Şu an öneri yok.</div>') + '</div><div class="tile"><h2>Akademi duyuruları</h2><div class="li"><div><div class="t">Deneme sınavı cumartesi</div><div class="small muted">14 Kasım 14:00 · kontenjan sınırlı</div></div></div><div class="li"><div><div class="t">Yeni Fizik grubu açıldı</div><div class="small muted">Cuma 19:00</div></div></div></div></div></div>' +
    '<div class="tile"><h2>Son derslerim</h2>' + (last.map(function (s) { return slotRow(s, tag('Katıldı')); }).join('') || '<div class="muted">Henüz tamamlanan ders yok.</div>') + '</div>';
};
ACT.enter = ACT.enter || function (d) { toast('Ders linki açılıyor.'); };

/* Ders Bul (4.5) */
SV['ders-bul'] = function () {
  var c = me(), dr = S.dr || 'Tümü';
  var chips = function (list, cur, act) { return '<div class="chips">' + list.map(function (b) { return '<button class="chip ' + (cur === b ? 'on' : '') + '"' + da({ act: act, v: b }) + '>' + b + '</button>'; }).join('') + '</div>'; };
  var list = SLOTS.filter(function (s) { return (s.status === 'open') && until(s) > 0 && s.roster.indexOf(c.id) < 0 && (S.br === 'Tümü' || s.br === S.br) && (S.tp === 'Tümü' || (S.tp === 'Grup' ? s.type === 'grup' : s.type === 'bireysel')) && (dr === 'Tümü' || (dr === 'Bugün' ? s.day === NOW.day : s.day <= 2)); }).sort(function (a, b) { return ((a.count >= a.max) - (b.count >= b.max)) || (until(a) - until(b)); });   /* uygun dersler üstte, dolular altta */
  var cards = list.map(function (s) {
    var full = s.count >= s.max, rem = s.max - s.count, tg = full ? tag('Kontenjan doldu') : (s.type === 'bireysel' ? '<span class="badge b-info">Bireysel</span>' : (s.count >= s.min ? tag('Kesinleşti') : tag('Rezervasyona açık')));
    return '<div class="tile"><div class="row"><h3>' + s.course + '</h3>' + tg + '</div><div class="row start" style="gap:8px;margin:6px 0"><span class="av">' + T(s.t).n.charAt(0) + '</span><div><b>' + T(s.t).n + '</b><div class="small muted">' + slotWhen(s) + ' · ' + s.dur + ' dk</div></div></div>' +
      (s.type === 'grup' ? meter(s.count, s.max) + '<div class="small">' + s.count + ' / ' + s.max + ' kişi · ' + (full ? 'kontenjan dolu' : rem + ' kontenjan kaldı') + (s.count < s.min ? ' · ' + s.min + ' kişi olunca kesinleşir' : '') + '</div>' : '<div class="small">Tek kişilik ders</div>') +
      '<div class="row" style="margin-top:12px"><span class="small muted">Gerekli: 1 ders hakkı</span><div class="acts"><button class="btn sm soft"' + da({ act: 'lessonDetail', id: s.id }) + '>Detay</button><button class="btn sm"' + (full ? ' disabled' : '') + da({ act: 'book', id: s.id }) + '>Randevu Oluştur</button></div></div></div>';
  }).join('');
  return ph('Ders Bul', 'Branş, ders türü ve tarihe göre uygun dersleri incele') + chips(BRANCHES, S.br, 'fbr') + chips(['Tümü', 'Grup', 'Bireysel'], S.tp, 'ftp') + chips(['Tümü', 'Bugün', 'Yakın günler'], dr, 'fdr') +
    (cards ? '<div class="g3">' + cards + '</div>' : empty('Bu filtreye uygun ders yok', 'Filtreleri değiştir veya danışmandan destek iste.', '<button class="btn" data-act="fclear">Filtreleri temizle</button>'));
};
ACT.fbr = function (d) { S.br = d.v; render(); }; ACT.ftp = function (d) { S.tp = d.v; render(); }; ACT.fdr = function (d) { S.dr = d.v; render(); };
ACT.fclear = function () { S.br = 'Tümü'; S.tp = 'Tümü'; S.dr = 'Tümü'; render(); };
ACT.lessonDetail = function (d) { openModal('lesson', { id: +d.id }); };
MODALS.lesson = function (d) {
  var s = SL(d.id), c = me(), cl = clashFor(c.id, s), full = s.count >= s.max;
  return { html: '<div class="row"><h2>' + s.course + '</h2>' + tag(sessState(s)) + '</div><div class="kv"><span>Öğretmen</span><span>' + T(s.t).n + '</span></div><div class="kv"><span>Tarih ve saat</span><span>' + slotWhen(s) + '</span></div><div class="kv"><span>Süre</span><span>' + s.dur + ' dk</span></div><div class="kv"><span>Tür</span><span>' + (s.type === 'grup' ? 'Grup · ' + s.count + '/' + s.max : 'Bireysel') + '</span></div><div class="kv"><span>Gerekli hak</span><span>1 ders hakkı</span></div>' +
    '<div class="note" style="margin-top:12px"><b>İptal politikası:</b> dersten ' + SETTINGS.cancelH + ' saat öncesine kadar iptal edilebilir. Süre içinde iptalde iade, aktarım veya fark ödeyerek geçiş seçebilirsin.' + (s.type === 'grup' ? ' Grup dersi ' + s.min + ' kişiye ulaşmazsa dersten ' + SETTINGS.minCheckH + ' saat önce iptal edilir ve hakkın korunur.' : '') + '</div>' +
    (cl ? '<div class="note bad" style="margin-top:10px">✖ Çakışma: bu saatte "' + cl.course + '" dersin var.</div>' : '') +
    '<div class="row" style="margin-top:16px"><button class="btn soft" data-act="close">Kapat</button><button class="btn"' + (full || cl ? ' disabled' : '') + da({ act: 'book', id: s.id }) + '>Randevu Oluştur</button></div>' };
};
ACT.book = function (d) { S.hakSel = 0; S.bookSrc = hakOptions(me().id).length ? 'hak' : 'paket'; openModal('book', { id: +d.id }); };
MODALS.book = function (d) {
  var s = SL(d.id), c = me(), opts = hakOptions(c.id), minor = S.role === 'student' && c.age < 18;
  var hk = opts.length ? opts.map(function (o, i) { return '<div class="opt' + (S.bookSrc === 'hak' && S.hakSel === i ? ' on' : '') + '"' + da({ act: 'hakSel', i: i }) + '><span class="dot"></span><div><b>' + o.name + ' · ' + o.left + ' hak kaldı</b><div class="small muted">Son kullanım: ' + o.exp + (i === 0 ? ' · önerilen (süresi önce bitiyor)' : '') + '</div></div></div>'; }).join('') : '<div class="note">Kullanılabilir hakkın yok. Paket satın alabilir veya danışmana ulaşabilirsin.</div>';
  return { html: '<h2>Rezervasyon özeti</h2><div class="kv"><span>Ders</span><span>' + slotTitle(s) + '</span></div><div class="kv"><span>Öğretmen / zaman</span><span>' + T(s.t).n + ' · ' + slotWhen(s) + '</span></div><h3 style="margin-top:14px">Kullanılacak hak</h3>' + hk +
    '<div class="opt' + (S.bookSrc === 'paket' ? ' on' : '') + '"' + da({ act: 'bookSrc', v: 'paket' }) + '><span class="dot"></span><div><b>Yeni paket satın al</b><div class="small muted">' + (minor ? 'Ödemeyi velin yapar, ona talep gönderilir.' : 'iyzico ile kart veya havale/EFT') + '</div></div></div>' +
    '<div class="small muted" style="margin:6px 0 14px">Randevu ' + (SETTINGS.approval === 'otomatik' ? 'otomatik onaylanır' : 'yönetim onayına gider') + '. Sayfadan ayrılırsan rezervasyon tamamlanmaz.</div><div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn"' + da({ act: 'bookGo', id: s.id }) + '>' + (S.bookSrc === 'hak' ? 'Randevuyu onayla' : (minor ? 'Veline talep gönder' : 'Paket seç')) + '</button></div>' };
};
ACT.hakSel = function (d) { S.bookSrc = 'hak'; S.hakSel = +d.i; render(); };
ACT.bookSrc = function (d) { S.bookSrc = d.v; render(); };
ACT.bookGo = function (d) {
  var c = me(), s = SL(+d.id);
  if (s.count >= s.max) { closeModal(); toast('Üzgünüz, kontenjan az önce doldu. Alternatif dersleri aşağıda görebilirsin.'); return; }
  if (S.bookSrc === 'hak') { var src = useHak(c.id, s.course + ' · ' + slotWhen(s), S.hakSel), st = doBook(c.id, s.id, src); closeModal(); toast(st === 'Onaylandı' ? 'Randevun onaylandı. Bildirim gönderildi.' : 'Randevu talebin alındı, onay bekleniyor.'); }
  else if (S.role === 'student' && c.age < 18) { closeModal(); toast('Velin Selin A.\'ya ödeme talebi WhatsApp ile gönderildi.'); } else { S.pay = { method: 'iyzico' }; openModal('checkout', { after: s.id }); }
};

/* Randevularım (4.8) */
SV.randevular = function () {
  var c = me(), cur = tabOf('rv', 'Yaklaşan'), l = myBk(c.id).filter(function (b) { var s = SL(b.slot); return cur === 'Yaklaşan' ? (b.st !== 'İptal edildi' && b.st !== 'Tamamlandı' && b.st !== 'Katılmadı' && until(s) > -1) : cur === 'Geçmiş' ? (b.st === 'Tamamlandı' || b.st === 'Katılmadı') : b.st === 'İptal edildi' || b.st === 'Telafi bekliyor'; });
  return ph('Randevularım', 'Randevu durumlarını ve iptal koşullarını buradan takip et', '<a class="btn" href="#student/ders-bul">+ Ders Bul</a>') + tabs('rv', ['Yaklaşan', 'Geçmiş', 'İptal'], cur) +
    (l.length ? '<div class="tile">' + l.map(function (b) { var s = SL(b.slot), late = until(s) < SETTINGS.cancelH, can = (b.st === 'Onaylandı' || b.st === 'Onay bekliyor') && until(s) > 0; return '<div class="li"><div><div class="t">' + slotTitle(s) + '</div><div class="small muted">' + T(s.t).n + ' · ' + slotWhen(s) + ' · ' + untilText(s) + '</div><div class="small">' + (BK_DESC[b.st] || '') + '</div></div><div class="row start" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">' + tag(b.st) + (can ? (late ? '<button class="btn sm soft" disabled title="Süre geçti">İptal süresi geçti</button>' : '<button class="btn sm soft"' + da({ act: 'cancelAsk', id: b.id }) + '>Randevuyu İptal Et</button>') + '<button class="btn sm"' + da({ act: 'enter', id: s.id }) + '>Derse katıl</button>' : '') + '</div></div>'; }).join('') + '</div><div class="small muted" style="margin-top:10px">Dersten ' + SETTINGS.cancelH + ' saat öncesinden sonra iptal yapılamaz. Gerekirse destek talebi aç.</div>' : empty('Bu sekmede randevu yok', 'Yeni bir ders için Ders Bul sayfasına geç.', '<a class="btn" href="#student/ders-bul">Ders bul</a>'));
};
ACT.cancelAsk = function (d) { S.cancelOpt = 'iade'; S.cancelBk = +d.id; openModal('cancel'); };
MODALS.cancel = function () {
  var b = bk(S.cancelBk), s = SL(b.slot), c = me(), unit = s.type === 'bireysel' ? 400 : 200, minor = c.age < 18;
  function opt(v, t, sub) { return '<div class="opt' + (S.cancelOpt === v ? ' on' : '') + '"' + da({ act: 'cancelOpt', v: v }) + '><span class="dot"></span><div><b>' + t + '</b><div class="small muted">' + sub + '</div></div></div>'; }
  return { html: '<h2>Randevuyu iptal et</h2><div class="small muted" style="margin-bottom:10px">' + slotTitle(s) + ' · ' + slotWhen(s) + '</div><div class="field"><label>İptal nedeni</label><select class="in" id="cx_r">' + optList(['Zamanım uygun değil', 'Hastayım', 'Yanlış ders seçtim', 'Diğer']) + '</select></div><h3>Hakkın ne olsun?</h3>' +
    opt('iade', 'İade al', 'Ders başı ' + money(unit) + ' ödeme yöntemine iade edilir' + (minor ? ' (veline)' : '') + ' (1-3 iş günü).') + opt('aktar', 'Başka derse aktar', 'Hakkın telafi olarak kalır, ' + SETTINGS.makeupD + ' gün içinde kullanırsın.') + opt('fark', 'Fark ödeyerek başka derse geç', 'Daha pahalı derse geçersen sadece farkı ödersin.') +
    '<div class="note" style="margin-top:10px">Etkisi: bu ders için kontenjan serbest kalır, öğretmene bilgi gider. Son onaydan sonra işlem geri alınamaz.</div><div class="row" style="margin-top:14px"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn bad" data-act="cancelDo">İptali onayla</button></div>' };
};
ACT.cancelOpt = function (d) { S.cancelOpt = d.v; render(); };
ACT.cancelDo = function () {
  var c = me(), b = bk(S.cancelBk), s = SL(b.slot), unit = s.type === 'bireysel' ? 400 : 200, L = (LEDGER[c.id] = LEDGER[c.id] || []);
  s.roster = s.roster.filter(function (x) { return x !== c.id; }); s.count = Math.max(0, s.count - 1); b.st = 'İptal edildi';
  if (S.cancelOpt === 'iade') { L.push({ d: '10 Kas', t: 'İade', desc: s.course + ' iptali, ' + money(unit) + ' iade talebi', n: '0' }); closeModal(); toast('İptal edildi. ' + money(unit) + ' iade talebin alındı.'); }
  else if (S.cancelOpt === 'aktar') { getW(c.id).mk.push({ n: 1, exp: '9 Oca 2027', why: 'İptal (' + s.course + ')' }); L.push({ d: '10 Kas', t: 'Telafi', desc: s.course + ' iptali, telafi olarak aktarıldı', n: '+1' }); closeModal(); toast('İptal edildi. Telafi hakkın tanımlandı (60 gün geçerli).'); }
  else { getW(c.id).mk.push({ n: 1, exp: '9 Oca 2027', why: 'Fark ödemeli geçiş' }); closeModal(); go('student/ders-bul'); toast('İptal edildi. Yeni ders seç, fark tutarı randevuda hesaplanır.'); }
};

/* Paketlerim ve Haklarım (6.2) */
SV.paketler = function () {
  var c = me(), w = getW(c.id), minor = c.age < 18;
  var act = w.pk.filter(function (p) { return p.left > 0; }), old = w.pk.filter(function (p) { return p.left <= 0; });
  var card = function (p) { return '<div class="tile p1"><div class="row"><h3>' + p.name + '</h3>' + tag(p.left <= 0 ? 'Hakları tükendi' : p.st) + '</div>' + meter(p.total - p.left, p.total) + '<div class="small">Kalan <b>' + p.left + '</b> · kullanılan ' + (p.total - p.left) + ' · geçerlilik ' + p.exp + '</div><div class="small muted">Kullanılabildiği dersler: grup ve bireysel dersler</div>' + (p.left > 0 ? '<a class="btn sm" style="margin-top:8px;display:inline-block" href="#student/ders-bul">Ders planla</a>' : '') + '</div>'; };
  var mk = w.mk.map(function (m) { return '<div class="tile p4"><div class="row"><h3>Telafi hakkı</h3><b>' + m.n + '</b></div><div class="small">' + m.why + '<br>Son kullanım: ' + m.exp + '</div></div>'; }).join('');
  var shop = PACKAGES.filter(function (p) { return p.on; }).map(function (p) { return '<div class="tile"><span class="badge b-info">' + p.kind + '</span><h3 style="margin-top:10px">' + p.name + '</h3><div style="font-size:26px;font-weight:700">' + money(p.price) + '</div><div class="small" style="margin:8px 0"><div class="kv"><span>Kapsam</span><span>' + p.course + ' · ' + p.type + '</span></div><div class="kv"><span>Ders hakkı</span><span>' + (p.lessons ? p.lessons + ' ders' : 'Sınırsız') + ' · ' + p.dur + ' dk</span></div><div class="kv"><span>Geçerlilik</span><span>' + p.days + ' gün</span></div><div class="kv"><span>Koşul</span><span>' + p.rule + '</span></div></div><button class="btn sm block"' + da({ act: 'buy', id: p.id }) + '>' + (minor ? 'Veline talep gönder' : 'Satın al') + '</button></div>'; }).join('');
  var rows = (LEDGER[c.id] || []).slice().reverse().map(function (r) { return '<tr><td>' + r.d + '</td><td>' + r.t + '</td><td>' + r.desc + '</td><td><b>' + r.n + '</b></td></tr>'; }).join('');
  return ph('Paketlerim ve Haklarım', 'Kalan toplam hak: ' + totalHak(c.id)) + '<h2>Aktif paketlerim</h2><div class="g3">' + ((act.map(card).join('') + mk) || '<div class="tile" style="grid-column:1/-1">' + empty('Aktif paketin yok', 'Aşağıdan bir paket seçerek başlayabilirsin.') + '</div>') + '</div>' +
    '<h2 style="margin-top:8px">Geçmiş paketlerim</h2>' + (old.length ? '<div class="g3">' + old.map(card).join('') + '</div>' : '<div class="tile muted">Tamamlanmış veya süresi dolmuş paket yok.</div>') +
    '<h2 style="margin-top:18px">Paket satın al</h2><div class="g3">' + shop + '</div><h2 style="margin-top:8px">Hak hareketlerim</h2>' + (rows ? '<div class="tile tw"><table><tr><th>Tarih</th><th>Tür</th><th>Açıklama</th><th>Hak</th></tr>' + rows + '</table></div>' : '<div class="tile muted">Henüz hak hareketi yok.</div>');
};
ACT.buy = function (d) { if (S.role === 'student' && me().age < 18) { toast('Veline ödeme talebi WhatsApp ile gönderildi.'); return; } S.pay = { method: 'iyzico' }; openModal('checkout', { pkg: d.id }); };

/* Ödemeler */
SV.odemeler = function () {
  var c = me(), l = PAYMENTS.filter(function (p) { return p.s === c.id; });
  return ph('Ödemelerim') + (c.age < 18 ? '<div class="note" style="margin-bottom:14px">18 yaş altı öğrencilerde ödeme veli tarafından yapılır.</div>' : '') + (l.length ? '<div class="tile tw"><table><tr><th>No</th><th>Paket</th><th>Tutar</th><th>Yöntem</th><th>Tarih</th><th>Durum</th><th></th></tr>' + l.map(function (p) { return '<tr><td>' + p.id + '</td><td>' + p.pkg + '</td><td>' + money(p.amt) + '</td><td>' + p.m + '</td><td>' + p.d + '</td><td>' + tag(p.st) + '</td><td>' + (p.st === 'Ödeme bekleniyor' ? (c.age < 18 ? '<span class="badge b-warn">Velin öder</span>' : '<button class="btn sm"' + da({ act: 'payNow', id: p.id }) + '>Öde</button>') : '') + '</td></tr>'; }).join('') + '</table></div>' : empty('Ödeme kaydın yok', 'Paket satın aldığında ödemelerin burada görünür.'));
};
ACT.payNow = function (d) { S.pay = { method: 'iyzico' }; openModal('checkout', { payId: d.id }); };
SV.gecmis = function () {
  var c = me(), l = SLOTS.filter(function (s) { return s.roster.indexOf(c.id) >= 0 && (s.status === 'done' || s.status === 'cancelled'); });
  return ph('Ders Geçmişim') + (l.length ? '<div class="tile">' + l.map(function (s) { return slotRow(s, tag(s.status === 'done' ? 'Katıldı' : 'Akademi tarafından iptal edildi'), lessonInfo(s).topic); }).join('') + '</div>' : empty('Henüz tamamlanan dersin yok', 'Katıldığın dersler burada listelenir.'));
};
SV.bildirimler = function () { return notifCenter('student'); };

/* Profilim ve destek talebi (4.13) */
SV.profil = function () {
  var c = me(), pct = c.st === 'Profil eksik' ? 60 : 100, mine = TICKETS.filter(function (t) { return t.who.indexOf(c.n.split(' ')[0]) === 0; });
  return ph('Profilim') + (pct < 100 ? '<div class="note" style="margin-bottom:12px"><b>Profilin %' + pct + ' tamamlandı.</b> Branş tercihi ve telefon doğrulaması eksik.</div>' : '') +
    '<div class="g2"><div class="tile"><h2>' + c.n + '</h2><div class="kv"><span>Yaş</span><span>' + c.age + '</span></div><div class="kv"><span>Branş tercihi</span><span>' + c.br + '</span></div><div class="kv"><span>Hesap durumu</span><span>' + tag(c.st) + '</span></div><div class="kv"><span>Veli</span><span>' + (GD(c.g) ? GD(c.g).n : 'Yok') + '</span></div>' + (c.st === 'Profil eksik' ? '<button class="btn" style="margin-top:10px" data-act="completeProfile">Profili tamamla</button>' : '') + '</div>' +
    '<div class="tile"><div class="row"><h2>Destek taleplerim</h2><button class="btn sm" data-act="newticket">+ Talep aç</button></div>' + (mine.map(function (t) { return '<div class="li"><div><div class="t">' + t.subj + '</div><div class="small muted">' + t.cat + ' · ' + t.d + ' · sorumlu ' + t.owner + '</div></div>' + tag(t.st) + '</div>'; }).join('') || '<div class="muted">Henüz talebin yok.</div>') + '</div></div>';
};
ACT.completeProfile = function () { me().st = 'Aktif'; render(); toast('Profilin tamamlandı.'); };
ACT.newticket = function () { openModal('newticket'); };
MODALS.newticket = function () { return { html: '<h2>Destek talebi</h2><div class="field"><label>Kategori</label><select class="in" id="tk_c">' + optList(['Ders', 'Ödeme', 'Hesap', 'Teknik erişim', 'Diğer']) + '</select></div><div class="field"><label>Konu *</label><input class="in" id="tk_s"></div><div class="field"><label>Açıklama</label><textarea class="in" id="tk_d" rows="3"></textarea></div><div class="field"><label>İlgili ders veya ödeme (isteğe bağlı)</label><select class="in" id="tk_l"><option value="">Seçme</option>' + optList(PAYMENTS.filter(function (p) { return p.s === S.uid || S.role === 'parent'; }).map(function (p) { return p.id; })) + '</select></div><div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="saveTicket">Talebi oluştur</button></div>' }; };
ACT.saveTicket = function () { if (!val('tk_s')) { toast('Konu gerekli.'); return; } TICKETS.unshift({ id: 'T-' + (22 + TICKETS.length), who: S.role === 'parent' ? 'Selin A. (Veli)' : me().n, cat: val('tk_c'), subj: val('tk_s'), st: 'Açık', owner: 'Seda P.', d: '10 Kas', link: val('tk_l') }); closeModal(); toast('Talebin oluşturuldu. Durumunu bu sayfadan takip edebilirsin.'); };

/* Ödeme penceresi (öğrenci ve veli ortak, 4.2) */
MODALS.checkout = function (d) {
  var amt, name;
  if (d.payId) { var p = pay(d.payId); amt = p.amt; name = p.pkg; } else if (d.pkg) { var pk = PACKAGES.filter(function (x) { return x.id === d.pkg; })[0]; amt = pk.price; name = pk.name; }
  else return { html: '<h2>Paket seç</h2>' + PACKAGES.filter(function (p) { return p.on; }).map(function (p) { return '<div class="li"><div><div class="t">' + p.name + '</div><div class="small muted">' + (p.lessons || 'Sınırsız') + ' ders · ' + p.days + ' gün</div></div><button class="btn sm"' + da({ act: 'pickPkg', id: p.id, after: d.after || '' }) + '>' + money(p.price) + '</button></div>'; }).join('') + '<div class="row" style="margin-top:14px"><span></span><button class="btn soft" data-act="close">Vazgeç</button></div>' };
  var m = S.pay.method;
  var form = m === 'iyzico' ? '<div class="small muted">Gerçek sistemde kart bilgisi iyzico\'nun güvenli ödeme sayfasında girilir, sistemimizde tutulmaz.</div>' : '<div class="note">Havale/EFT: <b>TR00 0000 0000 0000 0000 0000 00</b><br>Açıklama: ' + payerName() + ' / ' + name + '</div><div class="field" style="margin-top:12px"><label>Dekont yükle</label><div class="in muted">dekont.pdf (demo)</div></div>';
  return { html: '<h2>Satın alma özeti</h2><div class="tile soft" style="margin-bottom:12px"><div class="row"><b>' + name + '</b><b style="font-size:20px">' + money(amt) + '</b></div><div class="small muted">Ödeyen: ' + payerName() + '</div></div>' +
    '<div class="opt' + (m === 'iyzico' ? ' on' : '') + '"' + da({ act: 'payMethod', v: 'iyzico' }) + '><span class="dot"></span><div><b>Kart ile öde (iyzico)</b><div class="small muted">Başarılı ödemeden sonra haklar hemen tanımlanır</div></div></div><div class="opt' + (m === 'havale' ? ' on' : '') + '"' + da({ act: 'payMethod', v: 'havale' }) + '><span class="dot"></span><div><b>Havale / EFT</b><div class="small muted">Dekont finans tarafından onaylanınca hak tanımlanır</div></div></div><div style="margin-top:12px">' + form + '</div>' +
    '<div class="row" style="margin-top:16px"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn"' + da({ act: 'payDo', pkg: d.pkg || '', payid: d.payId || '', after: d.after || '' }) + '>' + (m === 'iyzico' ? money(amt) + ' öde' : 'Dekontu gönder') + '</button></div>' };
};
ACT.payMethod = function (d) { S.pay.method = d.v; render(); };
ACT.pickPkg = function (d) { S.pay = { method: 'iyzico' }; openModal('checkout', { pkg: d.id, after: d.after }); };
ACT.payDo = function (d) {
  var sid = S.role === 'parent' ? S.kid : me().id, iy = S.pay.method === 'iyzico', p;
  if (d.payid) { p = pay(d.payid); p.m = iy ? 'iyzico' : 'Havale/EFT'; p.st = iy ? 'Başarılı' : 'Ödeme kontrol ediliyor'; p.paid = p.amt; p.d = '10 Kas'; }
  else { var pk = PACKAGES.filter(function (x) { return x.id === d.pkg; })[0]; p = { id: 'P-' + (330 + PAYMENTS.length), s: sid, payer: payerName(), pkg: pk.name, amt: pk.price, paid: pk.price, m: iy ? 'iyzico' : 'Havale/EFT', st: iy ? 'Başarılı' : 'Ödeme kontrol ediliyor', d: '10 Kas', rec: iy ? '' : 'dekont.pdf' }; PAYMENTS.unshift(p); }
  if (iy) grantPackage(sid, p.pkg); closeModal();
  if (iy && d.after) { var st = doBook(sid, +d.after, 'iyzico'); useHak(sid, SL(+d.after).course, 0); toast('Ödeme alındı, randevun ' + (st === 'Onaylandı' ? 'onaylandı.' : 'onay bekliyor.')); }
  else toast(iy ? 'Ödeme başarılı. Haklarının tanımlandığı bildirimi gönderildi.' : 'Dekont gönderildi. İşlem kontrol ediliyor; onaydan sonra haklar tanımlanır.');
};

/* ---------- Kayıt sihirbazı (4.1) ---------- */
WIZ.register = {
  title: 'Akademiye kayıt ol', done_label: 'Kaydı oluştur',
  steps: [
    { t: 'Adım 1 · Kayıt türü', ids: ['rg_type'], html: function (d) { return '<div class="field"><label>Kaydı kim yapıyor?</label><select class="in" id="rg_type">' + optList(['Öğrenci', 'Veli (çocuğum adına)'], d.rg_type) + '</select></div>'; } },
    { t: 'Adım 2 · Kişisel bilgiler', ids: ['rg_name', 'rg_tel', 'rg_mail', 'rg_year'], check: function (d) { if (!d.rg_name) return 'Ad soyad zorunlu.'; if (d.rg_tel === '05320000000') return 'Bu telefon numarası zaten kayıtlı. Mevcut hesapla giriş yapabilir veya destek alabilirsin.'; },
      html: function (d) { return '<div class="g2" style="margin:0"><div class="field"><label>Öğrencinin adı soyadı *</label><input class="in" id="rg_name" value="' + (d.rg_name || '') + '"></div><div class="field"><label>Doğum yılı *</label><input class="in" id="rg_year" type="number" value="' + (d.rg_year || 2008) + '"></div><div class="field"><label>Telefon</label><input class="in" id="rg_tel" value="' + (d.rg_tel || '') + '"></div><div class="field"><label>E-posta</label><input class="in" id="rg_mail" value="' + (d.rg_mail || '') + '"></div></div><div class="small muted">Demo: 05320000000 numarası kayıtlı örnek olarak uyarı verir.</div>'; } },
    { t: 'Adım 3 · Veli bilgileri', ids: ['rg_gn', 'rg_gt'], check: function (d) { if (2026 - +d.rg_year < 18 && !d.rg_gn) return '18 yaşından küçük öğrenciler için veli bilgisi zorunlu. Kayıt bu bilgi olmadan tamamlanamaz.'; },
      html: function (d) { return '<div class="note" style="margin-bottom:12px">' + (2026 - +d.rg_year < 18 ? 'Öğrenci 18 yaşından küçük: veli bilgisi zorunlu.' : 'Öğrenci 18 yaş ve üstü: bu adım isteğe bağlı, veli paneli açılmaz.') + '</div><div class="g2" style="margin:0"><div class="field"><label>Veli adı soyadı</label><input class="in" id="rg_gn" value="' + (d.rg_gn || '') + '"></div><div class="field"><label>Veli telefonu (WhatsApp)</label><input class="in" id="rg_gt" value="' + (d.rg_gt || '') + '"></div></div>'; } },
    { t: 'Adım 4 · İzinler ve doğrulama', ids: ['rg_kvkk', 'rg_code'], check: function (d) { if (d.rg_kvkk !== 'ok') return 'Devam etmek için bilgilendirme ve izin metnini kabul etmelisin.'; if (!d.rg_code) return 'Doğrulama kodunu gir (demo: herhangi bir kod).'; },
      html: function (d) { return '<div class="field"><label>Aydınlatma ve izin metni (KVKK, WhatsApp bildirimi)</label><select class="in" id="rg_kvkk"><option value="">Seçiniz</option><option value="ok"' + (d.rg_kvkk === 'ok' ? ' selected' : '') + '>Okudum, kabul ediyorum</option></select></div><div class="field"><label>Doğrulama kodu (WhatsApp/SMS ile gönderildi)</label><input class="in" id="rg_code" value="' + (d.rg_code || '') + '"></div>'; } }
  ],
  summary: function (d) { return '<b>Özet:</b> ' + d.rg_name + ' · ' + (2026 - +d.rg_year) + ' yaş · ' + (d.rg_gn ? 'veli: ' + d.rg_gn : 'veli yok'); },
  done: function (d) {
    var id = 's' + (STUDENTS.length + 1), age = 2026 - +d.rg_year, gid = null;
    if (age < 18) { gid = 'g' + (GUARDIANS.length + 1); GUARDIANS.push({ id: gid, n: d.rg_gn, kids: [id], wa: true, tel: d.rg_gt || '' }); }
    STUDENTS.push({ id: id, n: d.rg_name, age: age, g: gid, br: 'Belirtilmedi', joined: '10 Kas 2026', st: 'Profil eksik' }); ACT.login({ role: 'student', uid: id }); toast('Kayıt oluşturuldu. Profilini tamamlayarak devam et. Not: kayıt ödeme veya ders rezervasyonu anlamına gelmez.');
  }
};
ACT.register = function () { openWiz('register', { rg_type: 'Öğrenci', rg_year: 2008 }); };
