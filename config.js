// 网络和合约地址。active = 现在用哪条链（97 = BSC 测试网，56 = BSC 主网）。
// 上主网时：把 56 里的 a.ever ... a.pair 填上部署脚本打印的地址，startBlock 填部署区块号，再把 active 改成 56。
window.EVER_CONFIG = {
  active: 56,
  dataBase: 'https://raw.githubusercontent.com/easonthian/bullishworld-data/main/ever/',
  networks: {
    97: {
      name: 'BSC Testnet', chainIdHex: '0x61',
      rpc: 'https://bsc-testnet-rpc.publicnode.com',
      rpcs: ['https://bsc-testnet-rpc.publicnode.com', 'https://data-seed-prebsc-1-s1.binance.org:8545', 'https://data-seed-prebsc-2-s1.binance.org:8545', 'https://bsc-testnet.drpc.org'],
      explorer: 'https://testnet.bscscan.com',
      currency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
      startBlock: 0,
      buyAdj: 0.85,   // 买入路径上 VAULT / EVER 税的预估折扣（只用来算最低到手）
      sellAdj: 0.85,  // 卖出
      removeAdj: 0.65, // 撤 LP
      vTaxOut: 0.04, vTaxIn: 0.04, // 测试网假 VAULT：进出池子都扣 4%
      batchSell: true,
      a: {
        ever: '',
        pair: '',
        guard: '',
        ledger: '',
        dist: '',
        factory: '',
        bonus: '',
        entry: '',
        lpm: '',
        nodes: '',
        market: '',
        swap: '',
        usdt: '',
        vault: '',
        wbnb: '0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd',
        router: '0xD99D1c33F9fC3444f8101754aBC46c52416550D1',
      },
    },
    56: {
      name: 'BNB Smart Chain', chainIdHex: '0x38',
      rpc: 'https://bsc-rpc.publicnode.com',
      rpcs: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.binance.org', 'https://bsc-dataseed1.defibit.io', 'https://bsc-dataseed1.ninicoin.io', 'https://bsc.drpc.org'],
      explorer: 'https://bscscan.com',
      currency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
      startBlock: 139905527,
      buyAdj: 0.88, sellAdj: 0.88, removeAdj: 0.75,
      vTaxOut: 0.04, vTaxIn: 0.04, batchSell: true,
      a: {
        ever: '0x779792Ec720662471180F14aA1091aa3779BB495', pair: '0xB6fc698715584f40F73607a8f4931F5A0C7Cbcb7', guard: '0xB5F818630E523f3B3d95609b33e6Ab2Bf1Ea0059', ledger: '0x06Cb7A26fcdcf8e283763e9801DD56AB8327b716', dist: '0xfB8d5A345364fE37e84ea22b662820b087b98eEB', factory: '0x43d495c786660eD37773967a76e725759D9f5e30', bonus: '0x431b6ff317C7Bf87674571C0fF7E0ea95211fC5A', entry: '0x4499c2093fcb7E3ca6AA115d5882e838de94664d', lpm: '0x9d0B855782DC9B7C01Fa235a9Ae78e85ccB66B53', nodes: '0xFbCbF9964abB566020e9EAA564a7c19E83D582b5', market: '0x4b9DE355dd8cFB7C613D87Ad7CD1d2ECe3B83886', swap: '0x903B076cfa87c8864051cD48D2356543980578e4',
        usdt: '0x55d398326f99059fF775485246999027B3197955',
        vault: '0xDC5Dfd5Ca7FA66a29e1EBECDA410566BcAA07777',
        wbnb: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
        router: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
      },
    },
  },
};
