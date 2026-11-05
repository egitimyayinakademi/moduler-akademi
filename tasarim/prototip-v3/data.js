/* Sahte veri (v3): Master Plan V3 terimleriyle. Sadece prototip içindir. */
var NOW = { day: 1, hour: 9.5 };                       // Salı 10 Kasım 2026, 09:30
var DAYS = ['Pzt 9', 'Sal 10', 'Çar 11', 'Per 12', 'Cum 13', 'Cmt 14'];
var DAYFULL = ['Pazartesi 9 Kas', 'Salı 10 Kas', 'Çarşamba 11 Kas', 'Perşembe 12 Kas', 'Cuma 13 Kas', 'Cumartesi 14 Kas'];
var HOURS = []; for (var _h = 8; _h <= 23; _h++) HOURS.push(_h);   // 08:00 - 00:00

var TEACHERS = [
  { id: 't1', n: 'Ayşe H.', full: 'Ayşe Hoca', br: ['Matematik', 'Üslü Sayılar'], room: 'meet.google.com/ayse-sabit-oda', tel: '0532 111 00 01', st: 'Aktif' },
  { id: 't2', n: 'Can T.', full: 'Can Tekin', br: ['Fizik'], room: 'zoom.us/j/84000111', tel: '0532 111 00 02', st: 'Aktif' },
  { id: 't3', n: 'Mert K.', full: 'Mert Kaya', br: ['İngilizce'], room: 'meet.google.com/mert-sabit-oda', tel: '0532 111 00 03', st: 'Aktif' },
  { id: 't4', n: 'Elif D.', full: 'Elif Demir', br: ['Kimya', 'Deneme Sınavı'], room: 'zoom.us/j/84000444', tel: '0532 111 00 04', st: 'Aktif' }
];
var STUDENTS = [
  { id: 's1', n: 'Elif Y.', age: 20, g: null, br: 'Matematik', joined: '12 Eki 2026', st: 'Aktif' },
  { id: 's2', n: 'Kerem A.', age: 15, g: 'g1', br: 'Matematik', joined: '20 Eki 2026', st: 'Aktif' },
  { id: 's3', n: 'Deniz K.', age: 19, g: null, br: 'Matematik, Fizik', joined: '5 Eki 2026', st: 'Aktif' },
  { id: 's4', n: 'Mina T.', age: 16, g: 'g2', g2: 'g4', br: 'Fizik, Kimya', joined: '8 Eki 2026', st: 'Aktif' },
  { id: 's5', n: 'Ali R.', age: 22, g: null, br: 'İngilizce', joined: '1 Eki 2026', st: 'Aktif' },
  { id: 's6', n: 'Zeynep S.', age: 17, g: 'g3', br: 'Matematik', joined: '28 Eki 2026', st: 'Aktif' },
  { id: 's7', n: 'Burak D.', age: 21, g: null, br: 'Fizik', joined: '2 Kas 2026', st: 'Aktif' },
  { id: 's8', n: 'Ece M.', age: 18, g: null, br: 'Kimya', joined: '9 Kas 2026', st: 'Profil eksik' },
  { id: 's9', n: 'Defne A.', age: 12, g: 'g1', br: 'İngilizce', joined: '3 Kas 2026', st: 'Aktif' }
];
var GUARDIANS = [
  { id: 'g1', n: 'Selin A.', kids: ['s2', 's9'], wa: true, tel: '0533 222 00 01' },
  { id: 'g2', n: 'Oya T.', kids: ['s4'], wa: true, tel: '0533 222 00 02' },
  { id: 'g3', n: 'Hakan S.', kids: ['s6'], wa: false, tel: '0533 222 00 03' },
  { id: 'g4', n: 'Kemal T.', kids: ['s4'], wa: true, tel: '0533 222 00 04', rel: 'Baba', second: true }
];
var STAFF = [
  { n: 'Mehmet B.', role: 'Süper yönetici' }, { n: 'Nur A.', role: 'Yönetici' }, { n: 'Zeynep Ö.', role: 'Finans' },
  { n: 'Ahmet K.', role: 'Planlama' }, { n: 'Seda P.', role: 'Destek' }
];
var COURSES = ['Matematik', 'Üslü Sayılar', 'Fizik', 'İngilizce', 'Kimya', 'Deneme Sınavı'];
var BRANCHES = ['Tümü', 'Matematik', 'Fizik', 'İngilizce', 'Kimya'];

var SLOTS = [
  { id: 1, course: 'Matematik', br: 'Matematik', t: 't1', day: 0, hour: 10, type: 'grup', min: 5, max: 8, count: 8, roster: ['s3', 's5'], status: 'done', lm: 'sabit' },
  { id: 2, course: 'İngilizce', br: 'İngilizce', t: 't3', day: 2, hour: 10, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s5'], status: 'open', lm: 'sabit' },
  { id: 3, course: 'Fizik', br: 'Fizik', t: 't2', day: 4, hour: 10, type: 'grup', min: 5, max: 8, count: 7, roster: ['s7'], status: 'open', lm: 'sabit' },
  { id: 4, course: 'Üslü Sayılar', br: 'Matematik', t: 't1', day: 1, hour: 12, type: 'grup', min: 5, max: 8, count: 3, roster: ['s1', 's2', 's6'], status: 'open', lm: 'ozel', link: 'meet.google.com/uslu-sayilar-12' },
  { id: 5, course: 'Kimya', br: 'Kimya', t: 't4', day: 3, hour: 12, type: 'grup', min: 5, max: 8, count: 6, roster: ['s1', 's4'], status: 'open', lm: 'sabit' },
  { id: 6, course: 'Matematik', br: 'Matematik', t: 't1', day: 0, hour: 14, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s1'], status: 'done', lm: 'sabit' },
  { id: 7, course: 'Fizik', br: 'Fizik', t: 't2', day: 2, hour: 14, type: 'grup', min: 5, max: 8, count: 2, roster: ['s3'], status: 'cancelled', lm: 'sabit' },
  { id: 8, course: 'İngilizce', br: 'İngilizce', t: 't3', day: 3, hour: 14, type: 'grup', min: 5, max: 8, count: 5, roster: ['s5', 's8', 's9'], status: 'open', lm: 'sabit' },
  { id: 9, course: 'Deneme Sınavı', br: 'Matematik', t: 't4', day: 5, hour: 14, type: 'grup', min: 5, max: 8, count: 8, roster: ['s3'], status: 'open', lm: 'ozel', link: 'zoom.us/j/84000999' },
  { id: 10, course: 'Fizik', br: 'Fizik', t: 't2', day: 1, hour: 16, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s4'], status: 'open', lm: 'sabit' },
  { id: 11, course: 'Matematik', br: 'Matematik', t: 't1', day: 4, hour: 16, type: 'grup', min: 5, max: 8, count: 4, roster: ['s1', 's3'], status: 'open', lm: 'sabit' },
  { id: 12, course: 'Matematik', br: 'Matematik', t: 't1', day: 1, hour: 14, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s2'], status: 'open', lm: 'sabit' },
  { id: 13, course: 'Matematik', br: 'Matematik', t: 't1', day: 1, hour: 16, type: 'grup', min: 5, max: 8, count: 6, roster: ['s3', 's5', 's7'], status: 'open', lm: 'sabit' },
  { id: 14, course: 'Kimya', br: 'Kimya', t: 't4', day: 0, hour: 9, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s8'], status: 'done', lm: 'sabit' },
  { id: 15, course: 'Matematik', br: 'Matematik', t: 't1', day: 2, hour: 18, type: 'grup', min: 5, max: 8, count: 7, roster: ['s3', 's7'], status: 'open', lm: 'sabit' },
  { id: 16, course: 'Fizik', br: 'Fizik', t: 't2', day: 4, hour: 19, type: 'grup', min: 5, max: 8, count: 3, roster: ['s5'], status: 'open', lm: 'sabit' },
  { id: 17, course: 'İngilizce', br: 'İngilizce', t: 't3', day: 3, hour: 20, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s1'], status: 'open', lm: 'sabit' },
  { id: 18, course: 'Deneme Sınavı', br: 'Matematik', t: 't4', day: 5, hour: 21, type: 'grup', min: 5, max: 8, count: 6, roster: ['s7'], status: 'open', lm: 'ozel', link: 'zoom.us/j/84000888' },
  { id: 19, course: 'İngilizce', br: 'İngilizce', t: 't3', day: 3, hour: 16, type: 'grup', min: 3, max: 6, count: 2, roster: ['s9'], status: 'draft', lm: 'sabit' },
  { id: 20, course: 'Matematik', br: 'Matematik', t: 't1', day: 3, hour: 10, type: 'grup', min: 3, max: 6, count: 4, roster: ['s6'], status: 'open', lm: 'sabit', moved: true }
];

var BOOKINGS = [
  { id: 1040, s: 's3', slot: 7, src: 'Hak', st: 'İptal edildi' },
  { id: 1041, s: 's8', slot: 14, src: 'Hak', st: 'Tamamlandı' },
  { id: 1042, s: 's1', slot: 4, src: 'Hak', st: 'Onaylandı' }, { id: 1043, s: 's2', slot: 4, src: 'Hak', st: 'Onaylandı' },
  { id: 1044, s: 's6', slot: 4, src: 'iyzico', st: 'Onaylandı' }, { id: 1045, s: 's1', slot: 5, src: 'Hak', st: 'Onaylandı' },
  { id: 1046, s: 's1', slot: 11, src: 'Hak', st: 'Onaylandı' }, { id: 1047, s: 's5', slot: 8, src: 'Havale', st: 'Onay bekliyor' },
  { id: 1048, s: 's7', slot: 3, src: 'Havale', st: 'Onay bekliyor' }, { id: 1049, s: 's4', slot: 10, src: 'iyzico', st: 'Onaylandı' },
  { id: 1038, s: 's1', slot: 6, src: 'Hak', st: 'Tamamlandı' }, { id: 1037, s: 's3', slot: 1, src: 'Hak', st: 'Tamamlandı' },
  { id: 1036, s: 's6', slot: 20, src: 'Hak', st: 'Telafi bekliyor' }
];

var PACKAGES = [
  { id: 'p1', name: '5 saatlik Üslü Sayılar', kind: 'Konu paketi', lessons: 5, dur: 60, days: 60, price: 1250, type: 'Grup', course: 'Üslü Sayılar', on: true, rule: 'Yalnızca Üslü Sayılar grup derslerinde kullanılır.' },
  { id: 'p2', name: '20 derslik Matematik', kind: 'Ders sayılı', lessons: 20, dur: 60, days: 120, price: 4000, type: 'Grup', course: 'Matematik', on: true, rule: 'Matematik grup derslerinde geçerlidir.' },
  { id: 'p3', name: 'Aylık Sınırsız Grup', kind: 'Aylık', lessons: 0, dur: 60, days: 30, price: 3200, type: 'Grup', course: 'Tüm branşlar', on: true, rule: 'Tüm branşlarda grup dersleri, 30 gün.' },
  { id: 'p4', name: 'Tek ders (Bireysel)', kind: 'Tek ders', lessons: 1, dur: 60, days: 30, price: 400, type: 'Bireysel', course: 'Tüm branşlar', on: true, rule: 'Bir bireysel ders hakkı.' },
  { id: 'p5', name: 'Sezonluk YKS Paketi', kind: 'Sezonluk', lessons: 80, dur: 60, days: 240, price: 12000, type: 'Grup + Bireysel', course: 'Tüm branşlar', on: false, rule: 'Kampanya: erken kayıtta %10 indirim.' }
];

var WALLET = {
  s1: { pk: [{ name: '20 derslik Matematik', left: 7, total: 20, exp: '30 Ara 2026', unit: 200, from: '2 Kas 2026', st: 'Kullanımda' }], mk: [{ n: 1, exp: '8 Oca 2027', why: 'Ders iptali (Can T., 4 Kas)' }] },
  s2: { pk: [{ name: '5 saatlik Üslü Sayılar', left: 3, total: 5, exp: '3 Oca 2027', unit: 250, from: '1 Kas 2026', st: 'Kullanımda' }], mk: [] },
  s9: { pk: [{ name: '5 saatlik İngilizce', left: 4, total: 5, exp: '10 Oca 2027', unit: 250, from: '3 Kas 2026', st: 'Kullanımda' }], mk: [] }
};
function getW(sid) { if (!WALLET[sid]) WALLET[sid] = { pk: [], mk: [] }; return WALLET[sid]; }
function totalHak(sid) { var w = getW(sid), n = 0; w.pk.forEach(function (p) { n += p.left; }); w.mk.forEach(function (m) { n += m.n; }); return n; }

var LEDGER = {
  s1: [
    { d: '2 Kas', t: 'Hak verildi', desc: '20 derslik Matematik (iyzico, P-301)', n: '+20' },
    { d: '4 Kas', t: 'Telafi', desc: 'Fizik grubu iptal edildi (Can T.)', n: '+1' },
    { d: '9 Kas', t: 'Hak kullanıldı', desc: 'Matematik Bireysel · Pzt 9 Kas', n: '−1' },
    { d: '9 Kas', t: 'Hak kullanıldı', desc: 'Üslü Sayılar · Sal 10 Kas', n: '−1' },
    { d: '9 Kas', t: 'Hak kullanıldı', desc: 'Kimya · Per 12 Kas', n: '−1' }
  ],
  s2: [
    { d: '1 Kas', t: 'Hak verildi', desc: '5 saatlik Üslü Sayılar (iyzico, P-298)', n: '+5' },
    { d: '5 Kas', t: 'Hak kullanıldı', desc: 'Matematik Bireysel · 5 Kas', n: '−1' },
    { d: '8 Kas', t: 'Hak kullanıldı', desc: 'Üslü Sayılar · 8 Kas', n: '−1' }
  ]
};

var PAYMENTS = [
  { id: 'P-301', s: 's1', payer: 'Elif Y.', pkg: '20 derslik Matematik', amt: 4000, paid: 4000, m: 'iyzico', st: 'Başarılı', d: '2 Kas' },
  { id: 'P-302', s: 's5', payer: 'Ali R.', pkg: '5 saatlik Üslü Sayılar', amt: 1250, paid: 1250, m: 'Havale/EFT', st: 'Ödeme kontrol ediliyor', d: '9 Kas', rec: 'dekont-ali.pdf' },
  { id: 'P-303', s: 's3', payer: 'Deniz K.', pkg: 'Aylık Sınırsız Grup', amt: 3200, paid: 3200, m: 'iyzico', st: 'Başarılı', d: '3 Kas' },
  { id: 'P-304', s: 's4', payer: 'Oya T. (Veli)', pkg: '20 derslik Fizik', amt: 3600, paid: 0, m: 'Havale/EFT', st: 'Ödeme bekleniyor', d: '27 Eki', overdue: true },
  { id: 'P-305', s: 's7', payer: 'Burak D.', pkg: 'Tek ders (Bireysel)', amt: 400, paid: 400, m: 'iyzico', st: 'İade bekliyor', d: '8 Kas' },
  { id: 'P-306', s: 's8', payer: 'Ece M.', pkg: '20 derslik Matematik', amt: 4000, paid: 3000, m: 'Havale/EFT', st: 'Ödeme kontrol ediliyor', d: '10 Kas', rec: 'dekont-ece.pdf', mismatch: true },
  { id: 'P-298', s: 's2', payer: 'Selin A. (Veli)', pkg: '5 saatlik Üslü Sayılar', amt: 1250, paid: 1250, m: 'iyzico', st: 'Başarılı', d: '1 Kas' },
  { id: 'P-309', s: 's2', payer: 'Selin A. (Veli)', pkg: 'Aylık Sınırsız Grup', amt: 3200, paid: 0, m: '—', st: 'Ödeme bekleniyor', d: 'Son: 15 Kas' },
  { id: 'P-310', s: 's9', payer: 'Selin A. (Veli)', pkg: 'Tek ders (Bireysel)', amt: 400, paid: 400, m: 'iyzico', st: 'Başarısız', d: '9 Kas' }
];

var TICKETS = [
  { id: 'T-21', who: 'Selin A. (Veli)', cat: 'Ödeme', subj: 'Kartımdan çekim oldu ama hak görünmüyor', st: 'İncelemede', owner: 'Zeynep Ö.', d: '9 Kas', link: 'P-310' },
  { id: 'T-20', who: 'Ece M.', cat: 'Hesap', subj: 'Profilimi tamamlayamıyorum', st: 'Açık', owner: 'Seda P.', d: '10 Kas', link: '' },
  { id: 'T-19', who: 'Ali R.', cat: 'Ders', subj: 'Perşembe dersini saat 16:00\'ya alabilir miyiz?', st: 'Yönlendirildi', owner: 'Ahmet K.', d: '8 Kas', link: 'Ders #8' },
  { id: 'T-18', who: 'Oya T. (Veli)', cat: 'Teknik erişim', subj: 'Ders linki açılmıyor', st: 'Çözüldü', owner: 'Seda P.', d: '5 Kas', link: '' }
];

var TEMPLATES = [
  { id: 'randevu', name: 'Randevu onayı', on: true, meta: 'Onaylı', text: 'Merhaba Selin Hanım, Kerem için {ders} dersi {gün} {saat} saatine onaylandı. Ders linki: {link}' },
  { id: 'h24', name: 'Ders hatırlatma (24 saat önce)', on: true, meta: 'Onaylı', text: 'Hatırlatma: Kerem\'in {ders} dersi yarın {saat} saatinde.' },
  { id: 'h1', name: 'Ders hatırlatma (1 saat önce)', on: true, meta: 'Onaylı', text: 'Dersiniz 1 saat sonra başlıyor: {ders} · {saat}. Link: {link}' },
  { id: 'dev', name: 'Devamsızlık bildirimi', on: true, meta: 'Onaylı', text: 'Bilgilendirme: Kerem bugünkü {ders} dersine katılmadı. Telafi için akademiyle iletişime geçebilirsiniz.' },
  { id: 'odeme', name: 'Ödeme hatırlatma', on: true, meta: 'Meta onayında', text: 'Ödeme hatırlatması: {paket} için {tutar} ₺ ödemenin son tarihi {tarih}.' },
  { id: 'iptal', name: 'Ders iptali / telafi', on: true, meta: 'Onaylı', text: 'Üzgünüz, {ders} dersi yeterli katılımcı olmadığı için iptal edildi. Telafi hakkınız tanımlandı (60 gün geçerli).' }
];
var NOTIFS = [
  { d: '10 Kas 08:00', to: 'Selin A.', ev: 'Ders hatırlatma (24 saat)', ch: 'WhatsApp', st: 'Gönderildi' },
  { d: '10 Kas 07:55', to: 'Hakan S.', ev: 'Ders hatırlatma (24 saat)', ch: 'WhatsApp → E-posta', st: 'Yedek kanalla gönderildi' },
  { d: '9 Kas 18:20', to: 'Ali R.', ev: 'Ödeme hatırlatma', ch: 'WhatsApp', st: 'Gönderildi' },
  { d: '9 Kas 16:02', to: 'Oya T.', ev: 'Ödeme hatırlatma', ch: 'WhatsApp', st: 'Başarısız (numara geçersiz)' },
  { d: '8 Kas 10:00', to: 'Elif Y.', ev: 'Randevu onayı', ch: 'WhatsApp', st: 'Gönderildi' },
  { d: '4 Kas 11:30', to: 'Elif Y.', ev: 'Ders iptali / telafi', ch: 'WhatsApp', st: 'Gönderildi' }
];
/* Kullanıcıya görünen bildirim merkezi (rol bazlı) */
var INBOX = {
  student: [{ d: 'Bugün 08:00', k: 'Ders', t: 'Ders hatırlatma', m: 'Üslü Sayılar dersin bugün 12:00\'de. Ders detayını aç.', go: 'randevular', read: false }, { d: 'Dün 18:20', k: 'Paket', t: 'Telafi hakkı tanımlandı', m: 'Fizik grubu iptal edildiği için 1 telafi hakkın var (8 Oca 2027\'ye kadar).', go: 'paketler', read: false }, { d: '8 Kas', k: 'Randevu', t: 'Randevun onaylandı', m: 'Kimya · Per 12 Kas 12:00', go: 'randevular', read: true }],
  parent: [{ d: 'Bugün 08:00', k: 'Ders', t: 'Ders hatırlatma', m: 'Kerem\'in Üslü Sayılar dersi bugün 12:00\'de.', go: 'program', read: false }, { d: 'Dün', k: 'Ödeme', t: 'Ödeme bekleniyor', m: 'Aylık Sınırsız Grup · 3.200 ₺ · son tarih 15 Kas', go: 'odemeler', read: false }, { d: '3 Kas', k: 'Katılım', t: 'Katılım bilgisi', m: 'Kerem 3 Kas Üslü Sayılar dersine katılmadı.', go: 'katilim', read: true }],
  teacher: [{ d: 'Bugün 07:30', k: 'Ders', t: 'Bugünkü programın hazır', m: '3 dersin var. İlk ders 12:00.', go: 'bugun', read: false }, { d: 'Dün', k: 'Uyarı', t: 'Min katılımcı uyarısı', m: 'Üslü Sayılar (Sal 12:00) için 3/5 öğrenci var.', go: 'bugun', read: true }]
};

var SETTINGS = {
  cancelH: 6, minCheckH: 24, makeupD: 60, approval: 'otomatik', rem24: true, rem1: true, remPay: true,
  mods: { 'Kurs ve paket': true, 'Takvim ve canlı ders': true, 'Yoklama': true, 'Ödeme': true, 'WhatsApp bildirimleri': true, 'Destek talepleri': true, 'İçerik havuzu': false, 'Ödev': false, 'Sınav / Deneme': false, 'Mesajlaşma': false, 'Öğretmen hakedişi': false }
};

/* Master Plan Bölüm 14: açık ürün kararları (varsayılanlar önceki kararlardan) */
var DECISIONS = [
  ['14.1 Öğrenci ve veli', 'Öğrenci tek başına kayıt olabilecek mi?', 'Öneri: 18 yaş ve üstü evet, altı için veli bilgisi zorunlu.', 'Bekliyor'],
  ['14.1 Öğrenci ve veli', 'Reşit olmayan öğrencide veli bilgisi ne zaman zorunlu?', 'Kayıt sırasında zorunlu.', 'Karar verildi'],
  ['14.1 Öğrenci ve veli', '13 yaş altı çocuklar sistemi nasıl kullanacak?', 'Kendi girişi yok; yalnızca veli hesabından (ders bulma, randevu, iptal, ödeme, derse katılma). 13-17 yaş kendi hesabıyla, ödemeyi veli yapar.', 'Karar verildi'],
  ['14.1 Öğrenci ve veli', 'Bir öğrenciye birden fazla veli bağlanabilecek mi?', 'Varsayılan tek veli. Gerekli durumlarda (ayrı yaşayan aile, vasi) yönetim ikinci veli ekleyebilir; en fazla 2 veli, gerekçe zorunlu.', 'Karar verildi'],
  ['14.1 Öğrenci ve veli', 'Veli öğrenci adına randevu oluşturabilecek / iptal edebilecek mi?', '13 yaş altı çocuk adına evet (kendi girişi yok); 13+ öğrencide veli takip ve ödeme yapar, randevu/iptal yok.', 'Karar verildi'],
  ['14.2 Ders ve randevu', 'Öğrenci yalnızca açık derslerden mi seçim yapacak?', 'Evet, yönetim planladığı açık oturumlar.', 'Karar verildi'],
  ['14.2 Ders ve randevu', 'Yönetici öğrenci adına randevu oluşturabilecek mi?', 'Evet, denetim kaydıyla.', 'Karar verildi'],
  ['14.2 Ders ve randevu', 'Randevu otomatik mi kesinleşecek?', 'Ayarlardan otomatik/manuel seçilir.', 'Karar verildi'],
  ['14.2 Ders ve randevu', 'Grup dersinde minimum kontenjan sağlanmazsa ne olacak?', 'Dersten 24 saat önce otomatik iptal, telafi hakkı.', 'Karar verildi'],
  ['14.2 Ders ve randevu', 'Ders değişikliği için son süre / öğretmen değişikliğinde onay', 'Dersten 24 saat öncesine kadar yönetim değiştirir, sonrası istisna. Öğretmen değişikliğinde öğrenci bilgilendirilir, itirazda iptal/telafi hakkı.', 'Karar verildi'],
  ['14.3 Paket ve ödeme', 'Paket geçerlilik süresi nasıl hesaplanacak?', 'Ödeme onayı tarihinden itibaren.', 'Karar verildi'],
  ['14.3 Paket ve ödeme', 'Kullanılmayan haklar süre sonunda ne olacak?', 'Yanar. Dolmadan 7 ve 1 gün önce bildirim.', 'Karar verildi'],
  ['14.3 Paket ve ödeme', 'Birden fazla paket aynı ders için kullanılabilecek mi?', 'Evet, bitiş tarihi en yakın olandan düşülür.', 'Karar verildi'],
  ['14.3 Paket ve ödeme', 'Kısmi ödeme desteklenecek mi?', 'MVP: yok, hak tam ödemede tanımlanır. Taksit sonraki sürümde.', 'Karar verildi'],
  ['14.3 Paket ve ödeme', 'Manuel ödemede hak ne zaman tanımlanır?', 'Finans/yönetici onayından sonra.', 'Karar verildi'],
  ['14.3 Paket ve ödeme', 'İade nasıl hesaplanacak?', 'Kullanılmayan hak × ders başı değer (fiyat ÷ ders).', 'Karar verildi'],
  ['14.4 Ders ve katılım', 'Katılım hangi süre içinde girilmeli, girilmezse ders hangi durumda kalır?', 'Ders bitiminden 24 saat içinde; girilmezse yöneticiye uyarı, ders tamamlandı sayılmaz.', 'Karar verildi'],
  ['14.4 Ders ve katılım', 'Ders kaydı alınacak mı?', 'Evet: yalnızca yetkili öğretmen/yönetim; Zoom/Meet bulutunda; öğrenci kendi dersini izler; 30 gün sonra silinir; kayıt öncesi uyarı ve rıza.', 'Karar verildi'],
  ['14.4 Ders ve katılım', 'Öğretmen kaynaklı iptalde telafi mi iade mi?', 'Öğrenci seçer: iade, aktarım veya fark ödeyerek geçiş.', 'Karar verildi'],
  ['14.5 Görsel tasarım', 'Marka renkleri ve logo', 'Logo ve isim yok, geçici ad "Akademi". Mavi/indigo kullanılmaz (ürün sahibi onayladı), Bento paleti korunur.', 'Bekliyor'],
  ['14.5 Görsel tasarım', 'Koyu tema gerekli mi?', 'Evet, ilk sürümde: açık + mavisiz koyu palet, telefon ayarına göre otomatik, elle değiştirilebilir.', 'Karar verildi'],
  ['14.5 Görsel tasarım', 'Öğrenci ve veli paneli aynı görsel dilde mi?', 'Evet, aynı Bento dili.', 'Karar verildi'],
  ['14.5 Görsel tasarım', 'Mobilde alt navigasyon mu, açılır menü mü?', 'Öğrenci/öğretmen/veli: alt navigasyon. Yönetim: açılır menü.', 'Öneri uygulandı']
];

var REPORTS = [
  ['Günlük ders raporu', 'Dersler'], ['Haftalık ders raporu', 'Dersler'], ['Öğretmen ders yoğunluğu', 'Dersler'], ['Öğrenci katılım raporu', 'Öğrenci'],
  ['İptal ve devamsızlık raporu', 'Öğrenci'], ['Grup dersi doluluk raporu', 'Dersler'], ['Paket satış raporu', 'Finans'], ['Kalan hak raporu', 'Öğrenci'],
  ['Tahsilat raporu', 'Finans'], ['Bekleyen ödeme raporu', 'Finans'], ['İade raporu', 'Finans']
];

var LEVELS = ['yok', 'görüntüle', 'düzenle', 'tam'];
var ROLE_COLS = ['Süper yönetici', 'Yönetici', 'Finans', 'Planlama', 'Destek'];
var ROLE_ROWS = [
  ['Öğrenciler', ['tam', 'tam', 'görüntüle', 'görüntüle', 'düzenle']],
  ['Takvim ve planlama', ['tam', 'tam', 'görüntüle', 'tam', 'görüntüle']],
  ['Randevular', ['tam', 'tam', 'görüntüle', 'tam', 'düzenle']],
  ['Paketler ve ücretler', ['tam', 'tam', 'görüntüle', 'görüntüle', 'görüntüle']],
  ['Finans ve dekont onayı', ['tam', 'tam', 'tam', 'yok', 'görüntüle']],
  ['İade onayı', ['tam', 'düzenle', 'düzenle', 'yok', 'yok']],
  ['Hak düzeltme', ['tam', 'düzenle', 'yok', 'yok', 'yok']],
  ['Bildirimler', ['tam', 'tam', 'görüntüle', 'görüntüle', 'tam']],
  ['Destek talepleri', ['tam', 'tam', 'düzenle', 'düzenle', 'tam']],
  ['Ayarlar', ['tam', 'düzenle', 'yok', 'yok', 'yok']],
  ['Personel ve yetkiler', ['tam', 'yok', 'yok', 'yok', 'yok']]
];

/* Durum sözlüğü: etiket => [renk, simge]. Durum her zaman metin + simge ile gösterilir. */
var TAGS = {
  'Onay bekliyor': ['warn', '◔'], 'Onaylandı': ['ok', '✔'], 'İptal edildi': ['bad', '✖'], 'Tamamlandı': ['soft', '✔'], 'Katılmadı': ['bad', '✖'], 'Telafi bekliyor': ['info', '⟳'],
  'Taslak': ['soft', '✎'], 'Rezervasyona açık': ['info', '●'], 'Kesinleşti': ['ok', '✔'], 'Kontenjan doldu': ['warn', '■'], 'Devam ediyor': ['dark', '▶'], 'Planlama değişti': ['warn', '↻'],
  'Ödeme bekleniyor': ['warn', '◔'], 'Ödeme kontrol ediliyor': ['warn', '◐'], 'Başarılı': ['ok', '✔'], 'Başarısız': ['bad', '✖'], 'Kısmi ödeme': ['warn', '◑'], 'İade bekliyor': ['info', '⟲'], 'Kısmi iade': ['soft', '⟲'], 'Tam iade': ['soft', '⟲'], 'Reddedildi': ['bad', '✖'],
  'Aktif': ['ok', '●'], 'Henüz başlamadı': ['info', '◔'], 'Kullanımda': ['ok', '●'], 'Süresi doldu': ['soft', '◌'], 'Hakları tükendi': ['soft', '◌'], 'Askıya alındı': ['warn', '‖'], 'Pasif': ['soft', '○'], 'Profil eksik': ['warn', '▲'],
  'Açık': ['warn', '●'], 'İncelemede': ['info', '◔'], 'Yönlendirildi': ['info', '➜'], 'Çözüldü': ['ok', '✔'], 'Katıldı': ['ok', '✔'], 'Geç katıldı': ['warn', '◔'], 'Öğretmen tarafından yapılamadı': ['bad', '✖'], 'Öğrenci tarafından önceden iptal edildi': ['soft', '✖'], 'Akademi tarafından iptal edildi': ['bad', '✖'],
  'Karar verildi': ['ok', '✔'], 'Bekliyor': ['warn', '?'], 'Öneri uygulandı': ['info', '✔']
};
function tag(label) { var t = TAGS[label] || ['soft', '•']; return '<span class="badge b-' + t[0] + '">' + t[1] + ' ' + label + '</span>'; }

/* yardımcılar */
function T(id) { for (var i = 0; i < TEACHERS.length; i++) if (TEACHERS[i].id === id) return TEACHERS[i]; }
function ST(id) { for (var i = 0; i < STUDENTS.length; i++) if (STUDENTS[i].id === id) return STUDENTS[i]; }
function GD(id) { for (var i = 0; i < GUARDIANS.length; i++) if (GUARDIANS[i].id === id) return GUARDIANS[i]; }
function SL(id) { for (var i = 0; i < SLOTS.length; i++) if (SLOTS[i].id === id) return SLOTS[i]; }
function hh(h) { if (h >= 24) h -= 24; return (h < 10 ? '0' : '') + h + ':00'; }
function until(s) { return s.day * 24 + s.hour - (NOW.day * 24 + NOW.hour); }
function money(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₺'; }
function slotTitle(s) { return s.course + ' · ' + (s.type === 'grup' ? 'Grup' : 'Bireysel'); }
function endTime(s) { var m = s.hour * 60 + (s.dur || 60), h = Math.floor(m / 60) % 24, mm = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm; }
function slotWhen(s) { return DAYS[s.day] + ' Kas · ' + hh(s.hour) + ' - ' + endTime(s); }
function sessState(s) {
  if (s.status === 'draft') return 'Taslak';
  if (s.status === 'cancelled') return 'İptal edildi';
  if (s.status === 'done') return 'Tamamlandı';
  if (s.moved) return 'Planlama değişti';
  var u = until(s); if (u <= 0 && u > -1) return 'Devam ediyor';
  if (s.type === 'bireysel') return s.count >= 1 ? 'Kesinleşti' : 'Rezervasyona açık';
  if (s.count >= s.max) return 'Kontenjan doldu';
  return s.count >= s.min ? 'Kesinleşti' : 'Rezervasyona açık';
}
function evClass(s) {
  var st = sessState(s);
  return { 'Kesinleşti': s.type === 'bireysel' ? 'bi' : 'ok', 'Rezervasyona açık': 'warn', 'Kontenjan doldu': 'full', 'İptal edildi': 'bad', 'Tamamlandı': 'done', 'Taslak': 'draft', 'Devam ediyor': 'live', 'Planlama değişti': 'moved' }[st];
}
function minGap(s) { return s.type === 'grup' && (s.status === 'open') && s.count < s.min; }

/* ders süreleri ve tekrarlı seriler */
SLOTS.forEach(function (s) { if (!s.dur) s.dur = s.type === 'bireysel' ? 45 : 60; });
SL(9).dur = 90; SL(18).dur = 90; SL(4).series = 8; SL(11).series = 8; SL(13).series = 8; SL(15).series = 8;
LEDGER.s9 = [{ d: '3 Kas', t: 'Hak verildi', desc: '5 saatlik İngilizce (iyzico, veli: Selin A.)', n: '+5' }, { d: '6 Kas', t: 'Hak kullanıldı', desc: 'İngilizce Bireysel · 6 Kas', n: '−1' }];
BOOKINGS.push({ id: 1035, s: 's9', slot: 8, src: '5 saatlik İngilizce', st: 'Onaylandı' });
SLOTS.push({ id: 21, course: 'İngilizce', br: 'İngilizce', t: 't3', day: 4, hour: 15, dur: 60, type: 'grup', min: 3, max: 6, count: 2, roster: ['s5'], status: 'open', lm: 'sabit' });
