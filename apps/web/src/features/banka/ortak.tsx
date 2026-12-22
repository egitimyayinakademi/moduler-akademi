import { Bildirim, Girdi, Hata, Yukleniyor } from "../../ui";
import { HavaleBilgisi } from "./index";
import type { BankaAlani, BankaAyari } from "./hooks";

const ALANLAR: { alan: BankaAlani; etiket: string; aciklama?: string; enCok: number }[] = [
  { alan: "hesapSahibi", etiket: "Hesap sahibi", enCok: 150 },
  { alan: "bankaAdi", etiket: "Banka", enCok: 100 },
  { alan: "iban", etiket: "IBAN", aciklama: "TR ile başlar, 26 karakterdir. Boşluklu yapıştırabilirsiniz.", enCok: 64 },
];

/** Üç alan. Kabuk (pencere ya da alt sayfa) ve düğmeler görünümdedir. */
export function BankaAlanlari({ b }: { b: BankaAyari }) {
  const f = b.form;
  if (!f) return null;
  return (
    <>
      {ALANLAR.map((a, i) => (
        <Girdi key={a.alan} {...(i === 0 ? { "data-ilk-odak": "" } : {})} etiket={a.etiket} aciklama={a.aciklama} autoComplete="off" spellCheck={false} maxLength={a.enCok}
          {...(a.alan === "iban" ? { autoCapitalize: "characters" } : {})} value={f[a.alan]} hata={f.hatalar[a.alan]} onChange={(e) => b.yaz(a.alan, e.target.value)} />
      ))}
    </>
  );
}

export function BankaDurumu({ b }: { b: BankaAyari }) {
  const { kayit, akis } = b;
  return (
    <>
      {akis.sonuc && <Bildirim ton={akis.sonuc.tamam ? "ok" : "hata"} kapat={() => akis.setSonuc(null)}>{akis.sonuc.mesaj}</Bildirim>}
      {kayit.yukleniyor && !kayit.veri && <Yukleniyor />}
      {!kayit.veri && kayit.hata && <Hata tekrar={kayit.yenile}>{kayit.hata}</Hata>}
      {kayit.veri && <HavaleBilgisi banka={kayit.veri.banka} bosMetni="Henüz girilmedi. Öğrenciler hesap bilgisi yerine akademiye sormaları gerektiğini görür." />}
    </>
  );
}
