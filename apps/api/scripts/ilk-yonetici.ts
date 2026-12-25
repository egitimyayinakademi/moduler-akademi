// Üretimde ilk Süper yöneticiyi açar (QA B-53). Tek kullanımlık, denetimli, etkileşimli: yalnız TERMİNALDE çalışır (boruyla değil).
//
// Sunucuda, API kapsayıcısı içinde:
//   docker exec -it akademi-api ./node_modules/.bin/tsx scripts/ilk-yonetici.ts
//
// - Yalnız sistemde HİÇ aktif Süper yönetici yokken çalışır (ikinci çalıştırma reddedilir).
// - Parola SESSİZ sorulur, ekrana, günlüğe ve sohbete çıkmaz; yalnız scrypt özeti saklanır.
// - Hesap, rol ve denetim kaydı (sistem.ilk_super_olusturuldu) tek işlemde yazılır.
// - İlk giriş, e-postaya giden kodla yapılır: hesabın e-postasına erişimin kanıtı budur.
import { havuzOlustur } from "../src/cekirdek/db";
import { IlkYoneticiHatasi, ilkYoneticiOlustur } from "../src/moduller/kimlik/ilk-yonetici";

function dur(ileti: string): never {
  console.error(`HATA: ${ileti}`);
  process.exit(1);
}

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  dur("Bu betik etkileşimlidir: 'docker exec -it' ile bir terminalde çalıştırın (boru ya da yönlendirme kabul edilmez).");
}
if (!process.env.DATABASE_URL) dur("DATABASE_URL tanımlı değil (bu betik API kapsayıcısı içinde çalışmalı).");

/**
 * Tek satır okur (ham kip). `gizli` ise karakterler ekrana yansıtılmaz. Yapıştırılan metin alınır; Enter bitirir,
 * Ctrl+C iptal eder, Backspace siler. Okuma için tek mekanizma: readline ile karıştırılmaz.
 */
function satirOku(soru: string, gizli: boolean): Promise<string> {
  return new Promise((coz, red) => {
    const { stdin, stdout } = process;
    stdout.write(soru);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let metin = "";
    const bitir = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", dinle);
      stdout.write("\n");
    };
    function dinle(parca: string) {
      for (const c of parca) {
        if (c === "\r" || c === "\n") { bitir(); coz(metin); return; }
        if (c === "\u0003") { bitir(); red(new Error("iptal")); return; }
        if (c === "\u007f" || c === "\b") {
          if (metin.length > 0) {
            metin = [...metin].slice(0, -1).join("");
            if (!gizli) stdout.write("\b \b");
          }
        } else if (c >= " ") {
          metin += c;
          if (!gizli) stdout.write(c);
        }
      }
    }
    stdin.on("data", dinle);
  });
}

const sql = havuzOlustur({ enFazla: 1 });
try {
  console.log("Üretimde ilk Süper yönetici açılışı. Hesap, rol ve denetim kaydı tek işlemde yazılır.\n");
  const eposta = (await satirOku("E-posta (giriş kodu bu adrese gelir): ", false)).trim();
  const adSoyad = (await satirOku("Ad Soyad: ", false)).trim();
  const telefon = (await satirOku("Cep telefonu (örn. 0555 123 45 67): ", false)).trim();
  const parola = await satirOku("Parola (en az 10 karakter, görünmez): ", true);
  const tekrar = await satirOku("Parola (tekrar, görünmez): ", true);
  if (parola !== tekrar) dur("Parolalar aynı değil. Hiçbir şey yazılmadı.");

  console.log(`\nOluşturulacak: ${eposta} / ${adSoyad} / rol: Süper yönetici`);
  const onay = (await satirOku("Onaylıyor musunuz? ('evet' yazın): ", false)).trim().toLocaleLowerCase("tr");
  if (onay !== "evet") dur("Onaylanmadı. Hiçbir şey yazılmadı.");

  const { id } = await ilkYoneticiOlustur(sql, { eposta, adSoyad, telefon, parola });
  console.log(`\nTamam. Süper yönetici hesabı açıldı (kimlik: ${id}).`);
  console.log("Web'de e-posta ve parolanızla giriş yapın; kod e-postanıza gelir.");
} catch (e) {
  if (e instanceof IlkYoneticiHatasi) dur(`${e.message} Hiçbir şey yazılmadı.`);
  if (e instanceof Error && e.message === "iptal") dur("İptal edildi. Hiçbir şey yazılmadı.");
  // Bağlantı adresi ve parola sızmasın: yalnız hata kodu.
  dur(`beklenmeyen hata (${(e as { code?: string }).code ?? "kod yok"}). Hiçbir şey yazılmadı.`);
} finally {
  await sql.end({ timeout: 5 });
}
