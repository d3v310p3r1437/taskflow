"use client";

import { useState, useTransition } from "react";
import { KeyRound, Eye, EyeOff, Copy, Check, ShieldAlert } from "lucide-react";
import { ConfirmDialog, inputClass } from "@/components/shared";
import { resetUserPassword } from "@/server/actions/users";

interface Props {
  userId: string;
  userName: string;
}

export function PasswordResetSection({ userId, userName }: Props) {
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [customPassword, setCustomPassword] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset хийсний дараа — түр нууц үгийг НЭГ УДАА харуулна
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [revealTemp, setRevealTemp] = useState(true);
  const [copied, setCopied] = useState(false);

  function handleReset() {
    setError(null);
    startTransition(async () => {
      const result = await resetUserPassword(userId, customPassword || undefined);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setTempPassword(result.data.tempPassword);
      setRevealTemp(true);
      setCustomPassword("");
    });
  }

  async function handleCopy() {
    if (!tempPassword) return;
    try {
      await navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Хуулж чадсангүй. Гараар сонгоно уу.");
    }
  }

  return (
    <div className="max-w-xl space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-950">
          <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" />
        </div>
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-foreground">Нууц үг шинэчлэх</h3>
          <p className="text-xs text-muted-foreground">
            Шинэчилсний дараа хэрэглэгч дараагийн нэвтрэлтэд нууц үгээ заавал солино.
          </p>
        </div>
      </div>

      {/* Түр нууц үг харуулах — амжилттай reset-ийн дараа */}
      {tempPassword ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Энэ түр нууц үгийг <strong>дахин харуулахгүй</strong>. Хэрэглэгчид найдвартай
              сувгаар дамжуулна уу.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded-lg border border-border bg-muted px-3 py-2 font-mono text-sm text-foreground">
              {revealTemp ? tempPassword : "•".repeat(tempPassword.length)}
            </code>
            <button
              type="button"
              onClick={() => setRevealTemp((v) => !v)}
              className="rounded-lg border border-border bg-background p-2 text-muted-foreground hover:bg-muted"
              title={revealTemp ? "Нуух" : "Харах"}
            >
              {revealTemp ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
            >
              {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              {copied ? "Хуулсан" : "Хуулах"}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setTempPassword(null)}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Дуусгах
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Заавал биш: админ өөрөө утга оруулах */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-foreground" htmlFor="customPassword">
              Түр нууц үг (заавал биш)
            </label>
            <div className="relative">
              <input
                id="customPassword"
                type={showCustom ? "text" : "password"}
                value={customPassword}
                onChange={(e) => setCustomPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Хоосон орхивол систем санамсаргүй үүсгэнэ"
                className={`${inputClass} pr-10`}
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowCustom((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showCustom ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Хоосон орхихыг зөвлөнө — систем таамаглахад хэцүү нууц үг үүсгэнэ.
            </p>
          </div>

          {error && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={isPending}
            className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300 dark:hover:bg-amber-900"
          >
            {isPending ? "Шинэчилж байна..." : "Нууц үг шинэчлэх"}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Нууц үг шинэчлэх үү?"
        description={`"${userName}"-н нууц үг шинэчлэгдэж, тэр дараагийн нэвтрэлтэд заавал солино. Одоогийн нууц үг ажиллахаа болино.`}
        confirmLabel="Шинэчлэх"
        onConfirm={handleReset}
      />
    </div>
  );
}
