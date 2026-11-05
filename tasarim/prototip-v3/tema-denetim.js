/* Geliştirme aracı: tüm ekranları gezer, metin kontrastını (WCAG) ölçer. Tarayıcı konsolundan: temaDenetim('dark') */
function temaDenetim(theme) {
  localStorage.setItem('akademi_theme', theme); applyTheme();
  function parse(c) { var m = c.match(/[\d.]+/g); if (!m) return [0, 0, 0, 0]; return [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]]; }
  function lum(c) { var a = c.slice(0, 3).map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }
  function over(f, b) { var a = f[3]; return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a), 1]; }
  function bgOf(el) { var st = [], e = el; while (e) { var c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) { st.push(c); if (c[3] === 1) break; } e = e.parentElement; } var b = st.length && st[st.length - 1][3] === 1 ? st.pop() : parse(getComputedStyle(document.body).backgroundColor); while (st.length) b = over(st.pop(), b); return b; }
  function scan(tag) {
    var w = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      if (!n.nodeValue.trim()) continue; var el = n.parentElement, cs = getComputedStyle(el); if (el.closest('option,script,style') || cs.visibility === 'hidden' || !el.getClientRects().length || el.closest('[disabled],.pat,.muted-row,.off,.out,.done,.bad,.cal-done,.cal-bad,.empty')) continue;
      var bg = bgOf(el), fg = over(parse(cs.color), bg), op = 1, e = el; while (e) { op *= +getComputedStyle(e).opacity; e = e.parentElement; } fg = [fg[0] * op + bg[0] * (1 - op), fg[1] * op + bg[1] * (1 - op), fg[2] * op + bg[2] * (1 - op), 1];
      var l1 = lum(fg), l2 = lum(bg), r = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05), size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700, need = (size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5;
      if (r < need) { var k = (el.className || el.tagName) + '|' + r.toFixed(2); if (!seen[k]) { seen[k] = 1; low.push(tag + ' ' + String(el.className || el.tagName).slice(0, 22) + ' ' + r.toFixed(2) + ' "' + n.nodeValue.trim().slice(0, 18) + '"'); } }
    }
  }
  var low = [], seen = {}, count = 0, bad = [];
  function visit(role, staff, uid, pages) { S.role = role; S.staff = staff || 'Süper yönetici'; S.uid = uid || null; pages.forEach(function (pg) { try { S.modal = null; S.menu = false; location.hash = '#' + role + '/' + pg; render(); count++; if (/undefined|NaN|\[object/.test(document.getElementById('app').innerHTML)) bad.push(role + '/' + pg); if (document.documentElement.scrollWidth > window.innerWidth + 1) bad.push(role + '/' + pg + ' taşma'); scan(role + '/' + pg); } catch (e) { bad.push(role + '/' + pg + ' ERR ' + e.message); } }); }
  visit('student', null, 's1', ['ana', 'ders-bul', 'randevular', 'paketler', 'odemeler', 'gecmis', 'bildirimler', 'profil']);
  S.kid = 's9'; visit('parent', null, null, ['ana', 'ogrenciler', 'program', 'katilim', 'paketler', 'odemeler', 'bildirimler', 'profil']); S.kid = 's2'; visit('parent', null, null, ['ana', 'odemeler']);
  visit('teacher', null, null, ['ana', 'bugun', 'program', 'gecmis', 'profil', 'ders/13']);
  visit('admin', 'Süper yönetici', null, ['genel', 'takvim', 'dersler', 'randevular', 'ogrenciler', 'ogrenciler/s4', 'ogretmenler', 'ogretmenler/t1', 'veliler', 'kurslar', 'paketler', 'finans', 'finans/odemeler', 'finans/bekleyen', 'finans/borclar', 'finans/iadeler', 'finans/hesaplar', 'finans/raporlar', 'destek', 'bildirimler', 'raporlar', 'raporlar/6', 'personel', 'ayarlar']);
  ['Hafta', 'Ay', 'Gün'].forEach(function (v) { S.tab.calv = v; visit('admin', 'Süper yönetici', null, ['takvim']); });
  ['Modüller', 'Ürün kararları', 'Durum sözlüğü', 'Durum örnekleri', 'Genel kurallar'].forEach(function (t) { S.tab.ay = t; visit('admin', 'Süper yönetici', null, ['ayarlar']); });
  S.tab.pr = 'Yetki matrisi'; visit('admin', 'Süper yönetici', null, ['personel']);
  S.role = 'admin'; location.hash = '#admin/genel'; render(); ACT.newsession(); scan('sihirbaz'); closeModal();
  ACT.slot({ id: 4 }); scan('ders-sheet'); closeModal();
  return { tema: document.documentElement.getAttribute('data-theme'), genislik: window.innerWidth, ekran: count, sorun: bad, dusukKontrast: low };
}
