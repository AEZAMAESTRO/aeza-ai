import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AEZA AI",
  description: "Uncensored AI chat — no filters, no lectures.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="theme-dark" suppressHydrationWarning>
      <head>
        {/* Apply stored theme + text size before first paint, so there is no flash. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{
  var s=null;
  for(var i=0;i<localStorage.length;i++){
    var k=localStorage.key(i);
    if(k&&k.indexOf('aeza_settings_')===0){s=JSON.parse(localStorage.getItem(k)||'{}');break;}
  }
  var t=(s&&s.theme)==='light'?'light':'dark';
  document.documentElement.classList.add('theme-'+t);
  document.documentElement.dataset.theme=t;
  document.documentElement.dataset.font=(s&&s.fontSize)||'md';
}catch(e){}})();`,
          }}
        />
      </head>
      <body className={inter.className}>{children}</body>
    </html>
  );
}
