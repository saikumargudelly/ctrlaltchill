import type { Metadata } from 'next';
import { IBM_Plex_Mono, Silkscreen } from 'next/font/google';
import './globals.css';

const silkscreen = Silkscreen({
  weight: ['400', '700'],
  variable: '--font-pixel',
  subsets: ['latin'],
});

const ibmPlexMono = IBM_Plex_Mono({
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono-retro',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'UNWIND // 98 — P2P Tabletop Suite',
  description:
    '2–5 player serverless P2P tabletop suite: Snakes & Ladders, Ludo, UNO, Dots & Boxes, and Connect 4.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${silkscreen.variable} ${ibmPlexMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
