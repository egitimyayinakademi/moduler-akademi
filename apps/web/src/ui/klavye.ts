const ACIK_ESIK_PX = 80;

/**
 * iOS'ta klavye görünümü küçültmez, üstüne biner: `visualViewport` farkı `--klavye` jetonuna yazılır, alt sayfa ve sabit çubuk onun üstüne oturur.
 * `data-klavye` yatay telefonda sabit alt çubuğu gizler. Yakınlaştırma klavye sayılmaz. Destek yoksa hiçbir şey yapmaz.
 */
export function klavyeIzle(): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const kok = document.documentElement;
  const guncelle = () => {
    const fark = vv.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    kok.style.setProperty("--klavye", `${fark}px`);
    kok.toggleAttribute("data-klavye", fark > ACIK_ESIK_PX);
  };
  vv.addEventListener("resize", guncelle);
  vv.addEventListener("scroll", guncelle);
  guncelle();
  return () => {
    vv.removeEventListener("resize", guncelle);
    vv.removeEventListener("scroll", guncelle);
  };
}
