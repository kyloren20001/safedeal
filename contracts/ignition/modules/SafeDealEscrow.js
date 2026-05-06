import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("SafeDealEscrowModule", (m) => {
  const escrow = m.contract("SafeDealEscrow", []);
  return { escrow };
});