import net from "node:net";

export interface CapturedEmail {
  from: string;
  to: string[];
  raw: string;
  decoded: string;
}

function decodeQuotedPrintable(input: string): string {
  return input
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Minimal RFC-5321 local SMTP capture server bound to 127.0.0.1:<ephemeral-port>.
 * Lets SmtpEmailProvider (nodemailer) execute real TCP SMTP transactions in tests
 * without Docker/Mailpit or mocking the provider.
 */
export class LocalSmtpTestServer {
  private server: net.Server | null = null;
  readonly messages: CapturedEmail[] = [];
  port = 0;

  async start(): Promise<number> {
    this.server = net.createServer((socket) => {
      let buffer = "";
      let inData = false;
      let dataLines: string[] = [];
      let mailFrom = "";
      let rcptTo: string[] = [];

      socket.write("220 foodloop.local ESMTP Ready\r\n");

      socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        while (buffer.includes("\r\n")) {
          const idx = buffer.indexOf("\r\n");
          const line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);

          if (inData) {
            if (line === ".") {
              inData = false;
              const raw = dataLines.join("\r\n");
              this.messages.push({
                from: mailFrom,
                to: [...rcptTo],
                raw,
                decoded: decodeQuotedPrintable(raw),
              });
              dataLines = [];
              mailFrom = "";
              rcptTo = [];
              socket.write("250 2.0.0 Ok: queued\r\n");
            } else {
              dataLines.push(line.startsWith("..") ? line.slice(1) : line);
            }
            continue;
          }

          const upper = line.toUpperCase();
          if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
            socket.write("250-foodloop.local\r\n250 SIZE 10485760\r\n");
          } else if (upper.startsWith("MAIL FROM:")) {
            mailFrom = line.slice(10).trim();
            socket.write("250 2.1.0 Ok\r\n");
          } else if (upper.startsWith("RCPT TO:")) {
            rcptTo.push(line.slice(8).trim());
            socket.write("250 2.1.5 Ok\r\n");
          } else if (upper === "DATA") {
            inData = true;
            dataLines = [];
            socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
          } else if (upper === "RSET") {
            mailFrom = "";
            rcptTo = [];
            socket.write("250 2.0.0 Ok\r\n");
          } else if (upper === "NOOP") {
            socket.write("250 2.0.0 Ok\r\n");
          } else if (upper === "QUIT") {
            socket.write("221 2.0.0 Bye\r\n");
            socket.end();
          } else {
            socket.write("250 Ok\r\n");
          }
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(0, "127.0.0.1", () => resolve());
    });

    const addr = this.server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Failed to bind LocalSmtpTestServer");
    }
    this.port = addr.port;
    return this.port;
  }

  clear(): void {
    this.messages.length = 0;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}
