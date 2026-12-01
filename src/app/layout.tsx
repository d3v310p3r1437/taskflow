import type { Metadata } from "next";
import { headers } from "next/headers";
import { Geist } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

export const metadata: Metadata = {
  title: "TaskFlow",
  description: "Байгууллагын ажлын урсгалын систем",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 9.1: the strict CSP nonce set by src/proxy.ts — next-themes injects an inline <script>.
  // Reading headers() also keeps every page dynamic (a prerendered page would have no nonce).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="mn" suppressHydrationWarning>
      <body className={geist.variable}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
          nonce={nonce}
        >
          {children}
          <Toaster position="bottom-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
