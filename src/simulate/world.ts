// Un serveur ordinaire : ses membres, leurs noms, leurs phrases, sa vie quotidienne.
import type { JoinEvent, MessageEvent } from "../types.js";
import { DAY, HOUR, MINUTE, SECOND } from "../window.js";
import type { Random } from "./random.js";

export type SimEvent = ({ type: "join" } & JoinEvent) | ({ type: "message" } & MessageEvent);

export interface Person {
  id: string;
  name: string;
  createdAt: number;
  hasAvatar: boolean;
  joinedAt: number;
}

export type Tongue = "fr" | "en" | "es";

export interface Server {
  members: number;
  joinsPerDay: number;
  messagesPerDay: number;
  channels: number;
  /** Part des arrivées dont le compte a moins d'un mois. */
  youngShare: number;
  avatarShare: number;
  tongue: Tongue;
  regulars: Person[];
}

export const START = Date.UTC(2026, 0, 5);

const SYLLABLES = "ba be bo ca co da de di do el en fa fi ga go ha ja jo ka ki la le li lo lu ma me mi mo na ne ni no pa pe pi ra re ri ro sa se si so ta te ti to va ve vi za zo".split(" ");
const WORDS: Record<Tongue, string[]> = {
  fr: "je tu on il elle vous le la les un une des mon ton son avec sans pour dans sur chez mais donc alors encore jamais toujours demain hier ce soir matin serveur jeu partie carte niveau boss armure équipe mise jour bug écran clavier musique film série chat chien école travail pizza café vacances train voiture pluie soleil génial nul bizarre facile dur vite lent grand petit nouveau vieux cherche trouve joue regarde pense crois veux peux dois mange dors arrive pars merci pardon question réponse problème solution lien image photo vidéo message salon rôle règle idée projet code page version test dessin livre histoire monde ville maison".split(" "),
  en: "i you we he she they the a an my your his with without for in on at but so then still never always tomorrow yesterday tonight morning server game match map level boss armor team update bug screen keyboard music movie show cat dog school work pizza coffee holiday train car rain sun great bad weird easy hard fast slow big small new old search find play watch think believe want can must eat sleep arrive leave thanks sorry question answer problem solution link picture photo video message channel role rule idea project code page version test drawing book story world city house".split(" "),
  es: "yo tú nosotros él ella ustedes el la los un una mi tu su con sin para en sobre pero entonces todavía nunca siempre mañana ayer noche servidor juego partida mapa nivel jefe armadura equipo actualización error pantalla teclado música película serie gato perro escuela trabajo pizza café vacaciones tren coche lluvia sol genial malo raro fácil difícil rápido lento grande pequeño nuevo viejo busco encuentro juego miro pienso creo quiero puedo debo como duermo llego salgo gracias perdón pregunta respuesta problema solución enlace imagen foto vídeo mensaje canal rol regla idea proyecto código página versión prueba dibujo libro historia mundo ciudad casa".split(" "),
};
const SHORTS = ["gg", "lol", "mdr", "ok", "oui", "non", "yes", "no", "hey", "salut", "hola", "jaja", "xd", "ah", "wsh", "nice", "merci", "thanks", "gn", "👍", "😂", "❤️", "?", "+1"];
const FIRST = "emma lucas lea hugo jade louis alice noah lina adam chloe tom sarah leo anna max julia sam nina alex eva paul maria juan sofia carlos lucia diego marta pablo olivia james emily jack grace henry ella oscar ruby liam".split(" ");

export function sentence(random: Random, tongue: Tongue, min = 3, max = 14): string {
  return Array.from({ length: random.int(min, max) }, () => random.pick(WORDS[tongue])).join(" ");
}

export function chatter(random: Random, tongue: Tongue): string {
  if (random.chance(0.22)) return random.pick(SHORTS);
  if (random.chance(0.04)) return random.pick(["😂😂😂😂", "🔥🔥🔥", "❤️❤️❤️❤️", "👀👀"]);
  return sentence(random, tongue);
}

export function word(random: Random): string {
  return Array.from({ length: random.int(2, 4) }, () => random.pick(SYLLABLES)).join("");
}

export function ordinaryName(random: Random): string {
  const digits = () => String(random.int(0, 9999));
  return random.pick([
    () => word(random),
    () => word(random) + digits(),
    () => random.pick(FIRST) + digits(),
    () => `${random.pick(FIRST)}.${word(random)}`,
    // Forme proposée par Discord à l'inscription.
    () => `${word(random)}_${word(random)}${digits()}`,
    () => `xX_${word(random)}_Xx`,
    () => `${random.pick(FIRST)} ${word(random)}`,
  ])();
}

/** Âge d'un compte ordinaire, en jours. */
export function ordinaryAge(random: Random, youngShare: number): number {
  if (random.chance(youngShare)) return random.scale(0.01, 30);
  return Math.min(3900, Math.max(30, 850 * Math.exp(0.9 * random.normal())));
}

let serial = 0;
export function person(random: Random, at: number, youngShare: number, avatarShare: number, name = ordinaryName(random)): Person {
  const age = ordinaryAge(random, youngShare);
  return {
    id: String(++serial),
    name,
    createdAt: at - age * DAY,
    // Un compte tout neuf a rarement un avatar.
    hasAvatar: random.chance(age < 3 ? avatarShare * 0.4 : avatarShare),
    joinedAt: at,
  };
}

export function server(random: Random, at: number): Server {
  const members = Math.round(random.scale(25, 150_000));
  const joinsPerDay = Math.min(400, Math.max(0.1, members * random.scale(0.0005, 0.02)));
  const youngShare = random.scale(0.03, 0.45);
  const avatarShare = random.between(0.55, 0.95);
  const regulars = Array.from({ length: Math.min(members, random.int(12, 150)) }, () => {
    const joinedAt = at - random.scale(0.2, 900) * DAY;
    return { ...person(random, joinedAt, youngShare, avatarShare), joinedAt };
  });
  return {
    members,
    joinsPerDay,
    messagesPerDay: random.scale(20, 2500),
    channels: random.int(2, 25),
    youngShare,
    avatarShare,
    tongue: random.pick(["fr", "en", "es"] as const),
    regulars,
  };
}

export class Story {
  readonly events: SimEvent[] = [];
  constructor(readonly random: Random, readonly server: Server) {}

  join(at: number, who: Person): Person {
    who.joinedAt = at;
    this.events.push({
      type: "join", id: who.id, at, accountCreatedAt: who.createdAt, name: who.name,
      hasAvatar: who.hasAvatar, memberCount: this.server.members,
    });
    return who;
  }

  say(at: number, who: Person, channel: number, text: string, mentions = 0, links = 0): void {
    this.events.push({
      type: "message", authorId: who.id, channelId: String(channel), at, joinedAt: who.joinedAt,
      text, mentions, links, memberCount: this.server.members,
    });
  }

  channel(): number {
    // Quelques salons concentrent l'activité.
    return Math.floor(this.server.channels * this.random.next() ** 2);
  }

  newcomer(at: number, young = this.server.youngShare): Person {
    return person(this.random, at, young, this.server.avatarShare);
  }

  conversation(at: number, length: number, talkers: Person[], pace: number): void {
    const channel = this.channel();
    let t = at;
    for (let i = 0; i < length; i++) {
      const who = this.random.pick(talkers);
      this.say(t, who, channel, chatter(this.random, this.server.tongue), this.random.chance(0.08) ? 1 : 0, this.random.chance(0.03) ? 1 : 0);
      t += this.random.wait(pace);
    }
  }

  /** La vie ordinaire entre deux instants, plus calme la nuit. */
  daily(from: number, to: number): void {
    const { random, server } = this;
    const awake = (at: number) => 0.55 + 0.45 * Math.sin(((at % DAY) / DAY) * 2 * Math.PI - 2);
    for (let at = from + random.wait(DAY / server.joinsPerDay / 1.8); at < to; at += random.wait(DAY / server.joinsPerDay / 1.8)) {
      if (!random.chance(awake(at))) continue;
      const who = this.join(at, this.newcomer(at));
      if (random.chance(0.3)) this.say(at + random.scale(10, 900) * SECOND, who, this.channel(), chatter(random, server.tongue));
      if (random.chance(0.15)) server.regulars[random.int(0, server.regulars.length - 1)] = who;
    }
    const perDay = Math.max(1, server.messagesPerDay / 20);
    for (let at = from + random.wait(DAY / perDay / 1.8); at < to; at += random.wait(DAY / perDay / 1.8)) {
      if (!random.chance(awake(at))) continue;
      const talkers = Array.from({ length: random.int(1, 7) }, () => random.pick(server.regulars));
      this.conversation(at, random.int(3, 37), talkers, random.scale(4, 60) * SECOND);
    }
  }

  done(): SimEvent[] {
    return this.events.sort((a, b) => a.at - b.at);
  }
}

export { DAY, HOUR, MINUTE, SECOND };
