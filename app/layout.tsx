import type { Metadata } from "next";
import Link from "next/link";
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
  title: "Relay — Delivery dashboard",
  description: "Endpoint health, delivery attempts and dead-letter replay for Relay.",
};

const navigation = [
  { href: "/", label: "Overview" },
  { href: "/endpoints", label: "Endpoints" },
  { href: "/deliveries", label: "Deliveries" },
];

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-canvas text-ink">
        <div className="flex min-h-screen">
          <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-surface px-5 py-6 md:flex">
            <Link href="/" className="block">
              <span className="text-lg font-semibold tracking-tight">Relay</span>
              <span className="mt-1 block text-xs text-muted">
                Webhook delivery console
              </span>
            </Link>

            <nav className="mt-8 flex flex-col gap-1">
              {navigation.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className="mt-auto pt-8 text-xs leading-relaxed text-muted">
              <p>Reads the Relay API server-side.</p>
              <p className="mt-1">Producer scoping comes from the API key.</p>
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex items-center justify-between border-b border-line px-6 py-4 md:px-10">
              <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted">
                Operations
              </span>
              <span className="font-mono text-xs text-muted">
                relay · at-least-once delivery
              </span>
            </header>
            <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 md:px-10">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
