"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, FileText, ExternalLink } from "lucide-react";

interface FilePreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: {
    id: string;
    name: string;
    fileType: string | null;
  } | null;
}

const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
]);

function getPreviewMode(file: { fileType: string | null; name: string }): "image" | "pdf" | "none" {
  const mime = file.fileType ?? "";
  if (IMAGE_TYPES.has(mime)) return "image";
  if (mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) return "pdf";
  return "none";
}

export function FilePreviewDialog({ open, onOpenChange, file }: FilePreviewDialogProps) {
  if (!file) return null;

  const mode = getPreviewMode(file);
  const previewUrl = `/api/files/${file.id}/download?inline=1`;
  const downloadUrl = `/api/files/${file.id}/download`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-full">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{file.name}</DialogTitle>
        </DialogHeader>

        <div className="mt-2">
          {mode === "image" && (
            <div className="flex justify-center rounded-lg overflow-hidden bg-muted/40 max-h-[60vh]">
              {/* Served through guarded API route — auth checked server-side */}
              <img
                src={previewUrl}
                alt={file.name}
                className="max-h-[60vh] max-w-full object-contain"
              />
            </div>
          )}

          {mode === "pdf" && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                PDF файлыг шинэ таб дээр нээнэ үү.
              </p>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-muted transition-colors"
              >
                <ExternalLink className="h-4 w-4" />
                PDF нээх
              </a>
            </div>
          )}

          {mode === "none" && (
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <FileText className="h-12 w-12 text-muted-foreground" />
              <div>
                <p className="font-medium">Урьдчилан харах боломжгүй</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Энэ төрлийн файлыг харах боломжгүй. Татаж авна уу.
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end mt-4">
          <a href={downloadUrl} download={file.name}>
            <Button variant="outline" size="sm" className="gap-2">
              <Download className="h-4 w-4" />
              Татах
            </Button>
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
