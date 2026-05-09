export const DEFAULT_CHAIN_ID = 31337;
export const DEFAULT_CHAIN_RPC_URL = "http://127.0.0.1:8545";

function toChainHex(chainId) {
  return `0x${Number(chainId).toString(16)}`;
}

export async function ensureBrowserWalletNetwork(chainId = DEFAULT_CHAIN_ID) {
  if (!window.ethereum) {
    throw new Error("MetaMask не установлен");
  }

  const expectedChainId = Number(chainId || DEFAULT_CHAIN_ID);
  const currentChainHex = await window.ethereum.request({ method: "eth_chainId" });
  const currentChainId = Number.parseInt(currentChainHex, 16);

  if (currentChainId === expectedChainId) {
    return currentChainId;
  }

  const expectedChainHex = toChainHex(expectedChainId);

  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: expectedChainHex }],
    });
  } catch (error) {
    if (error?.code !== 4902) {
      throw error;
    }

    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: expectedChainHex,
          chainName: "Hardhat Local",
          rpcUrls: [import.meta.env.VITE_CHAIN_RPC_URL || DEFAULT_CHAIN_RPC_URL],
          nativeCurrency: {
            name: "Ether",
            symbol: "ETH",
            decimals: 18,
          },
        },
      ],
    });
  }

  return expectedChainId;
}
