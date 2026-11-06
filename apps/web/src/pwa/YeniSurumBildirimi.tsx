import { useEffect, useState } from "react";
import { Bildirim } from "../ui";
import { swKaydet } from "./swKayit";

const uretimde = () => import.meta.env.PROD && "serviceWorker" in navigator;

/** Yalnız production derlemesinde service worker kaydeder; yeni sürüm hazır olunca haber verir. Geliştirmede hiçbir şey yapmaz. */
export function YeniSurumBildirimi({ etkin = uretimde(), kaydet = swKaydet }: { etkin?: boolean; kaydet?: typeof swKaydet }) {
  const [uygula, setUygula] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!etkin) return;
    // Kayıt başarısızsa uygulama yine çalışır: yalnız kurulabilirlik ve önbellek eksik kalır.
    void kaydet((u) => setUygula(() => u)).catch(() => {});
  }, [etkin, kaydet]);

  if (!uygula) return null;
  return (
    <Bildirim ton="bilgi" yuzen eylem={{ metin: "Yenile", tikla: uygula }} kapat={() => setUygula(null)}>
      Yeni sürüm hazır.
    </Bildirim>
  );
}
