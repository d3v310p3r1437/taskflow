import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import { ThemeProvider } from "@/components/theme-provider";
import { getOrgBranding } from "@/lib/get-org-branding";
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
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get("better-auth.session_token")?.value;
  const branding = await getOrgBranding(sessionToken);

  return (
    <html lang="mn" suppressHydrationWarning>
      <body
        className={geist.variable}
        style={
          branding?.brandAccentHsl
            ? ({ "--brand-accent": branding.brandAccentHsl } as React.CSSProperties)
            : undefined
        }
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
