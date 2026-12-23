import { useRef } from "react";
import { Bildirim, Dugme, Etiket, GuvenlikOnayi, OnayOzeti, Pencere, AltSayfa } from "../../ui";
import { useIceAktar } from "./hooks";
import { GOSTERILEN_HATA, hatalilar, ozetMetni, SATIR_METNI, tarihYaz } from "./model";

export const FORMAT_METNI = "Başlık satırı: ad, soyad, dogum_tarihi. İsteğe bağlı: veli_telefon, veli_eposta, veli_ad_soyad ve paket için üçü birden paket_kodu, kalan_hak, bitis_tarihi. Paket kodu, Paketler ekranında paketi düzenlerken görünür. Dosya UTF-8 CSV olmalı.";
export const GIRISSIZ_METNI = "Öğrenciler girişsiz açılır ve KVKK onayı boş kalır; giriş ve davet sonradan tek tek açılır. Kalan haklar para değeri olmayan açılış hakkı olarak yazılır, para iadesine girmez.";

export function Hatalar() {
  const k = useIceAktar();
  return (
    <>
      {!k.cevrimici && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      {k.hata && <Bildirim ton="hata">{k.hata}</Bildirim>}
      {k.sonuc && <Bildirim ton={k.sonuc.tamam ? "ok" : "hata"} kapat={k.sonucuKapat}>{k.sonuc.mesaj}</Bildirim>}
    </>
  );
}

/** Dosya seçimi: native girdi (klavye ve ekran okuyucu); seçilen dosya yalnız bellekte okunur. */
export function DosyaSecici({ tam }: { tam?: boolean }) {
  const k = useIceAktar();
  const girdi = useRef<HTMLInputElement>(null);
  return (
    <div className="ia-dosya">
      <input
        ref={girdi}
        type="file"
        accept=".csv,text/csv,text/plain"
        className="ia-girdi"
        aria-label="CSV dosyası seç"
        disabled={!k.cevrimici || k.okuyor}
        onChange={(e) => {
          const d = e.target.files?.[0];
          if (d) void k.dosyaSec(d);
          e.target.value = "";
        }}
      />
      <Dugme tam={!!tam} mesgul={k.okuyor} mesgulMetni="Okunuyor…" disabled={!k.cevrimici} onClick={() => girdi.current?.click()}>
        {k.onizleme ? "Başka dosya seç" : "Dosya seç"}
      </Dugme>
      {k.dosyaAdi && <span className="soluk ia-ad">{k.dosyaAdi}</span>}
    </div>
  );
}

/** Ön izleme: özet cümlesi, hatalı satırlar (en çok 20, satır numarasıyla). Hücre değeri hiçbir yerde gösterilmez. */
export function Onizleme() {
  const k = useIceAktar();
  const o = k.onizleme;
  if (!o) return null;
  const kotu = hatalilar(o);
  return (
    <section aria-label="Ön izleme" className="ia-onizleme">
      <p role="status"><strong>{ozetMetni(o)}</strong></p>
      {kotu.length > 0 && (
        <>
          <ul className="ia-hatalar">
            {kotu.slice(0, GOSTERILEN_HATA).map((s) => (
              <li key={s.satir}>
                <strong>Satır {s.satir}</strong>
                <span>{s.hatalar.map((h) => SATIR_METNI[h]).join(" · ")}</span>
              </li>
            ))}
          </ul>
          {kotu.length > GOSTERILEN_HATA && <p className="soluk">{kotu.length - GOSTERILEN_HATA} hatalı satır daha var. Önce bunları düzeltin.</p>}
          <p className="soluk">Hatalı satır varken hiçbir kayıt yazılmaz. Dosyayı düzeltip yeniden seçin.</p>
        </>
      )}
    </section>
  );
}

export function GecmisListesi({ tam }: { tam?: boolean }) {
  const k = useIceAktar();
  const liste = k.gecmis.veri?.filter((g) => g.asama === "uygulandi") ?? [];
  if (k.gecmis.yukleniyor || liste.length === 0) return null;
  return (
    <section aria-label="Önceki aktarımlar" className="ia-gecmis">
      <h2>Önceki aktarımlar</h2>
      <ul>
        {liste.map((g) => (
          <li key={g.id}>
            <span>
              <strong>{tarihYaz(g.olusmaAt)}</strong>
              <span className="soluk">{g.toplam} satır</span>
            </span>
            {g.iptalEdildi ? (
              <Etiket ton="notr">Geri alındı</Etiket>
            ) : (
              <Dugme tur="metin" tam={!!tam} disabled={!k.cevrimici} onClick={() => k.onayiAc({ tur: "iptal", id: g.id })}>Geri al…</Dugme>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Aktarım ve geri alma onayı + gerekirse şifre adımı. Web pencere, mobil alt sayfa. */
export function Katmanlar({ kabuk }: { kabuk: "pencere" | "alt-sayfa" }) {
  const k = useIceAktar();
  const mobil = kabuk === "alt-sayfa";
  const Guvenlik = mobil ? AltSayfa : Pencere;
  const i = k.onay;
  return (
    <>
      {i && (
        <OnayOzeti
          kabuk={kabuk}
          baslik={i.tur === "uygula" ? "Veriyi aktar" : "Aktarımı geri al"}
          onayMetni={i.tur === "uygula" ? "Aktar" : "Geri al"}
          onayla={() => void k.yurut(i)}
          vazgec={k.onayiKapat}
          {...(mobil ? { vazgecMetni: "Geri dön" } : {})}
          mesgul={k.mesgul}
        >
          {i.tur === "uygula" && k.onizleme ? (
            <>
              <p>{k.onizleme.gecerli} satır aktarılacak. Sistemde olan öğrenci atlanır.</p>
              <p>{GIRISSIZ_METNI}</p>
            </>
          ) : (
            <p>Öğrenciler arşive taşınır, açılış hakları ters kayıtla kapatılır. Aktarımdan sonra bir öğrenci ya da paket kullanılmışsa geri alma reddedilir ve hiçbir şey değişmez.</p>
          )}
        </OnayOzeti>
      )}
      {k.guvenlik && (
        <Guvenlik etiket="Güvenlik onayı" kapat={k.mesgul ? undefined : k.guvenligiKapat}>
          <GuvenlikOnayi tam={mobil} onayla={k.guvenlikOnayla} vazgec={k.guvenligiKapat} />
        </Guvenlik>
      )}
    </>
  );
}
