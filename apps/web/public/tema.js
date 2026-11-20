// Tema yanıp sönmesini önler: elle seçim varsa data-theme olarak uygula (auto ise yalnız CSS medya sorgusu çalışır).
// Dış dosya: kabuk CSP'si satır içi betiğe izin vermez (B-51).
try {
  var t = localStorage.getItem("akademi_theme");
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
} catch (e) {}
