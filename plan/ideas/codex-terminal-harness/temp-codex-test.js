const { spawn } = require("child_process");
const readline = require("readline");

const messages = [
  "Hi! Remember the secret code: JARVIS-42. Just reply with OK.",
  "What was the secret code I just told you?",
  "Multiply the number in that secret code by 2 and reply with just the result.",
];

// Session-only configuration for `thread/start` (never persisted to ~/.codex/config.toml).
// - approvalPolicy: "untrusted" | "on-failure" | "on-request" | "never"
// - sandbox:        "read-only" | "workspace-write" | "danger-full-access"
const threadConfig = {
  cwd: process.cwd(),
  approvalPolicy: "never",
  sandbox: "workspace-write",
  // Optional overrides for this session only:
  // model: "gpt-5.4",
  // baseInstructions: "Be concise.",
};

// Spawn one persistent `codex app-server` process communicating via JSON-RPC 2.0 (NDJSON) over stdio.
// On Windows, `codex` installed via npm is a `.cmd` shim, so `shell: true` resolves it reliably.
const child = spawn("codex", ["app-server"], {
  cwd: process.cwd(),
  stdio: ["pipe", "pipe", "pipe"],
  shell: process.platform === "win32",
});

child.stderr.on("data", (chunk) => {
  process.stderr.write(chunk);
});

child.on("error", (err) => {
  console.error("Failed to start codex:", err.message);
  process.exit(1);
});

const rl = readline.createInterface({ input: child.stdout });

let nextId = 1;
let initRequestId = null;
let threadStartRequestId = null;
let threadId = null;
let turnIndex = 0;

let streamedText = "";
let finalAgentText = "";
let lastTurnUsage = null;
let cumulativeUsage = null;

function sendRequest(method, params) {
  const id = nextId++;
  const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params });
  child.stdin.write(payload + "\n");
  return id;
}

function sendNotification(method, params = {}) {
  const payload = JSON.stringify({ jsonrpc: "2.0", method, params });
  child.stdin.write(payload + "\n");
}

function sendResponse(id, result) {
  const payload = JSON.stringify({ jsonrpc: "2.0", id, result });
  child.stdin.write(payload + "\n");
}

function normalizeUsage(u) {
  if (!u) return null;
  return {
    input_tokens: u.inputTokens ?? u.input_tokens ?? 0,
    cached_input_tokens: u.cachedInputTokens ?? u.cached_input_tokens ?? 0,
    output_tokens: u.outputTokens ?? u.output_tokens ?? 0,
  };
}

function sendNextTurn() {
  if (turnIndex >= messages.length) {
    child.stdin.end();
    return;
  }

  const text = messages[turnIndex];
  console.log(`\n--- Turn ${turnIndex + 1} [USER] ---`);
  console.log(text);

  streamedText = "";
  finalAgentText = "";
  lastTurnUsage = null;

  sendRequest("turn/start", {
    threadId,
    input: [{ type: "text", text }],
  });
}

rl.on("line", (line) => {
  if (!line.trim()) return;

  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }

  // 1. Handle JSON-RPC responses to our requests
  if (msg.id !== undefined && !msg.method) {
    if (msg.error) {
      console.error("JSON-RPC error:", msg.error);
      child.stdin.end();
      return;
    }

    if (msg.id === initRequestId) {
      // Complete handshake before calling thread/start
      sendNotification("initialized", {});
      threadStartRequestId = sendRequest("thread/start", threadConfig);
    } else if (msg.id === threadStartRequestId) {
      threadId = msg.result?.thread?.id ?? msg.result?.threadId;
      console.log(`Connected! threadId: ${threadId}`);
      console.log("Session context:", {
        cwd: threadConfig.cwd,
        approvalPolicy: threadConfig.approvalPolicy,
        sandbox: threadConfig.sandbox,
      });
      sendNextTurn();
    }
    return;
  }

  // 2. Handle server-initiated approval requests (if approvalPolicy !== "never")
  if (msg.id !== undefined && msg.method) {
    if (
      msg.method === "item/commandExecution/requestApproval" ||
      msg.method === "item/fileChange/requestApproval"
    ) {
      // Auto-decline or auto-accept depending on your harness policy
      sendResponse(msg.id, { decision: "accept" });
    }
    return;
  }

  // 3. Handle streaming server notifications
  const { method, params } = msg;

  if (method === "item/agentMessage/delta") {
    const delta = params?.delta ?? params?.text ?? "";
    streamedText += delta;
  } else if (method === "item/completed") {
    const item = params?.item;
    if (item?.type === "agentMessage" && typeof item.text === "string") {
      finalAgentText = item.text;
    }
  } else if (method === "thread/tokenUsage/updated") {
    const usage = params?.tokenUsage;
    if (usage?.last) {
      lastTurnUsage = normalizeUsage(usage.last);
    }
    if (usage?.total) {
      cumulativeUsage = normalizeUsage(usage.total);
    }
  } else if (method === "turn/completed") {
    const reply = (finalAgentText || streamedText).trim();
    console.log(`--- Turn ${turnIndex + 1} [AGENT] ---`);
    console.log(reply);
    console.log("Thread ID:", threadId);
    if (lastTurnUsage) {
      console.log("This turn usage:", lastTurnUsage);
    }
    if (cumulativeUsage) {
      console.log("Cumulative usage:", cumulativeUsage);
    }

    turnIndex++;
    sendNextTurn();
  }
});

child.on("close", (code) => {
  console.log(`\ncodex app-server exited with code ${code}`);
});

// Kick off JSON-RPC handshake
initRequestId = sendRequest("initialize", {
  clientInfo: {
    name: "harnesskit-codex-demo",
    version: "0.1.0",
  },
});
