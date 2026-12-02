"use client";

import "./globals.css";
import { ErrorScreen } from "@/components/shared/ErrorScreen";

/** 9.4: the root layout itself failed — replaces it, so it renders its own <html>/<body>. */
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="mn">
      <body>
        <ErrorScreen {...props} fullScreen />
      </body>
    </html>
  );
}
