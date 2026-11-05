/* Kalıcılık (durumu tarayıcıda sakla) ve toplu işlem altyapısı */

/* ---------- Kalıcılık ---------- */
var PKEY = 'akademi_v3_state_9', CLIENT = (new URLSearchParams(location.search)).get('c') || 'main', UKEY = PKEY + '_ui_' + CLIENT;
var DATA_ARR = ['TEACHERS', 'STUDENTS', 'GUARDIANS', 'STAFF', 'SLOTS', 'BOOKINGS', 'PACKAGES', 'PAYMENTS', 'TICKETS', 'TEMPLATES', 'NOTIFS', 'AUDIT', 'ROLE_ROWS'];
var DATA_OBJ = ['WALLET', 'LEDGER', 'INBOX', 'SETTINGS'];
var UI_KEYS = ['role', 'uid', 'staff', 'tab', 'br', 'tp', 'cf', 'kid', 'calD', 'sq', 'sf', 'pf', 'bkT', 'sel', 'dr', 'pay', 'wiz', 'ledgerSid'];
function persist() {
  try {
    if (window._noPersist) return;
    var o = { v: 4, d: {} }, u = {};
    DATA_ARR.concat(DATA_OBJ).forEach(function (n) { o.d[n] = window[n]; });
    UI_KEYS.forEach(function (k) { u[k] = S[k]; });
    u.modal = S.modal && S.modal.name === 'wiz' ? S.modal : null;
    var js = JSON.stringify(o); if (js !== window._lastData) { window._lastData = js; localStorage.setItem(PKEY, js); }   /* ortak veri: web ve telefon aynı kaynağı kullanır */
    localStorage.setItem(UKEY, JSON.stringify(u));                                                                           /* ekran durumu: her istemciye özel */
  } catch (e) { /* tarayıcı depolaması kapalıysa demo yine çalışır */ }
}
function restore() {
  try {
    var raw = localStorage.getItem(PKEY); if (!raw) return false;
    var o = JSON.parse(raw); if (o.v !== 4) return false; window._lastData = raw;
    DATA_ARR.forEach(function (n) { if (o.d[n] && window[n]) { window[n].length = 0; o.d[n].forEach(function (x) { window[n].push(x); }); } });
    DATA_OBJ.forEach(function (n) { var t = window[n]; if (o.d[n] && t) { Object.keys(t).forEach(function (k) { delete t[k]; }); Object.assign(t, o.d[n]); } });
    var u = JSON.parse(localStorage.getItem(UKEY) || '{}');
    UI_KEYS.forEach(function (k) { if (u[k] !== undefined && u[k] !== null) S[k] = u[k]; });
    S.menu = false; S._sc = false; if (u.modal) S.modal = u.modal;
    return true;
  } catch (e) { return false; }
}
/* başka bir pencere/cihaz veriyi değiştirince (web ↔ telefon) bu istemci de güncellenir; ekran durumu korunur */
window.addEventListener('storage', function (e) {
  if (e.key !== PKEY || !e.newValue) return;
  try {
    var o = JSON.parse(e.newValue); if (o.v !== 4) return; window._lastData = e.newValue;
    DATA_ARR.forEach(function (n) { if (o.d[n] && window[n]) { window[n].length = 0; o.d[n].forEach(function (x) { window[n].push(x); }); } });
    DATA_OBJ.forEach(function (n) { var t = window[n]; if (o.d[n] && t) { Object.keys(t).forEach(function (k) { delete t[k]; }); Object.assign(t, o.d[n]); } });
    if (!S.modal) { render(); toast('Başka bir cihazda yapılan değişiklik eşitlendi.'); }
  } catch (x) { }
});
ACT.resetDemo = function () { window._noPersist = true; try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(PKEY) === 0) localStorage.removeItem(k); }); } catch (e) { } location.hash = ''; location.reload(); };
/* sihirbazda yazdıkça taslak kaydedilir */
document.addEventListener('input', function (e) { if (S.modal && S.modal.name === 'wiz' && e.target.id !== 'pq') { try { wizCollect(S.modal.data.key); } catch (x) { } persist(); } });

/* ---------- Toplu seçim ---------- */
S.sel = S.sel || {}; S._vis = {};
function selOf(t) { return S.sel[t] || {}; }
function selIds(t) { var vis = S._vis[t]; return Object.keys(selOf(t)).filter(function (k) { return !vis || vis.map(String).indexOf(k) >= 0; }); }
function selHead(t, ids) { var all = ids.length && ids.every(function (i) { return selOf(t)[i]; }); return '<input type="checkbox" class="selcb"' + (all ? ' checked' : '') + ' data-chg="selAll" data-t="' + t + '" data-ids="' + ids.join(',') + '" aria-label="Görünen tümünü seç">'; }
function selCell(t, id) { return '<input type="checkbox" class="selcb"' + (selOf(t)[id] ? ' checked' : '') + ' data-chg="selRow" data-t="' + t + '" data-id="' + id + '" aria-label="Satırı seç">'; }
function withSel(html, t, ids) {
  var i = -1;
  return html.replace(/<tr>/g, function () { if (i === -1) { i = 0; return '<tr><th>' + selHead(t, ids) + '</th>'; } var id = ids[i++]; return '<tr><td>' + selCell(t, id) + '</td>'; });
}
function bulkBar(t, actions, ids) {
  S._vis[t] = ids; var n = selIds(t).length; if (!n) return '<div class="small muted" style="margin-bottom:8px">Toplu işlem için satırları işaretle.</div>';
  return '<div class="bulkbar" role="toolbar"><b>' + n + ' seçili</b>' + actions.map(function (a) { return '<button class="btn sm ' + (a[2] || '') + '" data-act="bulk" data-t="' + t + '" data-a="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '<button class="btn sm soft" data-act="selClear" data-t="' + t + '">Seçimi temizle</button></div>';
}
ACT.selRow = function (d, el) { var s = S.sel[d.t] = S.sel[d.t] || {}; if (el.checked) s[d.id] = true; else delete s[d.id]; render(); };
ACT.selAll = function (d, el) { var s = S.sel[d.t] = S.sel[d.t] || {}; d.ids.split(',').forEach(function (i) { if (el.checked) s[i] = true; else delete s[i]; }); render(); };
ACT.selClear = function (d) { S.sel[d.t] = {}; render(); };
function selDone(t, msg, skipped, undo) {
  S.sel[t] = {}; render(); var m = msg + (skipped ? ' ' + skipped + ' kayıt uygun olmadığı için atlandı.' : '');
  if (undo) toastUndo(m, undo); else toast(m);
}
function downloadCsv(name, rows) {
  var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\n');
  var b = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- Toplu eylemler ---------- */
var BULK = {};
BULK['pay:remind'] = BULK['debt:remind'] = function (ids, t) {
  var ok = ids.filter(function (i) { var p = pay(i); return p.st === 'Ödeme bekleniyor' || p.st === 'Kısmi ödeme'; });
  if (!ok.length) { toast('Seçilenler arasında hatırlatma gönderilecek ödeme yok.'); return; }
  selDone(t, ok.length + ' ödeme hatırlatması WhatsApp ile gönderildi.', ids.length - ok.length);
};
BULK['pay:approve'] = function (ids) {
  var ok = ids.filter(function (i) { var p = pay(i); return p.st === 'Ödeme kontrol ediliyor' && !p.mismatch; }), skip = ids.length - ok.length;
  if (!ok.length) { toast('Onaylanabilir ödeme yok. Tutarı uyuşmayan veya kontrol aşamasında olmayan ödemeler toplu onaylanamaz.'); return; }
  var tot = 0, im = ok.map(function (i) { var p = pay(i), pk = PACKAGES.filter(function (x) { return x.name === p.pkg; })[0]; tot += p.paid; return p.id + ' · ' + p.payer + ' · ' + money(p.paid) + (pk && pk.lessons ? ' · +' + pk.lessons + ' ders hakkı' : ''); });
  if (skip) im.push('▲ ' + skip + ' kayıt atlanacak (tutar uyuşmazlığı veya uygun durumda değil)');
  confirmImpact({ title: ok.length + ' ödemeyi onayla', lead: 'Toplam ' + money(tot) + ' onaylanacak, haklar tanımlanacak ve kullanıcılara bildirim gidecek.', impact: im, count: ok.length, okLabel: ok.length + ' ödemeyi onayla', act: 'bulkPayDo', d: { ids: ok.join(','), skip: skip } });
};
ACT.bulkPayDo = function (d) { d.ids.split(',').forEach(function (i) { var p = pay(i); p.st = 'Başarılı'; grantPackage(p.s, p.pkg); }); audit('Toplu ödeme onayı: ' + d.ids.split(',').length + ' kayıt'); selDone('pay', d.ids.split(',').length + ' ödeme onaylandı, haklar tanımlandı.', +d.skip); };
BULK['pay:export'] = function (ids) { downloadCsv('odemeler.csv', [['No', 'Ödeyen', 'Paket', 'Tutar', 'Ödenen', 'Yöntem', 'Tarih', 'Durum']].concat(ids.map(function (i) { var p = pay(i); return [p.id, p.payer, p.pkg, p.amt, p.paid, p.m, p.d, p.st]; }))); toast(ids.length + ' ödeme CSV olarak indirildi.'); };
BULK['bk:approve'] = function (ids) {
  var ok = ids.filter(function (i) { return bk(i).st === 'Onay bekliyor'; }); if (!ok.length) { toast('Seçilenler arasında onay bekleyen randevu yok.'); return; }
  ok.forEach(function (i) { bk(i).st = 'Onaylandı'; }); audit('Toplu randevu onayı: ' + ok.length);
  selDone('bk', ok.length + ' randevu onaylandı, öğrenci ve öğretmenlere bildirim gitti.', ids.length - ok.length, function () { ok.forEach(function (i) { bk(i).st = 'Onay bekliyor'; }); });
};
BULK['bk:reject'] = function (ids) {
  var ok = ids.filter(function (i) { return bk(i).st === 'Onay bekliyor'; }); if (!ok.length) { toast('Reddedilebilecek bekleyen randevu yok.'); return; }
  confirmImpact({ title: ok.length + ' randevuyu reddet', impact: ok.map(function (i) { var b = bk(i); return ST(b.s).n + ' · ' + slotTitle(SL(b.slot)) + ' · kontenjan geri açılır'; }), count: ok.length, danger: true, reason: true, okLabel: 'Randevuları reddet', act: 'bulkBkRejectDo', d: { ids: ok.join(','), skip: ids.length - ok.length } });
};
ACT.bulkBkRejectDo = function (d) { d.ids.split(',').forEach(function (i) { var b = bk(i), s = SL(b.slot); b.st = 'İptal edildi'; s.count = Math.max(0, s.count - 1); s.roster = s.roster.filter(function (x) { return x !== b.s; }); }); audit('Toplu randevu reddi: ' + d.ids.split(',').length); selDone('bk', d.ids.split(',').length + ' randevu reddedildi, kontenjanlar açıldı.', +d.skip); };
BULK['bk:remind'] = function (ids) { var ok = ids.filter(function (i) { return bk(i).st === 'Onaylandı' && until(SL(bk(i).slot)) > 0; }); if (!ok.length) { toast('Hatırlatma gönderilecek yaklaşan onaylı randevu yok.'); return; } selDone('bk', ok.length + ' ders hatırlatması gönderildi.', ids.length - ok.length); };
BULK['stu:announce'] = function (ids) { S.annIds = ids; openModal('announce'); };
MODALS.announce = function () {
  var ids = S.annIds, g = 0; ids.forEach(function (i) { if (GD(ST(i).g)) g++; });
  return { html: '<h2>Toplu duyuru</h2><div class="note" style="margin-bottom:12px">Alıcılar: ' + ids.length + ' öğrenci' + (g ? ' + ' + g + ' veli' : '') + '. WhatsApp ana kanal, ulaşılamazsa e-posta yedek kanal.</div><div class="field"><label>Mesaj *</label><textarea class="in" id="an_m" rows="4">Merhaba, bu hafta Cumartesi 14:00\'te deneme sınavı yapılacaktır. Katılım için randevunu oluşturmayı unutma.</textarea></div><div class="row"><button class="btn soft" data-act="close">Vazgeç</button><button class="btn" data-act="annSend">' + (ids.length + g) + ' kişiye gönder</button></div>' };
};
ACT.annSend = function () { if (!val('an_m')) { toast('Mesaj boş olamaz.'); return; } var n = S.annIds.length; closeModal(); selDone('stu', n + ' öğrenciye ve velilerine duyuru gönderildi.', 0); };
BULK['stu:remindPay'] = function (ids) { var ok = ids.filter(function (i) { return stuDebt(i) > 0; }); if (!ok.length) { toast('Seçilen öğrencilerin bekleyen borcu yok.'); return; } selDone('stu', ok.length + ' öğrenci/veliye ödeme hatırlatması gönderildi.', ids.length - ok.length); };
BULK['stu:export'] = function (ids) { downloadCsv('ogrenciler.csv', [['Öğrenci', 'Yaş', 'Veli', 'Branş', 'Kalan hak', 'Durum']].concat(ids.map(function (i) { var s = ST(i), g = GD(s.g); return [s.n, s.age, g ? g.n : '', s.br, totalHak(i), s.st]; }))); toast(ids.length + ' öğrenci CSV olarak indirildi.'); };
BULK['ses:publish'] = function (ids) {
  var ok = ids.filter(function (i) { return SL(+i).status === 'draft'; }); if (!ok.length) { toast('Seçilenler arasında taslak ders yok.'); return; }
  ok.forEach(function (i) { SL(+i).status = 'open'; }); audit('Toplu ders yayını: ' + ok.length);
  selDone('ses', ok.length + ' ders rezervasyona açıldı.', ids.length - ok.length, function () { ok.forEach(function (i) { SL(+i).status = 'draft'; }); });
};
BULK['ses:notify'] = function (ids) { var n = 0, ok = ids.filter(function (i) { var s = SL(+i); if (s.status === 'cancelled' || s.status === 'done') return false; n += s.count; return true; }); if (!ok.length) { toast('Bildirim gönderilecek aktif ders yok.'); return; } selDone('ses', ok.length + ' dersin ' + n + ' öğrencisine hatırlatma gönderildi.', ids.length - ok.length); };
BULK['ses:cancel'] = function (ids) {
  var ok = ids.filter(function (i) { var st = SL(+i).status; return st === 'open' || st === 'draft'; }); if (!ok.length) { toast('İptal edilebilecek ders yok.'); return; }
  var tot = 0, im = ok.map(function (i) { var s = SL(+i); tot += s.count; return slotTitle(s) + ' · ' + slotWhen(s) + ' · ' + s.count + ' öğrenci, hak telafi olarak korunur'; });
  confirmImpact({ title: ok.length + ' dersi iptal et', lead: 'Toplam ' + tot + ' öğrenci ve velileri tek seferde bilgilendirilir.', impact: im, count: tot, danger: true, reason: true, okLabel: ok.length + ' dersi iptal et', act: 'bulkSesCancelDo', d: { ids: ok.join(','), skip: ids.length - ok.length } });
};
ACT.bulkSesCancelDo = function (d, a, b, reason) {
  d.ids.split(',').forEach(function (i) { var s = SL(+i); s.status = 'cancelled'; s.roster.forEach(function (id) { getW(id).mk.push({ n: 1, exp: '8 Oca 2027', why: 'Akademi iptali (' + s.course + ')' }); }); BOOKINGS.forEach(function (k) { if (k.slot === s.id && k.st !== 'Tamamlandı') k.st = 'Telafi bekliyor'; }); });
  audit('Toplu ders iptali: ' + d.ids.split(',').length + ' ders (' + reason + ')'); selDone('ses', d.ids.split(',').length + ' ders iptal edildi, öğrencilere telafi hakkı ve bildirim gitti.', +d.skip);
};
ACT.bulk = function (d) { var ids = selIds(d.t); if (!ids.length) { toast('Önce satırları seç.'); return; } var f = BULK[d.t + ':' + d.a]; if (f) f(ids, d.t); };
