const fs = require("fs");
const path = require("path");

const artifactPath = path.resolve(
  __dirname,
  "../artifacts/contracts/SafeDealEscrow.sol/SafeDealEscrow.json"
);

const outPath = path.resolve(
  __dirname,
  "../../frontend/src/contracts/SafeDealEscrow.json"
);

const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(artifact.abi, null, 2));

console.log("ABI copied to frontend/src/contracts/SafeDealEscrow.json");