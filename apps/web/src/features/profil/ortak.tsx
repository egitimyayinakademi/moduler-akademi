import { Link } from "react-router";
import { useOturum } from "../../app/oturum";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { Hata, Yukleniyor } from "../../ui";
import { AydinlatmaBaglantisi, KayitIzinleri } from "../yasal/ortak";
import { cocukApi } from "../cocuk/api";
import { profilApi } from "./api";
import { AcikOturumlar } from "./oturumlar";

const YOK = "Kayıtlı değil";

/** +905551234567 -> 0555 123 45 67. Tanınmayan biçim olduğu gibi yazılır. */
export function telefonYaz(t: string): string {
  const m = /^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(t);
  return m ? `0${m[1]} ${m[2]} ${m[3]} ${m[4]}` : t;
}

function BagliOgrenciler() {
  const s = useSorgu("cocuklarim", cocukApi.cocuklar);
  return (
    <section aria-label="Bağlı öğrenciler">
      <h2 className="pf-alt">Bağlı öğrenciler</h2>
      {s.yukleniyor ? <Yukleniyor /> : s.hata && !s.veri ? <Hata tekrar={s.yenile}>Öğrenciler yüklenemedi.</Hata> : (s.veri?.cocuklar ?? []).length === 0 ? (
        <p className="soluk">Hesabınıza bağlı 18 yaş altı bir öğrenci görünmüyor.</p>
      ) : (
        <ul className="pf-liste">{s.veri!.cocuklar.map((c) => <li key={c.id}>{c.ad}</li>)}</ul>
      )}
    </section>
  );
}

/** Ekranın gövdesi. Web ve mobil kendi çerçevesini ve yerleşimini çizer. */
export function ProfilGovdesi({ tam }: { tam?: boolean }) {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const s = useSorgu("profilim", profilApi.getir);
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>{cevrimici ? "Bilgileriniz yüklenemedi." : "Bağlantı yok. Bilgileriniz bağlanınca görünür."}</Hata>;
  const p = s.veri!;
  return (
    <div className="pf-govde">
      <section aria-label="Hesap bilgileri">
        <dl className="pf-bilgi">
          <div><dt className="soluk">Ad soyad</dt><dd>{p.adSoyad}</dd></div>
          <div><dt className="soluk">Telefon</dt><dd>{p.telefon ? telefonYaz(p.telefon) : YOK}</dd></div>
          <div><dt className="soluk">E-posta</dt><dd>{p.eposta ?? YOK}</dd></div>
        </dl>
        <p className="soluk">Bir bilgi yanlışsa ya da değiştiyse akademiye haber verin; değişikliği akademi yapar.</p>
        <Link className="pf-sifre" to="/sifre">Şifremi değiştir</Link>
      </section>
      {kullanici.izinler.includes("cocuk.goruntule") && <BagliOgrenciler />}
      {(kullanici.hesapTuru === "ogrenci" || kullanici.hesapTuru === "veli") && <KayitIzinleri tam={!!tam} />}
      <AcikOturumlar tam={!!tam} />
      <AydinlatmaBaglantisi sinif="pf-sifre" />
    </div>
  );
}
