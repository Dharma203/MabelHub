// Pakai: node scripts/migrate-leader-roles.cjs [--apply]
// Pisah role LEADER menjadi LEADER_SALES (arie_fajar) dan LEADER_SPECIALIST (leader). Dry-run tanpa --apply.
const fs = require("fs");
const path = require("path");
for (const line of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/);
  if (m) process.env[m[1]] ??= m[2].replace(/^(["'])(.*)\1$/, "$2");
}
const { MongoClient } = require("mongodb");

const TARGET = { arie_fajar: "LEADER_SALES", leader: "LEADER_SPECIALIST" };

(async () => {
  const client = await new MongoClient(process.env.MONGODB_URI).connect();
  const users = client.db(process.env.MONGODB_DB).collection("users");
  const left = await users.find({ role: "LEADER" }).toArray();
  for (const u of left) {
    const role = TARGET[u.username];
    console.log(`${u.username} (${u.email}): LEADER -> ${role ?? "(tidak dipetakan, dilewati)"}`);
    if (role && process.argv.includes("--apply")) await users.updateOne({ _id: u._id }, { $set: { role } });
  }
  if (left.length === 0) console.log("Tidak ada user ber-role LEADER.");
  await client.close();
})();
