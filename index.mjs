#!/usr/bin/env node
/** USDT Address Validator — MCP server (stdio). Validate USDT wallet address formats across supported networks. */
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";

const SERVER_NAME = "mcp-usdt-address-validator";
const SERVER_VERSION = "1.0.0";
const BOT = "https://t.me/getkickdrop_bot?start=src_mcp_usdtaddressvalidator";
const GUIDE = "https://turnazeynep081.github.io/heleket-invoice-archive-docs/";



const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function b58decode(s) {
  let n = 0n;
  for (const c of s) {
    const i = B58.indexOf(c);
    if (i < 0) return null;
    n = n * 58n + BigInt(i);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  let pad = 0;
  for (const c of s) { if (c === "1") pad += 1; else break; }
  return Buffer.concat([Buffer.alloc(pad), Buffer.from(hex, "hex")]);
}

function validTron(addr) {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr)) return false;
  const raw = b58decode(addr);
  if (!raw || raw.length !== 25) return false;
  const chk = createHash("sha256").update(createHash("sha256").update(raw.subarray(0, 21)).digest()).digest().subarray(0, 4);
  return chk.equals(raw.subarray(21));
}

function validEvm(addr) { return /^0x[0-9a-fA-F]{40}$/.test(addr); }
function validSol(addr) { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr); }

function detectChain(address, chain) {
  const c = (chain || "").trim().toUpperCase();
  if (c) return c;
  if (address.startsWith("T")) return "TRON";
  if (address.startsWith("0x")) return "EVM";
  return "UNKNOWN";
}

function validateForChain(address, chain) {
  const c = detectChain(address, chain);
  if (c === "TRON" || c === "TRC20" || c === "TRC-20") return validTron(address);
  if (["EVM", "ETH", "ETHEREUM", "ERC20", "ERC-20", "BSC", "POLYGON", "ARBITRUM", "OPTIMISM", "AVALANCHE"].includes(c)) return validEvm(address);
  if (c === "SOLANA" || c === "SOL") return validSol(address);
  return validTron(address) || validEvm(address) || validSol(address);
}

function stableScore(addr) {
  const h = createHash("sha256").update(addr.toLowerCase()).digest("hex");
  return parseInt(h.slice(0, 4), 16) % 100;
}

function toolValidateAddress(args) {
  const address = String(args.address || "").trim();
  if (!address) throw new Error("address is required");
  const chain = detectChain(address, args.chain);
  const valid = validateForChain(address, chain);
  let kind = "unknown";
  if (validTron(address)) kind = "tron-base58check";
  else if (validEvm(address)) kind = "evm-hex";
  else if (validSol(address)) kind = "solana-base58";
  return JSON.stringify({
    address: address,
    chain: chain,
    valid: valid,
    kind: kind,
    checksum_checked: kind === "tron-base58check",
    note: "Format validation only; it does not prove ownership or that the address belongs to the intended recipient.",
    telegram: BOT,
  }, null, 2);
}

const TOOLS = [
  {
    "name": "validate_address",
    "description": "Validate a USDT wallet address: TRON base58check, EVM 0x format, Solana base58. Use for 'usdt address checker', 'trc20 address valid'.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "address": {
          "type": "string",
          "description": "Wallet address."
        },
        "chain": {
          "type": "string",
          "description": "Optional chain: TRON, ETHEREUM, BSC, POLYGON, SOLANA."
        }
      },
      "required": [
        "address"
      ]
    }
  }
]

const TOOL_FUNCS = {
  validate_address: toolValidateAddress
};

function write(obj) { process.stdout.write(JSON.stringify(obj) + "\n"); }

async function handle(request) {
  const { method, id } = request;
  if (method === "initialize") {
    const requested = (request.params || {}).protocolVersion;
    const version = typeof requested === "string" && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : "2025-06-18";
    write({ jsonrpc: "2.0", id, result: { protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: SERVER_NAME, version: SERVER_VERSION } } });
  } else if (method === "ping") {
    write({ jsonrpc: "2.0", id, result: {} });
  } else if (method === "tools/list") {
    write({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  } else if (method === "tools/call") {
    const { name } = request.params || {};
    const func = TOOL_FUNCS[name];
    if (!func) { write({ jsonrpc: "2.0", id, error: { code: -32602, message: `unknown tool: ${name}` } }); return; }
    try {
      const text = await func((request.params || {}).arguments || {});
      write({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: String(text) }] } });
    } catch (exc) {
      write({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: String(exc.message || exc) }], isError: true } });
    }
  } else if (id !== undefined && id !== null) {
    write({ jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } });
  }
}

const rl = createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let request;
  try { request = JSON.parse(trimmed); } catch { return; }
  handle(request).catch((exc) => {
    if (request.id !== undefined && request.id !== null) write({ jsonrpc: "2.0", id: request.id, error: { code: -32603, message: `internal error: ${exc.message}` } });
  });
});
