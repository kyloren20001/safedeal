import { ethers } from "ethers";
import escrowAbi from "../contracts/SafeDealEscrow.json";

const CONTRACT_ADDRESS = import.meta.env.VITE_ESCROW_CONTRACT_ADDRESS;

export async function getEscrowContract() {
  if (!window.ethereum) throw new Error("MetaMask не установлен");

  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();

  return new ethers.Contract(CONTRACT_ADDRESS, escrowAbi, signer);
}

export async function parseDealCreated(receipt) {
  const iface = new ethers.Interface(escrowAbi);
  for (const log of receipt.logs) {
    try {
      const parsed = iface.parseLog(log);
      if (parsed?.name === "DealCreated") {
        return {
          dealId: parsed.args.dealId.toString(),
          buyer: parsed.args.buyer,
          seller: parsed.args.seller,
          amountWei: parsed.args.amountWei.toString(),
          deadline: parsed.args.deadline.toString(),
        };
      }
    } catch {}
  }
  return null;
}