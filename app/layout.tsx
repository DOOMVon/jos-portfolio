import type { Metadata, Viewport } from "next";
import { fontClassNames } from "@/lib/fonts";
import { SOCIALS } from "@/lib/contacts/content";
import { LIGHT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const title = "Jo's Portfolio";
const description =
  "Malvin Jonathan. Software engineering, interaction design, and things built on purpose.";

export const metadata: Metadata = {
  metadataBase: new URL("https://jos-portfolio.vercel.app"),
  title,
  description,
  applicationName: title,
  authors: [{ name: "Malvin Jonathan", url: "https://github.com/DOOMVon" }],
  creator: "Malvin Jonathan",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "/",
    siteName: "Jo's Portfolio",
    title,
    description,
  },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  themeColor: "#181816",
  colorScheme: "dark",
};

const person = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: "Malvin Jonathan",
  url: "https://jos-portfolio.vercel.app",
  sameAs: SOCIALS.map(({ href }) => href),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontClassNames} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LIGHT_SCRIPT }} />
      </head>
      <body>
        {children}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(person) }}
        />
      </body>
    </html>
  );
}
