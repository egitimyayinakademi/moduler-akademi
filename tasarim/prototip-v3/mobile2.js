/* Mobil tasarım, 2. tur: ortak bileşenler + öğrenci, veli, öğretmen ekranları.
   Her ekran, web ekranının işlevini birebir sunar ama mobil kullanıma göre ayrı tasarlanmıştır. */

/* ---------- ortak bileşenler ---------- */
S.selMode = S.selMode || {};
function mpage(title, sub, right) { return '<div class="mhello mh2"><div>' + (sub ? '<small>' + sub + '</small>' : '') + '<h1>' + title + '</h1></div>' + (right || '') + '</div>'; }
function mback(href, label) { return '<a class="mback" href="' + href + '">‹ ' + label + '</a>'; }
function dateLead(s) { return (9 + s.day) + '<small>' + WD[s.day] + '</small>'; }
function avatar(n, big) { return '<span class="av' + (big ? ' big' : '') + '">' + String(n).charAt(0) + '</span>'; }
function mrow2(o) {
  var inSel = o.sel && S.selMode[o.sel.t];
  var inner = (inSel ? '<input type="checkbox" class="selcb"' + (selOf(o.sel.t)[o.sel.id] ? ' checked' : '') + ' data-chg="selRow" data-t="' + o.sel.t + '" data-id="' + o.sel.id + '" aria-label="Seç">' : '') +
    (o.lead ? '<div class="mt">' + o.lead + '</div>' : '') + '<div class="mb"><b>' + o.title + '</b>' + (o.sub ? '<span>' + o.sub + '</span>' : '') + (o.em ? '<em>' + o.em + '</em>' : '') + (o.tagRow ? '<div class="mtag">' + o.tagRow + '</div>' : '') + '</div>' + (o.trail ? '<div class="mtr">' + o.trail + '</div>' : '') + (o.go && !inSel ? '<span class="chev">›</span>' : '');
  if (inSel) return '<label class="mrow ' + (o.cls || '') + '">' + inner + '</label>';
  var tg = o.href ? 'a' : 'div', a = o.href ? ' href="' + o.href + '"' : (o.act ? da(o.act) : '');
  return '<' + tg + ' class="mrow ' + (o.cls || '') + '"' + a + '>' + inner + '</' + tg + '>';
}
ACT.selMode = function (d) { S.selMode[d.t] = !S.selMode[d.t]; if (!S.selMode[d.t]) S.sel[d.t] = {}; render(); };
function selToggle(t) { return '<button class="btn soft sm" data-act="selMode" data-t="' + t + '">' + (S.selMode[t] ? 'Bitti' : 'Seç') + '</button>'; }
function mkvList(rows) { return '<div class="tile" style="padding:6px 16px">' + rows.map(function (r) { return '<div class="kv"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>'; }).join('') + '</div>'; }
function pills(list) { return '<div class="mpills">' + list.map(function (p) { return '<a class="' + (p[2] || '') + '"' + (p[3] ? ' href="' + p[3] + '"' : '') + '><b>' + p[0] + '</b> ' + p[1] + '</a>'; }).join('') + '</div>'; }
function groupDays(list, fn) {
  var g = {}; list.forEach(function (s) { (g[s.day] = g[s.day] || []).push(s); });
  return Object.keys(g).sort(function (a, b) { return a - b; }).map(function (d) { return '<div class="dhead sticky">' + dayName(+d) + ' · ' + g[d].length + ' ders</div>' + g[d].map(fn).join(''); }).join('');
}
function notifM(role) {
  var l = INBOX[role] || [], cur = tabOf('nc', 'Tümü');
  var list = l.map(function (x, i) { return { x: x, i: i }; }).filter(function (o) { return cur === 'Tümü' || !o.x.read; });
  return mpage('Bildirimler', l.filter(function (x) { return !x.read; }).length + ' okunmamış', '<button class="btn soft sm" data-act="readAll">Tümü okundu</button>') + tabs('nc', ['Tümü', 'Okunmamış'], cur) +
    (list.length ? list.map(function (o) { return mrow2({ lead: o.x.read ? '' : '<span class="udot big"></span>', title: o.x.t, sub: o.x.m, em: o.x.d + ' · ' + o.x.k, act: { act: 'markRead', i: o.i }, cls: o.x.read ? '' : 'unread', go: 1 }); }).join('') : empty('Okunmamış bildirimin yok', 'Yeni gelişmeler burada görünür.'));
}

/* ================= ÖĞRENCİ ================= */
var _s2 = { rv: SV.randevular, pk: SV.paketler, od: SV.odemeler, gc: SV.gecmis, bl: SV.bildirimler, pr: SV.profil };
SV.randevular = function () {
  if (!MOB()) return _s2.rv();
  var c = me(), cur = tabOf('rv', 'Yaklaşan');
  var l = myBk(c.id).filter(function (b) { var s = SL(b.slot); return cur === 'Yaklaşan' ? (b.st !== 'İptal edildi' && b.st !== 'Tamamlandı' && b.st !== 'Katılmadı' && until(s) > -1) : cur === 'Geçmiş' ? (b.st === 'Tamamlandı' || b.st === 'Katılmadı') : (b.st === 'İptal edildi' || b.st === 'Telafi bekliyor'); }).sort(function (a, b) { return until(SL(a.slot)) - until(SL(b.slot)); });
  return mpage('Randevularım') + tabs('rv', ['Yaklaşan', 'Geçmiş', 'İptal'], cur) +
    (l.length ? l.map(function (b) { var s = SL(b.slot); return mrow2({ lead: dateLead(s), title: slotTitle(s), sub: T(s.t).n + ' · ' + hh(s.hour) + '-' + endTime(s) + (cur === 'Yaklaşan' ? ' · ' + untilText(s) : ''), trail: tag(b.st), act: { act: 'mbk', id: b.id }, go: 1 }); }).join('') : empty('Bu sekmede randevu yok', 'Yeni bir ders için Ders Bul\'a geç.', '<a class="btn" href="#student/ders-bul">Ders bul</a>')) +
    '<a class="fab wide" href="#student/ders-bul">' + ico('search') + '<span>Ders bul</span></a>';
};
ACT.mbk = function (d) { S.mbkId = +d.id; openModal('mbk'); };
MODALS.mbk = function () {
  var b = bk(S.mbkId), s = SL(b.slot), late = until(s) < SETTINGS.cancelH, can = (b.st === 'Onaylandı' || b.st === 'Onay bekliyor') && until(s) > 0;
  return { html: '<div class="row"><h2>' + slotTitle(s) + '</h2>' + tag(b.st) + '</div><div class="small muted" style="margin-bottom:8px">' + (BK_DESC[b.st] || '') + '</div><div class="kv"><span>Öğretmen</span><span>' + T(s.t).n + '</span></div><div class="kv"><span>Zaman</span><span>' + slotWhen(s) + '</span></div><div class="kv"><span>Hak / ödeme</span><span>' + b.src + '</span></div>' +
    (can ? '<button class="btn big block" style="margin-top:14px"' + da({ act: 'enter', id: s.id }) + '>Derse katıl</button>' + (late ? '<div class="note" style="margin-top:10px">İptal süresi geçti: dersten ' + SETTINGS.cancelH + ' saat öncesine kadar iptal edilebilir. Gerekirse destek talebi aç.</div>' : '<button class="btn soft big block" style="margin-top:8px"' + da({ act: 'cancelAsk', id: b.id }) + '>Randevuyu iptal et</button>') : '') + '<button class="btn soft block" style="margin-top:8px" data-act="close">Kapat</button>' };
};

/* Paketler ve haklar: öğrenci ve veli ortak (sid ile) */
function paketlerM(sid, title, after) {
  var w = getW(sid), minor = S.role === 'student' && ST(sid).age < 18, hak = totalHak(sid);
  var pk = w.pk.map(function (p) { return '<div class="pkc"><div class="row"><b>' + p.name + '</b>' + tag(p.left > 0 ? p.st : 'Hakları tükendi') + '</div>' + meter(p.total - p.left, p.total) + '<div class="small muted">Kalan ' + p.left + ' / ' + p.total + ' · bitiş ' + p.exp + ' · ders başı ' + money(p.unit) + '</div></div>'; }).join('');
  var mk = w.mk.map(function (m) { return '<div class="pkc tl"><div class="row"><b>Telafi hakkı</b><b>' + m.n + '</b></div><div class="small">' + m.why + ' · son kullanım ' + m.exp + '</div></div>'; }).join('');
  var shop = PACKAGES.filter(function (p) { return p.on; }).map(function (p) { return '<div class="sc"><span class="badge b-info" style="align-self:flex-start">' + p.kind + '</span><b>' + p.name + '</b><b style="font-size:20px">' + money(p.price) + '</b><span>' + (p.lessons ? p.lessons + ' ders' : 'Sınırsız') + ' · ' + p.days + ' gün · ' + p.type + '</span><button class="btn sm"' + da({ act: 'buy', id: p.id }) + '>' + (minor ? 'Veline talep' : 'Satın al') + '</button></div>'; }).join('');
  var led = (LEDGER[sid] || []).slice().reverse().map(function (r) { return mrow2({ lead: r.d, title: r.t, sub: r.desc, trail: '<b>' + r.n + '</b>' }); }).join('');
  return mpage(title || 'Haklarım') + (after || '') + '<div class="hero-m"><small>Kalan toplam hak</small><div class="hh" style="font-size:44px">' + hak + '</div><div class="hs" style="margin:0">Telafi ve paket hakları dahil</div></div>' +
    '<div class="dhead">Aktif paketler</div>' + (pk + mk || '<div class="mnote"><b>Aktif paket yok</b><span>Aşağıdan bir paket seçebilirsin.</span></div>') +
    '<div class="dhead">Paket satın al</div><div class="hscroll">' + shop + '</div>' + (led ? '<div class="dhead">Hak hareketlerim</div>' + led : '');
}
SV.paketler = function () { return MOB() ? paketlerM(me().id, 'Haklarım') : _s2.pk(); };
SV.odemeler = function () {
  if (!MOB()) return _s2.od();
  var c = me(), l = PAYMENTS.filter(function (p) { return p.s === c.id; }), pend = l.filter(function (p) { return p.st === 'Ödeme bekleniyor'; }), rest = l.filter(function (p) { return p.st !== 'Ödeme bekleniyor'; });
  return mpage('Ödemelerim') + (c.age < 18 ? '<div class="mnote"><b>Ödemeyi velin yapar</b><span>18 yaş altı öğrencilerde ödeme veli hesabından yapılır.</span></div>' : '') +
    (pend.length ? '<div class="dhead">Bekleyen</div>' + pend.map(function (p) { return '<div class="qitem"><div class="qh"><b>' + p.pkg + '</b>' + tag(p.st) + '</div><div class="qb"><b style="font-size:20px">' + money(p.amt) + '</b><br>' + p.d + '</div>' + (c.age < 18 ? '' : '<div class="qa"><button class="btn big"' + da({ act: 'payNow', id: p.id }) + '>Öde</button></div>') + '</div>'; }).join('') : '') +
    '<div class="dhead">Geçmiş</div>' + (rest.length ? rest.map(function (p) { return mrow2({ lead: p.d, title: p.pkg, sub: p.m + ' · ' + p.id, trail: '<b>' + money(p.amt) + '</b><br>' + tag(p.st) }); }).join('') : empty('Ödeme kaydın yok', 'Paket satın aldığında burada görünür.'));
};
SV.gecmis = function () {
  if (!MOB()) return _s2.gc();
  var c = me(), l = SLOTS.filter(function (s) { return s.roster.indexOf(c.id) >= 0 && (s.status === 'done' || s.status === 'cancelled'); });
  return mpage('Ders Geçmişim') + (l.length ? l.map(function (s) { return mrow2({ lead: dateLead(s), title: slotTitle(s), sub: T(s.t).n + ' · ' + lessonInfo(s).topic, trail: tag(s.status === 'done' ? 'Katıldı' : 'Akademi tarafından iptal edildi') }); }).join('') : empty('Henüz tamamlanan dersin yok', 'Katıldığın dersler burada listelenir.'));
};
SV.bildirimler = function () { return MOB() ? notifM('student') : _s2.bl(); };
SV.profil = function () {
  if (!MOB()) return _s2.pr();
  var c = me(), mine = TICKETS.filter(function (t) { return t.who.indexOf(c.n.split(' ')[0]) === 0; });
  return mpage('Profilim') + '<div class="pcard">' + avatar(c.n, 1) + '<div><b>' + c.n + '</b><span>' + c.age + ' yaş · ' + c.br + '</span></div>' + tag(c.st) + '</div>' + (c.st === 'Profil eksik' ? '<button class="btn big block" style="margin-bottom:12px" data-act="completeProfile">Profili tamamla</button>' : '') +
    mkvList([['Veli', GD(c.g) ? GD(c.g).n : 'Yok (18 yaş ve üstü)'], ['Kalan hak', totalHak(c.id)], ['Hesap durumu', c.st]]) +
    '<div class="row" style="margin:16px 4px 8px"><b>Destek taleplerim</b><button class="btn sm" data-act="newticket">+ Talep aç</button></div>' + (mine.length ? mine.map(function (t) { return mrow2({ title: t.subj, sub: t.cat + ' · ' + t.d + ' · ' + t.owner, trail: tag(t.st) }); }).join('') : '<div class="muted small" style="padding:6px 4px">Henüz talebin yok.</div>') +
    themeRow() + '<button class="btn soft big block" style="margin-top:16px" data-act="logout">Çıkış yap</button>';
};

/* ================= VELİ ================= */
var _p2 = { ana: PV.ana, og: PV.ogrenciler, pr: PV.program, ka: PV.katilim, pk: PV.paketler, od: PV.odemeler, bl: PV.bildirimler, pf: PV.profil };
function kidChips() { return '<div class="kidchips">' + kids().map(function (k) { return '<button class="kc' + (S.kid === k ? ' on' : '') + '"' + da({ act: 'kid', v: k }) + '>' + avatar(ST(k).n) + '<span>' + ST(k).n.split(' ')[0] + '<small>' + ST(k).age + ' yaş</small></span></button>'; }).join('') + '</div>'; }
PV.ana = function () {
  if (!MOB()) return _p2.ana();
  var k = S.kid, c = ST(k), up = upcoming(k), nx = up[0], hist = ATT[k] || [], att = hist.filter(function (h) { return h[2] !== 'Katılmadı'; }).length, pend = kPays(k).filter(function (p) { return p.st === 'Ödeme bekleniyor'; }), absn = hist.filter(function (h) { return h[2] === 'Katılmadı'; });
  var alerts = pend.map(function (p) { return '<div class="qitem warn"><div class="qh"><b>Ödeme bekliyor</b>' + tag(p.st) + '</div><div class="qb">' + p.pkg + ' · <b>' + money(p.amt) + '</b> · ' + p.d + '</div><div class="qa"><button class="btn big"' + da({ act: 'payNow', id: p.id }) + '>Ödeme yap</button></div></div>'; }).join('') +
    absn.slice(0, 1).map(function (h) { return '<div class="qitem"><div class="qh"><b>Devamsızlık</b>' + tag('Katılmadı') + '</div><div class="qb">' + h[1] + ' · ' + h[0] + '<br><span class="muted small">Telafi için akademiyle iletişime geçebilirsin.</span></div><div class="qa"><button class="btn soft big" data-act="newticket">Destek talebi aç</button></div></div>'; }).join('');
  return mpage('Merhaba, Selin', 'Salı 10 Kasım') + kidChips() +
    (nx ? '<div class="hero-m"><small>' + c.n.split(' ')[0] + '\'in sıradaki dersi · ' + untilText(nx) + '</small><div class="hh">' + nx.course + '</div><div class="hs">' + hh(nx.hour) + ' - ' + endTime(nx) + ' · ' + T(nx.t).n + '</div>' + (under13() ? '<button class="btn ghost block big"' + da({ act: 'enter', id: nx.id }) + '>Derse katıl</button>' : '<a class="btn ghost block big" href="#parent/program">Programı gör</a>') + '</div>' : '<div class="hero-m"><div class="hh">Yaklaşan ders yok</div><div class="hs">' + (under13() ? 'Ders programından yeni ders seçebilirsin.' : 'Randevu aldığında burada görünür.') + '</div>' + (under13() ? '<a class="btn ghost block big" href="#parent/program">Ders bul</a>' : '') + '</div>') +
    (alerts ? '<div class="dhead">Dikkat</div>' + alerts : '') +
    '<div class="mstats"><a href="#parent/paketler"><b>' + totalHak(k) + '</b><span>kalan hak</span></a><a href="#parent/katilim"><b>' + (hist.length ? '%' + Math.round(att / hist.length * 100) : '—') + '</b><span>katılım</span></a><a href="#parent/program"><b>' + up.length + '</b><span>yaklaşan</span></a></div>' +
    (up.length ? '<div class="dhead">Yaklaşan dersler</div>' + up.slice(0, 3).map(function (s) { return mrow2({ lead: dateLead(s), title: slotTitle(s), sub: T(s.t).n + ' · ' + hh(s.hour) + ' · ' + untilText(s), trail: tag(sessState(s)) }); }).join('') : '') +
    '<div class="dhead">Son bildirimler</div>' + INBOX.parent.slice(0, 2).map(function (x) { return mrow2({ title: x.t, sub: x.m, em: x.d, href: '#parent/bildirimler', go: 1 }); }).join('');
};
PV.ogrenciler = function () {
  if (!MOB()) return _p2.og();
  return mpage('Öğrencilerim', 'Sana bağlı öğrenciler') + kids().map(function (k) { var c = ST(k), nx = upcoming(k)[0], d = kPays(k).filter(function (p) { return p.st === 'Ödeme bekleniyor'; }).reduce(function (a, p) { return a + p.amt; }, 0); return '<div class="pcard stack-m">' + avatar(c.n, 1) + '<div><b>' + c.n + '</b><span>' + c.age + ' yaş · ' + c.br + '</span></div>' + (c.age < 13 ? '<span class="badge b-info">Giriş yok</span>' : '') + '<div class="pgrid"><div><b>' + totalHak(k) + '</b><small>hak</small></div><div><b>' + (nx ? DAYS[nx.day].split(' ')[0] : '—') + '</b><small>sonraki ders</small></div><div><b>' + money(d) + '</b><small>bekleyen</small></div></div><button class="btn big block"' + da({ act: 'kidGo', v: k }) + '>Görüntüle</button></div>'; }).join('') +
    '<div class="mnote"><b>Sana gösterilen bilgiler</b><span>Program, katılım, paket ve hak, ödeme geçmişi. Öğrencinin özel notları gösterilmez.</span></div>';
};
PV.program = function () {
  if (!MOB()) return _p2.pr();
  var kid = ST(S.kid), all = SLOTS.filter(function (s) { return s.roster.indexOf(S.kid) >= 0 && s.status !== 'draft'; }).sort(function (a, b) { return (a.day * 24 + a.hour) - (b.day * 24 + b.hour); });
  var h = mpage('Ders Programı') + kidChips() + (all.length ? groupDays(all, function (s) { return mrow2({ lead: hh(s.hour) + '<small>' + s.dur + ' dk</small>', title: slotTitle(s), sub: T(s.t).n + (s.status === 'open' ? ' · ' + untilText(s) : ''), trail: tag(sessState(s)) + kidRowActs(s) }); }) : empty('Planlanmış ders yok', 'Öğrenci randevu aldığında burada görünür.'));
  if (under13()) {
    var av = SLOTS.filter(function (s) { return s.status === 'open' && until(s) > 0 && s.roster.indexOf(S.kid) < 0 && s.count < s.max && kid.br.indexOf(s.br) >= 0; }).sort(function (a, b) { return until(a) - until(b); }).slice(0, 6);
    h += '<div class="dhead">' + kid.n.split(' ')[0] + ' için ders bul</div><div class="mnote"><b>13 yaşından küçük</b><span>Kendi girişi yok: ders seçme, randevu, iptal, ödeme ve derse katılma senin hesabından yapılır.</span></div>' + (av.length ? av.map(function (s) { return mrow(s); }).join('') : '<div class="muted small" style="padding:6px 4px">Uygun açık ders yok.</div>');
  } else h += '<div class="mnote"><b>' + kid.n.split(' ')[0] + ' 13 yaşından büyük</b><span>Randevu ve iptali kendi hesabıyla yapar. Sen takip eder ve ödemeyi yaparsın.</span></div>';
  return h;
};
PV.katilim = function () {
  if (!MOB()) return _p2.ka();
  var h = ATT[S.kid] || [], att = h.filter(function (x) { return x[2] !== 'Katılmadı'; }).length;
  return mpage('Katılım ve Geçmiş') + kidChips() + (h.length ? pills([[h.length, 'ders'], ['%' + Math.round(att / h.length * 100), 'katılım'], [h.length - att, 'devamsızlık', h.length - att ? 'warn' : '']]) + h.map(function (x) { return mrow2({ lead: x[0], title: x[1], trail: tag(x[2]) }); }).join('') : empty('Henüz ders geçmişi yok', 'Tamamlanan dersler burada listelenir.'));
};
PV.paketler = function () { return MOB() ? paketlerM(S.kid, 'Paket ve Haklar', kidChips()) : _p2.pk(); };
PV.odemeler = function () {
  if (!MOB()) return _p2.od();
  var all = []; kids().forEach(function (k) { all = all.concat(kPays(k)); });
  var pend = all.filter(function (p) { return p.st === 'Ödeme bekleniyor'; }), rest = all.filter(function (p) { return p.st !== 'Ödeme bekleniyor'; });
  return mpage('Ödemeler', 'Ödemeyi sen yaparsın') + (pend.length ? pend.map(function (p) { return '<div class="qitem warn"><div class="qh"><b>' + p.pkg + '</b>' + tag(p.st) + '</div><div class="qb">' + ST(p.s).n + ' · <b style="font-size:20px">' + money(p.amt) + '</b><br>' + p.d + '</div><div class="qa"><button class="btn big"' + da({ act: 'payNow', id: p.id }) + '>Ödeme yap</button></div></div>'; }).join('') : '<div class="mnote ok"><b>Bekleyen ödeme yok</b><span>Tüm ödemeler tamam.</span></div>') +
    '<div class="dhead">Geçmiş</div>' + rest.map(function (p) { return mrow2({ lead: p.d, title: p.pkg, sub: ST(p.s).n + ' · ' + p.id, trail: '<b>' + money(p.amt) + '</b><br>' + tag(p.st) }); }).join('') +
    (all.some(function (p) { return p.st === 'Başarısız'; }) ? errBox('Bir ödeme tamamlanamadı', 'Kartından çekim olduysa tekrar ödemeden önce durumu kontrol et.', '<button class="btn sm" data-act="newticket">Destek talebi aç</button>') : '');
};
PV.bildirimler = function () { return MOB() ? notifM('parent') : _p2.bl(); };
PV.profil = function () {
  if (!MOB()) return _p2.pf();
  return mpage('Profil ve İzinler') + '<div class="pcard">' + avatar('Selin', 1) + '<div><b>Selin A.</b><span>0533 222 00 01</span></div></div>' + mkvList([['Bağlı öğrenciler', kids().map(function (k) { return ST(k).n; }).join(', ')], ['KVKK onayı', '1 Kas 2026']]) +
    '<div class="dhead">Bildirim izinleri</div>' + [['WhatsApp', 'Ana bildirim kanalı', true, 'pw'], ['SMS', 'Yedek kanal', false, 'ps'], ['E-posta', 'Yedek kanal', true, 'pe']].map(function (r) { return '<div class="mrow"><div class="mb"><b>' + r[0] + '</b><span>' + r[1] + '</span></div>' + sw(r[3], r[2], 'prefToggle', ' data-k="' + r[0] + '"') + '</div>'; }).join('') +
    themeRow() + '<button class="btn soft big block" style="margin-top:16px" data-act="logout">Çıkış yap</button>';
};

/* ================= ÖĞRETMEN ================= */
var _t2 = { ana: TV.ana, bugun: TV.bugun, gecmis: TV.gecmis, profil: TV.profil, ders: TV.ders, bl: TV.bildirimler };
function tRowM(s) { var inf = lessonInfo(s); return mrow2({ lead: hh(s.hour) + '<small>' + s.dur + ' dk</small>', title: slotTitle(s), sub: inf.topic + ' · ' + s.count + ' öğrenci', trail: tag(sessState(s)), href: '#teacher/ders/' + s.id, go: 1 }); }
TV.ana = function () {
  if (!MOB()) return _t2.ana();
  var td = mineToday(), nxt = td.filter(function (s) { return s.status === 'open' && until(s) > -1; })[0], wk = SLOTS.filter(function (s) { return s.t === TID && s.status === 'open'; }), done = SLOTS.filter(function (s) { return s.t === TID && s.status === 'done'; });
  var strip = '<div class="mstats">' + DAYS.map(function (d, i) { var n = SLOTS.filter(function (s) { return s.t === TID && s.day === i && s.status !== 'cancelled'; }).length; return '<a href="#teacher/program" style="' + (i === NOW.day ? 'outline:2px solid var(--ink)' : '') + '"><b>' + n + '</b><span>' + d.split(' ')[0] + '</span></a>'; }).join('') + '</div>';
  return mpage('Merhaba, Ayşe', 'Salı 10 Kasım · bugün ' + td.length + ' ders') +
    (nxt ? '<div class="hero-m"><small>Sıradaki ders · ' + untilText(nxt) + '</small><div class="hh">' + nxt.course + '</div><div class="hs">' + hh(nxt.hour) + ' - ' + endTime(nxt) + ' · ' + nxt.count + ' öğrenci · ' + lessonInfo(nxt).topic + '</div><button class="btn ghost block big"' + da({ act: 'enter', id: nxt.id }) + '>Derse gir</button><a class="hlink" href="#teacher/ders/' + nxt.id + '">Yoklama ve ders detayı ›</a></div>' : '<div class="hero-m"><div class="hh">Bugün başka dersin yok</div><a class="btn ghost block big" href="#teacher/program">Programım</a></div>') +
    '<div class="dhead">Bugün</div>' + (td.length ? td.map(tRowM).join('') : '<div class="muted small" style="padding:6px 4px">Bugün ders yok.</div>') + '<div class="dhead">Bu hafta · ' + wk.length + ' ders</div>' + strip +
    '<div class="dhead">Son tamamlananlar</div>' + (done.map(function (s) { return mrow2({ lead: dateLead(s), title: slotTitle(s), trail: tag('Tamamlandı') }); }).join('') || '<div class="muted small" style="padding:6px 4px">Henüz yok.</div>') +
    '<div class="dhead">Bildirimler</div>' + INBOX.teacher.map(function (x) { return mrow2({ title: x.t, sub: x.m, em: x.d, href: '#teacher/bildirimler', go: 1 }); }).join('');
};
TV.bugun = function () {
  if (!MOB()) return _t2.bugun();
  var td = mineToday();
  return mpage('Bugün', 'Salı 10 Kasım') + (td.length ? td.map(function (s) { var inf = lessonInfo(s); return '<div class="qitem"><div class="qh"><b style="font-size:18px">' + hh(s.hour) + ' · ' + s.course + '</b>' + tag(sessState(s)) + '</div><div class="qb">' + inf.topic + '<br><span class="muted small">' + slotTitle(s) + ' · ' + s.count + ' öğrenci · ' + inf.mats.length + ' materyal</span></div><div class="qa"><button class="btn big"' + da({ act: 'enter', id: s.id }) + '>Derse gir</button><a class="btn soft big" href="#teacher/ders/' + s.id + '">Yoklama</a></div></div>'; }).join('') : empty('Bugün planlanmış dersin yok', 'Programına bakabilirsin.', '<a class="btn" href="#teacher/program">Programım</a>')) +
    '<div class="mnote"><b>Müsaitlik</b><span>Program yönetim tarafından planlanır. Değişiklik için yönetimle iletişime geç.</span></div>';
};
TV.gecmis = function () {
  if (!MOB()) return _t2.gecmis();
  var l = SLOTS.filter(function (s) { return s.t === TID && (s.status === 'done' || s.status === 'cancelled'); });
  return mpage('Geçmiş Derslerim') + (l.length ? l.map(function (s) { return mrow2({ lead: dateLead(s), title: slotTitle(s), sub: s.count + ' öğrenci', trail: tag(sessState(s)), href: '#teacher/ders/' + s.id, go: 1 }); }).join('') : empty('Geçmiş ders yok', 'Tamamladığın dersler burada listelenir.'));
};
TV.bildirimler = function () { return MOB() ? notifM('teacher') : _t2.bl(); };
TV.profil = function () {
  if (!MOB()) return _t2.profil();
  return mpage('Profilim') + '<div class="pcard">' + avatar('Ayşe', 1) + '<div><b>Ayşe H.</b><span>' + T(TID).br.join(', ') + '</span></div></div>' + mkvList([['Telefon', T(TID).tel], ['Sabit ders linki', T(TID).room], ['Müsaitlik', 'Yönetim girer']]) + themeRow() + '<button class="btn soft big block" style="margin-top:12px" data-act="toast" data-msg="Parola değiştirme (demo).">Parolayı değiştir</button><button class="btn soft big block" style="margin-top:8px" data-act="logout">Çıkış yap</button>';
};
ACT.allPresent = function (d) { var s = SL(+d.id); s.att = s.att || {}; s.roster.forEach(function (x) { if (!s.att[x]) s.att[x] = 'Katıldı'; }); render(); toast('Yoklama: işaretsiz herkes "Katıldı" yapıldı. Gelmeyenleri düzeltebilirsin.'); };
TV.ders = function (id) {
  if (!MOB()) return _t2.ders(id);
  var s = SL(+id); if (!s) return empty('Ders bulunamadı', '', '<a class="btn" href="#teacher/bugun">Geri</a>');
  CRUMB = slotTitle(s); s.att = s.att || {}; var info = lessonInfo(s), locked = s.status === 'done' || s.status === 'cancelled', done = s.roster.filter(function (x) { return s.att[x]; }).length;
  var rows = s.roster.map(function (sid) { var cur = s.att[sid]; return '<div class="arow"><b>' + ST(sid).n + '</b><div class="seg3">' + [['Katıldı', '✔'], ['Geç katıldı', '◔'], ['Katılmadı', '✖']].map(function (v) { return '<button class="' + (cur === v[0] ? 'on' : '') + '"' + (locked ? ' disabled' : '') + ' title="' + v[0] + '" aria-label="' + v[0] + '"' + da({ act: 'att', id: s.id, sid: sid, v: v[0] }) + '>' + v[1] + '<small>' + v[0].split(' ')[0] + '</small></button>'; }).join('') + '</div></div>'; }).join('');
  return mback('#teacher/bugun', 'Bugün') + '<div class="mhello"><small>' + slotWhen(s) + '</small><h1>' + s.course + '</h1></div><div class="row start" style="gap:8px;margin-bottom:12px;flex-wrap:wrap">' + tag(sessState(s)) + '<span class="badge b-soft">' + s.dur + ' dk</span><span class="badge b-soft">' + (s.type === 'grup' ? 'Grup ' + s.count + '/' + s.max : 'Bireysel') + '</span></div>' +
    (locked ? '' : '<button class="btn big block"' + da({ act: 'enter', id: s.id }) + '>Derse gir</button>') + (minGap(s) ? '<div class="mnote" style="margin-top:12px"><b>Min ' + s.min + ' katılımcı eksik</b><span>Dersten ' + SETTINGS.minCheckH + ' saat önce sağlanmazsa ders iptal olur. Şu an ' + s.count + ' kişi.</span></div>' : '') +
    '<div class="dhead">Yoklama · ' + done + '/' + s.roster.length + '</div>' + (locked ? '' : '<button class="btn soft block" data-act="allPresent" data-id="' + s.id + '">Hepsi katıldı</button><div style="height:8px"></div>') + (rows || '<div class="muted small">Kayıtlı öğrenci yok.</div>') + (s.count > s.roster.length ? '<div class="small muted" style="padding:4px">+' + (s.count - s.roster.length) + ' öğrenci daha (demo listesi kısaltıldı)</div>' : '') +
    '<details class="mfull" open><summary>Ders bilgileri</summary>' + mkvList([['Konu', info.topic], ['Hedef', info.goal], ['Seviye', info.level], ['Link', s.lm === 'ozel' ? s.link : T(s.t).room], ['Ödev', info.hw]]) + '</details>' +
    '<details class="mfull"><summary>Ders içeriği (' + info.mats.length + ')</summary>' + info.mats.map(function (m) { return mrow2({ title: m.t, sub: m.src, trail: bd(m.k, 'info') }); }).join('') + '<div class="qa" style="margin-top:8px"><button class="btn soft" data-act="poolMat" data-id="' + s.id + '">+ Havuzdan</button><button class="btn soft" data-act="addMat" data-id="' + s.id + '">+ Dosya</button></div></details>' +
    '<details class="mfull"><summary>Ders notum</summary><textarea class="in" id="tn" rows="3">' + (s.note || '') + '</textarea><button class="btn soft block" style="margin-top:8px" data-act="saveNote" data-id="' + s.id + '">Notu kaydet</button></details>' +
    (locked ? '' : '<div class="stickyact"><button class="btn big" data-act="finish" data-id="' + s.id + '">Dersi tamamla</button><button class="btn soft big" data-act="cantTeach" data-id="' + s.id + '" aria-label="Dersi yapamadım">Yapamadım</button></div>');
};
