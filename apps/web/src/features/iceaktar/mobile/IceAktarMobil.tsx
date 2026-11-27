import { Dugme, SabitAltCubuk } from "../../../ui";
import { useIceAktar } from "../hooks";
import { DosyaSecici, FORMAT_METNI, GecmisListesi, Hatalar, Katmanlar, Onizleme } from "../ortak";

/** MOBİL: dosya önce (tam genişlik), sonra özet; aktarım düğmesi alt çubukta sabit. Geçmiş en altta, geri al tam genişlik. */
export function IceAktarMobil() {
  const k = useIceAktar();
  return (
    <div className="mobil-sayfa p-sayfa ia-mobil" data-yerlesim="mobile">
      <header>
        <h1>Veri içe aktar</h1>
        <p className="soluk">Tek dosyayla öğrenci, paket ve kalan hak. Önce ön izleme gelir.</p>
      </header>
      <Hatalar />
      <DosyaSecici tam />
      {!k.onizleme && <p className="soluk">{FORMAT_METNI}</p>}
      <Onizleme />
      <GecmisListesi tam />
      {k.onizleme && (
        <SabitAltCubuk>
          <Dugme tam disabled={!k.aktarilabilir || !k.cevrimici} onClick={() => k.onayiAc({ tur: "uygula" })}>
            {k.aktarilabilir ? `${k.onizleme.gecerli} satırı aktar…` : "Önce hataları düzeltin"}
          </Dugme>
        </SabitAltCubuk>
      )}
      <Katmanlar kabuk="alt-sayfa" />
    </div>
  );
}
