"use client";

import Image from "next/image";

export default function Hero({
  onShop,
}: {
  onShop: () => void;
}) {
  return (
    <section className="px-2 pt-2 sm:px-3" aria-label="Welcome">
      <div className="relative h-[142px] overflow-hidden rounded-xl sm:h-[156px] md:h-[170px]">
          <Image
            src="/products/__hero.jpg"
            alt="Grain field and warehouse in Kampala"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/80 via-slate-950/45 to-transparent" aria-hidden="true" />
          <div className="absolute inset-0 flex flex-col items-start justify-center gap-2 px-4 py-3 sm:px-6">
            <h1 className="max-w-3xl text-xl font-bold leading-tight text-white sm:text-2xl md:text-3xl">
              Buy maize, beans and sorghum. Delivered from Kampala.
            </h1>
            <p className="text-base font-medium text-white">Minimum order 100 kg.</p>
            <button
              onClick={onShop}
              className="min-h-11 rounded-lg bg-green-700 px-5 text-base font-bold text-white hover:bg-green-800"
            >
              Buy grain
            </button>
          </div>
      </div>
    </section>
  );
}
