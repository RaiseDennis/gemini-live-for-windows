import { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";

const HOST_PROCESS_POLL_MILLISECONDS = 1000;
// A process of another user (or an elevated one) is alive, but may not be signalled
const PROCESS_DENIED_CODE = "EPERM";

const hostProcessIdSchema = z.coerce.number().int().positive();

const isProcessDenied = createGuard(z.object({ code: z.literal(PROCESS_DENIED_CODE) }));

// Signal 0 only asks whether the process exists
function isProcessRunning(processId: number) {
  try {
    process.kill(processId, 0);
    return true;
  } catch (error) {
    return isProcessDenied(error);
  }
}

export function readHostProcessId(rawValue: string | undefined) {
  const parsed = hostProcessIdSchema.safeParse(rawValue);
  if (!parsed.success) {
    return undefined;
  }

  return parsed.data;
}

export function watchHostProcess({ processId, onGone }: { processId: number; onGone: () => void }) {
  const timer = setInterval(() => {
    if (!isProcessRunning(processId)) {
      onGone();
    }
  }, HOST_PROCESS_POLL_MILLISECONDS);
  return () => clearInterval(timer);
}
