"use client";
import { Button } from "./Button";
import { useRef, useState } from "react";

const repo = "dragmakex/uruk";
function marketplace(prefix: string, install = "install") {
  return [
    `${prefix} marketplace add ${repo}`,
    `${prefix} ${install} urukai@urukai`,
  ];
}
function skill(agent: string) {
  return [`npx skills add ${repo} --skill urukai -a ${agent}`];
}
const hosts: { name: string; commands: string[]; fallback?: string }[] = [
  {
    name: "Claude Code",
    commands: [`/plugin install urukai --marketplace ${repo}`],
  },
  { name: "Codex", commands: marketplace("codex plugin", "add") },
  {
    name: "GitHub Copilot CLI",
    commands: marketplace("copilot plugin", "install"),
    fallback: "copilot plugin install dragmakex/uruk:plugins/urukai",
  },
  { name: "Oh My Pi", commands: marketplace("omp plugin") },
  { name: "Pi", commands: [`pi install git:github.com/${repo}`] },
  { name: "OpenCode", commands: skill("opencode") },
  { name: "Cursor", commands: skill("cursor") },
  { name: "Hermes Agent", commands: skill("hermes-agent") },
  { name: "Gemini CLI", commands: skill("gemini-cli") },
  { name: "Other agents", commands: [`npx skills add ${repo} --skill urukai`] },
];
export function InstallPlugin() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [host, setHost] = useState(hosts[0]!);
  const [feedback, setFeedback] = useState("");
  const claude = host.name === "Claude Code";
  async function copy(command: string, index: number) {
    try {
      await navigator.clipboard.writeText(command);
      setFeedback(
        host.commands.length > 1
          ? `Command ${index + 1} copied.`
          : "Command copied.",
      );
    } catch {
      setFeedback("Select the command and copy it manually.");
    }
  }
  return (
    <>
      <Button
        variant="primary"
        size="cta"
        className="install"
        aria-haspopup="dialog"
        onClick={() => {
          setFeedback("");
          dialog.current?.showModal();
        }}
      >
        INSTALL
      </Button>
      <dialog aria-labelledby="install-title" ref={dialog}>
        <div className="title">
          <h2 id="install-title">Install Urukai</h2>
          <Button
            unstyled
            className="icon"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            ×
          </Button>
        </div>
        <label>
          Agent
          <select
            value={host.name}
            onChange={(event) => {
              setHost(hosts[event.currentTarget.selectedIndex]!);
              setFeedback("");
            }}
          >
            {hosts.map((h) => (
              <option key={h.name}>{h.name}</option>
            ))}
          </select>
        </label>
        <p>
          {claude
            ? "Paste this in Claude Code (2.1.275 or later)."
            : host.commands.length > 1
              ? "Run these in your terminal, one at a time."
              : "Run this in your terminal to install the research skill."}
        </p>
        {host.commands.map((command, i) => (
          <div className="command" key={command}>
            <code>{command}</code>
            <Button
              variant="outline"
              size="sm"
              aria-label={"Copy " + command}
              onClick={() => copy(command, i)}
            >
              Copy
            </Button>
          </div>
        ))}
        <div className="feedback" aria-live="polite">
          <span key={feedback}>{feedback}</span>
        </div>
        {host.fallback && (
          <p className="fallback">
            Or without registering the marketplace: <code>{host.fallback}</code>
          </p>
        )}
        <p>Start a new session and try:</p>
        <blockquote>
          Use Urukai to compare two explanations for urban heat islands. Cite
          the evidence.
        </blockquote>
        <a href="https://github.com/dragmakex/uruk/tree/main/plugins/urukai">
          View plugin source
        </a>
      </dialog>
    </>
  );
}
