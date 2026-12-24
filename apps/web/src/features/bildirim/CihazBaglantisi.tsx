import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useOturum } from "../../app/oturum";
import { cihaziTazele } from "./cihaz";

/** Kabukta yaşar, bir şey çizmez: yeniden girişte cihazı yeni oturuma bağlar ve tıklanan bildirimi uygulama içinde açar. */
export function CihazBaglantisi() {
  const { id } = useOturum();
  const git = useNavigate();
  useEffect(() => { void cihaziTazele(id).catch(() => {}); }, [id]);
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw?.addEventListener) return;
    const dinle = (e: MessageEvent) => {
      const v = e.data as { tip?: unknown; yol?: unknown } | null;
      if (v?.tip === "BILDIRIM_AC" && typeof v.yol === "string" && /^\/[A-Za-z0-9/_-]*$/.test(v.yol) && !v.yol.startsWith("//")) git(v.yol);
    };
    sw.addEventListener("message", dinle);
    return () => sw.removeEventListener("message", dinle);
  }, [git]);
  return null;
}
