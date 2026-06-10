import type { Metadata } from 'next';
import { GeistMono } from 'geist/font/mono';
import './globals.css';

export const metadata: Metadata = {
 title: 'Content Gain, Editorial intelligence for SEO content',
 description:
 'Compare your article against the top of Google. Get specific, evidence-based critique and a one-click full rewrite.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
 return (
 <html lang="en" className={GeistMono.variable}>
 <body>{children}</body>
 </html>
 );
}
