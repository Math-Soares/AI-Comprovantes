import {
  DisconnectReason,
  type WAMessage,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  makeWASocket,
  type proto,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import type { ReceiptPipeline } from "../../core/pipeline.js";
import type { WhatsAppPort, WhatsAppStatus } from "../../core/ports.js";
import type { Logger } from "../../logger.js";

type WASocket = ReturnType<typeof makeWASocket>;

const silentLogger = pino({ level: "silent" });

function extractImageMessage(
  message: proto.IMessage | null | undefined,
): proto.Message.IImageMessage | undefined {
  if (!message) return undefined;
  return (
    message.imageMessage ??
    message.ephemeralMessage?.message?.imageMessage ??
    message.viewOnceMessage?.message?.imageMessage ??
    message.viewOnceMessageV2?.message?.imageMessage ??
    message.viewOnceMessageV2Extension?.message?.imageMessage ??
    undefined
  );
}

function extractDocumentMessage(
  message: proto.IMessage | null | undefined,
): proto.Message.IDocumentMessage | undefined {
  if (!message) return undefined;
  return (
    message.documentMessage ??
    message.documentWithCaptionMessage?.message?.documentMessage ??
    message.ephemeralMessage?.message?.documentMessage ??
    undefined
  );
}

export interface BaileysOptions {
  enabled: boolean;
  authFolder: string;
  getGroupJid: () => Promise<string | null>;
  pipeline: ReceiptPipeline;
  logger: Logger;
}

export class BaileysWhatsAppIngress implements WhatsAppPort {
  private sock: WASocket | null = null;
  private qrDataUrl: string | null = null;
  private connected = false;
  private messagesReceived = 0;
  private messagesProcessed = 0;
  private errors = 0;
  private reconnections = 0;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private starting: Promise<void> | null = null;

  constructor(private readonly opts: BaileysOptions) {}

  async start(): Promise<void> {
    if (!this.opts.enabled || this.starting) return;
    this.stopped = false;
    this.starting = this.connect().catch((err) => {
      this.errors++;
      this.opts.logger.error({ err }, "Falha ao iniciar WhatsApp");
      this.scheduleReconnect();
    });
    await this.starting;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    try {
      this.sock?.end(undefined);
    } catch {
      this.connected = false;
    }
    this.sock = null;
    this.connected = false;
  }

  getStatus(): WhatsAppStatus {
    return {
      enabled: this.opts.enabled,
      connected: this.connected,
      messagesReceived: this.messagesReceived,
      messagesProcessed: this.messagesProcessed,
      errors: this.errors,
      reconnections: this.reconnections,
      hasQr: this.qrDataUrl !== null,
    };
  }

  async getQrDataUrl(): Promise<string | null> {
    return this.qrDataUrl;
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const delay = Math.min(30_000, 5_000 * Math.max(1, this.reconnectAttempts));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect().catch(() => this.scheduleReconnect());
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const { authFolder, logger } = this.opts;
    const { state, saveCreds } = await useMultiFileAuthState(authFolder);
    const { version, isLatest } = await fetchLatestBaileysVersion();
    logger.info({ version: version.join("."), isLatest }, "Baileys: versão obtida");

    const sock = makeWASocket({
      version,
      logger: silentLogger,
      printQRInTerminal: false,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, silentLogger),
      },
      syncFullHistory: false,
      markOnlineOnConnect: false,
    });
    this.sock = sock;

    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", (update) => {
      void this.handleConnectionUpdate(update);
    });
    sock.ev.on("messages.upsert", (event) => {
      void this.handleUpsert(sock, event.messages, event.type);
    });
  }

  private async handleConnectionUpdate(update: {
    connection?: string;
    qr?: string;
    lastDisconnect?: { error?: unknown };
  }): Promise<void> {
    const { logger } = this.opts;
    if (update.qr) {
      this.qrDataUrl = await QRCode.toDataURL(update.qr, { margin: 1, width: 320 });
      logger.info("Baileys: QR Code gerado localmente (veja em Configurações no painel)");
    }
    if (update.connection === "open") {
      this.connected = true;
      this.qrDataUrl = null;
      this.reconnectAttempts = 0;
      logger.info("Baileys: conectado ao WhatsApp");
    }
    if (update.connection === "close") {
      this.connected = false;
      const err = update.lastDisconnect?.error as
        | { output?: { statusCode?: number }; statusCode?: number }
        | undefined;
      const statusCode = err?.output?.statusCode ?? err?.statusCode ?? 0;
      if (statusCode === DisconnectReason.loggedOut) {
        logger.error(
          { authFolder: this.opts.authFolder },
          "Baileys: sessão encerrada (logout). Apague a pasta de auth e escaneie novamente.",
        );
        this.stopped = true;
        return;
      }
      this.reconnectAttempts++;
      this.reconnections++;
      logger.warn({ statusCode, attempt: this.reconnectAttempts }, "Baileys: reconectando");
      this.scheduleReconnect();
    }
  }

  private async handleUpsert(sock: WASocket, messages: WAMessage[], type: string): Promise<void> {
    if (type !== "notify" && type !== "append") return;
    for (const msg of messages) {
      try {
        await this.handleMessage(sock, msg);
      } catch (err) {
        this.errors++;
        this.opts.logger.error({ err }, "Baileys: erro ao processar mensagem");
      }
    }
  }

  private async handleMessage(sock: WASocket, msg: WAMessage): Promise<void> {
    if (msg.key.fromMe || !msg.message) return;
    const remoteJid = msg.key.remoteJid ?? "";
    if (!remoteJid || remoteJid === "status@broadcast" || remoteJid.endsWith("@newsletter")) {
      return;
    }
    this.messagesReceived++;

    const groupJid = await this.opts.getGroupJid();
    if (!groupJid) {
      this.opts.logger.info(
        { remoteJid, pushName: msg.pushName },
        "Baileys [descoberta]: GROUP_JID não configurado — copie o remoteJid para o painel",
      );
      return;
    }
    if (remoteJid !== groupJid) return;

    const sender = msg.key.participant ?? remoteJid;
    const image = extractImageMessage(msg.message);
    const document = extractDocumentMessage(msg.message);

    let buffer: Buffer | null = null;
    let mimeType = "image/jpeg";
    if (image) {
      mimeType = image.mimetype ?? "image/jpeg";
    } else if (document && (document.mimetype ?? "").includes("application/pdf")) {
      mimeType = "application/pdf";
    } else {
      return;
    }

    buffer = await downloadMediaMessage(
      msg,
      "buffer",
      {},
      { logger: silentLogger, reuploadRequest: sock.updateMediaMessage },
    );
    if (!buffer || buffer.length === 0) return;

    const outcome = await this.opts.pipeline.ingest({
      buffer: Buffer.from(buffer),
      mimeType,
      source: "whatsapp",
      whatsappSender: sender,
    });
    if (outcome.outcome === "created") this.messagesProcessed++;
    this.opts.logger.info(
      { outcome: outcome.outcome, reason: outcome.reason, sender },
      "Baileys: comprovante processado",
    );
  }
}
