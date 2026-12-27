import { app } from './app.ts';
import { getStatus, start } from './store.ts';

const port = Number(process.env.PORT ?? 8787);
// Local only unless asked otherwise; the Docker image sets HOST=0.0.0.0.
const host = process.env.HOST ?? '127.0.0.1';

app.listen(port, host, () => console.log(`OpenScope: http://localhost:${port}`));

await start();
const status = getStatus();
console.log(`${status.filter((s) => s.ok).length} of ${status.length} sources loaded`);
for (const s of status) if (!s.ok) console.warn(`  ${s.id}: ${s.error}`);
