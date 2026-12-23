/** Une arrivée sur un serveur. Les instants sont en millisecondes. */
export interface JoinEvent {
  id: string;
  at: number;
  accountCreatedAt: number;
  name: string;
  hasAvatar: boolean;
  /** Membres du serveur, arrivée comprise. */
  memberCount: number;
}

/** Un message écrit par un membre. */
export interface MessageEvent {
  authorId: string;
  channelId: string;
  at: number;
  /** Arrivée de l'auteur sur le serveur ; null si elle est inconnue. */
  joinedAt: number | null;
  /** Réduit aussitôt à une empreinte : jamais gardé. */
  text: string;
  /** Membres et rôles mentionnés ; `@everyone` compte pour un. */
  mentions: number;
  links: number;
  memberCount: number;
}

export type Kind = "joins" | "messages";

/** `raid` : fausses alertes rares, agir est raisonnable. `doubt` : à montrer à un modérateur. */
export type Level = "raid" | "doubt" | "calm";

export type Reason =
  | "many-joins"
  | "young-accounts"
  | "no-avatar"
  | "similar-names"
  | "same-creation-day"
  | "copied-text"
  | "many-channels"
  | "mentions"
  | "links"
  | "newcomers";

export interface Verdict {
  level: Level;
  kind: Kind;
  /** De 0 à 1. */
  score: number;
  /** Ce qui saute aux yeux, pour l'expliquer à un humain. Vide si le verdict est `calm`. */
  reasons: Reason[];
  /** Comptes probablement concernés, 50 au plus, du plus ancien au plus récent. Vide si `calm`. */
  members: string[];
}
