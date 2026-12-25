import Link from "next/link";
import type { ReactNode } from "react";
import { REPO } from "@/lib/site";
import { ThemeToggle } from "./theme";
import { Mark } from "./mark";

const S = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => <section aria-labelledby={id}><h2 id={id} className="scroll-mt-20">{title}</h2>{children}</section>;
const Pre = ({ children }: { children: string }) => <pre tabIndex={0}><code>{children}</code></pre>;

const TOC = [["start", "Start"], ["model", "How it fits together"], ["templates", "Templates"], ["executions", "Executions"], ["agents", "Agents"], ["checkpoints", "Checkpoints"], ["lifecycle", "Lifecycle and recovery"], ["security", "Security"], ["cli", "Command line"], ["sdk", "SDK"], ["api", "REST API"]] as const;

const ROUTES: [string, string][] = [
  ["GET, POST /projects", "List or create projects"], ["PUT /projects/:id/secrets/:name", "Set a secret"], ["POST /network-policies", "Create a network policy"],
  ["GET, POST /templates", "List or build templates"], ["GET, POST /environments", "List or create machines"], ["POST /environments/:id/exec", "Run one command"], ["POST /environments/:id/start, /stop", "Start or stop"], ["DELETE /environments/:id", "Destroy a machine"],
  ["GET, POST /checkpoints", "List or take checkpoints"], ["GET, POST /forks", "List or fork machines"], ["GET, POST /executions", "List or submit executions"], ["POST /executions/:id/cancel, /rerun", "Cancel or run again"],
  ["GET /branches/:id/logs", "Read logs, or follow them as server-sent events"], ["GET /artifacts, /artifacts/:id/content", "List or download files"], ["GET /usage, /events, /audit-events", "What was used and what happened"],
];

export function Docs() {
  return (
    <div className="min-h-dvh">
      <a href="#article" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-bg">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-3 px-4 md:px-6">
          <Link href="/" className="flex min-h-11 items-center gap-2" aria-label="NIVRA home"><Mark className="size-7" /><span className="font-display text-[17px] font-semibold tracking-tight">NIVRA</span></Link><span className="text-sm text-ink-2">Docs</span>
          <div className="ml-auto flex items-center gap-2"><ThemeToggle /><Link href="/app" className="pill-ink">Open NIVRA</Link></div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1200px] grid-cols-[minmax(0,1fr)] gap-8 px-4 pb-24 pt-8 md:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="On this page" className="min-w-0 lg:sticky lg:top-20 lg:self-start"><ul className="flex gap-1 overflow-x-auto pb-2 lg:block lg:overflow-visible">{TOC.map(([id, t]) => <li key={id} className="shrink-0"><a href={`#${id}`} className="flex min-h-9 items-center whitespace-nowrap rounded-xl px-3 text-sm text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink pointer-coarse:min-h-11">{t}</a></li>)}</ul></nav>
        <main id="article" className="prose-nivra min-w-0">
          <h1>NIVRA docs</h1>
          <p>NIVRA sets up a Linux machine once, captures its memory and disk, and forks it into as many machines as a task needs. Each fork works alone. You get back logs, patches, files and measured times.</p>
          <S id="start" title="Start">
            <p>You need Node.js 22.18 or later, PostgreSQL, and a <a href="https://virtax.dev" target="_blank" rel="noreferrer">Virtax</a> cluster, which runs on Linux with KVM. Clone <a href={REPO} target="_blank" rel="noreferrer">the repository</a>, copy <code>.env.example</code> to <code>.env</code> and fill in <code>DATABASE_URL</code> and <code>NIVRA_SECRET</code>. Then:</p>
            <Pre>{`npm ci\nnpm run migrate\nnpm run build\nnpm start            # the website and the API\nnpm run worker       # in a second terminal: does the work`}</Pre>
            <p>Create an account, then connect your cluster in <Link href="/app/settings">Settings</Link>. To see the whole thing at work, make an API key and run the demo:</p>
            <Pre>{`NIVRA_API_KEY=nvk_... npm run demo`}</Pre>
          </S>
          <S id="model" title="How it fits together">
            <p>The control plane is the website and the API. It checks who you are, writes what you asked for to PostgreSQL and answers at once. A worker takes jobs from the database and does them, talking to Virtax through one adapter. Your commands only ever run inside Virtax machines, never on the control plane.</p>
            <ul><li><strong>Environment</strong>: a machine that stays up until you stop or destroy it.</li><li><strong>Template</strong>: a machine set up once and kept as a point.</li><li><strong>Checkpoint</strong>: a point taken from a machine at a moment you choose.</li><li><strong>Fork</strong>: a new machine that carries on from a point.</li><li><strong>Execution</strong>: one task given to 1 or more branches, each on its own fork.</li></ul>
          </S>
          <S id="templates" title="Templates">
            <p>Give a container image, files to copy in and setup commands. NIVRA boots the image, runs the commands in order, and captures the machine if all of them succeed. Processes that setup leaves running are running in every fork.</p>
            <p>Project secrets aren&apos;t available during setup, because they would be kept in the point and copied to every fork.</p>
          </S>
          <S id="executions" title="Executions">
            <p>An execution starts from a template, a checkpoint or a running environment. Running environments are captured first, so every branch still begins at the same instant. Each branch has its own command or agent, variables, secrets, network policy and time limit.</p>
            <p>If the workspace is under 256 MB, NIVRA compares it before and after and keeps the difference as <code>changes.patch</code>. A command can also write files to the folder in <code>NIVRA_ARTIFACTS</code>, and a summary, test counts and measurements as JSON to the file in <code>NIVRA_RESULT</code>:</p>
            <Pre>{`{\n  "summary": "Rewrote the report query.",\n  "tests": { "total": 6, "passed": 6, "failed": 0 },\n  "metrics": [{ "name": "Report time", "before": 27173.6, "after": 371.2, "unit": "ms" }]\n}`}</Pre>
          </S>
          <S id="agents" title="Agents">
            <ul><li><strong>Command</strong>: any shell command, including your own agent&apos;s command line.</li><li><strong>Model</strong>: a model you connect in <Link href="/app/settings/models">Settings</Link>. NIVRA calls it from the worker and runs the commands it asks for inside the branch.</li><li><strong>Demo engineer</strong>: a rule-based program for the sample app. It uses no model. It edits the code, runs the tests and measures the result.</li></ul>
          </S>
          <S id="checkpoints" title="Checkpoints">
            <p>A checkpoint holds memory, processor state and disk. Restoring one gives a new machine with the same files, processes and settings. Three things don&apos;t come back: time spent since, open connections to other machines, and anything that lives outside the machine. So the starting point is reproducible, but NIVRA doesn&apos;t promise that work run from it ends the same way.</p>
          </S>
          <S id="lifecycle" title="Lifecycle and recovery">
            <p>A branch goes from created to queued, provisioning, ready, running, checkpointing, completed, cleaning and cleaned. It can also end as failed, cancelled or timed out. Every step is saved before the next starts.</p>
            <p>A worker holds a lease on each job. If it stops, another worker picks the job up, finds the machine by its labels, and follows the command that is still running instead of starting it again. A reconciler removes machines, disks and networks that nothing refers to any more. It only looks at resources with this installation&apos;s own label.</p>
          </S>
          <S id="security" title="Security">
            <ul><li>Machines have no way out to the network unless you give them a policy. Virtax applies it outside the machine.</li><li>Virtax and model keys are encrypted in the database and used only by the server and the worker.</li><li>Secrets go to a branch only when you name them, and NIVRA keeps their values out of its own answers and server logs. A command that prints one puts it in that branch&apos;s output.</li><li>Every record belongs to an organization, and every query is limited to it.</li><li>Roles are viewer, developer, admin and owner. API keys can be limited to a role and a project.</li></ul>
            <p>A checkpoint keeps whatever is in memory, passwords included. Clear them before you take one.</p>
          </S>
          <S id="cli" title="Command line">
            <p>From the repository, <code>npx nivra</code> runs the command line. It asks for the key and saves it readable only by you.</p>
            <Pre>{`npx nivra login --url http://localhost:3000\nnpx nivra project create Orderbook\nnpx nivra template create orderbook --image docker.io/library/python:3.13-slim-bookworm \\\n  --upload demo/app --setup "python3 seed.py" --setup "python3 -m unittest" --wait\nnpx nivra execution submit --name "Two ideas" --template TEMPLATE_ID \\\n  --branch "Tests=python3 -m unittest" --branch "Numbers=python3 bench.py" --follow`}</Pre>
            <p>Add <code>--json</code> for output a script can read. Exit code 3 means that NIVRA worked but the task itself failed.</p>
          </S>
          <S id="sdk" title="SDK">
            <p><code>@nivra/sdk</code> is the typed client in <code>packages/sdk</code>. This website and the command line use it too.</p>
            <Pre>{`import { Nivra } from "@nivra/sdk";\n\nconst nivra = new Nivra({ url: "http://localhost:3000", apiKey: process.env.NIVRA_API_KEY });\nconst run = await nivra.executions.wait(executionId);\nfor (const branch of run.branches) console.log(branch.name, branch.outcome, branch.result?.summary);`}</Pre>
          </S>
          <S id="api" title="REST API">
            <p>Every address below starts with <code>/api/v1</code>. Send <code>Authorization: Bearer nvk_...</code>. Lists take <code>limit</code> and <code>cursor</code>. Send an <code>Idempotency-Key</code> header with a POST to make it safe to repeat.</p>
            <ul>{ROUTES.map(([r, t]) => <li key={r}><code>{r}</code><br />{t}</li>)}</ul>
            <p>Errors have one shape:</p>
            <Pre>{`{ "error": { "code": "not_found", "message": "There is no such execution" } }`}</Pre>
          </S>
        </main>
      </div>
    </div>
  );
}
