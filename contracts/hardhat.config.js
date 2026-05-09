import { defineConfig, configVariable } from "hardhat/config";
import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import hardhatIgnition from "@nomicfoundation/hardhat-ignition";

export default defineConfig({
  plugins: [hardhatEthers, hardhatIgnition],
  solidity: "0.8.24",
  networks: {
    localhost: {
      type: "http",
      url: "http://localhost:8545",
      chainId: 31337,
    },
    docker: {
      type: "http",
      url: "http://chain:8545",
      chainId: 31337,
    },
   //sepolia: {
    //  type: "http",
    //  chainType: "l1",
    //  url: "https://eth-sepolia.g.alchemy.com/v2/8nYYUTmpg3ziIQ4--eq91", 
    //  accounts: ['0xd345b787fa175fa22321746c8e0289ad88eac2de8c39ce67215c8b362af621e5'],
    //  chainId: 11155111,
    //},
  },
});
