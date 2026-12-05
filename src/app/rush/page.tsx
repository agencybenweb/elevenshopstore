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
    <div className="min-h-screen overflow-x-clip pt-24 pb-28 md:pt-28 md:pb-20">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="mb-6 text-center">
          <span className="inline-block rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            Concours · 5 jours · classement en direct
          </span>
          <h1 className="mt-3 font-display text-5xl tracking-wide text-white md:text-7xl">
            ELEVEN <span className="text-primary">RUSH</span>
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            Aide Capitaine Onze à traverser Roanne de nuit avec son jetpack, gobe les fruits du dragon et fais le
            meilleur score. Les 2 premiers gagnent un bon d&apos;achat à dépenser en magasin !
          </p>
        </div>
        <RushGame />
      </div>
    </div>
  );
}
