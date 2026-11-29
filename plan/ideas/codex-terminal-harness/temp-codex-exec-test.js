const { spawn } = require("child_process");
const readline = require("readline");

const messages = [
  "Hi! Remember the secret code: JARVIS-42. Just reply with OK.",
  "What was the secret code I just told you?",
  "Multiply the number in that secret code by 2 and reply with just the result.",
];

// Alternative to `codex app-server`: spawns `codex exec --json` for Turn 1,
// then `codex exec resume <thread_id> --json` for each follow-up turn.
// Simpler protocol (no JSON-RPC handshake), at the cost of spawning a process per turn.

let threadId = null;
const cumulativeUsage = {
  input_tokens: 0,
  cached_input_tokens: 0,
  output_tokens: 0,
};

function runTurn(turnIndex) {
  return new Promise((resolve, reject) => {
    const text = messages[turnIndex];
    console.log(`\n--- Turn ${turnIndex + 1} [USER] ---`);
    console.log(text);

    const args = threadId
      ? ["exec", "resume", threadId, "--json", text]
      : [
          "exec",
          "--json",
          "--sandbox",
          "workspace-write",
          // Optional overrides:
          // "--model", "gpt-5.4",
          // "--full-auto",
          // "--skip-git-repo-check",
          text,
        ];

    const child = spawn("codex", args, {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    });

    child.stderr.on("data", (chunk) => {
      process.stderr.write(chunk);
    });

    child.on("error", (err) => {
      reject(new Error(`Failed to start codex: ${err.message}`));
    });

    const rl = readline.createInterface({ input: child.stdout });

    let agentReply = "";
    let turnUsage = null;

    rl.on("line", (line) => {
      if (!line.trim()) return;

      let data;
      try {
        data = JSON.parse(line);
      } catch {
        return;
      }

      if (data.type === "thread.started" && data.thread_id) {
        threadId = data.thread_id;
        console.log(`Connected! thread_id: ${threadId}`);
      } else if (
        data.type === "item.completed" &&
        data.item?.type === "agent_message"
      ) {
        agentReply = data.item.text || "";
      } else if (data.type === "turn.completed" && data.usage) {
        turnUsage = {
          input_tokens: data.usage.input_tokens ?? 0,
          cached_input_tokens: data.usage.cached_input_tokens ?? 0,
          output_tokens: data.usage.output_tokens ?? 0,
        };
        cumulativeUsage.input_tokens += turnUsage.input_tokens;
        cumulativeUsage.cached_input_tokens += turnUsage.cached_input_tokens;
        cumulativeUsage.output_tokens += turnUsage.output_tokens;
      }
    });

    child.on("close", (code) => {
      console.log(`--- Turn ${turnIndex + 1} [AGENT] ---`);
      console.log(agentReply.trim());
      console.log("Thread ID:", threadId);
      if (turnUsage) {
        console.log("This turn usage:", turnUsage);
      }
      console.log("Cumulative usage:", { ...cumulativeUsage });

      if (code !== 0) {
        reject(new Error(`codex exec exited with code ${code}`));
      } else {
        resolve();
      }
    });
  });
}

(async () => {
  try {
    for (let i = 0; i < messages.length; i++) {
      await runTurn(i);
    }
    console.log("\nAll turns completed.");
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
})();
