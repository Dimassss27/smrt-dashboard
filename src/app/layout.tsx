import type { Metadata } from "next";
import "./globals.css";
import { AppProvider } from "@/contexts/AppContext";

export const metadata: Metadata = {
  title: "SMRT AI Dashboard",
  description: "Platform Analitik dan Operasional Internal berbasis AI",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="h-full">
      <body className="h-full bg-[#f5f7fa]">
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
