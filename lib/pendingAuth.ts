// Remembers the place a guest picked so we can route to it after sign-in.
let pending: any = null;

export function setPendingDestination(dest: any) {
  pending = dest;
}
export function peekPendingDestination() {
  return pending;
}
export function clearPendingDestination() {
  pending = null;
}