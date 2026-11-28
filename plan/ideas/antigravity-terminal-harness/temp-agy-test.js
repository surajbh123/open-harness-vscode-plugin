const { spawn } = require("child_process");
const readline = require("readline");

const messages = [
  "Hi! Remember the secret code: JARVIS-42. Just reply with OK.",
  "What was the secret code I just told you?",
  "Multiply the number in that secret code by 2 and reply with just the result.",
];

// Session-only permissions (never saved to ~/.gemini/antigravity-cli/settings.json).
// Combined with Project + Shared + Global rules (precedence: deny > ask > allow).
// Note: On Windows, use `regex:` for commands with arguments (e.g. `command(regex:git .*)`).
const sessionSettings = JSON.stringify({
  permissions: {
    allow: [
      "read_file(*)",
      "write_file(src/)",
      "command(regex:git .*)",
      "command(regex:npm run (build|lint|test))",
    ],
    deny: ["command(rm -rf)"],
  },
});

const agyArgs = [
  "--input-format",
  "stream-json",
  "--output-format",
  "stream-json",
  "--settings",
  sessionSettings,
  // Optional overrides for this session only:
  // "--mode", "auto",                  // auto | accept-edits | plan
  // "--sandbox",                       // enable OS terminal sandbox
  // "--add-dir", "C:/path/to/extra",   // add extra directory to workspace context
  // "--dangerously-skip-permissions",  // auto-approve all tools without prompting
];

const child = spawn("agy", agyArgs, {
  cwd: process.cwd(),
  stdio: ["pipe", "pipe", "pipe"],
});

child.stderr.on("data", (chunk) => {
  process.stderr.write(chunk);
});

child.on("error", (err) => {
  console.error("Failed to start agy:", err.message);
  process.exit(1);
});

const rl = readline.createInterface({ input: child.stdout });

let turnIndex = 0;
let lastStepUsage = null;

function sendNext() {
  if (turnIndex >= messages.length) {
    child.stdin.end();
    return;
  }

  const text = messages[turnIndex];
  console.log(`\n--- Turn ${turnIndex + 1} [USER] ---`);
  console.log(text);
  lastStepUsage = null;

  const payload = JSON.stringify({
    event: "user",
    message: { content: text },
  });
  child.stdin.write(payload + "\n");
}

rl.on("line", (line) => {
  if (!line.trim()) return;

  let data;
  try {
    data = JSON.parse(line);
  } catch {
    return;
  }

  if (data.event === "init") {
    console.log(`Connected! conversation_id: ${data.conversation_id}`);
    if (data.init) {
      console.log("Session context:", {
        cwd: data.init.cwd,
        permission_mode: data.init.permission_mode,
      });
    }
  } else if (data.event === "step_update") {
    const step = data.step_update;
    if (step?.step_type === "agent_response" && step.usage) {
      lastStepUsage = step.usage;
    }
  } else if (data.event === "result") {
    const res = data.result;
    console.log(`--- Turn ${turnIndex + 1} [AGENT] ---`);
    console.log((res.response || "").trim());
    console.log("Conversation ID:", res.conversation_id);
    if (lastStepUsage) {
      console.log("This turn usage:", {
        input_tokens: lastStepUsage.input_tokens,
        cache_read_tokens: lastStepUsage.cache_read_tokens,
        output_tokens: lastStepUsage.output_tokens,
      });
    }
    console.log("Cumulative usage:", {
      input_tokens: res.usage?.input_tokens,
      cache_read_tokens: res.usage?.cache_read_tokens,
      output_tokens: res.usage?.output_tokens,
    });

    turnIndex++;
    sendNext();
  }
});

child.on("close", (code) => {
  console.log(`\nagy exited with code ${code}`);
});

// Kick off Turn 1 (init event arrives once the first turn starts)
sendNext();
