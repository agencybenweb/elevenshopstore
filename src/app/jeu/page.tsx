import type { Metadata } from 'next';
import ScratchGame from '@/components/game/ScratchGame';
import { siteConfig } from '@/config/site';

export const metadata: Metadata = {
  title: 'Ticket à gratter — Eleven Shop Roanne | Gagnez une réduction sur votre livraison',
  description: `Grattez votre ticket Eleven Shop : 1 chance sur 5 de gagner −3 € sur votre livraison, et un lot surprise sinon. Offre limitée 48 h.`,
};

export default function JeuPage() {
  return (
    <div className="min-h-screen overflow-x-clip pt-24 pb-28 md:pt-28 md:pb-20">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="mb-8 text-center">
          <span className="inline-block rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            Offre limitée · 100 % gagnant
          </span>
          <h1 className="mt-3 font-display text-4xl tracking-wide text-white md:text-6xl">
            TICKET À GRATTER
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            Grattez, gagnez, commandez : votre réduction s&apos;applique sur votre prochaine livraison{' '}
            {siteConfig.name} dans les {siteConfig.game.validityHours} h. Une seule partie par personne !
          </p>
        </div>
        <ScratchGame />
      </div>
    </div>
  );
}
