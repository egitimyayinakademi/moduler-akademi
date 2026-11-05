/* Veli paneli (3.5, 7.11, 12.2): takip ve bilgilendirme odaklı */
var PV = VIEWS.parent; S.kid = 's2';
var ATT = { s2: [['8 Kas', 'Üslü Sayılar', 'Katıldı'], ['5 Kas', 'Matematik Bireysel', 'Katıldı'], ['3 Kas', 'Üslü Sayılar', 'Katılmadı'], ['1 Kas', 'Matematik Grup', 'Geç katıldı']], s9: [['6 Kas', 'İngilizce Bireysel', 'Katıldı']] };
function kids() { return GD('g1').kids; }
function kidSwitch() { return '<div class="chips" role="tablist" aria-label="Öğrenci seç">' + kids().map(function (k) { return '<button class="chip ' + (S.kid === k ? 'on' : '') + '"' + da({ act: 'kid', v: k }) + '>' + ST(k).n + ' · ' + ST(k).age + ' yaş</button>'; }).join('') + '</div>'; }
ACT.kid = function (d) { S.kid = d.v; render(); };
function kPays(k) { return PAYMENTS.filter(function (p) { return p.s === k; }); }

PV.ana = function () {
  var k = S.kid, c = ST(k), up = upcoming(k), hist = ATT[k] || [], att = hist.filter(function (h) { return h[2] !== 'Katılmadı'; }).length, pend = kPays(k).filter(function (p) { return p.st === 'Ödeme bekleniyor'; });
  var w = getW(k);
  return ph('Genel Bakış', 'Salı 10 Kasım · veli paneli (Selin A.)') + kidSwitch() +
    '<div class="g4"><div class="tile p2 stat"><div class="l">Yaklaşan ders</div><div style="font-weight:700;margin-top:6px">' + (up[0] ? up[0].course + '<div class="small">' + slotWhen(up[0]) + '</div>' : '—') + '</div></div><div class="tile p1 stat"><div class="l">Bu ay gerçekleşen ders</div><div class="n">' + hist.length + '</div></div><div class="tile p4 stat"><div class="l">Kalan hak</div><div class="n">' + totalHak(k) + '</div></div>' + (pend.length ? '<a class="tile p3 stat" href="#parent/odemeler"><div class="l">Ödeme durumu</div><div class="n">' + money(pend[0].amt) + '</div><div class="small">Bekleyen ödeme ›</div></a>' : '<div class="tile soft stat"><div class="l">Ödeme durumu</div><div style="margin-top:10px">' + tag('Başarılı').replace('Başarılı', 'Güncel') + '</div></div>') + '</div>' +
    '<div class="g21"><div class="tile"><h2>Ders programı</h2>' + (up.map(function (s) { return slotRow(s, '<span class="small muted">' + untilText(s) + '</span>' + tag(sessState(s)) + kidRowActs(s)); }).join('') || empty(c.n.split(' ')[0] + ' için yaklaşan ders yok', 'Ders planlandığında burada görünür.')) + '</div>' +
    '<div class="tile"><h2>Katılım özeti</h2>' + (hist.length ? '<div class="small muted">Son ' + hist.length + ' ders: %' + Math.round(att / hist.length * 100) + ' katılım</div>' + meter(att, hist.length) + hist.map(function (h) { return '<div class="li"><div><div class="t">' + h[1] + '</div><div class="small muted">' + h[0] + '</div></div>' + tag(h[2]) + '</div>'; }).join('') : '<div class="muted">Henüz tamamlanan ders yok.</div>') + '</div></div>' +
    '<div class="g2"><div class="tile"><h2>Son bildirimler</h2>' + INBOX.parent.slice(0, 3).map(function (x) { return '<div class="li"><div><div class="t">' + x.t + '</div><div class="small muted">' + x.m + '</div></div><span class="small muted">' + x.d + '</span></div>'; }).join('') + '</div><div class="tile"><h2>Paket ve ödeme özeti</h2>' + (w.pk.map(function (p) { return '<div class="li"><div><div class="t">' + p.name + '</div><div class="small muted">Bitiş ' + p.exp + '</div></div><b>' + p.left + '/' + p.total + '</b></div>'; }).join('') || '<div class="muted">Aktif paket yok.</div>') + '<a class="btn sm soft" style="margin-top:10px;display:inline-block" href="#parent/paketler">Paket ve haklar ›</a></div></div>';
};
PV.ogrenciler = function () {
  return ph('Öğrencilerim', 'Yalnızca sana bağlı öğrencileri görürsün') + '<div class="g2">' + kids().map(function (k) { var c = ST(k), nx = upcoming(k)[0], d = kPays(k).filter(function (p) { return p.st === 'Ödeme bekleniyor'; }).reduce(function (a, p) { return a + p.amt; }, 0); return '<div class="tile"><div class="row start" style="gap:12px"><span class="av" style="width:46px;height:46px">' + c.n.charAt(0) + '</span><div><h2 style="margin:0">' + c.n + '</h2><div class="small muted">' + c.age + ' yaş · ' + c.br + '</div></div></div><div class="kv"><span>Kalan hak</span><span>' + totalHak(k) + '</span></div><div class="kv"><span>Sonraki ders</span><span>' + (nx ? slotWhen(nx) : '—') + '</span></div><div class="kv"><span>Bekleyen ödeme</span><span>' + money(d) + '</span></div><button class="btn block" style="margin-top:10px"' + da({ act: 'kidGo', v: k }) + '>Bu öğrenciyi görüntüle</button></div>'; }).join('') + '</div><div class="note" style="margin-top:14px"><b>Sana gösterilen bilgiler:</b> ders programı, katılım ve devamsızlık, paket ve hak durumu, ödeme geçmişi. Öğrencinin özel notları ve diğer öğrenci bilgileri gösterilmez.</div>';
};
ACT.kidGo = function (d) { S.kid = d.v; go('parent/ana'); };
/* 13 yaş altı çocuğun kendi girişi yoktur: ders bulma, randevu, iptal ve derse katılma veli hesabından yapılır */
function under13() { return ST(S.kid).age < 13; }
function kidRowActs(s) {
  if (!under13() || s.status !== 'open') return '';
  var b = BOOKINGS.filter(function (x) { return x.s === S.kid && x.slot === s.id && x.st !== 'İptal edildi' && x.st !== 'Tamamlandı'; })[0], late = until(s) < SETTINGS.cancelH;
  return '<button class="btn sm"' + da({ act: 'enter', id: s.id }) + '>Derse katıl</button>' + (b ? (late ? '<button class="btn sm soft" disabled title="İptal süresi geçti">İptal süresi geçti</button>' : '<button class="btn sm soft"' + da({ act: 'cancelAsk', id: b.id }) + '>Randevuyu iptal et</button>') : '');
}
PV.program = function () {
  var kid = ST(S.kid), all = SLOTS.filter(function (s) { return s.roster.indexOf(S.kid) >= 0 && s.status !== 'draft'; }).sort(function (a, b) { return (a.day * 24 + a.hour) - (b.day * 24 + b.hour); });
  var find = '';
  if (under13()) {
    var av = SLOTS.filter(function (s) { return s.status === 'open' && until(s) > 0 && s.roster.indexOf(S.kid) < 0 && s.count < s.max && kid.br.indexOf(s.br) >= 0; }).sort(function (a, b) { return until(a) - until(b); }).slice(0, 5);
    find = '<h2 style="margin-top:18px">' + kid.n.split(' ')[0] + ' için ders bul</h2><div class="note" style="margin-bottom:12px">' + kid.n.split(' ')[0] + ' 13 yaşından küçük olduğu için kendi girişi yok: ders seçme, randevu, iptal, ödeme ve derse katılma senin hesabından yapılır.</div>' +
      (av.length ? '<div class="tile">' + av.map(function (s) { return slotRow(s, '<button class="btn sm soft"' + da({ act: 'lessonDetail', id: s.id }) + '>Detay</button><button class="btn sm"' + da({ act: 'book', id: s.id }) + '>Randevu Oluştur</button>', s.count + '/' + s.max + ' kişi'); }).join('') + '</div>' : empty('Uygun açık ders yok', 'Branşa uygun yeni ders açıldığında burada görünür.'));
  } else find = '<div class="note" style="margin-top:14px">' + kid.n.split(' ')[0] + ' 13 yaşından büyük: randevuyu ve iptali kendi hesabıyla yapar. Sen programı, katılımı ve ödemeleri takip eder, ödemeyi yaparsın.</div>';
  return ph('Ders Programı', kid.n) + kidSwitch() + (all.length ? '<div class="tile">' + all.map(function (s) { return slotRow(s, tag(sessState(s)) + kidRowActs(s), s.status === 'open' ? untilText(s) : ''); }).join('') + '</div>' : empty('Planlanmış ders yok', 'Öğrenci randevu aldığında burada görünür.')) + find;
};
PV.katilim = function () {
  var h = ATT[S.kid] || [], att = h.filter(function (x) { return x[2] !== 'Katılmadı'; }).length;
  return ph('Katılım ve Ders Geçmişi', ST(S.kid).n) + kidSwitch() + (h.length ? '<div class="g3"><div class="tile p1 stat"><div class="l">Gerçekleşen ders</div><div class="n">' + h.length + '</div></div><div class="tile p2 stat"><div class="l">Katılım oranı</div><div class="n">%' + Math.round(att / h.length * 100) + '</div></div><div class="tile p3 stat"><div class="l">Devamsızlık</div><div class="n">' + (h.length - att) + '</div></div></div><div class="tile tw"><table><tr><th>Tarih</th><th>Ders</th><th>Katılım</th></tr>' + h.map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + x[1] + '</td><td>' + tag(x[2]) + '</td></tr>'; }).join('') + '</table></div>' : empty('Henüz ders geçmişi yok', 'Tamamlanan dersler burada listelenir.'));
};
PV.paketler = function () {
  var w = getW(S.kid), led = (LEDGER[S.kid] || []).slice().reverse();
  return ph('Paket ve Haklar', ST(S.kid).n) + kidSwitch() + '<div class="g3">' + (w.pk.map(function (p) { return '<div class="tile p1"><div class="row"><h3>' + p.name + '</h3>' + tag(p.left > 0 ? p.st : 'Hakları tükendi') + '</div>' + meter(p.total - p.left, p.total) + '<div class="small">Kalan <b>' + p.left + '</b> / ' + p.total + ' · bitiş ' + p.exp + '</div></div>'; }).join('') || '<div class="tile" style="grid-column:1/-1">' + empty('Aktif paket yok', 'Paket satın alarak ders hakkı tanımlayabilirsin.', '<button class="btn" data-act="parentBuy">Paket satın al</button>') + '</div>') + '</div>' +
    (led.length ? '<h2>Hak hareketleri</h2><div class="tile tw"><table><tr><th>Tarih</th><th>Tür</th><th>Açıklama</th><th>Hak</th></tr>' + led.map(function (r) { return '<tr><td>' + r.d + '</td><td>' + r.t + '</td><td>' + r.desc + '</td><td><b>' + r.n + '</b></td></tr>'; }).join('') + '</table></div>' : '') + '<div style="margin-top:12px"><button class="btn" data-act="parentBuy">+ Paket satın al</button></div>';
};
ACT.parentBuy = function () { S.pay = { method: 'iyzico' }; openModal('checkout', {}); };
PV.odemeler = function () {
  var all = []; kids().forEach(function (k) { all = all.concat(kPays(k)); });
  var pend = all.filter(function (p) { return p.st === 'Ödeme bekleniyor'; });
  return ph('Ödemeler', 'Ödemeyi öğrenci adına sen yaparsın') + (pend.map(function (p) { return '<div class="tile p2" style="margin-bottom:14px"><div class="row"><div><h2>' + p.pkg + ' · ' + ST(p.s).n + '</h2><div>' + money(p.amt) + ' · ' + p.d + '</div></div><button class="btn"' + da({ act: 'payNow', id: p.id }) + '>Ödeme Yap</button></div></div>'; }).join('') || '<div class="note ok" style="margin-bottom:14px">✔ Bekleyen ödeme yok.</div>') +
    '<div class="tile tw"><table><tr><th>No</th><th>Öğrenci</th><th>Paket</th><th>Tutar</th><th>Tarih</th><th>Durum</th></tr>' + all.map(function (p) { return '<tr><td>' + p.id + '</td><td>' + ST(p.s).n + '</td><td>' + p.pkg + '</td><td>' + money(p.amt) + '</td><td>' + p.d + '</td><td>' + tag(p.st) + '</td></tr>'; }).join('') + '</table></div>' +
    (all.some(function (p) { return p.st === 'Başarısız'; }) ? '<div style="margin-top:12px">' + errBox('Bir ödeme tamamlanamadı', 'Kartından çekim olduysa tekrar ödeme yapmadan önce durumu kontrol et. Gerekirse destek talebi aç.', '<button class="btn sm" data-act="newticket">Destek talebi aç</button>') + '</div>' : '');
};
PV.bildirimler = function () { return notifCenter('parent'); };
PV.profil = function () {
  return ph('Profil ve İzinler') + '<div class="g2"><div class="tile"><h2>Selin A.</h2><div class="kv"><span>Telefon</span><span>0533 222 00 01</span></div><div class="kv"><span>Bağlı öğrenciler</span><span>' + kids().map(function (k) { return ST(k).n; }).join(', ') + '</span></div><div class="kv"><span>KVKK onayı</span><span>1 Kas 2026</span></div></div>' +
    '<div class="tile"><h2>Bildirim izinleri</h2><div class="li"><div><div class="t">WhatsApp</div><div class="small muted">Ana bildirim kanalı</div></div>' + sw('pw', true, 'prefToggle', ' data-k="WhatsApp"') + '</div><div class="li"><div class="t">SMS</div>' + sw('ps', false, 'prefToggle', ' data-k="SMS"') + '</div><div class="li"><div class="t">E-posta (yedek)</div>' + sw('pe', true, 'prefToggle', ' data-k="E-posta"') + '</div></div></div>';
};
ACT.prefToggle = function (d, el) { toast(d.k + ' bildirimi ' + (el.checked ? 'açıldı' : 'kapatıldı') + '.'); };
