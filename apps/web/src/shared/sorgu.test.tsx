import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiHata } from "./hata";
import { gecersizKil, onbellekTemizle, useSorgu, useYazma, type YazmaEki } from "./sorgu";

/** Yanıtı testin elle verdiği sorgu: iki isteğin sırası bu sayede ters çevrilir. */
function elleGetirici() {
  const bekleyen = new Map<string, { coz: (v: string) => void; reddet: (e: unknown) => void; signal: AbortSignal }>();
  const getir = (anahtar: string) => (signal: AbortSignal) =>
    new Promise<string>((coz, reddet) => {
      bekleyen.set(anahtar, { coz, reddet, signal });
    });
  return { bekleyen, getir };
}

afterEach(() => onbellekTemizle());

describe("useSorgu", () => {
  it("yarış: eski anahtarın geç yanıtı yeni veriyi ezmez, eski istek iptal edilir", async () => {
    const { bekleyen, getir } = elleGetirici();
    const { result, rerender } = renderHook(({ a }) => useSorgu(a, getir(a)), { initialProps: { a: "hafta?1" } });
    const ilk = bekleyen.get("hafta?1")!;
    rerender({ a: "hafta?2" });
    expect(ilk.signal.aborted).toBe(true);
    await act(async () => bekleyen.get("hafta?2")!.coz("ikinci"));
    expect(result.current.veri).toBe("ikinci");
    await act(async () => ilk.coz("birinci"));
    expect(result.current.veri).toBe("ikinci");
    expect(result.current.hata).toBeNull();
  });

  it("iptal edilen isteğin hatası ekrana düşmez", async () => {
    const { bekleyen, getir } = elleGetirici();
    const { result, rerender } = renderHook(({ a }) => useSorgu(a, getir(a)), { initialProps: { a: "x?1" } });
    const ilk = bekleyen.get("x?1")!;
    rerender({ a: "x?2" });
    await act(async () => ilk.reddet(new ApiHata("BAGLANTI_YOK")));
    expect(result.current.hata).toBeNull();
    expect(result.current.baglantiYok).toBe(false);
  });

  it("anahtar değişince önceki veri yenisi gelene kadar kalır, eski olarak işaretlenir", async () => {
    const { bekleyen, getir } = elleGetirici();
    const { result, rerender } = renderHook(({ a }) => useSorgu(a, getir(a)), { initialProps: { a: "y?1" } });
    expect(result.current.yukleniyor).toBe(true);
    await act(async () => bekleyen.get("y?1")!.coz("bir"));
    rerender({ a: "y?2" });
    expect(result.current.veri).toBe("bir");
    expect(result.current.eski).toBe(true);
    expect(result.current.yukleniyor).toBe(false);
    expect(result.current.tazeleniyor).toBe(true);
    await act(async () => bekleyen.get("y?2")!.coz("iki"));
    expect(result.current.veri).toBe("iki");
    expect(result.current.eski).toBe(false);
  });

  it("hata önceki veriyi silmez; bağlantı hatası işaretlenir (L-17)", async () => {
    const getir = vi.fn<(s: AbortSignal) => Promise<string>>().mockResolvedValueOnce("veri").mockRejectedValueOnce(new ApiHata("BAGLANTI_YOK"));
    const { result } = renderHook(() => useSorgu("z", getir));
    await waitFor(() => expect(result.current.veri).toBe("veri"));
    act(() => result.current.yenile());
    await waitFor(() => expect(result.current.baglantiYok).toBe(true));
    expect(result.current.veri).toBe("veri");
  });

  it("gecersizKil yalnız önekle eşleşeni yeniler; benzer ad karışmaz", async () => {
    const a = vi.fn(async (_s: AbortSignal) => "a");
    const b = vi.fn(async (_s: AbortSignal) => "b");
    function Ekran() {
      const s1 = useSorgu("kurslar?bransId=1", a);
      const s2 = useSorgu("kurslarim", b);
      return <p>{s1.veri}{s2.veri}</p>;
    }
    render(<Ekran />);
    await screen.findByText("ab");
    expect(a).toHaveBeenCalledTimes(1);
    await act(async () => gecersizKil("kurslar"));
    expect(a).toHaveBeenCalledTimes(2);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("önbellek: geri dönüşte veri hemen görünür, yine de tazelenir; oturum kapanınca kalmaz", async () => {
    const getir = vi.fn(async (_s: AbortSignal) => "kayit");
    const birinci = renderHook(() => useSorgu("liste", getir));
    await waitFor(() => expect(birinci.result.current.veri).toBe("kayit"));
    birinci.unmount();
    const ikinci = renderHook(() => useSorgu("liste", getir));
    expect(ikinci.result.current.veri).toBe("kayit");
    await waitFor(() => expect(getir).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(ikinci.result.current.tazeleniyor).toBe(false));
    ikinci.unmount();
    onbellekTemizle();
    const ucuncu = renderHook(() => useSorgu("liste", getir));
    expect(ucuncu.result.current.veri).toBeUndefined();
    await waitFor(() => expect(ucuncu.result.current.veri).toBe("kayit"));
  });

  it("null anahtar istek atmaz", () => {
    const getir = vi.fn(async (_s: AbortSignal) => "x");
    const { result } = renderHook(() => useSorgu(null, getir));
    expect(getir).not.toHaveBeenCalled();
    expect(result.current.yukleniyor).toBe(false);
  });
});

describe("useYazma", () => {
  const anahtari = (ek: YazmaEki) => ek.basliklar["Idempotency-Key"];

  it("aynı niyetin yeniden denemesi aynı anahtarı taşır; başarı sonrası yeni niyet yeni anahtar", async () => {
    const anahtarlar: Array<string | undefined> = [];
    const yap = vi.fn(async (_g: { a: number }, ek: YazmaEki) => {
      anahtarlar.push(anahtari(ek));
      if (anahtarlar.length === 1) throw new ApiHata("BAGLANTI_YOK");
      return "tamam";
    });
    const { result } = renderHook(() => useYazma(yap, { idempotent: true }));
    await act(async () => expect(result.current.calistir({ a: 1 })).rejects.toBeInstanceOf(ApiHata));
    expect(result.current.hata).toContain("Sunucuya ulaşılamadı");
    await act(async () => { await result.current.calistir({ a: 1 }); });
    await act(async () => { await result.current.calistir({ a: 1 }); });
    expect(anahtarlar[0]).toBeTruthy();
    expect(anahtarlar[1]).toBe(anahtarlar[0]);
    expect(anahtarlar[2]).not.toBe(anahtarlar[0]);
  });

  it("KONTENJAN_DOLU sonrası aynı gövdeyle bile yeni anahtar", async () => {
    const anahtarlar: Array<string | undefined> = [];
    const yap = vi.fn(async (_g: string, ek: YazmaEki) => {
      anahtarlar.push(anahtari(ek));
      throw new ApiHata("KONTENJAN_DOLU");
    });
    const { result } = renderHook(() => useYazma(yap, { idempotent: true }));
    await act(async () => expect(result.current.calistir("x")).rejects.toBeInstanceOf(ApiHata));
    await act(async () => expect(result.current.calistir("x")).rejects.toBeInstanceOf(ApiHata));
    expect(anahtarlar[1]).not.toBe(anahtarlar[0]);
  });

  it("gövde değişirse yeni niyet: sunucu IDEMPOTENCY_CAKISMASI vermez", async () => {
    const anahtarlar: Array<string | undefined> = [];
    const yap = vi.fn(async (_g: string, ek: YazmaEki) => {
      anahtarlar.push(anahtari(ek));
      throw new ApiHata("CAKISMA");
    });
    const { result } = renderHook(() => useYazma(yap, { idempotent: true }));
    await act(async () => expect(result.current.calistir("a")).rejects.toBeInstanceOf(ApiHata));
    await act(async () => expect(result.current.calistir("b")).rejects.toBeInstanceOf(ApiHata));
    expect(anahtarlar[1]).not.toBe(anahtarlar[0]);
  });

  it("çift gönderim tek istek; idempotent olmayan uçta başlık yok; başarı öneki geçersiz kılar", async () => {
    let bitir: (v: string) => void = () => {};
    const yap = vi.fn((_g: string, _ek: YazmaEki) => new Promise<string>((c) => { bitir = c; }));
    const okuma = vi.fn(async (_s: AbortSignal) => "liste");
    const { result } = renderHook(() => ({ y: useYazma(yap, { gecersiz: ["kurslar"] }), s: useSorgu("kurslar", okuma) }));
    await waitFor(() => expect(okuma).toHaveBeenCalledTimes(1));
    let p1: Promise<string>, p2: Promise<string>;
    act(() => {
      p1 = result.current.y.calistir("x");
      p2 = result.current.y.calistir("x");
    });
    expect(yap).toHaveBeenCalledTimes(1);
    expect(yap.mock.calls[0]![1].basliklar).toEqual({});
    expect(result.current.y.mesgul).toBe(true);
    await act(async () => {
      bitir("ok");
      await Promise.all([p1!, p2!]);
    });
    expect(result.current.y.mesgul).toBe(false);
    expect(okuma).toHaveBeenCalledTimes(2);
  });
});
