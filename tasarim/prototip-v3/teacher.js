/* Öğretmen paneli (3.3, 7.9, 4.7) */
var TV = VIEWS.teacher, TID = 't1';
var LESSON_BASE = {
  'Üslü Sayılar': { topic: 'Üslü ifadeler: temel kurallar ve işlemler', goal: 'Çarpma, bölme, negatif ve sıfır üs kurallarını soru çözerek pekiştirmek.', level: '9. sınıf / TYT', prev: 'Önceki ders: Üslü ifadelerde tanım ve örnekler işlendi.', hw: 'Soru seti A: 1-10. sorular', mats: [{ t: 'Ders notları: Üslü Sayılar', k: 'PDF', src: 'Ortak havuz' }, { t: 'Konu anlatımı videosu (24 dk)', k: 'Video', src: 'Ortak havuz' }, { t: 'Soru seti A (20 soru)', k: 'Soru seti', src: 'Öğretmen yükledi' }] },
  'Matematik': { topic: 'Denklemler ve eşitsizlikler', goal: 'Birinci ve ikinci derece denklemleri çözme stratejileri.', level: 'TYT', prev: 'Önceki ders: Birinci derece denklemler tekrar edildi.', hw: 'Deneme kitabı s. 42-45', mats: [{ t: 'Denklemler özet kartı', k: 'PDF', src: 'Ortak havuz' }, { t: 'Çözümlü örnekler (15 soru)', k: 'Soru seti', src: 'Öğretmen yükledi' }] },
  'Fizik': { topic: 'Kuvvet ve hareket', goal: 'Newton yasalarını günlük hayat problemlerine uygulamak.', level: 'TYT / AYT', prev: 'Önceki ders: Hız ve ivme grafikleri.', hw: 'Problem föyü 3. bölüm', mats: [{ t: 'Newton yasaları sunumu', k: 'PDF', src: 'Ortak havuz' }] },
  'İngilizce': { topic: 'Conversation practice: past tenses', goal: 'Geçmiş zaman yapılarını konuşma pratiğiyle kullanmak.', level: 'B1', prev: 'Önceki ders: Present perfect vs past simple.', hw: '5 cümlelik günlük yazısı', mats: [{ t: 'Speaking cards', k: 'PDF', src: 'Ortak havuz' }] },
  'Kimya': { topic: 'Mol kavramı ve hesaplamalar', goal: 'Mol, kütle ve tanecik sayısı dönüşümlerini yapabilmek.', level: 'TYT / AYT', prev: 'Önceki ders: Atom kütlesi ve formül kütlesi.', hw: 'Mol problemleri föyü', mats: [{ t: 'Mol kavramı ders notu', k: 'PDF', src: 'Ortak havuz' }] },
  'Deneme Sınavı': { topic: 'Genel deneme sınavı (40 soru)', goal: 'Süre yönetimi ve çözüm sonrası hata analizi.', level: 'TYT', prev: 'Önceki deneme: ortalama 28 net.', hw: 'Yanlış soruların analizi', mats: [{ t: 'Deneme soru kitapçığı', k: 'PDF', src: 'Öğretmen yükledi' }] }
};
function lessonInfo(s) { var b = LESSON_BASE[s.course] || { topic: s.course, goal: '—', level: '—', prev: '', hw: '—', mats: [] }; return { dur: s.dur || 60, topic: b.topic, goal: b.goal, level: b.level, prev: b.prev, hw: b.hw, mats: b.mats.concat(s.extraMats || []) }; }
function mineToday() { return SLOTS.filter(function (s) { return s.t === TID && s.day === NOW.day && s.status !== 'cancelled' && s.status !== 'draft'; }).sort(function (a, b) { return a.hour - b.hour; }); }
ACT.enter = function (d) { var s = SL(+d.id); toast('Ders linki açılıyor: ' + (s.lm === 'ozel' ? s.link : T(s.t).room)); };
function tRow(s) {
  var inf = lessonInfo(s);
  return slotRow(s, tag(sessState(s)) + '<a class="btn sm soft" href="#teacher/ders/' + s.id + '">Detay</a><button class="btn sm"' + da({ act: 'enter', id: s.id }) + '>Derse gir</button>', inf.dur + ' dk · ' + inf.topic + ' · ' + s.count + ' öğrenci');
}

TV.ana = function () {
  var td = mineToday(), nxt = td.filter(function (s) { return s.status === 'open' && until(s) > -1; })[0], nf = nxt && lessonInfo(nxt);
  var wk = SLOTS.filter(function (s) { return s.t === TID && s.status === 'open'; }), done = SLOTS.filter(function (s) { return s.t === TID && s.status === 'done'; });
  var strip = DAYS.map(function (d, i) { var n = SLOTS.filter(function (s) { return s.t === TID && s.day === i && s.status !== 'cancelled'; }).length; return '<div class="tile soft" style="padding:10px;text-align:center' + (i === NOW.day ? ';outline:2px solid var(--ink)' : '') + '"><div class="small muted">' + d.split(' ')[0] + '</div><div style="font-size:22px;font-weight:700">' + n + '</div><div class="small">ders</div></div>'; }).join('');
  return ph('Merhaba, Ayşe', 'Salı 10 Kasım · bugün ' + td.length + ' dersin var', '<a class="btn" href="#teacher/bugun">Bugünkü derslerim</a>') +
    (nxt ? '<div class="tile dark" style="margin-bottom:14px"><div class="small" style="color:var(--chrome-muted)">Sıradaki ders · ' + untilText(nxt) + '</div><div style="font-size:26px;font-weight:700;margin:4px 0">' + hh(nxt.hour) + ' · ' + slotTitle(nxt) + '</div><div style="color:var(--chrome-soft)">' + nf.topic + ' · ' + nxt.count + ' öğrenci · ' + nf.mats.length + ' materyal</div><div class="acts" style="margin-top:12px"><button class="btn ghost"' + da({ act: 'enter', id: nxt.id }) + '>Derse gir</button><a class="btn soft" href="#teacher/ders/' + nxt.id + '">Ders detayı</a></div></div>' : empty('Bugün başka dersin yok', 'Haftalık programından yaklaşan derslerini görebilirsin.', '<a class="btn" href="#teacher/program">Programım</a>')) +
    '<div class="g21"><div class="tile"><h2>Bugünkü ders listesi</h2>' + (td.map(tRow).join('') || '<div class="muted">Bugün ders yok.</div>') + '</div><div class="stack"><div class="tile"><h2>Haftalık program özeti</h2><div class="g3" style="grid-template-columns:repeat(3,1fr);margin:0">' + strip + '</div><div class="small muted" style="margin-top:8px">Bu hafta ' + wk.length + ' ders</div></div><div class="tile"><h2>Son tamamlanan dersler</h2>' + (done.map(function (s) { return slotRow(s, tag('Tamamlandı')); }).join('') || '<div class="muted">Henüz yok.</div>') + '</div></div></div>' +
    '<div class="tile"><div class="row"><h2>Bildirimler</h2><a class="btn sm soft" href="#teacher/bildirimler">Tümü</a></div>' + INBOX.teacher.map(function (x) { return '<div class="li"><div><div class="t">' + x.t + '</div><div class="small muted">' + x.m + '</div></div><span class="small muted">' + x.d + '</span></div>'; }).join('') + '</div>';
};
function untilText(s) { var u = until(s); if (u <= 0) return 'Şimdi'; var h = Math.floor(u), m = Math.round((u - h) * 60); return h + ' sa ' + (m ? m + ' dk ' : '') + 'sonra'; }
TV.program = function () { return calendarPage(function (s) { return s.t === TID && s.status !== 'draft'; }, 'teacher', 'Ders Programım'); };
TV.bugun = function () {
  var td = mineToday();
  return ph('Bugünkü Derslerim', 'Salı 10 Kasım') + (td.length ? '<div class="tile">' + td.map(tRow).join('') + '</div>' : empty('Bugün planlanmış dersin yok', 'Haftalık programına bakabilirsin.', '<a class="btn" href="#teacher/program">Ders programım</a>')) + '<div class="note" style="margin-top:12px">Müsaitlik saatleri ve program yönetim tarafından planlanır. Değişiklik için yönetimle iletişime geç.</div>';
};
TV.gecmis = function () {
  var l = SLOTS.filter(function (s) { return s.t === TID && (s.status === 'done' || s.status === 'cancelled'); });
  return ph('Geçmiş Derslerim', l.length + ' kayıt') + (l.length ? '<div class="tile">' + l.map(function (s) { return slotRow(s, tag(sessState(s)), s.count + ' öğrenci'); }).join('') + '</div>' : empty('Geçmiş ders yok', 'Tamamladığın dersler burada listelenir.'));
};
TV.bildirimler = function () { return notifCenter('teacher'); };
TV.profil = function () {
  return ph('Profilim') + '<div class="g2"><div class="tile"><h2>Ayşe H.</h2><div class="kv"><span>Branşlar (yönetim atar)</span><span>' + T(TID).br.join(', ') + '</span></div><div class="kv"><span>Telefon</span><span>' + T(TID).tel + '</span></div><div class="kv"><span>Sabit ders linki</span><span>' + T(TID).room + '</span></div><div class="kv"><span>Müsaitlik</span><span>Yönetim girer</span></div></div><div class="tile"><h2>Güvenlik</h2><button class="btn soft" data-act="toast" data-msg="Parola değiştirme (demo).">Parolayı değiştir</button> <button class="btn soft" data-act="toast" data-msg="WhatsApp kod doğrulaması açık.">WhatsApp kodu: açık</button></div></div>';
};

/* ---------- Ders detayı, yoklama, tamamlama ---------- */
TV.ders = function (id) {
  var s = SL(+id); if (!s) return empty('Ders bulunamadı', '', '<a class="btn" href="#teacher/bugun">Geri</a>');
  CRUMB = slotTitle(s); s.att = s.att || {}; var info = lessonInfo(s);
  function kv(k, v) { return '<div class="kv"><span>' + k + '</span><span>' + v + '</span></div>'; }
  var locked = s.status === 'done' || s.status === 'cancelled';
  var rows = s.roster.map(function (sid) { var cur = s.att[sid]; return '<div class="li"><div class="t">' + ST(sid).n + '</div><div class="row start" style="gap:6px;flex-wrap:wrap">' + ['Katıldı', 'Geç katıldı', 'Katılmadı'].map(function (v) { return '<button class="btn sm ' + (cur === v ? '' : 'soft') + '"' + (locked ? ' disabled' : '') + da({ act: 'att', id: s.id, sid: sid, v: v }) + '>' + (cur === v ? '✔ ' : '') + v + '</button>'; }).join('') + '</div></div>'; }).join('');
  var more = s.count > s.roster.length ? '<div class="small muted" style="margin-top:6px">+' + (s.count - s.roster.length) + ' öğrenci daha (demo listesi kısaltıldı)</div>' : '';
  var banner = minGap(s) ? '<div class="note" style="margin-bottom:12px">▲ Min ' + s.min + ' öğrenci sağlanamazsa dersten ' + SETTINGS.minCheckH + ' saat önce ders otomatik iptal olur. Şu an ' + s.count + ' kişi var.</div>' : '';
  return ph(slotTitle(s), slotWhen(s) + ' · ' + T(s.t).n, '<a class="btn ghost" href="#teacher/bugun">‹ Geri</a>' + tag(sessState(s)) + (locked ? '' : '<button class="btn"' + da({ act: 'enter', id: s.id }) + '>Derse gir</button>')) + banner +
    '<div class="g2"><div class="tile"><h2>Ders bilgileri</h2>' + kv('Süre', info.dur + ' dk · ' + hh(s.hour) + ' - ' + endTime(s)) + kv('Konu', info.topic) + kv('Kazanım / hedef', info.goal) + kv('Seviye', info.level) + kv('Ders türü', s.type === 'grup' ? 'Grup · ' + s.count + '/' + s.max + ' (min ' + s.min + ')' : 'Bireysel') + kv('Ders linki', s.lm === 'ozel' ? s.link + ' (derse özel)' : T(s.t).room + ' (sabit oda)') + '</div>' +
    '<div class="tile"><div class="row"><h2>Ders içeriği</h2><span class="badge b-soft">' + info.mats.length + ' materyal</span></div>' + info.mats.map(function (m) { return '<div class="li"><div><div class="t">' + m.t + '</div><div class="small muted">' + m.src + '</div></div>' + bd(m.k, 'info') + '</div>'; }).join('') + '<div class="row start" style="margin-top:10px;gap:6px"><button class="btn sm soft"' + da({ act: 'poolMat', id: s.id }) + '>+ Havuzdan ekle</button><button class="btn sm soft"' + da({ act: 'addMat', id: s.id }) + '>+ Dosya yükle</button></div><div class="note" style="margin-top:12px"><b>Ödev:</b> ' + info.hw + '</div><div class="small muted" style="margin-top:8px">' + info.prev + '</div></div></div>' +
    '<div class="g21"><div class="stack"><div class="tile"><h2>Yoklama</h2>' + (rows || '<div class="muted">Kayıtlı öğrenci yok.</div>') + more + '</div><div class="tile"><h3>Ders notum</h3><textarea class="in" id="tn" rows="3">' + (s.note || '') + '</textarea><button class="btn sm soft" style="margin-top:8px"' + da({ act: 'saveNote', id: s.id }) + '>Notu kaydet</button></div></div>' +
    '<div class="stack"><div class="tile p1"><h3>Dersi tamamla</h3><div class="small" style="margin-bottom:10px">Katılım bilgileri girilmeden tamamlama onayı verilmez. Devamsızlar için veliye WhatsApp bildirimi gider.</div>' + (locked ? tag(sessState(s)) : '<button class="btn block"' + da({ act: 'finish', id: s.id }) + '>Dersi tamamla</button><button class="btn bad block" style="margin-top:8px"' + da({ act: 'cantTeach', id: s.id }) + '>Dersi yapamadım</button>') + '</div></div></div>';
};
ACT.poolMat = function (d) { var s = SL(+d.id); (s.extraMats = s.extraMats || []).push({ t: 'Havuzdan: Karma soru seti', k: 'Soru seti', src: 'Ortak havuz' }); render(); toast('Materyal derse eklendi.'); };
ACT.addMat = function (d) { var s = SL(+d.id); (s.extraMats = s.extraMats || []).push({ t: 'Ek materyal.pdf', k: 'PDF', src: 'Öğretmen yükledi' }); render(); toast('Dosya yüklendi ve derse eklendi (demo).'); };
ACT.saveNote = function (d) { SL(+d.id).note = val('tn'); toast('Not kaydedildi.'); };
ACT.att = function (d) { SL(+d.id).att[d.sid] = d.v; render(); };
ACT.finish = function (d) {
  var s = SL(+d.id), miss = s.roster.filter(function (x) { return !s.att[x]; });
  if (miss.length) { toast('Katılım eksik: ' + miss.map(function (x) { return ST(x).n; }).join(', ') + ' için durum seçmeden dersi tamamlayamazsın.'); return; }
  var im = s.roster.map(function (x) { return ST(x).n + ': ' + s.att[x] + (s.att[x] === 'Katılmadı' ? ' · veliye devamsızlık bildirimi' : ''); }); if (s.count > s.roster.length) im.push('+' + (s.count - s.roster.length) + ' öğrenci (demo listesi dışında)');
  confirmImpact({ title: 'Dersi tamamla', lead: 'Katılım bilgilerini kontrol et. Onaylayınca ders kapanır.', impact: im, count: s.count, okLabel: 'Dersi tamamla', act: 'finishDo', d: { id: s.id } });
};
ACT.finishDo = function (d) { var s = SL(+d.id); s.status = 'done'; BOOKINGS.forEach(function (b) { if (b.slot === s.id && s.att[b.s]) b.st = s.att[b.s] === 'Katılmadı' ? 'Katılmadı' : 'Tamamlandı'; }); render(); toast('Ders tamamlandı. Yönetim, öğrenci ve veli ekranları güncellendi.'); };
ACT.cantTeach = function (d) {
  var s = SL(+d.id); confirmImpact({ title: 'Dersi yapamadım', lead: 'Ders yönetime bildirilir. Haklar öğrenci aleyhine kaybedilmez.', impact: s.roster.map(function (x) { return ST(x).n + ': telafi hakkı tanımlanır, bildirim gider'; }), count: s.count, danger: true, reason: true, okLabel: 'Yapılamadı olarak bildir', act: 'cantDo', d: { id: s.id } });
};
ACT.cantDo = function (d, a, b, reason) { var s = SL(+d.id); s.status = 'cancelled'; s.roster.forEach(function (x) { getW(x).mk.push({ n: 1, exp: '8 Oca 2027', why: 'Öğretmen yapamadı (' + s.course + ')' }); }); BOOKINGS.forEach(function (k) { if (k.slot === s.id) k.st = 'Telafi bekliyor'; }); audit('Öğretmen dersi yapamadı: ' + slotTitle(s) + ' (' + reason + ')', 'Ayşe H.'); render(); toast('Ders yapılamadı olarak bildirildi. Öğrencilere telafi hakkı verildi.'); };
