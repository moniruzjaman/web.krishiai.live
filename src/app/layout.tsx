import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import TopNavbar from "@/components/TopNavbar";
import BottomNav from "@/components/BottomNav";
import AndroidStatusBarLoader from "@/components/AndroidStatusBarLoader";
import PullToRefreshProvider from "@/components/PullToRefreshProvider";
import { LocationProvider } from "@/context/LocationContext";
import { LanguageProvider } from "@/context/LanguageContext";
import ClientShell from "@/components/ClientShell";
import Providers from "@/components/Providers";
import { Analytics } from "@vercel/analytics/next";

export const metadata: Metadata = {
  applicationName: "Agri Wisdom",
  title: "Agri Wisdom — Learn, Teach, Progress",
  description:
    "Agri Wisdom বাংলাদেশের কৃষকদের জন্য বাংলা-প্রথম জ্ঞানভিত্তিক কৃষি সহায়ক প্ল্যাটফর্ম — ফসল নির্ণয়, আবহাওয়া, মাটি, বাজার, কৃষি টুল ও শেখার উপকরণ।",
  keywords: [
    "কৃষি",
    "Agri Wisdom",
    "বাংলাদেশ",
    "কৃষক",
    "ফসল",
    "ধান",
    "AI",
    "কৃষি প্রযুক্তি",
    "smart farming",
    "crop diagnosis",
    "agri-tech",
  ],
  authors: [{ name: "Abu Md. Moniruzjaman", url: "https://moniruzjaman.github.io/portfolio/" }],
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Agri Wisdom",
  },
  metadataBase: new URL("https://webkrishiailive.vercel.app"),
  alternates: { canonical: "/" },
  openGraph: {
    title: "Agri Wisdom — শিখি, শিখাই, এগিয়ে যাই",
    description: "শিখি, শিখাই, এগিয়ে যাই — জ্ঞানভিত্তিক কৃষির সহযাত্রী।",
    type: "website",
    url: "/",
    siteName: "Agri Wisdom",
    images: [
      {
        url: "/og-image.jpeg",
        width: 1200,
        height: 630,
        alt: "Agri Wisdom — শিখি, শিখাই, এগিয়ে যাই",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Agri Wisdom — শিখি, শিখাই, এগিয়ে যাই",
    description: "শিখি, শিখাই, এগিয়ে যাই — জ্ঞানভিত্তিক কৃষির সহযাত্রী।",
    images: ["/og-image.jpeg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="bn" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@300;400;500;600;700;800&display=swap"
        />
        <meta name="theme-color" content="#0b6623" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
        <link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192" />
        <link rel="icon" type="image/png" href="/icons/icon-512.png" sizes="512x512" />
      </head>
      <body
        className="antialiased bg-background text-foreground"
        style={{ fontFamily: "var(--font-bengali), sans-serif" }}
      >
        <Providers>
          <LanguageProvider>
          <LocationProvider>
            {/* Mobile shell — max-width centered, sticky nav */}
            <div className="flex flex-col h-dvh mx-auto w-full max-w-[768px] md:max-w-[768px] lg:max-w-[900px] xl:max-w-[1024px] bg-white dark:bg-gray-900 relative overflow-hidden">
              <AndroidStatusBarLoader />
              <TopNavbar />
              <PullToRefreshProvider>
                <main className="flex-1 pb-16">
                  {children}
                </main>
              </PullToRefreshProvider>
              <BottomNav />
            </div>
          </LocationProvider>
          </LanguageProvider>
          <ClientShell />
          <Toaster />
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
