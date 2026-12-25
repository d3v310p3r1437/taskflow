"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shrinkPhoto } from "@/lib/storage/shrink-photo";
import { uploadViaRoute } from "@/lib/storage/upload-client";
import { MAX_SAFETY_PHOTOS } from "@/lib/validators/safety";

export type PickedPhoto = { fileUrl: string; fileName: string };

export function PhotoPicker({ photos, onChange, onBusy, disabled }: {
  photos: PickedPhoto[]; onChange: (p: PickedPhoto[]) => void; onBusy: (busy: boolean) => void; disabled?: boolean;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const made = useRef<string[]>([]);
  useEffect(() => { const urls = made.current; return () => urls.forEach((u) => URL.revokeObjectURL(u)); }, []);

  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!picked.length) return;
    const room = MAX_SAFETY_PHOTOS - photos.length;
    if (picked.length > room) toast.error(`Хамгийн ихдээ ${MAX_SAFETY_PHOTOS} зураг хавсаргана.`);
    setUploading(true); onBusy(true);
    let next = photos;
    for (const original of picked.slice(0, room)) {
      const file = await shrinkPhoto(original);
      if (!file) { toast.error(`${original.name}: зургийг уншиж чадсангүй. JPG, PNG зураг сонгоно уу.`); continue; }
      const res = await uploadViaRoute("safetyPhoto", file);
      if (!res.ok) { toast.error(res.error); continue; }
      const url = URL.createObjectURL(file);
      made.current.push(url);
      setPreviews((p) => ({ ...p, [res.data.url]: url }));
      next = [...next, { fileUrl: res.data.url, fileName: res.data.fileName }];
      onChange(next);
    }
    setUploading(false); onBusy(false);
  }

  const full = disabled || uploading || photos.length >= MAX_SAFETY_PHOTOS;
  return (
    <div className="space-y-3">
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2" data-testid="picked-photos">
          {photos.map((p, i) => (
            <li key={p.fileUrl} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previews[p.fileUrl]} alt={`Сонгосон зураг ${i + 1}`} className="size-24 rounded-md border border-border object-cover" />
              <button type="button" aria-label={`Зураг ${i + 1}-г хасах`} onClick={() => onChange(photos.filter((x) => x !== p))}
                className="absolute right-1 top-1 rounded-full border border-border bg-background p-1 text-foreground hover:text-danger-emphasis">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input ref={camera} type="file" className="hidden" onChange={add} aria-label="Камераар авах зураг" accept="image/*" capture="environment" />
      <input ref={gallery} type="file" className="hidden" onChange={add} aria-label="Сонгох зураг" accept="image/*" multiple data-testid="photo-input" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={full} onClick={() => camera.current?.click()}><Camera className="size-4" /> Зураг авах</Button>
        <Button type="button" variant="outline" disabled={full} onClick={() => gallery.current?.click()}><ImagePlus className="size-4" /> Зураг сонгох</Button>
        <span role="status" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          {uploading && <><Loader2 className="size-4 animate-spin" /> Хуулж байна</>} {photos.length}/{MAX_SAFETY_PHOTOS}
        </span>
      </div>
    </div>
  );
}
