import { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked in restricted frames
      setCopied(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#38A3F1]/40 bg-[#38A3F1]/12 px-3.5 py-2 text-xs font-medium text-[#E8F4FF] transition-colors hover:bg-[#38A3F1]/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-[#38A3F1]" aria-hidden="true" />
        Uygulamayı Yükle
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="AuraSpace uygulamasını yükle"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#13161C] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#38A3F1]/15 text-[#38A3F1]">
                  <Smartphone className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-[family-name:var(--font-display)] text-lg font-semibold text-[#F2F5F9]">
                    AuraSpace&apos;i Yükle
                  </h3>
                  <p className="mt-0.5 text-xs text-[#8A94A6]">
                    Çevrimdışı destekli bağımsız ana ekran uygulaması
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Yükleme talimatlarını kapat"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#98A2B3] transition-colors hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-5 space-y-3 text-sm text-[#D6DCE5]">
                <li className="flex items-center gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/8 font-mono text-xs text-[#38A3F1]">
                    1
                  </span>
                  <span className="flex items-center gap-1.5">
                    Safari&apos;de <Share className="h-4 w-4 text-[#38A3F1]" aria-hidden="true" /> Paylaş&apos;a dokunun
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/8 font-mono text-xs text-[#38A3F1]">
                    2
                  </span>
                  <span>Aşağı kaydırıp Ana Ekrana Ekle&apos;yi seçin</span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/8 font-mono text-xs text-[#38A3F1]">
                    3
                  </span>
                  <span>Tam ekran açmak için Ekle&apos;ye dokunun</span>
                </li>
              </ol>
            ) : (
              <div className="mt-5 space-y-4 text-sm text-[#D6DCE5]">
                <p className="text-xs leading-relaxed text-[#98A2B3]">
                  {typeof window !== 'undefined' && window.self !== window.top
                    ? 'Bu sayfa şu an önizleme penceresi içinde açık. Chrome bu görünümde "Uygulama yüklenemez" uyarısı verir; uygulamayı yayınlayıp doğrudan Chrome sekmesinde açın.'
                    : 'Tek tıkla yükleme penceresi görünmüyorsa, uygulamanın herkese açık yayın bağlantısını Chrome’da doğrudan açtığınızdan emin olun.'}
                </p>

                <div className="space-y-2.5 border-t border-white/8 pt-4">
                  <div className="text-xs font-semibold text-[#F2F5F9]">Android (Chrome)</div>
                  <p className="text-xs text-[#98A2B3]">
                    Bağımsız bağlantıyı Chrome&apos;da açıp üç nokta menüsüne (⋮) dokunun, ardından <span className="text-[#E8F4FF]">Uygulamayı yükle</span> veya <span className="text-[#E8F4FF]">Ana ekrana ekle</span> seçeneğini belirleyin.
                  </p>
                </div>

                <div className="space-y-2.5 border-t border-white/8 pt-4">
                  <div className="text-xs font-semibold text-[#F2F5F9]">Masaüstü (Chrome / Edge)</div>
                  <p className="text-xs text-[#98A2B3]">
                    Tarayıcı adres çubuğunun sağındaki <span className="text-[#E8F4FF]">Yükle</span> simgesine tıklayın.
                  </p>
                </div>

                <div className="space-y-2.5 border-t border-white/8 pt-4">
                  <div className="text-xs font-semibold text-[#F2F5F9]">iPhone / iPad (Safari)</div>
                  <p className="text-xs text-[#98A2B3]">
                    <span className="text-[#E8F4FF]">Paylaş</span> simgesine, ardından <span className="text-[#E8F4FF]">Ana Ekrana Ekle</span> seçeneğine dokunun.
                  </p>
                </div>
              </div>
            )}

            <div className="mt-6 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#1A1E26] px-4 py-2 text-xs font-medium text-[#E8F4FF] transition-colors hover:bg-[#232833]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#38A3F1]" aria-hidden="true" />
                    Bağlantı Kopyalandı
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#8A94A6]" aria-hidden="true" />
                    Bağlantıyı Kopyala
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[42px] rounded-xl bg-[#38A3F1] px-5 py-2 text-xs font-semibold text-[#07131E] transition-colors hover:bg-[#52B2F5]"
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
