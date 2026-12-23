import { createServerFn } from "@tanstack/react-start";

export type VoiceBrief = {
  will: string;
  lines: string[];
  matters: { name: string; grade: string; line: string }[];
  held: string[];
  slip: string[];
};

export type VoiceAnswer = { ok: true; text: string } | { ok: false; error: string };

const spoken: number[] = [];

function clip(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function threeSentences(raw: string): string {
  const clean = raw.replace(/наружу/gi, "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const parts = clean.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const text = (parts.length ? parts.slice(0, 3) : [clean]).join(" ");
  return text.slice(0, 420);
}

export const readDeeper = createServerFn({ method: "POST" })
  .validator((input: VoiceBrief): VoiceBrief => {
    if (!input || typeof input.will !== "string" || !Array.isArray(input.lines) || !Array.isArray(input.matters)) {
      throw new Error("Нечего читать");
    }
    return {
      will: clip(input.will, 240),
      lines: input.lines.slice(0, 6).map((line) => clip(line, 240)),
      matters: input.matters.slice(0, 16).map((item) => ({
        name: clip(item?.name, 40),
        grade: clip(item?.grade, 8),
        line: clip(item?.line, 120),
      })),
      held: (input.held ?? []).slice(0, 8).map((name) => clip(name, 40)),
      slip: (input.slip ?? []).slice(0, 8).map((name) => clip(name, 40)),
    };
  })
  .handler(async ({ data }): Promise<VoiceAnswer> => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false, error: "Голос сейчас недоступен." };
    const now = Date.now();
    const recent = spoken.filter((at) => now - at < 60 * 60 * 1000);
    if (recent.length >= 12) return { ok: false, error: "Позже. Голос уже говорил в этот час." };
    recent.push(now);
    spoken.length = 0;
    spoken.push(...recent);
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        temperature: 0.2,
        max_tokens: 180,
        messages: [
          {
            role: "system",
            content:
              "Ты тихий голос книги Discipline in Silence. Пиши по-русски, на «ты», без восклицаний и без списка. Не выдумывай занятия, время, цели и площадки. Не используй слово «наружу». Медиа — не работа. Ровно три предложения. Первое: что уже сдвинулось в окне, без повтора процентов. Второе: что едет, именами из slip, или что держится. Третье: только пара из поля will — её имя и что её надо закрыть, новых дел нет. Фразу про пустоту говори лишь если в lines прямо сказано, что пар ещё нет.",
          },
          { role: "user", content: JSON.stringify(data) },
        ],
      }),
    });
    if (!res.ok) return { ok: false, error: "Голос не ответил." };
    const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    const content = body.choices?.[0]?.message?.content;
    const text = threeSentences(typeof content === "string" ? content : "");
    if (!text) return { ok: false, error: "Голос промолчал." };
    return { ok: true, text };
  });
