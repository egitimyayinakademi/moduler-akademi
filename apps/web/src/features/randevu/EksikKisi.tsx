/** Randevusu alınmış grup dersinin açılması için eksik kişi. Sayı sunucudan gelir; eksik yoksa çizilmez. `kisa`: liste satırı. */
export function EksikKisi({ n, kisa }: { n: number | null | undefined; kisa?: boolean }) {
  if (!n) return null;
  if (kisa) return <span className="eksik-kisi">{n} kişi eksik</span>;
  return <p className="eksik-kisi">Dersin açılması için {n} kişi daha gerekiyor. Sayı tamamlanmazsa ders iptal edilebilir; o zaman ders hakkınız geri verilir.</p>;
}
