"use client";

import { useState, useRef } from "react";
import { Award, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { formatDate } from "@/lib/utils/format";
import { escapeHtml } from "@/lib/utils/escape-html";

interface Props {
  attemptId: string;
  quizTitle: string;
}

interface CertData {
  userName:      string;
  quizTitle:     string;
  percentage:    number;
  passThreshold: number;
  issuedAt:      string;
  orgName:       string;
}

async function fetchCertData(attemptId: string): Promise<CertData | null> {
  const res = await fetch(`/api/quiz/${attemptId}/certificate`);
  if (!res.ok) return null;
  return res.json() as Promise<CertData>;
}

async function generatePdf(data: CertData): Promise<void> {
  // Dynamically import heavy libs — only loads when user clicks
  const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([
    import("jspdf"),
    import("html2canvas"),
  ]);

  // Build an off-screen certificate HTML element. Every value is escaped (QUIZ-011: titles/names are user input).
  const wrapper = document.createElement("div");
  wrapper.style.cssText = [
    "position:fixed", "top:-9999px", "left:-9999px",
    "width:800px", "height:566px", "padding:60px",
    "background:#fff", "font-family:Georgia,serif",
    "border:8px solid #1a365d", "box-sizing:border-box",
    "display:flex", "flex-direction:column", "align-items:center", "justify-content:center",
  ].join(";");

  wrapper.innerHTML = `
    <div style="text-align:center;width:100%;">
      <div style="font-size:11px;letter-spacing:4px;color:#718096;text-transform:uppercase;margin-bottom:8px;">
        ${escapeHtml(data.orgName)}
      </div>
      <div style="font-size:32px;font-weight:700;color:#1a365d;letter-spacing:2px;margin-bottom:4px;">
        ГЭРЧИЛГЭЭ
      </div>
      <div style="width:60px;height:3px;background:#d69e2e;margin:16px auto;"></div>
      <div style="font-size:12px;color:#718096;margin-bottom:24px;">Энэхүү гэрчилгээг олгоно</div>
      <div style="font-size:26px;font-weight:700;color:#2d3748;border-bottom:2px solid #d69e2e;display:inline-block;padding-bottom:4px;margin-bottom:20px;">
        ${escapeHtml(data.userName)}
      </div>
      <div style="font-size:12px;color:#718096;margin-bottom:6px;">дараах тестийг амжилттай өгснийг</div>
      <div style="font-size:16px;font-weight:600;color:#2d3748;margin-bottom:6px;">${escapeHtml(data.quizTitle)}</div>
      <div style="font-size:13px;color:#4a5568;margin-bottom:24px;">
        Оноо: <strong>${escapeHtml(data.percentage)}%</strong> &nbsp;|&nbsp; Тэнцэх босго: ${escapeHtml(data.passThreshold)}%
      </div>
      <div style="font-size:11px;color:#a0aec0;">Олгосон огноо: ${escapeHtml(formatDate(data.issuedAt))}</div>
    </div>
  `;

  document.body.appendChild(wrapper);

  try {
    const canvas = await html2canvas(wrapper, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
    });

    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({ orientation: "landscape", unit: "px", format: [800, 566] });
    pdf.addImage(imgData, "PNG", 0, 0, 800, 566);
    pdf.save(`certificate-${data.quizTitle.slice(0, 30).replace(/\s+/g, "-")}.pdf`);
  } finally {
    document.body.removeChild(wrapper);
  }
}

export function CertificateButton({ attemptId, quizTitle }: Props) {
  const [loading, setLoading] = useState(false);

  async function handleDownload() {
    setLoading(true);
    try {
      const data = await fetchCertData(attemptId);
      if (!data) {
        toast.error("Гэрчилгээ татахад алдаа гарлаа.");
        return;
      }
      await generatePdf(data);
      toast.success("Гэрчилгээ татагдлаа.");
    } catch {
      toast.error("PDF үүсгэхэд алдаа гарлаа.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={loading}
      className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-60 transition-colors"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Award className="h-4 w-4" />}
      {loading ? "Бэлтгэж байна..." : "Гэрчилгээ татах"}
    </button>
  );
}
