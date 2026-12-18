import type { ReactNode } from "react";

export const metadata = {
  title: "Rockary",
  description: "Rate your rock. Earn a medal. Make the top 100.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script defer src="https://app.merryshipmas.com/u.js" data-project="rockary"></script>
      </head>
      <body style={{ fontFamily: "Inter, system-ui, sans-serif", margin: 0 }}>{children}</body>
    </html>
  );
}
