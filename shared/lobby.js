export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export function normalizeRoomCode(value) {
  return typeof value==='string'?value.trim().toUpperCase():'';
}
export function validRoomCode(code) {
  return code.length===CODE_LENGTH&&[...code].every(c=>CODE_ALPHABET.includes(c));
}

