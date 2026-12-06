import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Textarea } from "@/components/ui/textarea";
import { tasks } from "@/lib/api";

const MCP_CMD = "claude mcp add ekagra -- ekagra-mcp";

function Step({ n, title, optional, children }: { n: number; title: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <section className="grid grid-cols-[24px_minmax(0,1fr)] gap-3 pb-8 sm:grid-cols-[28px_minmax(0,1fr)] sm:gap-4 sm:pb-9">
      <div className="mt-0.5 grid size-6 place-items-center rounded-full border text-xs text-muted-foreground">{n}</div>
      <div>
        <h2 className="mb-1 text-base font-semibold">
          {title}
          {optional && <span className="ml-2 text-xs font-normal text-muted-foreground">Optional</span>}
        </h2>
        {children}
      </div>
    </section>
  );
}

export function Welcome({ dir, onDone }: { dir: string | null; onDone: (added: number) => void }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);

  const add = async () => {
    const lines = text
      .split("\n")
      .map((l) => l.replace(/^\s*(?:[-*]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, "").trim())
      .filter(Boolean);
    if (!lines.length) {
      setNote({ text: "Type at least one task.", error: true });
      ref.current?.focus();
      return;
    }
    if (lines.length > 200) return setNote({ text: "That's a lot. Add up to 200 at a time.", error: true });
    setBusy(true);
    let added = 0;
    try {
      for (const title of lines) {
        await tasks.add(title, "inbox");
        added++;
      }
    } catch (e) {
      setNote({ text: `Added ${added}, then: ${(e as Error).message}`, error: true });
      setBusy(false);
      return;
    }
    setBusy(false);
    onDone(added);
  };

  return (
    <div className="mx-auto max-w-2xl px-5 pt-8 pb-16 sm:px-6 sm:pt-12 sm:pb-20">
      <div className="mb-10 flex items-center gap-2 font-semibold sm:mb-14">
        <span className="size-1.5 rounded-full bg-tok-person" />
        ekagra
        <span lang="sa" className="ml-1.5 text-xs font-normal text-muted-foreground">
          एकाग्र · one-pointed focus
        </span>
      </div>
      <h1 className="mb-3 text-3xl font-semibold tracking-tight sm:text-4xl">Get everything out of your head.</h1>
      <p className="mb-9 text-base text-muted-foreground sm:mb-11">
        Your tasks live in plain markdown files
        {dir && (
          <>
            {" "}
            in <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground">{dir}</code>
          </>
        )}
        . Nothing leaves this machine.
      </p>

      <Step n={1} title="Brain dump">
        <p className="mb-3 text-muted-foreground">
          Type everything on your plate, one per line. Don't sort it yet. Use #tags, +projects and @people if you like.
        </p>
        <Textarea
          ref={ref}
          rows={7}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setNote(null);
          }}
          aria-label="Tasks, one per line"
          placeholder={"Reply to Sam about the offsite\nRenew passport\nFix the flaky login test #quick\nQuote from @builder for the deck"}
          className="bg-card text-base leading-7 sm:text-sm"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button onClick={add} disabled={busy}>
            Add to inbox
          </Button>
          {note && (
            <span role="status" className={note.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
              {note.text}
            </span>
          )}
        </div>
      </Step>

      <Step n={2} title="Then, the routine">
        <ol className="list-decimal space-y-2 pl-5 text-muted-foreground marker:text-muted-foreground">
          <li>
            <b className="text-foreground">Sort your inbox.</b> Everything new lands in the Inbox. Move each task to the list where it belongs:{" "}
            <b className="text-foreground">To do</b> (you can start it now), <b className="text-foreground">Scheduled</b> (not until a date),{" "}
            <b className="text-foreground">Waiting on others</b> (someone else has the ball) or <b className="text-foreground">Someday</b> (just an
            idea). Or delete it.
          </li>
          <li>
            <b className="text-foreground">Pick three</b> each morning with the ☆. Those are your focus for today.
          </li>
          <li>
            <b className="text-foreground">Review weekly.</b> Press <Kbd>r</Kbd> once a week and spend 10 minutes tidying up.
          </li>
        </ol>
      </Step>

      <Step n={3} title="Let your coding agent help" optional>
        <p className="mb-3 text-muted-foreground">
          Then just ask: “add a task to chase Sam on Friday”, “plan my day”, “let's do my weekly review”.
        </p>
        <div className="mb-2.5 flex items-center justify-between gap-3 rounded-lg border bg-card py-2 pr-2 pl-3">
          <code className="overflow-x-auto font-mono text-[13px] whitespace-nowrap">{MCP_CMD}</code>
          <Button
            size="xs"
            variant="outline"
            onClick={() =>
              navigator.clipboard?.writeText(MCP_CMD).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
            }
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Cursor: add <code className="font-mono text-xs break-all">{'{"mcpServers":{"ekagra":{"command":"ekagra-mcp"}}}'}</code> to{" "}
          <code className="font-mono text-xs">~/.cursor/mcp.json</code>
        </p>
      </Step>

      <div className="flex flex-wrap items-center gap-4 border-t pt-6 sm:ml-11">
        <Button variant="outline" onClick={() => onDone(0)}>
          Go to the app
        </Button>
        <span className="text-sm text-muted-foreground">
          Press <Kbd>?</Kbd> in the app for keyboard shortcuts
        </span>
      </div>
    </div>
  );
}
