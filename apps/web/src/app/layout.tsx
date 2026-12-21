import type { Metadata, Viewport } from "next"
import { Lexend, Noto_Sans_JP } from "next/font/google"
import { Toaster } from "@/components/atoms/Toaster"
import "./globals.css"
import { Providers } from "./providers"

const lexend = Lexend({
   subsets: ["latin"],
   variable: "--font-lexend",
   display: "swap",
   adjustFontFallback: false,
})

const notoSansJP = Noto_Sans_JP({
   preload: false,
   variable: "--font-noto-sans-jp",
   display: "swap",
})

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://sonory.teamony.jp"

const jsonLd = JSON.stringify({
   "@context": "https://schema.org",
   "@type": "WebApplication",
   name: "Sonory",
   url: siteUrl,
   applicationCategory: "Productivity",
   operatingSystem: "All",
   browserRequirements: "Requires JavaScript",
}).replace(/</g, "\\u003c")

export const metadata: Metadata = {
   title: "Sonory",
   description:
      "周りの音を録音して、AI が分析し、時間・天気と一緒に記録するアプリ",
   manifest: "/manifest.json",
   metadataBase: new URL(siteUrl),
   appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "Sonory",
      startupImage: [
         {
            url: "/icons/icon-512x512.png",
            media: "(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2)",
         },
      ],
   },
   applicationName: "Sonory",
   keywords: [
      "音声録音",
      "AI分析",
      "地図",
      "PWA",
      "オフライン",
      "Sonory",
      "環境音",
      "スタンプ",
   ],
   authors: [{ name: "TeamONY" }],
   category: "lifestyle",
   icons: {
      apple: [
         {
            url: "/icons/icon-152x152.png",
            sizes: "152x152",
            type: "image/png",
         },
         {
            url: "/icons/icon-192x192.png",
            sizes: "192x192",
            type: "image/png",
         },
      ],
   },
   openGraph: {
      type: "website",
      title: "Sonory",
      description:
         "周りの音を録音して、AI が分析し、時間・天気と一緒に記録するアプリ",
      siteName: "Sonory",
      images: [
         {
            url: "/icons/icon-512x512.png",
            width: 512,
            height: 512,
            alt: "Sonory アプリアイコン",
         },
      ],
   },
   twitter: {
      card: "summary",
      title: "Sonory",
      description:
         "周りの音を録音して、AI が分析し、時間・天気と一緒に記録するアプリ",
      images: ["/icons/icon-512x512.png"],
   },
}

export const viewport: Viewport = {
   width: "device-width",
   initialScale: 1,
   maximumScale: 1,
   userScalable: false,
   viewportFit: "cover",
   themeColor: "#1a202c",
}

export default function RootLayout({
   children,
}: Readonly<{
   children: React.ReactNode
}>) {
   return (
      <html lang="ja">
         <head>
            <link rel="mask-icon" href="/Sonory-App-Icon.svg" color="#1a202c" />
            <link rel="preconnect" href="https://api.mapbox.com" />
            <link rel="preconnect" href="https://api.open-meteo.com" />
            <script type="application/ld+json">{jsonLd}</script>
         </head>
         <body
            className={`${lexend.variable} ${notoSansJP.variable} touch-manipulation antialiased`}
         >
            <Providers>{children}</Providers>
            <Toaster />
         </body>
      </html>
   )
}
