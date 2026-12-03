import { ConnectorAccount } from "./types";

export const connectors: ConnectorAccount[] = [
  { id: "email", label: "Email", status: "pending", scopes: ["forwarding-read", "inbound-webhook", "lark-mail-optional", "imap-smtp-advanced"] },
  { id: "lark", label: "Feishu / Lark CLI", status: "connected", scopes: ["im-read", "im-send-after-policy", "calendar-read", "calendar-write-after-approval"] },
  { id: "rss", label: "RSS", status: "connected", scopes: ["read-only"] },
  { id: "wechat", label: "WeChat via ChuAPI", status: "coming_soon", scopes: ["planned-read", "planned-send-after-approval"] }
];
