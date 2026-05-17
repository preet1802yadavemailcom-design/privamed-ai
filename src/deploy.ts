/**
 * PrivaMed AI — Contract Deployment Script
 * Run: npm run deploy
 */

import PrivaMedContract from "./privamed-contract";

async function main() {
  console.log("╔══════════════════════════════════════╗");
  console.log("║   PrivaMed AI — Contract Deployment  ║");
  console.log("╚══════════════════════════════════════╝\n");

  // In a full Midnight DApp, you would:
  // 1. Connect Midnight Lace wallet via MidnightProvider
  // 2. Deploy the compiled Compact contract
  // 3. Save the contract address for frontend use

  const nodeUrl        = process.env.MIDNIGHT_NODE_URL        || "wss://rpc.preprod.midnight.network";
  const indexerUrl     = process.env.MIDNIGHT_INDEXER_URL     || "https://indexer.preprod.midnight.network/api/v4/graphql";
  const proofServerUrl = process.env.MIDNIGHT_PROOF_SERVER    || "http://localhost:6300";

  console.log(`📡 Node:         ${nodeUrl}`);
  console.log(`🔍 Indexer:      ${indexerUrl}`);
  console.log(`🔐 Proof Server: ${proofServerUrl}\n`);

  console.log("ℹ️  To deploy:");
  console.log("   1. Start local dev stack: cd midnight-local-dev && npm start");
  console.log("   2. Ensure Midnight Lace wallet is connected");
  console.log("   3. Run: npx compactc contracts/privamed.compact --output src/generated/");
  console.log("   4. Then run this script again with a connected MidnightProvider");
  console.log("\n✅ Deploy script ready — connect wallet to proceed.");
}

main().catch(console.error);
