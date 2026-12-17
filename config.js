// 网络和合约地址。active = 现在用哪条链（97 = BSC 测试网，56 = BSC 主网）。
// 上主网时：把 56 里的 a.ever ... a.pair 填上部署脚本打印的地址，startBlock 填部署区块号，再把 active 改成 56。
window.EVER_CONFIG = {
  active: 97,
  networks: {
    97: {
      name: 'BSC Testnet', chainIdHex: '0x61',
      rpc: 'https://bsc-testnet-rpc.publicnode.com',
      rpcs: ['https://bsc-testnet-rpc.publicnode.com', 'https://data-seed-prebsc-1-s1.binance.org:8545', 'https://data-seed-prebsc-2-s1.binance.org:8545', 'https://bsc-testnet.drpc.org'],
      explorer: 'https://testnet.bscscan.com',
      currency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
      startBlock: 148950446,
      buyAdj: 0.85,   // 买入路径上 VAULT / EVER 税的预估折扣（只用来算最低到手）
      sellAdj: 0.85,  // 卖出
      removeAdj: 0.65, // 撤 LP
      vTaxOut: 0.04, vTaxIn: 0.04, // 测试网假 VAULT：进出池子都扣 4%
      batchSell: true,
      a: {
        ever: '0x732C7f36C4787EB44a2a9a4745c918624e95fC62',
        pair: '0x36c64FcD47522d833A617619070629F2030e9756',
        guard: '0xaEDf9d712b75a680e8a9f3D5874448E4Be12d5d4',
        ledger: '0x17899d02B38CC0B2560eafa3a1Ef26072062428b',
        dist: '0xee47bCb66DECb7D50bFB77C9043518b641BA0555',
        factory: '0x046f792aB43277eA67ebE566aFdd739Af9C348E4',
        bonus: '0xEF3C4be0Bf9cE7D6f2A9Ed834474DC0FC09DFE0E',
        entry: '0x951916516696a71ff3d23C51B48d0974fa73b6A2',
        lpm: '0x894079919C2fe9b11Ee4a215E59d563FFD26AFB8',
        nodes: '0x6Ba198D7cC3A48ac4239C2df55D4DCFE8755d027',
        market: '0xeE4B912Ba9F18AA3243C336Bc98Dbf1C0f825f4a',
        swap: '0x954AEe2BB70a559f0A940186Cd0f18C6819fe445',
        usdt: '0xd61630441446b73EE6fBd12455433BdEdF9cAe46',
        vault: '0xEF0ac9bd30E968949084d46b50a63284877b4467',
        wbnb: '0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd',
        router: '0xD99D1c33F9fC3444f8101754aBC46c52416550D1',
      },
    },
    56: {
      name: 'BNB Smart Chain', chainIdHex: '0x38',
      rpc: 'https://bsc-dataseed.binance.org',
      rpcs: ['https://bsc-dataseed.binance.org', 'https://bsc-rpc.publicnode.com', 'https://bsc-dataseed1.defibit.io', 'https://bsc-dataseed1.ninicoin.io', 'https://bsc.drpc.org'],
      explorer: 'https://bscscan.com',
      currency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
      startBlock: 0,
      buyAdj: 0.88, sellAdj: 0.88, removeAdj: 0.75,
      vTaxOut: 0.04, vTaxIn: 0.04, batchSell: true,
      a: {
        ever: '', pair: '', guard: '', ledger: '', dist: '', factory: '', bonus: '', entry: '', lpm: '', nodes: '', market: '', swap: '',
        usdt: '0x55d398326f99059fF775485246999027B3197955',
        vault: '0xDC5Dfd5Ca7FA66a29e1EBECDA410566BcAA07777',
        wbnb: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
        router: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
      },
    },
  },
};
