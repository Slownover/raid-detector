// Mémoire d'un serveur : arrivées de la dernière heure, messages des dix dernières minutes, et
// rythme habituel avant cela. Bornée ; ni nom ni texte n'y entre, seulement des empreintes.
import { alike, fingerprint, normalize, type Print } from "./similarity.js";
import type { JoinEvent, MessageEvent } from "./types.js";

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const JOINS_MAX = 600;
export const MESSAGES_MAX = 400;
/** Une arrivée ou un message n'est comparé qu'aux derniers. */
const COMPARED = 150;
/** Le rythme habituel oublie lentement : deux jours. */
const HABIT_MS = 2 * DAY;
/** Plus court, un texte (« gg », « ok ») se répète sans que ce soit une copie. */
const SHORT = 10;

export interface Join {
  id: string;
  at: number;
  createdAt: number;
  hasAvatar: boolean;
  tailDigits: boolean;
  print: Print;
  /** Un autre compte récent a un nom proche. */
  similar: boolean;
}

export interface Sent {
  author: string;
  channel: string;
  at: number;
  joinedAt: number | null;
  print: Print;
  short: boolean;
  /** Presque aucune lettre : émojis, symboles. */
  wordless: boolean;
  mentions: number;
  links: number;
  /** Un autre auteur a écrit presque la même chose. */
  copied: boolean;
  /** Le même auteur l'a déjà écrit dans un autre salon. */
  crossposted: boolean;
}

/** Nombre moyen d'événements par heure, avant la fenêtre récente. */
class Habit {
  #sum = 0;
  #last = 0;
  add(at: number): void {
    this.#sum = this.#sum * Math.exp(-Math.max(0, at - this.#last) / HABIT_MS) + 1;
    this.#last = Math.max(at, this.#last);
  }
  perHour(now: number, since: number): number {
    const seen = Math.max(HOUR, now - since);
    const kept = this.#sum * Math.exp(-Math.max(0, now - this.#last) / HABIT_MS);
    return (kept * HOUR) / (HABIT_MS * (1 - Math.exp(-seen / HABIT_MS)));
  }
}

export class GuildWindow {
  readonly joins: Join[] = [];
  readonly messages: Sent[] = [];
  readonly joinHabit = new Habit();
  readonly messageHabit = new Habit();
  readonly since: number;
  lastAt: number;
  members = 0;

  constructor(at: number) {
    this.since = at;
    this.lastAt = at;
  }

  /** Les horloges reculent parfois de quelques millisecondes : le temps ne recule jamais ici. */
  #advance(at: number): number {
    this.lastAt = Math.max(at, this.lastAt);
    this.#trim(this.joins, HOUR, JOINS_MAX, this.joinHabit);
    this.#trim(this.messages, 10 * MINUTE, MESSAGES_MAX, this.messageHabit);
    return this.lastAt;
  }

  #trim(list: { at: number }[], span: number, max: number, habit: Habit): void {
    let old = 0;
    while (old < list.length && (this.lastAt - list[old]!.at >= span || list.length - old >= max)) {
      habit.add(list[old]!.at);
      old++;
    }
    if (old > 0) list.splice(0, old);
  }

  join(event: JoinEvent): void {
    const at = this.#advance(event.at);
    this.members = event.memberCount;
    const name = normalize(event.name);
    const letters = name.replace(/[\p{N} ]+/gu, "");
    const join: Join = {
      id: event.id,
      at,
      createdAt: event.accountCreatedAt,
      hasAvatar: event.hasAvatar,
      tailDigits: /\p{N}{2,}$/u.test(name),
      print: fingerprint(letters),
      similar: false,
    };
    if (letters.length >= 3) {
      for (const other of this.joins.slice(-COMPARED)) {
        if (alike(join.print, other.print)) join.similar = other.similar = true;
      }
    }
    this.joins.push(join);
  }

  message(event: MessageEvent): void {
    const at = this.#advance(event.at);
    this.members = event.memberCount;
    const text = normalize(event.text);
    const letters = (text.match(/\p{L}/gu) ?? []).length;
    const sent: Sent = {
      author: event.authorId,
      channel: event.channelId,
      at,
      joinedAt: event.joinedAt,
      print: fingerprint(text),
      short: text.length < SHORT,
      wordless: text.length > 0 && letters * 2 < text.length,
      mentions: event.mentions,
      links: event.links,
      copied: false,
      crossposted: false,
    };
    if (text.length > 0) {
      for (let i = Math.max(0, this.messages.length - COMPARED); i < this.messages.length; i++) {
        const other = this.messages[i]!;
        if (other.author === sent.author && (other.channel === sent.channel || sent.crossposted)) continue;
        if (!alike(sent.print, other.print)) continue;
        if (other.author === sent.author) sent.crossposted = true;
        else sent.copied = other.copied = true;
      }
    }
    this.messages.push(sent);
  }
}
