"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, FileText, ExternalLink, Loader2 } from "lucide-react";
import { sanitizeHtml } from "@/lib/sanitize";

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

const VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

type PreviewMode = "image" | "pdf" | "video" | "docx" | "xlsx" | "none";

function getPreviewMode(file: { fileType: string | null; name: string }): PreviewMode {
  const mime = file.fileType ?? "";
  const name = file.name.toLowerCase();
  if (IMAGE_TYPES.has(mime)) return "image";
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (VIDEO_TYPES.has(mime) || /\.(mp4|webm|mov)$/.test(name)) return "video";
  if (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || name.endsWith(".docx")) return "docx";
  if (mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || name.endsWith(".xlsx")) return "xlsx";
  return "none";
}

export function FilePreviewDialog({ open, onOpenChange, file }: FilePreviewDialogProps) {
  const mode: PreviewMode = file ? getPreviewMode(file) : "none";

  const [docxHtml, setDocxHtml] = useState<string | null>(null);
  const [xlsxData, setXlsxData] = useState<string[][] | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    if (!file || !open || (mode !== "docx" && mode !== "xlsx")) {
      setDocxHtml(null);
      setXlsxData(null);
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);
    setDocxHtml(null);
    setXlsxData(null);

    const url = `/api/files/${file.id}/download`;

    if (mode === "docx") {
      (async () => {
        try {
          const [mammoth, res] = await Promise.all([import("mammoth"), fetch(url)]);
          const buffer = await res.arrayBuffer();
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
          if (!cancelled) setDocxHtml(sanitizeHtml(result.value));
        } catch {
          if (!cancelled) setDocxHtml(null);
        } finally {
          if (!cancelled) setLoadingPreview(false);
        }
      })();
    } else if (mode === "xlsx") {
      (async () => {
        try {
          const [XLSX, res] = await Promise.all([import("xlsx"), fetch(url)]);
          const buffer = await res.arrayBuffer();
          const wb = XLSX.read(new Uint8Array(buffer), { type: "array" });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: "" }) as string[][];
          if (!cancelled) setXlsxData(rows.slice(0, 100));
        } catch {
          if (!cancelled) setXlsxData(null);
        } finally {
          if (!cancelled) setLoadingPreview(false);
        }
      })();
    }

    return () => { cancelled = true; };
  }, [file?.id, mode, open]);

  if (!file) return null;

  const previewUrl = `/api/files/${file.id}/download?inline=1`;
  const downloadUrl = `/api/files/${file.id}/download`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl w-full overflow-hidden">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{file.name}</DialogTitle>
        </DialogHeader>

        <div className="mt-2">
          {mode === "image" && (
            <div className="rounded-lg overflow-y-auto overflow-x-hidden bg-muted/40 max-h-[60vh]">
              <img
                src={previewUrl}
                alt={file.name}
                className="w-full h-auto"
              />
            </div>
          )}

          {mode === "video" && (
            <div className="rounded-lg overflow-hidden bg-black max-h-[60vh] flex justify-center">
              <video src={previewUrl} controls className="max-h-[60vh] max-w-full">
                Энэ браузер видео дэмждэггүй.
              </video>
            </div>
          )}

          {mode === "pdf" && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">PDF файлыг шинэ таб дээр нээнэ үү.</p>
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

          {mode === "docx" && (
            <div className="rounded-lg border border-border bg-background max-h-[60vh] overflow-auto p-4">
              {loadingPreview ? (
                <div className="flex items-center justify-center py-12 gap-2 text-muted-foreground text-sm">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Уншиж байна...
                </div>
              ) : docxHtml === null ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <FileText className="h-10 w-10 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Docx файл уншихад алдаа гарлаа.</p>
                </div>
              ) : (
                <div
                  className="prose prose-sm dark:prose-invert max-w-none text-foreground p-4 [&_img]:max-w-full [&_table]:block [&_table]:overflow-x-auto [&_table]:max-w-full [&_pre]:overflow-x-auto [&_*]:max-w-full"
                  dangerouslySetInnerHTML={{ __html: docxHtml }}
                />
              )}
            </div>
          )}

          {mode === "xlsx" && (
            <div className="rounded-lg border border-border bg-background max-h-[60vh] overflow-auto">
              {loadingPreview ? (
                <div className="flex items-center justify-center py-12 gap-2 text-muted-foreground text-sm">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Уншиж байна...
                </div>
              ) : xlsxData === null || xlsxData.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <FileText className="h-10 w-10 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Excel файл уншихад алдаа гарлаа.</p>
                </div>
              ) : (
                <table className="text-xs border-collapse">
                  <tbody>
                    {xlsxData.map((row, ri) => (
                      <tr key={ri} className={ri === 0 ? "bg-muted/60 font-medium sticky top-0" : "hover:bg-muted/30"}>
                        {row.map((cell, ci) => (
                          <td key={ci} className="border border-border px-2 py-1 whitespace-nowrap max-w-[200px] truncate">
                            {String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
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
