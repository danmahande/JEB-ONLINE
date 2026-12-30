import Link from "next/link";

export default function NotFound() {
  return (
    <main className="ms-root min-h-screen flex items-center justify-center bg-mist px-4">
      <div className="max-w-md w-full text-center rounded-2xl border border-line bg-white p-10 shadow-[0_1px_2px_rgba(23,61,43,0.06),0_12px_24px_-16px_rgba(23,61,43,0.28)]">
        <p className="ms-label text-hush mb-2">404 — not on any shelf</p>
        <h1 className="ms-serif-display text-3xl mb-4">
          This page doesn&apos;t exist
        </h1>
        <p className="text-sm text-hush mb-8 leading-relaxed">
          The page you asked for isn&apos;t stocked here — it may have moved or
          the address is off. The catalog, though, is full.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/?view=shop" className="ms-label ms-key inline-block px-8 py-4">
            ← BACK TO THE SHOP
          </Link>
          <Link href="/" className="ms-label border border-line inline-block px-8 py-4 hover:bg-ink hover:text-white transition-colors">
            HOME
          </Link>
        </div>
      </div>
    </main>
  );
}
