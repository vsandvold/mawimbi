/** Ten decibels are heard as twice, or half, as loud. */
const DB_PER_DOUBLING = 10;

/** By how much `db` makes a sound louder to the ear. */
export function loudnessFactor(db: number): number {
  return 2 ** (db / DB_PER_DOUBLING);
}
