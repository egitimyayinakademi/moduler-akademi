import { useEffect, useRef } from "react";

/**
 * Android geri tuşu ve tarayıcı geri düğmesi: açık katman varken önce katman kapanır, ekran terk edilmez.
 * Katman sayısı ne olursa olsun geçmişte tek işaret durur: form -> onay -> güvenlik geçişinde eski katman sökülüp yenisi aynı
 * işlemde kurulur, tek tek geri/ileri `history.back()` yarışı doğururdu. `kapat` yoksa (iş sürüyor, tek seferlik bağlantı) geri tuşu yutulur.
 */
interface Katman {
  kapat: (() => void) | undefined;
}

const yigin: Katman[] = [];
const ISARET = "akademiKatman";
let kendiGerimiz = false;
let dinleniyor = false;

const isaretVar = () => !!(history.state as Record<string, unknown> | null)?.[ISARET];
const isaretKoy = () => history.pushState({ ...(history.state as object | null), [ISARET]: true }, "");

function gerekirseIsaretKoy() {
  if (yigin.length > 0 && !isaretVar()) isaretKoy();
}

function geriGeldi() {
  if (kendiGerimiz) {
    kendiGerimiz = false;
    gerekirseIsaretKoy(); // Geri beklerken yeni katman açıldıysa işareti geri koy.
    return;
  }
  if (yigin.length === 0) return;
  yigin[yigin.length - 1]!.kapat?.();
  // Katman kapanmadıysa ya da altında başkası varsa işaret yeniden konur.
  setTimeout(gerekirseIsaretKoy, 0);
}

function ekle(k: Katman) {
  if (!dinleniyor) {
    window.addEventListener("popstate", geriGeldi);
    dinleniyor = true;
  }
  yigin.push(k);
  gerekirseIsaretKoy();
}

function cikar(k: Katman) {
  yigin.splice(yigin.indexOf(k), 1);
  // Aynı işlemde yeni katman kurulabilir; karar ondan sonra verilir. Bağlantıyla başka sayfaya geçildiyse işaret üstte değildir, dokunulmaz.
  setTimeout(() => {
    if (yigin.length === 0 && isaretVar() && !kendiGerimiz) {
      kendiGerimiz = true;
      history.back();
    }
  }, 0);
}

/** Katman açıkken çağrılır: bileşen sökülünce kendiliğinden geçmişi temizler. */
export function useGeriIleKapat(kapat: (() => void) | undefined) {
  const katman = useRef<Katman>({ kapat });
  useEffect(() => {
    katman.current.kapat = kapat;
  });
  useEffect(() => {
    const k = katman.current;
    ekle(k);
    return () => cikar(k);
  }, []);
}
