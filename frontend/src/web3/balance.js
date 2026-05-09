import { ethers } from "ethers";
import { getDevProvider } from "./devWallet";

export function formatEthBalance(value) {
  const formatted = ethers.formatEther(value);
  const [whole, fraction = ""] = formatted.split(".");
  const trimmedFraction = fraction.slice(0, 4).replace(/0+$/, "");
  return trimmedFraction ? `${whole}.${trimmedFraction}` : whole;
}

export async function getEthBalance(address) {
  if (!address) {
    return null;
  }

  const provider = getDevProvider();
  const balance = await provider.getBalance(address);
  return formatEthBalance(balance);
}
