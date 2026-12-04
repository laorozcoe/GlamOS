"use client";

import React, { useEffect, useRef, useState } from "react";
import { Upload, Trash2, Link2, Loader2, Image as ImageIcon } from "lucide-react";
import { toast } from "react-toastify";

/** Redimensiona en el navegador a max 512x512 conservando transparencia (PNG) para mantener peso bajo (~20-60 KB). */
async function resizeImageToDataUrl(file: File, maxSize = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("El archivo no es una imagen válida."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("No se pudo procesar la imagen."));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        // Preferir WebP si el navegador soporta transparencia WebP y es más ligero; si no PNG
        let out = canvas.toDataURL("image/webp", 0.9);
        if (!out.startsWith("data:image/webp")) {
          out = canvas.toDataURL("image/png");
        }
        resolve(out);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

interface LogoUploaderProps {
  businessId?: string;
  currentSrc: string;
  fallbackSrc?: string;
  hasCustomLogo: boolean;
  /** Si se pasa onSelectDataUrl (ej. en alta de salón nuevo), solo entrega la imagen lista sin llamar a la API todavía. */
  onSelectDataUrl?: (dataUrl: string | null) => void;
  /** Cuando edita un salón existente, se invoca tras subir/eliminar en /api/business/logo. */
  onSaved?: (newSrc: string | null) => void;
  compact?: boolean;
}

export default function LogoUploader({
  businessId,
  currentSrc,
  fallbackSrc,
  hasCustomLogo,
  onSelectDataUrl,
  onSaved,
  compact = false,
}: LogoUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<string>(currentSrc);
  const [customActive, setCustomActive] = useState<boolean>(hasCustomLogo);
  const [busy, setBusy] = useState(false);
  const [showUrlBox, setShowUrlBox] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setPreview(currentSrc);
    setCustomActive(hasCustomLogo);
    setImgError(false);
  }, [currentSrc, hasCustomLogo]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    if (!file.type.startsWith("image/")) {
      toast.error("Elige un archivo de imagen (PNG, JPG o WebP).");
      return;
    }

    setBusy(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 512);
      setImgError(false);

      if (onSelectDataUrl) {
        setPreview(dataUrl);
        setCustomActive(true);
        onSelectDataUrl(dataUrl);
        toast.success("Logo listo para guardar con el salón.");
        return;
      }

      const res = await fetch("/api/business/logo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId, dataUrl }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || "No se pudo subir el logo.");
        return;
      }
      setPreview(data.publicSrc || dataUrl);
      setCustomActive(true);
      onSaved?.(data.publicSrc || dataUrl);
      toast.success("Logo actualizado correctamente.");
    } catch (err: any) {
      toast.error(err?.message || "No se pudo procesar el logo.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExternalUrl = async () => {
    const clean = urlInput.trim();
    if (!clean) return;
    setBusy(true);
    try {
      if (onSelectDataUrl) {
        setPreview(clean);
        setCustomActive(true);
        setImgError(false);
        onSelectDataUrl(clean);
        setShowUrlBox(false);
        setUrlInput("");
        toast.success("URL de logo lista.");
        return;
      }

      const res = await fetch("/api/business/logo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId, externalUrl: clean }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || "URL de logo no válida.");
        return;
      }
      setPreview(data.publicSrc || clean);
      setCustomActive(true);
      setImgError(false);
      setShowUrlBox(false);
      setUrlInput("");
      onSaved?.(data.publicSrc || clean);
      toast.success("Logo actualizado desde URL.");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (onSelectDataUrl) {
        setPreview(fallbackSrc || "");
        setCustomActive(false);
        setImgError(false);
        onSelectDataUrl(null);
        return;
      }

      const q = businessId ? `?businessId=${encodeURIComponent(businessId)}` : "";
      const res = await fetch(`/api/business/logo${q}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("No se pudo restaurar el logo.");
        return;
      }
      setCustomActive(false);
      setImgError(false);
      setPreview(fallbackSrc || "");
      onSaved?.(null);
      toast.info("Se restauró el logo por defecto del salón.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 ${compact ? "p-3.5" : "p-4"}`}>
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 p-1.5 dark:border-gray-700 dark:bg-gray-800">
          {!imgError && preview ? (
            <img
              src={preview}
              alt="Logo del salón"
              onError={() => setImgError(true)}
              className="h-full w-full object-contain"
            />
          ) : (
            <ImageIcon size={28} className="text-gray-400" />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
          <div>
            <p className="text-sm font-bold text-gray-900 dark:text-white">
              Logo del salón (sin git push)
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Sube un PNG, JPG o WebP cuadrado (se optimiza automáticamente a 512×512) o pega una URL HTTPS (R2 / Blob).
            </p>
          </div>

          <div className="flex flex-wrap justify-center sm:justify-start gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {busy ? "Subiendo..." : "Subir imagen"}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setShowUrlBox((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            >
              <Link2 size={14} />
              Usar URL
            </button>

            {customActive && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRemove}
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:bg-gray-900 dark:text-red-400"
              >
                <Trash2 size={13} />
                Quitar
              </button>
            )}
          </div>
        </div>
      </div>

      {showUrlBox && (
        <div className="mt-3 flex gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://cdn.tusalon.com/logo.png"
            className="h-9 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 text-xs text-gray-900 focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          />
          <button
            type="button"
            disabled={busy || !urlInput.trim()}
            onClick={handleSaveExternalUrl}
            className="rounded-lg bg-gray-900 px-3.5 text-xs font-bold text-white hover:bg-gray-800 disabled:opacity-50 dark:bg-white dark:text-gray-900"
          >
            Guardar URL
          </button>
        </div>
      )}
    </div>
  );
}
