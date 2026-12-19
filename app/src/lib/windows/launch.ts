import { spawn } from "node:child_process";

import { noop } from "@/lib/noop.ts";

interface LaunchCommand {
  file: string;
  args: readonly string[];
  env?: NodeJS.ProcessEnv;
  // For a program whose window is the point: it would otherwise inherit our hidden start
  isWindowShown?: boolean;
}

export type Launch = (command: LaunchCommand) => void;

// Starts a program on its own, the way a shortcut would: no console, not tied to our lifetime
export function launchDetached({ file, args, env = process.env, isWindowShown = false }: Parameters<Launch>[0]) {
  const child = spawn(file, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: !isWindowShown,
    env
  });
  child.on("error", noop);
  child.unref();
}
