/** Fastify günlüğü de worker günlüğü de bu şekle uyar. */
export interface IsGunlugu { error(o: object, m: string): void; info(o: object, m: string): void }
