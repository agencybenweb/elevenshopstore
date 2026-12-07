import type { Metadata } from 'next';
import RushGame from '@/components/rush/RushGame';
import { siteConfig } from '@/config/site';

export const metadata: Metadata = {
  title: `${siteConfig.rush.name} — le concours Eleven Shop Roanne`,
  description: `Fais voler Capitaine Onze, gobe les fruits du dragon et grimpe au classement : ${siteConfig.rush.prizes[0]} pour le 1er, ${siteConfig.rush.prizes[1]} pour le 2e.`,
  // pas encore annoncé : on ne l'indexe pas
  robots: { index: false, follow: false },
};

export default function RushPage() {
  return (
    <div className="rush-page min-h-screen overflow-x-clip pt-24 pb-28 md:pt-28 md:pb-20">
      <div className="rush-scan" aria-hidden />
      <div className="relative mx-auto max-w-3xl px-4 sm:px-6">
        <div className="mb-6 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-black/60 px-3 py-1 font-display text-sm tracking-[0.25em] text-primary shadow-[0_0_20px_rgba(255,42,133,0.25)]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
            Concours · 5 jours · classement en direct
          </span>
          <h1 className="rush-title mt-3 font-display text-6xl tracking-wide text-white md:text-8xl" data-text="ELEVEN RUSH">
            ELEVEN <span className="rush-neon-pink">RUSH</span>
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-white/70">
            Aide Capitaine Onze à traverser Roanne de nuit avec son jetpack, gobe les fruits du dragon et fais le
            meilleur score. Les 2 premiers gagnent un bon d&apos;achat à dépenser en magasin !
          </p>
        </div>
        <RushGame />
      </div>
    </div>
  );
}
