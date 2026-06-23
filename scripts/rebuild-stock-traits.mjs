import { closePool, withClient } from "./lib/db.mjs";
import { rebuildStockTraitProfiles } from "./repositories/stock-traits.mjs";

function parseArgs(argv) {
  const args = {
    tradeDate: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    const next = argv[index + 1];
    if (raw === "--trade-date" && next) {
      args.tradeDate = next;
      index += 1;
    }
  }

  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.tradeDate) {
    throw new Error("Missing required --trade-date YYYY-MM-DD");
  }

  const result = await withClient((client) => rebuildStockTraitProfiles(client, args.tradeDate));
  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
