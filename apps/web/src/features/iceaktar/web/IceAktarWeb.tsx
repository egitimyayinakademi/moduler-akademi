import { Dugme } from "../../../ui";
import { useIceAktar } from "../hooks";
import { DosyaSecici, FORMAT_METNI, GecmisListesi, Hatalar, Katmanlar, Onizleme } from "../ortak";

/** WEB: tek sütun, üç kısa bölüm (dosya, ön izleme, önceki aktarımlar). Aktarım düğmesi yalnız hatasız dosyada açılır. */
export function IceAktarWeb() {
  const k = useIceAktar();
  return (
    <div className="p-sayfa ia-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <div>
          <h1>Veri içe aktar</h1>
          <p className="soluk">Mevcut öğrenci, paket ve kalan hakları tek dosyayla alın. Önce ön izleme gelir; hiçbir şey sizin onayınız olmadan yazılmaz.</p>
        </div>
      </header>
      <Hatalar />
      <section className="ia-bolum" aria-label="Dosya">
        <DosyaSecici />
        <p className="soluk">{FORMAT_METNI}</p>
      </section>
      <Onizleme />
      {k.onizleme && (
        <div>
          <Dugme disabled={!k.aktarilabilir || !k.cevrimici} onClick={() => k.onayiAc({ tur: "uygula" })}>
            {k.aktarilabilir ? `${k.onizleme.gecerli} satırı aktar…` : "Aktar"}
          </Dugme>
        </div>
      )}
      <GecmisListesi />
      <Katmanlar kabuk="pencere" />
    </div>
  );
}
