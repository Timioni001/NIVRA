import { loadEnv } from "../core/env.ts";
import { log } from "../core/log.ts";
import { closeClusters } from "../control/cluster.ts";
import { closeDb } from "../db/index.ts";
import { migrate } from "../db/migrate.ts";
import { Worker } from "./worker.ts";

loadEnv();
await migrate();
const worker = new Worker({ concurrency: Number(process.env.NIVRA_WORKER_CONCURRENCY ?? 8) });
worker.start();

let ending = false;
for (const name of ["SIGINT", "SIGTERM"] as const) {
  process.on(name, () => {
    if (ending) process.exit(1);
    ending = true;
    log.info("worker is stopping", { signal: name });
    void worker.stop().then(closeClusters).then(closeDb).then(() => process.exit(0), (error) => { log.error("worker did not stop cleanly", { error }); process.exit(1); });
  });
}
