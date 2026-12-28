import { useState } from 'react';
import { X } from 'lucide-react';

interface SavePresetModalProps {
  open: boolean;
  initialName?: string;
  onClose: () => void;
  onSave: (name: string) => void;
}

export function SavePresetModal({
  open,
  initialName = '',
  onClose,
  onSave,
}: SavePresetModalProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setError('Bu ön ayar için bir ad girin.');
      return;
    }
    if (cleaned.length > 24) {
      setError('Adı 24 karakterin altında tutun.');
      return;
    }
    onSave(cleaned);
    setName('');
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Özel EQ ön ayarını kaydet"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#13161C] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-[family-name:var(--font-display)] text-lg font-semibold text-[#F2F5F9]">
              Özel Ön Ayarı Kaydet
            </h3>
            <p className="mt-1 text-xs text-[#8A94A6]">
              10 bant eğrinizi, bas güçlendirme, sanallaştırıcı, diyalog, Todoroki, zaman hizalama ve oda ayarlarınızı bu cihazda saklar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#8A94A6] transition-colors hover:bg-white/5 hover:text-[#F2F5F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5">
          <label
            htmlFor="preset-name-input"
            className="block text-xs font-medium text-[#D6DCE5]"
          >
            Ön ayar adı
          </label>
          <input
            id="preset-name-input"
            type="text"
            value={name}
            autoFocus
            maxLength={24}
            placeholder="örn. Gece Kulaklığı"
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            className="mt-2 w-full rounded-xl border border-white/12 bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F2F5F9] placeholder-[#606A7B] transition-colors focus:border-[#38A3F1] focus:outline-none"
          />
          {error && <p className="mt-2 text-xs text-[#E59F3C]">{error}</p>}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl border border-white/10 bg-[#1A1E26] px-4 py-2 text-xs font-medium text-[#D6DCE5] transition-colors hover:bg-[#232833]"
          >
            İptal
          </button>
          <button
            type="submit"
            className="min-h-[42px] rounded-xl bg-[#38A3F1] px-4 py-2 text-xs font-semibold text-[#07131E] transition-colors hover:bg-[#52B2F5]"
          >
            Kaydet
          </button>
        </div>
      </form>
    </div>
  );
}
