// lib/username.ts — unique usernames. usernames/{lowercase name} = uid, so
// two people can't have the same one. Official-sounding names are blocked.
import { get, ref, remove, set } from "firebase/database";
import { database } from "./firebase";

export const USERNAME_RE = /^[A-Za-z0-9_.]{3,20}$/;

const RESERVED = [
  "admin", "administrator", "campusnav", "campus_nav", "campus.nav",
  "support", "help", "helpdesk", "official", "moderator", "mod", "staff",
  "team", "unilag", "eventech", "even_tech", "even.tech", "system",
  "security", "root", "owner", "ceo",
];

export function usernameKey(name: string) {
  return name.trim().toLowerCase();
}

/** A message saying what's wrong with the username, or null if it's fine. */
export function usernameProblem(name: string): string | null {
  const n = name.trim();
  if (!USERNAME_RE.test(n)) {
    return "Username must be 3–20 letters or numbers (you can use _ and .), no spaces";
  }
  const k = usernameKey(n);
  if (
    RESERVED.includes(k) ||
    k.includes("campusnav") ||
    k.includes("admin") ||
    k.includes("official")
  ) {
    return "That username isn't allowed. Please pick another.";
  }
  return null;
}

/** True if nobody has it (or `uid` already owns it). Works before sign-up. */
export async function isUsernameFree(name: string, uid?: string) {
  const owner = (await get(ref(database, `usernames/${usernameKey(name)}`))).val();
  return !owner || owner === uid;
}

/**
 * Claims the username for `uid` (and frees `oldKey` if they had another).
 * Returns the saved key. Throws "taken" if someone else has it.
 */
export async function reserveUsername(uid: string, name: string, oldKey?: string | null) {
  const k = usernameKey(name);
  const owner = (await get(ref(database, `usernames/${k}`))).val();
  if (owner && owner !== uid) throw new Error("That username is taken. Try another.");
  if (!owner) {
    try {
      await set(ref(database, `usernames/${k}`), uid);
    } catch {
      throw new Error("That username is taken. Try another.");
    }
  }
  if (oldKey && oldKey !== k) {
    await remove(ref(database, `usernames/${oldKey}`)).catch(() => {});
  }
  return k;
}