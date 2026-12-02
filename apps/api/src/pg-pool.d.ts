declare module "pg" {
  import type { Duplex } from "node:stream";

  export class Pool {
    constructor(config: {
      connectionString: string;
      max?: number;
      idleTimeoutMillis?: number;
      connectionTimeoutMillis?: number;
      ssl?: { rejectUnauthorized: boolean };
      stream?: () => Duplex;
    });
    query<T>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
  }
}
