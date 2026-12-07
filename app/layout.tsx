import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Hand Sign",
  description: "Demo nhận diện cử chỉ tay (VSL) chạy trên trình duyệt",
  icons: { icon: "/icon.svg" },
  openGraph: {
    images: [{ url: "/thumbnail.png", width: 1200, height: 630, alt: "Hand Sign" }],
  },
  twitter: { card: "summary_large_image", images: ["/thumbnail.png"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
