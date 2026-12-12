import pino from "pino";

export function createLogger(level = "info") {
  const pretty =
    process.env.NODE_ENV !== "production" && level !== "silent"
      ? { transport: { target: "pino-pretty", options: { colorize: true } } }
      : {};
  return pino({ level, ...pretty });
}

export type Logger = ReturnType<typeof createLogger>;
