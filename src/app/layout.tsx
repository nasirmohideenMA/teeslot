import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import ErrorReporter from "@/components/ErrorReporter";
import UpdateCheck from "@/components/ui/UpdateCheck";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "TeeSlot",
  description: "Tee time booking for golf clubs",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "TeeSlot", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#1f6f43", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased`}>
        <ErrorReporter />
        <UpdateCheck />
        {children}
      </body>
    </html>
  );
}
