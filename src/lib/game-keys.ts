import { siteConfig } from '@/config/site';

/**
 * Clés liées à la session du jeu (siteConfig.game.round). Changer de session
 * change ces noms : chacun peut rejouer et les anciens bons mémorisés sont ignorés.
 * Utilisable côté client et serveur.
 */
export const GAME_ROUND = siteConfig.game.round;
export const GAME_COOKIE = `eleven_game_r${GAME_ROUND}`;
export const GAME_VOUCHER_KEY = `eleven_game_voucher_r${GAME_ROUND}`;
/** Anciennes clés localStorage à nettoyer */
export const OLD_GAME_VOUCHER_KEYS = [
  'eleven_game_voucher',
  ...Array.from({ length: GAME_ROUND - 1 }, (_, i) => `eleven_game_voucher_r${i + 1}`),
];
