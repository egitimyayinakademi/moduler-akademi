import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { UygulamaHatasi } from "@akademi/shared";
import type { DekontDosyaDeposu, DekontKaydi } from "./arayuzler";

const AD_BICIMI = /^[0-9a-f]{32}[.](pdf|jpg|png)$/;

/**
 * Pilot: sunucuda yerel dizin (PLAN 12). Dizin web kökünün DIŞINDADIR ve hiçbir statik yoldan sunulmaz; indirme yalnız yetkili API ucundandır.
 * Ad rastgele 128 bit + uzantı (kullanıcı girdisi yok); okurken ad yine bicimle doğrulanır, yol çıkışı mümkün değil. Dosya izni 0600 (POSIX'te).
 * Dizin yapılandırılmamışsa yazma/okuma SUNUCU_HATASI: sessizce tahmini bir yola yazılmaz.
 */
export class YerelDekontDeposu implements DekontDosyaDeposu {
  private hazir = false;
  constructor(private readonly dizin: string | undefined) {}

  private kok(): string {
    if (!this.dizin) throw new UygulamaHatasi("SUNUCU_HATASI", {});
    return resolve(this.dizin);
  }

  async yaz(icerik: Uint8Array, tur: DekontKaydi["tur"]): Promise<string> {
    const kok = this.kok();
    if (!this.hazir) { await mkdir(kok, { recursive: true }); this.hazir = true; }
    const ad = `${randomBytes(16).toString("hex")}.${tur}`;
    const gecici = join(kok, `.${ad}.tmp`);
    // 'wx': var olan dosyanın üzerine yazmaz. Önce geçici, sonra atomik yeniden adlandırma: yarım dosya hiç görünmez.
    await writeFile(gecici, icerik, { flag: "wx", mode: 0o600 });
    await rename(gecici, join(kok, ad));
    return ad;
  }

  async oku(dosyaAdi: string): Promise<Buffer> {
    if (!AD_BICIMI.test(dosyaAdi)) throw new UygulamaHatasi("BULUNAMADI", {});
    try {
      return await readFile(join(this.kok(), dosyaAdi));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new UygulamaHatasi("BULUNAMADI", {});
      throw e;
    }
  }

  async sil(dosyaAdi: string): Promise<void> {
    if (!AD_BICIMI.test(dosyaAdi)) return;
    await unlink(join(this.kok(), dosyaAdi)).catch(() => undefined);
  }
}
