"use client";

import { EllipsisVertical, Share, SquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { promptInstall } from "@/lib/pwa/install";
import { useInstallState } from "./use-install";

type Step = { icon?: React.ElementType; text: React.ReactNode };
const IOS: Step[] = [
  { icon: Share, text: <>Safari-ийн <b>Share</b> (Хуваалцах) товчийг дарна. Харагдахгүй бол эхлээд <b>•••</b> дарна.</> },
  { icon: SquarePlus, text: <>Жагсаалтыг доош гүйлгэж <b>Add to Home Screen</b> сонгоно.</> },
  { text: <><b>Add</b> дарна. Утасны дэлгэц дээр TaskFlow дүрс гарна.</> },
  { text: <>Дүрсээр нээгээд <b>нэг удаа дахин нэвтэрнэ</b>.</> },
];
const ANDROID: Step[] = [
  { icon: EllipsisVertical, text: <>Chrome-ийн баруун дээд буланд <b>⋮</b> дарна.</> },
  { icon: SquarePlus, text: <><b>Add to Home screen</b> эсвэл <b>Install app</b> (Дэлгэцэд нэмэх, Апп суулгах) сонгоно.</> },
  { text: <><b>Install</b> дарна. Утасны дэлгэц дээр TaskFlow дүрс гарна.</> },
];

function Steps({ title, steps }: { title: string; steps: Step[] }) {
  return (
    <section aria-label={title} className="rounded-xl border border-border bg-card p-5">
      <h2 className="mb-4 font-medium">{title}</h2>
      <ol className="space-y-4">
        {steps.map(({ icon: Icon, text }, i) => (
          <li key={i} className="flex items-start gap-3 text-sm">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden>{i + 1}</span>
            <span className="min-w-0 flex-1 pt-1">{text}</span>
            {Icon && <Icon className="mt-1 size-5 shrink-0 text-muted-foreground" aria-hidden />}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A phone sees its own steps; a computer sees both, to help somebody else. */
export function InstallGuide() {
  const state = useInstallState();
  if (state === "ready") {
    return (
      <div className="space-y-4 rounded-xl border border-border bg-card p-5">
        <p className="text-sm">Товчийг дараад утасны асуултад <b>Install</b> (Суулгах) гэж хариулна уу.</p>
        <Button className="h-11 w-full sm:w-auto" onClick={async () => { if (await promptInstall()) toast.success("Суулгалаа. Утасны дэлгэц дээрх дүрсээр нээнэ үү."); }}>Суулгах</Button>
      </div>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {state !== "android" && <Steps title="iPhone, iPad" steps={IOS} />}
      {state !== "ios" && <Steps title="Android" steps={ANDROID} />}
    </div>
  );
}
