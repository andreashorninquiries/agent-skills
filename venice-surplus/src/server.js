import { createApp } from './app.js';
import { loadConfig } from './config.js';

const LEASE_SWEEP_MS = 30_000;
const PAYOUT_MS = 60 * 60_000;

const config = loadConfig();
const { ctx, server, close } = createApp({ dbPath: config.dbPath, config });
const { inference, leases, payouts } = ctx.services;

// A failing job is logged and retried at its next interval.
function every(ms, name, job) {
  const run = () => {
    try {
      job();
    } catch (err) {
      console.error(`${name} failed:`, err);
    }
  };
  run();
  return setInterval(run, ms);
}

let timers = [];

async function stop(exitCode) {
  timers.forEach(clearInterval);
  await close();
  process.exit(exitCode);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    console.log(`${signal} received, shutting down`);
    stop(0);
  });
}

server.once('error', (err) => {
  console.error(`Cannot listen on ${config.host}:${config.port}: ${err.code}`);
  stop(1);
});
// Recovery and jobs wait until the port is ours, so a mistaken second start cannot touch live requests.
server.listen(config.port, config.host, () => {
  const recovered = inference.recover();
  if (recovered) console.log(`Refunded ${recovered} inference requests left open by a crash`);
  timers = [
    every(LEASE_SWEEP_MS, 'Lease sweep', () => leases.sweep()),
    every(PAYOUT_MS, 'Payout run', () => payouts.run()),
  ];
  console.log(`Spare prototype (test balances only) on http://${config.host}:${server.address().port}`);
});
