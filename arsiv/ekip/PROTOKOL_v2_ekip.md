# Ekip çalışma protokolü (v2, sadeleştirilmiş)

Eski 3 turlu tartışma düzeni ve Agent Teams kaldırıldı (kopya: `arsiv/ekip/PROTOKOL_eski_3tur.md`). Uzmanlar sürekli ayakta durmaz, lider tarafından tek görevle çağrılır.

## Akış
1. **Görev tanımı (lider, en fazla bir sayfa):** hedef, dokunulacak dosyalar, kabul ölçütü, çalıştırılacak testler, hangi uzman ve model.
2. **Uygulama:** tek sahibi olan uzman çalışır; yalnız görevdeki dosyalara yazar. Bağımsız işler paralel, bağımlı işler sırayla.
3. **Rapor:** uzman liderle kısa raporlar (yapılan / değişen dosyalar / test sonucu / açık sorun). Uzmanlar birbirine yazmaz.
4. **QA kapısı:** kodlayan kendi işini onaylamaz. QA ayrı çağrıyla test eder, sonucu `ekip/raporlar/` altına yazar. "Bitti" onayı QA'dadır.
5. **Teslim:** lider entegre eder, testleri çalıştırır, `ekip/OZET.md` durumunu günceller.

## İtiraz
Bir uzman karara itiraz ederse tek sayfalık not yazar (`ekip/tartisma/<konu>.md`): itiraz edilen karar, sorun ve gerekçe, kullanıcıya etkisi, alternatif, öncelik (Kritik / Yüksek / Normal). Lider tek turda karar verir: Kabul / Revizyon / Ret / Kullanıcı onayı bekliyor. Yeni KRİTİK bilgi çıkmadıkça konu kapanır.

## Model seçimi
- Lider: ana model (kararlar, entegrasyon, para/yetki kodunun son incelemesi).
- Uzmanlar: orta kademe model (`.claude/agents/` içinde `model: sonnet`).
- Mekanik işler (dosya tarama, test ekleme, doküman düzeltme, biçimleme): en küçük model, çağrıda `model` ile belirtilir.

## Kurallar
- [KARAR] maddeleri tartışmayla değişmez; değişiklik gerekiyorsa "Kullanıcı onayı bekliyor".
- Her görevin tek sahibi vardır; aynı dosyada eşzamanlı yazma yok.
- Uzman önce `ekip/OZET.md`'yi, sonra yalnız görevle ilgili dosya ve bölümleri okur. PLAN.md ve geçmiş raporlar baştan sona okunmaz.
- Büyük işten sonra oturum kısa özetle kapatılır, yenisi temiz başlar.
