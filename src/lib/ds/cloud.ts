import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { mergeBooks, sanitize } from "./storage";
import type { State } from "./types";

export type CloudRow = { body: State; revision: number; updatedAt: number; stamp: number };

export type CloudSave = { ok: true; revision: number; stamp: number; body: State };

function millis(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export const loadCabinet = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<CloudRow | null> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ body: string; revision: number; updated_at: unknown; client_stamp: unknown }>`
      select body, revision, extract(epoch from updated_at) * 1000 as updated_at, client_stamp
      from cabinet
      where user_id = ${context.userId}
    `;
    const row = rows[0];
    if (!row) return null;
    const parsed = typeof row.body === "string" ? JSON.parse(row.body) : row.body;
    const body = sanitize(parsed);
    if (!body) return null;
    return {
      body,
      revision: Number(row.revision),
      updatedAt: millis(row.updated_at),
      stamp: millis(row.client_stamp),
    };
  });

export const saveCabinet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { body: unknown; revision: number; stamp: number }) => {
    const body = sanitize(input?.body);
    const revision = input?.revision;
    const stamp = Math.floor(Number(input?.stamp));
    if (!body || !Number.isInteger(revision) || revision < 0 || !Number.isFinite(stamp) || stamp < 0) {
      throw new Error("Не читается книга");
    }
    return { body, revision, stamp };
  })
  .handler(async ({ context, data }): Promise<CloudSave> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const userId = context.userId;
    const existing = await sql<{ body: string; revision: number; client_stamp: unknown }>`
      select body, revision, client_stamp from cabinet where user_id = ${userId}
    `;
    const row = existing[0];
    if (!row) {
      const encoded = JSON.stringify(data.body);
      const inserted = await sql<{ revision: number }>`
        insert into cabinet (user_id, body, revision, client_stamp)
        values (${userId}, ${encoded}, 1, ${data.stamp})
        returning revision
      `;
      return { ok: true, revision: Number(inserted[0]?.revision ?? 1), stamp: data.stamp, body: data.body };
    }
    const parsed = sanitize(typeof row.body === "string" ? JSON.parse(row.body) : row.body);
    const stored = parsed ?? data.body;
    const storedStamp = millis(row.client_stamp);
    const incomingWins = data.stamp >= storedStamp;
    const merged = incomingWins ? mergeBooks(data.body, stored) : mergeBooks(stored, data.body);
    const stamp = Math.max(data.stamp, storedStamp);
    const encoded = JSON.stringify(merged);
    const wrote = await sql<{ revision: number }>`
      update cabinet
      set body = ${encoded},
          revision = revision + 1,
          client_stamp = ${stamp},
          updated_at = now()
      where user_id = ${userId}
      returning revision
    `;
    return { ok: true, revision: Number(wrote[0]?.revision ?? row.revision), stamp, body: merged };
  });
