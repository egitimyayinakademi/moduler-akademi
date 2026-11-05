/* Sahte veri: sadece prototip içindir */
var NOW = { day: 1, hour: 9.5 };                       // Salı 10 Kasım 09:30
var DAYS = ['Pzt 9', 'Sal 10', 'Çar 11', 'Per 12', 'Cum 13', 'Cmt 14'];
var DAYFULL = ['Pazartesi 9 Kas', 'Salı 10 Kas', 'Çarşamba 11 Kas', 'Perşembe 12 Kas', 'Cuma 13 Kas', 'Cumartesi 14 Kas'];
var HOURS = []; for (var _h = 8; _h <= 23; _h++) HOURS.push(_h);   // 08:00 - 24:00 (00:00)

var TEACHERS = [
  { id: 't1', n: 'Ayşe H.', br: ['Matematik', 'Üslü Sayılar'], room: 'meet.google.com/ayse-sabit-oda', tel: '0532 111 00 01' },
  { id: 't2', n: 'Can T.', br: ['Fizik'], room: 'zoom.us/j/84000111', tel: '0532 111 00 02' },
  { id: 't3', n: 'Mert K.', br: ['İngilizce'], room: 'meet.google.com/mert-sabit-oda', tel: '0532 111 00 03' },
  { id: 't4', n: 'Elif D.', br: ['Kimya', 'Deneme Sınavı'], room: 'zoom.us/j/84000444', tel: '0532 111 00 04' }
];
var STUDENTS = [
  { id: 's1', n: 'Elif Y.', age: 20, g: null }, { id: 's2', n: 'Kerem A.', age: 15, g: 'g1' },
  { id: 's3', n: 'Deniz K.', age: 19, g: null }, { id: 's4', n: 'Mina T.', age: 16, g: 'g2' },
  { id: 's5', n: 'Ali R.', age: 22, g: null }, { id: 's6', n: 'Zeynep S.', age: 17, g: 'g3' },
  { id: 's7', n: 'Burak D.', age: 21, g: null }, { id: 's8', n: 'Ece M.', age: 18, g: null }
];
var GUARDIANS = [
  { id: 'g1', n: 'Selin A.', child: 's2', wa: true }, { id: 'g2', n: 'Oya T.', child: 's4', wa: true },
  { id: 'g3', n: 'Hakan S.', child: 's6', wa: false }
];
var STAFF = [
  { n: 'Mehmet B.', role: 'Süper yönetici' }, { n: 'Zeynep Ö.', role: 'Finans' },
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
  { id: 8, course: 'İngilizce', br: 'İngilizce', t: 't3', day: 3, hour: 14, type: 'grup', min: 5, max: 8, count: 5, roster: ['s5', 's8'], status: 'open', lm: 'sabit' },
  { id: 9, course: 'Deneme Sınavı', br: 'Matematik', t: 't4', day: 5, hour: 14, type: 'grup', min: 5, max: 8, count: 8, roster: ['s3'], status: 'open', lm: 'ozel', link: 'zoom.us/j/84000999' },
  { id: 10, course: 'Fizik', br: 'Fizik', t: 't2', day: 1, hour: 16, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s4'], status: 'open', lm: 'sabit' },
  { id: 11, course: 'Matematik', br: 'Matematik', t: 't1', day: 4, hour: 16, type: 'grup', min: 5, max: 8, count: 4, roster: ['s1', 's3'], status: 'open', lm: 'sabit' },
  { id: 12, course: 'Matematik', br: 'Matematik', t: 't1', day: 1, hour: 14, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s2'], status: 'open', lm: 'sabit' },
  { id: 13, course: 'Matematik', br: 'Matematik', t: 't1', day: 1, hour: 16, type: 'grup', min: 5, max: 8, count: 6, roster: ['s3', 's5', 's7'], status: 'open', lm: 'sabit' },
  { id: 14, course: 'Kimya', br: 'Kimya', t: 't4', day: 0, hour: 9, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s8'], status: 'done', lm: 'sabit' },
  { id: 15, course: 'Matematik', br: 'Matematik', t: 't1', day: 2, hour: 18, type: 'grup', min: 5, max: 8, count: 7, roster: ['s3', 's7'], status: 'open', lm: 'sabit' },
  { id: 16, course: 'Fizik', br: 'Fizik', t: 't2', day: 4, hour: 19, type: 'grup', min: 5, max: 8, count: 3, roster: ['s5'], status: 'open', lm: 'sabit' },
  { id: 17, course: 'İngilizce', br: 'İngilizce', t: 't3', day: 3, hour: 20, type: 'bireysel', min: 1, max: 1, count: 1, roster: ['s1'], status: 'open', lm: 'sabit' },
  { id: 18, course: 'Deneme Sınavı', br: 'Matematik', t: 't4', day: 5, hour: 21, type: 'grup', min: 5, max: 8, count: 6, roster: ['s7'], status: 'open', lm: 'ozel', link: 'zoom.us/j/84000888' }
];

var BOOKINGS = [
  { id: 1040, s: 's3', slot: 7, src: 'Hak', st: 'iptal' },
  { id: 1042, s: 's1', slot: 4, src: 'Hak', st: 'onaylı' }, { id: 1043, s: 's2', slot: 4, src: 'Hak', st: 'onaylı' },
  { id: 1044, s: 's6', slot: 4, src: 'iyzico', st: 'onaylı' }, { id: 1045, s: 's1', slot: 5, src: 'Hak', st: 'onaylı' },
  { id: 1046, s: 's1', slot: 11, src: 'Hak', st: 'onaylı' }, { id: 1047, s: 's5', slot: 8, src: 'Havale', st: 'bekliyor' },
  { id: 1048, s: 's7', slot: 3, src: 'Havale', st: 'bekliyor' }, { id: 1049, s: 's4', slot: 10, src: 'iyzico', st: 'onaylı' }
];

var PACKAGES = [
  { id: 'p1', name: '5 saatlik Üslü Sayılar', kind: 'Konu paketi', lessons: 5, days: 60, price: 1250, type: 'Grup', course: 'Üslü Sayılar', on: true },
  { id: 'p2', name: '20 derslik Matematik', kind: 'Ders sayılı', lessons: 20, days: 120, price: 4000, type: 'Grup', course: 'Matematik', on: true },
  { id: 'p3', name: 'Aylık Sınırsız Grup', kind: 'Aylık', lessons: 0, days: 30, price: 3200, type: 'Grup', course: 'Tüm branşlar', on: true },
  { id: 'p4', name: 'Tek ders (Bireysel)', kind: 'Tek ders', lessons: 1, days: 30, price: 400, type: 'Bireysel', course: 'Tüm branşlar', on: true },
  { id: 'p5', name: 'Sezonluk YKS Paketi', kind: 'Sezonluk', lessons: 80, days: 240, price: 12000, type: 'Grup + Bireysel', course: 'Tüm branşlar', on: false }
];

var WALLET = {
  s1: { pk: [{ name: '20 derslik Matematik', left: 7, total: 20, exp: '30 Ara 2026', unit: 200 }], mk: [{ n: 1, exp: '8 Oca 2027', why: 'Ders iptali (Can T., 4 Kas)' }] },
  s2: { pk: [{ name: '5 saatlik Üslü Sayılar', left: 3, total: 5, exp: '3 Oca 2027', unit: 250 }], mk: [] }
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
  { id: 'P-301', s: 's1', payer: 'Elif Y.', pkg: '20 derslik Matematik', amt: 4000, m: 'iyzico', st: 'Ödendi', d: '2 Kas' },
  { id: 'P-302', s: 's5', payer: 'Ali R.', pkg: '5 saatlik Üslü Sayılar', amt: 1250, m: 'Havale/EFT', st: 'Dekont bekliyor', d: '9 Kas' },
  { id: 'P-303', s: 's3', payer: 'Deniz K.', pkg: 'Aylık Sınırsız Grup', amt: 3200, m: 'iyzico', st: 'Ödendi', d: '3 Kas' },
  { id: 'P-304', s: 's4', payer: 'Oya T. (Veli)', pkg: '20 derslik Fizik', amt: 3600, m: 'Havale/EFT', st: 'Vadesi geçti', d: '27 Eki' },
  { id: 'P-305', s: 's7', payer: 'Burak D.', pkg: 'Tek ders (Bireysel)', amt: 400, m: 'iyzico', st: 'İade istendi', d: '8 Kas' },
  { id: 'P-306', s: 's8', payer: 'Ece M.', pkg: '20 derslik Matematik', amt: 4000, m: 'Havale/EFT', st: 'Dekont bekliyor', d: '10 Kas' },
  { id: 'P-298', s: 's2', payer: 'Selin A. (Veli)', pkg: '5 saatlik Üslü Sayılar', amt: 1250, m: 'iyzico', st: 'Ödendi', d: '1 Kas' },
  { id: 'P-309', s: 's2', payer: 'Selin A. (Veli)', pkg: 'Aylık Sınırsız Grup', amt: 3200, m: '—', st: 'Ödenmedi', d: 'Son: 15 Kas' }
];

var TEMPLATES = [
  { id: 'randevu', name: 'Randevu onayı', on: true, meta: 'Onaylı', text: 'Merhaba Selin Hanım, Kerem için {ders} dersi {gün} {saat} saatine onaylandı. Ders linki: {link}' },
  { id: 'h24', name: 'Ders hatırlatma (24 saat önce)', on: true, meta: 'Onaylı', text: 'Hatırlatma: Kerem\'in {ders} dersi yarın {saat} saatinde. İptal için son saat: dersten 6 saat öncesi.' },
  { id: 'h1', name: 'Ders hatırlatma (1 saat önce)', on: true, meta: 'Onaylı', text: 'Dersiniz 1 saat sonra başlıyor: {ders} · {saat}. Link: {link}' },
  { id: 'dev', name: 'Devamsızlık bildirimi', on: true, meta: 'Onaylı', text: 'Bilgilendirme: Kerem bugünkü {ders} dersine katılmadı. Telafi için akademiyle iletişime geçebilirsiniz.' },
  { id: 'odeme', name: 'Ödeme hatırlatma', on: true, meta: 'Meta onayında', text: 'Ödeme hatırlatması: {paket} için {tutar} ₺ ödemenin son tarihi {tarih}. Ödeme için: {link}' },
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

var SETTINGS = {
  cancelH: 6, minCheckH: 24, makeupD: 60, approval: 'otomatik', rem24: true, rem1: true, remPay: true,
  mods: { 'Kurs ve paket': true, 'Takvim ve canlı ders': true, 'Yoklama': true, 'Ödeme': true, 'WhatsApp bildirimleri': true, 'İçerik havuzu': false, 'Ödev': false, 'Sınav / Deneme': false, 'Mesajlaşma': false, 'Öğretmen hakedişi': false }
};

var LEVELS = ['yok', 'görüntüle', 'düzenle', 'tam'];
var ROLE_COLS = ['Süper yönetici', 'Yönetici', 'Finans', 'Planlama', 'Destek'];
var ROLE_ROWS = [
  ['Kullanıcılar', ['tam', 'tam', 'görüntüle', 'görüntüle', 'düzenle']],
  ['Ders planlama / takvim', ['tam', 'tam', 'görüntüle', 'tam', 'görüntüle']],
  ['Randevular', ['tam', 'tam', 'görüntüle', 'tam', 'düzenle']],
  ['Paketler', ['tam', 'tam', 'görüntüle', 'görüntüle', 'görüntüle']],
  ['Ödemeler / dekont onayı', ['tam', 'tam', 'tam', 'yok', 'görüntüle']],
  ['İade onayı', ['tam', 'düzenle', 'düzenle', 'yok', 'yok']],
  ['Hak defteri düzeltme', ['tam', 'düzenle', 'yok', 'yok', 'yok']],
  ['Bildirimler', ['tam', 'tam', 'görüntüle', 'görüntüle', 'tam']],
  ['Ayarlar', ['tam', 'düzenle', 'yok', 'yok', 'yok']],
  ['Rol ve yetki yönetimi', ['tam', 'yok', 'yok', 'yok', 'yok']]
];

/* Ders içeriği bilgileri (öğretmen ders detayı için) */
var LESSON_BASE = {
  'Üslü Sayılar': { topic: 'Üslü ifadeler: temel kurallar ve işlemler', goal: 'Çarpma, bölme, negatif ve sıfır üs kurallarını soru çözerek pekiştirmek.', level: '9. sınıf / TYT', prev: 'Önceki ders: Üslü ifadelerde tanım ve örnekler işlendi.', hw: 'Soru seti A: 1-10. sorular', mats: [{ t: 'Ders notları: Üslü Sayılar', k: 'PDF', src: 'Ortak havuz' }, { t: 'Konu anlatımı videosu (24 dk)', k: 'Video', src: 'Ortak havuz' }, { t: 'Soru seti A (20 soru)', k: 'Soru seti', src: 'Öğretmen yükledi' }] },
  'Matematik': { topic: 'Denklemler ve eşitsizlikler', goal: 'Birinci ve ikinci derece denklemleri çözme stratejileri.', level: 'TYT', prev: 'Önceki ders: Birinci derece denklemler tekrar edildi.', hw: 'Deneme kitabı s. 42-45', mats: [{ t: 'Denklemler özet kartı', k: 'PDF', src: 'Ortak havuz' }, { t: 'Çözümlü örnekler (15 soru)', k: 'Soru seti', src: 'Öğretmen yükledi' }] },
  'Fizik': { topic: 'Kuvvet ve hareket', goal: 'Newton yasalarını günlük hayat problemlerine uygulamak.', level: 'TYT / AYT', prev: 'Önceki ders: Hız ve ivme grafikleri.', hw: 'Problem föyü 3. bölüm', mats: [{ t: 'Newton yasaları sunumu', k: 'PDF', src: 'Ortak havuz' }, { t: 'Laboratuvar simülasyonu bağlantısı', k: 'Bağlantı', src: 'Öğretmen yükledi' }] },
  'İngilizce': { topic: 'Conversation practice: past tenses', goal: 'Geçmiş zaman yapılarını konuşma pratiğiyle kullanmak.', level: 'B1', prev: 'Önceki ders: Present perfect vs past simple.', hw: '5 cümlelik günlük yazısı', mats: [{ t: 'Speaking cards', k: 'PDF', src: 'Ortak havuz' }, { t: 'Dinleme kaydı: At the airport', k: 'Ses', src: 'Ortak havuz' }] },
  'Kimya': { topic: 'Mol kavramı ve hesaplamalar', goal: 'Mol, kütle ve tanecik sayısı dönüşümlerini yapabilmek.', level: 'TYT / AYT', prev: 'Önceki ders: Atom kütlesi ve formül kütlesi.', hw: 'Mol problemleri föyü', mats: [{ t: 'Mol kavramı ders notu', k: 'PDF', src: 'Ortak havuz' }, { t: 'Periyodik tablo', k: 'PDF', src: 'Ortak havuz' }] },
  'Deneme Sınavı': { topic: 'Genel deneme sınavı (40 soru)', goal: 'Süre yönetimi ve çözüm sonrası hata analizi.', level: 'TYT', prev: 'Önceki deneme: ortalama 28 net.', hw: 'Yanlış soruların analizi', mats: [{ t: 'Deneme soru kitapçığı', k: 'PDF', src: 'Öğretmen yükledi' }, { t: 'Optik form', k: 'PDF', src: 'Ortak havuz' }] }
};
function lessonInfo(s) {
  var b = LESSON_BASE[s.course] || { topic: s.course, goal: '—', level: '—', prev: '', hw: '—', mats: [] };
  var dur = s.course === 'Deneme Sınavı' ? 60 : 60;
  return { dur: dur, topic: b.topic, goal: b.goal, level: b.level, prev: b.prev, hw: b.hw, mats: b.mats.concat(s.extraMats || []) };
}

/* yardımcılar */
function T(id) { for (var i = 0; i < TEACHERS.length; i++) if (TEACHERS[i].id === id) return TEACHERS[i]; }
function ST(id) { for (var i = 0; i < STUDENTS.length; i++) if (STUDENTS[i].id === id) return STUDENTS[i]; }
function SL(id) { for (var i = 0; i < SLOTS.length; i++) if (SLOTS[i].id === id) return SLOTS[i]; }
function hh(h) { if (h >= 24) h -= 24; return (h < 10 ? '0' : '') + h + ':00'; }
function until(s) { return s.day * 24 + s.hour - (NOW.day * 24 + NOW.hour); }
function money(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₺'; }
function slotTitle(s) { return s.course + ' · ' + (s.type === 'grup' ? 'Grup' : 'Bireysel'); }
function slotWhen(s) { return DAYS[s.day] + ' Kas · ' + hh(s.hour); }
function slotState(s) {
  if (s.status === 'cancelled') return 'bad';
  if (s.status === 'done') return 'done';
  if (s.type === 'bireysel') return 'bi';
  return s.count >= s.min ? 'ok' : 'warn';
}
