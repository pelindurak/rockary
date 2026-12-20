import type { ReactNode } from "react";
import "./globals.css";
import CaveBackdrop from "./CaveBackdrop";

export const metadata = {
  metadataBase: new URL("https://rockary.vercel.app"),
  twitter: { card: "summary_large_image" },
  title: "Rockary",
  description: "Rate your rock. Earn a medal. Make the top 100.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="painted">
      <head>
        <script defer src="https://app.merryshipmas.com/u.js" data-project="rockary"></script>
      </head>
      <body>
        <CaveBackdrop />
        {children}
      </body>
    </html>
  );
}
