import type { Metadata, Viewport } from "next";
import { fontClassNames } from "@/lib/fonts";
import "./globals.css";

const title = "Malvin Jonathan | Full-Stack Developer and UI/UX Designer";
const description =
  "Malvin Jonathan. Software engineering, interaction design, and things built on purpose.";

export const metadata: Metadata = {
  metadataBase: new URL("https://jos-portfolio.vercel.app"),
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Jo's Portfolio",
    title,
    description,
  },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  themeColor: "#181818",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={fontClassNames}>
      <body>{children}</body>
    </html>
  );
}
